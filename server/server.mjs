import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { generateExercise } from "./exercise-engine.mjs";
import {
  askGeminiTutor,
  getTtsModel,
  ingestAdminMaterialWithGemini,
  isGeminiConfigured,
  scanOrRemixCompetitionProblem,
  synthesizeGeminiSpeech,
} from "./ai-tutor.mjs";
import {
  getVisibleCompetitions,
  readCompetitions,
  writeCompetitions,
} from "./competitions.mjs";
import { readMaterials, writeMaterials } from "./materials.mjs";
import {
  buildClearSessionCookie,
  buildSessionCookie,
  createSessionToken,
  getOrCreateSessionSecret,
  getRequestSession,
  hashPassword,
  verifyPassword,
} from "./auth.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");
const PUBLIC_DIR = path.join(ROOT_DIR, "public");
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT_DIR, "data"));
const TTS_CACHE_DIR = path.join(DATA_DIR, "tts-cache");
const PROFILES_FILE = path.join(DATA_DIR, "profiles.json");
const USERS_FILE = path.join(DATA_DIR, "users.json");
const CURRICULUM_FILE = path.join(ROOT_DIR, "curriculum", "ro-math-0-4.json");

// Load .env manually (zero external dependencies)
function loadEnvFile() {
  const envPath = path.join(ROOT_DIR, ".env");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadEnvFile();

const SESSION_SECRET = getOrCreateSessionSecret(DATA_DIR);
const ALLOW_REGISTRATION = process.env.ALLOW_REGISTRATION !== "false";
const curriculum = JSON.parse(fs.readFileSync(CURRICULUM_FILE, "utf8"));
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, "package.json"), "utf8"));
const APP_VERSION = pkg.version || "1.1.0";
const APP_AUTHOR = pkg.author || "Sebastian M";

function ensureStore() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(PROFILES_FILE)) {
    fs.writeFileSync(PROFILES_FILE, JSON.stringify({ profiles: [] }, null, 2), "utf8");
  }
  if (!fs.existsSync(USERS_FILE)) {
    fs.writeFileSync(USERS_FILE, JSON.stringify({ users: [] }, null, 2), "utf8");
  }
}

function readUsersStore() {
  ensureStore();
  try {
    return JSON.parse(fs.readFileSync(USERS_FILE, "utf8"));
  } catch {
    return { users: [] };
  }
}

function writeUsersStore(data) {
  ensureStore();
  fs.writeFileSync(USERS_FILE, JSON.stringify(data, null, 2), "utf8");
}

function readStore() {
  ensureStore();
  try {
    return JSON.parse(fs.readFileSync(PROFILES_FILE, "utf8"));
  } catch {
    return { profiles: [] };
  }
}

function writeStore(data) {
  ensureStore();
  fs.writeFileSync(PROFILES_FILE, JSON.stringify(data, null, 2), "utf8");
}

function getUserProfiles(store, userId) {
  return (store.profiles || []).filter((p) => p.ownerId === userId);
}

function getLocalIPs() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === "IPv4" && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

function sendJson(res, status, obj, extraHeaders = {}) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...extraHeaders,
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 12 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error("Payload too large (max 12MB)"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

function serveStatic(req, res, urlPath) {
  const safePath = urlPath === "/" ? "/index.html" : urlPath;
  const resolved = path.resolve(PUBLIC_DIR, "." + safePath);
  if (!resolved.startsWith(PUBLIC_DIR) || !fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }
  const ext = path.extname(resolved).toLowerCase();
  res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
  fs.createReadStream(resolved).pipe(res);
}

function isAdminUser(user, usersStore) {
  if (!user) return false;
  if (user.role === "admin") return true;
  const envAdmins = String(process.env.ADMIN_USERS || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (envAdmins.includes(String(user.username || "").toLowerCase())) return true;
  const users = usersStore?.users || [];
  const hasExplicitAdmin = users.some((u) => u.role === "admin");
  if (!hasExplicitAdmin && users.length > 0 && users[0].id === user.id) return true;
  return false;
}

function serializeUser(user, usersStore) {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    hasPin: Boolean(user.pinHash),
    isAdmin: isAdminUser(user, usersStore),
  };
}

function requireAuth(req, res) {
  const session = getRequestSession(req, SESSION_SECRET);
  if (!session) {
    sendJson(res, 401, { error: "Autentificare necesară", authRequired: true });
    return null;
  }
  const usersStore = readUsersStore();
  const user = (usersStore.users || []).find((u) => u.id === session.uid);
  if (!user) {
    sendJson(res, 401, { error: "Sesiune expirată", authRequired: true }, { "Set-Cookie": buildClearSessionCookie(req) });
    return null;
  }
  return user;
}

function requireAdmin(req, res) {
  const user = requireAuth(req, res);
  if (!user) return null;
  const usersStore = readUsersStore();
  if (!isAdminUser(user, usersStore)) {
    sendJson(res, 403, { error: "Acces permis doar administratorului." });
    return null;
  }
  return user;
}

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "0.0.0.0";

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const pathname = url.pathname;

    // Healthcheck (public for Docker / AWS ALB / App Runner)
    if (pathname === "/api/health" && req.method === "GET") {
      return sendJson(res, 200, { ok: true, uptime: Math.round(process.uptime()) });
    }

    // Public status
    if (pathname === "/api/status" && req.method === "GET") {
      const usersStore = readUsersStore();
      return sendJson(res, 200, {
        ok: true,
        app: "MateJoacă",
        version: APP_VERSION,
        author: APP_AUTHOR,
        geminiConfigured: isGeminiConfigured(),
        model: process.env.GEMINI_MODEL || "gemini-helium",
        ttsModel: getTtsModel(),
        hasUsers: (usersStore.users || []).length > 0,
        allowRegistration: ALLOW_REGISTRATION || (usersStore.users || []).length === 0,
        port: PORT,
        lanUrls: getLocalIPs().map((ip) => `http://${ip}:${PORT}`),
      });
    }

    // Curriculum is public reference metadata
    if (pathname === "/api/curriculum" && req.method === "GET") {
      return sendJson(res, 200, curriculum);
    }

    // ---------------- PARENT AUTH ROUTES ----------------
    if (pathname === "/api/auth/me" && req.method === "GET") {
      const usersStore = readUsersStore();
      const hasUsers = (usersStore.users || []).length > 0;
      const session = getRequestSession(req, SESSION_SECRET);
      const user = session ? (usersStore.users || []).find((u) => u.id === session.uid) : null;
      return sendJson(res, 200, {
        authenticated: Boolean(user),
        hasUsers,
        allowRegistration: ALLOW_REGISTRATION || !hasUsers,
        user: user ? serializeUser(user, usersStore) : null,
      });
    }

    if (pathname === "/api/auth/register" && req.method === "POST") {
      const body = await readJsonBody(req, 64 * 1024);
      const usersStore = readUsersStore();
      const isFirstUser = (usersStore.users || []).length === 0;

      if (!isFirstUser && !ALLOW_REGISTRATION) {
        return sendJson(res, 403, { error: "Înregistrarea de conturi noi este dezactivată pe acest server." });
      }

      const username = String(body.username || "").trim().toLowerCase().replace(/[^a-z0-9._-]/g, "");
      const displayName = String(body.displayName || body.username || "Părinte").trim().slice(0, 40);
      const password = String(body.password || "");

      if (username.length < 3 || username.length > 30) {
        return sendJson(res, 400, { error: "Numele de utilizator trebuie să aibă între 3 și 30 de caractere (litere/cifre)." });
      }
      if (password.length < 4) {
        return sendJson(res, 400, { error: "Parola trebuie să aibă cel puțin 4 caractere." });
      }
      if ((usersStore.users || []).some((u) => u.username === username)) {
        return sendJson(res, 409, { error: "Acest nume de utilizator există deja." });
      }

      const newUser = {
        id: `parent-${Date.now()}`,
        username,
        displayName,
        role: isFirstUser ? "admin" : "parent",
        passwordHash: hashPassword(password),
        createdAt: new Date().toISOString(),
      };
      usersStore.users.push(newUser);
      writeUsersStore(usersStore);

      // Link any legacy unowned profiles to the first parent account; otherwise let parent choose child's grade on onboarding
      const store = readStore();
      if (isFirstUser) {
        const legacyUnowned = (store.profiles || []).filter((p) => !p.ownerId);
        if (legacyUnowned.length > 0) {
          for (const p of legacyUnowned) p.ownerId = newUser.id;
          writeStore(store);
        }
      }

      const token = createSessionToken(newUser, SESSION_SECRET);
      return sendJson(
        res,
        201,
        {
          ok: true,
          user: serializeUser(newUser, usersStore),
        },
        { "Set-Cookie": buildSessionCookie(token, req) }
      );
    }

    if (pathname === "/api/auth/login" && req.method === "POST") {
      const body = await readJsonBody(req, 64 * 1024);
      const username = String(body.username || "").trim().toLowerCase();
      const password = String(body.password || "");
      const usersStore = readUsersStore();
      const user = (usersStore.users || []).find((u) => u.username === username);

      if (!user || !verifyPassword(password, user.passwordHash)) {
        return sendJson(res, 401, { error: "Utilizator sau parolă incorectă." });
      }

      const token = createSessionToken(user, SESSION_SECRET);
      return sendJson(
        res,
        200,
        {
          ok: true,
          user: serializeUser(user, usersStore),
        },
        { "Set-Cookie": buildSessionCookie(token, req) }
      );
    }

    if (pathname === "/api/auth/logout" && req.method === "POST") {
      return sendJson(res, 200, { ok: true }, { "Set-Cookie": buildClearSessionCookie(req) });
    }

    if (pathname === "/api/auth/pin" && req.method === "POST") {
      const user = requireAuth(req, res);
      if (!user) return;
      const body = await readJsonBody(req, 16 * 1024);
      const pin = String(body.pin || "").trim();
      const usersStore = readUsersStore();
      const target = usersStore.users.find((u) => u.id === user.id);
      if (!target) return sendJson(res, 404, { error: "User not found" });

      if (!pin) {
        delete target.pinHash;
        writeUsersStore(usersStore);
        return sendJson(res, 200, { ok: true, hasPin: false });
      }
      if (!/^\d{4}$/.test(pin)) {
        return sendJson(res, 400, { error: "PIN-ul trebuie să aibă exact 4 cifre (ex: 1234)." });
      }
      target.pinHash = hashPassword(pin);
      writeUsersStore(usersStore);
      return sendJson(res, 200, { ok: true, hasPin: true });
    }

    if (pathname === "/api/auth/verify-pin" && req.method === "POST") {
      const user = requireAuth(req, res);
      if (!user) return;
      if (!user.pinHash) return sendJson(res, 200, { ok: true });
      const body = await readJsonBody(req, 16 * 1024);
      const pin = String(body.pin || "").trim();
      if (!verifyPassword(pin, user.pinHash)) {
        return sendJson(res, 401, { error: "PIN incorect. Încearcă din nou." });
      }
      return sendJson(res, 200, { ok: true });
    }

    // ---------------- PROTECTED ROUTES (REQUIRE PARENT LOGIN) ----------------
    if (pathname === "/api/profiles" && req.method === "GET") {
      const user = requireAuth(req, res);
      if (!user) return;
      const store = readStore();
      return sendJson(res, 200, { profiles: getUserProfiles(store, user.id) });
    }

    if (pathname === "/api/profiles" && req.method === "POST") {
      const user = requireAuth(req, res);
      if (!user) return;
      const body = await readJsonBody(req);
      const store = readStore();
      const name = String(body.name || "Elev nou").trim().slice(0, 40);
      const grade = Math.max(0, Math.min(4, Number(body.grade ?? 1)));
      const avatar = String(body.avatar || "🦉").slice(0, 8);
      const theme = String(body.theme || "general").slice(0, 20);

      if (body.id) {
        const existing = store.profiles.find((p) => p.id === body.id && p.ownerId === user.id);
        if (existing) {
          existing.name = name;
          existing.grade = grade;
          existing.avatar = avatar;
          existing.theme = theme;
          writeStore(store);
          return sendJson(res, 200, { ok: true, profile: existing, profiles: getUserProfiles(store, user.id) });
        }
      }

      const newProfile = {
        id: `kid-${Date.now()}`,
        ownerId: user.id,
        name,
        grade,
        avatar,
        theme,
        stars: 0,
        streak: 0,
        mastery: {},
        mistakes: [],
      };
      store.profiles.push(newProfile);
      writeStore(store);
      return sendJson(res, 201, { ok: true, profile: newProfile, profiles: getUserProfiles(store, user.id) });
    }

    if (pathname.startsWith("/api/profiles/") && req.method === "DELETE") {
      const user = requireAuth(req, res);
      if (!user) return;
      const targetId = decodeURIComponent(pathname.slice("/api/profiles/".length));
      const store = readStore();
      const before = store.profiles.length;
      store.profiles = (store.profiles || []).filter((p) => !(p.id === targetId && p.ownerId === user.id));
      if (store.profiles.length === before) {
        return sendJson(res, 404, { error: "Profilul nu a fost găsit." });
      }
      writeStore(store);
      return sendJson(res, 200, { ok: true, profiles: getUserProfiles(store, user.id) });
    }

    if (pathname === "/api/exercise" && req.method === "GET") {
      const user = requireAuth(req, res);
      if (!user) return;
      const grade = Number(url.searchParams.get("grade") ?? 1);
      const topic = url.searchParams.get("topic") || "";
      const theme = url.searchParams.get("theme") || "general";
      const exercise = generateExercise(grade, topic, theme);
      return sendJson(res, 200, exercise);
    }

    if (pathname === "/api/attempt" && req.method === "POST") {
      const user = requireAuth(req, res);
      if (!user) return;
      const body = await readJsonBody(req);
      const store = readStore();
      const profile = store.profiles.find((p) => p.id === body.profileId && p.ownerId === user.id);
      if (!profile) return sendJson(res, 404, { error: "Profile not found" });

      const topicId = String(body.topicId || "general");
      const correct = Boolean(body.correct);

      if (!profile.mastery[topicId]) {
        profile.mastery[topicId] = { correct: 0, total: 0 };
      }
      profile.mastery[topicId].total += 1;

      if (correct) {
        profile.mastery[topicId].correct += 1;
        profile.stars = (profile.stars || 0) + 1;
        profile.streak = (profile.streak || 0) + 1;
        if (body.isCompetition) {
          profile.competitionsSolved = (profile.competitionsSolved || 0) + 1;
        }
        if (body.sessionCompleted) {
          profile.sessionsCompleted = (profile.sessionsCompleted || 0) + 1;
        }
        if (body.prompt) {
          profile.mistakes = (profile.mistakes || []).filter((m) => m.prompt !== body.prompt);
        }
      } else {
        profile.streak = 0;
        if (body.prompt) {
          profile.mistakes = profile.mistakes || [];
          profile.mistakes.unshift({
            topicId,
            grade: profile.grade,
            prompt: String(body.prompt).slice(0, 260),
            expected: String(body.expected || ""),
            given: String(body.given || ""),
            at: new Date().toISOString(),
          });
          profile.mistakes = profile.mistakes.slice(0, 25);
        }
      }

      writeStore(store);
      return sendJson(res, 200, { ok: true, profile });
    }

    if (pathname === "/api/tutor" && req.method === "POST") {
      const user = requireAuth(req, res);
      if (!user) return;
      const body = await readJsonBody(req);
      const store = readStore();
      const childProfile = store.profiles.find((p) => p.id === body.profileId && p.ownerId === user.id) || null;
      const gradeId = body.grade !== undefined ? Number(body.grade) : (childProfile?.grade ?? 1);

      const result = await askGeminiTutor({
        curriculum,
        gradeId,
        mode: body.mode === "parent_copilot" ? "parent_copilot" : "kid_tutor",
        message: body.message || "",
        imageBase64: body.imageBase64 || null,
        imageMimeType: body.imageMimeType || "image/jpeg",
        previousInteractionId: body.previousInteractionId || null,
        childProfile,
      });

      return sendJson(res, 200, result);
    }

    if (pathname === "/api/tts" && req.method === "POST") {
      const user = requireAuth(req, res);
      if (!user) return;
      const body = await readJsonBody(req, 256 * 1024);
      const result = await synthesizeGeminiSpeech({
        text: body.text || "",
        voice: body.voice || "Kore",
        cacheDir: TTS_CACHE_DIR,
      });

      if (!result.configured) {
        return sendJson(res, 503, { error: "GEMINI_API_KEY not configured", fallback: true });
      }

      res.writeHead(200, {
        "Content-Type": result.mimeType || "audio/wav",
        "Content-Length": result.buffer.length,
        "X-TTS-Cache": result.cached ? "HIT" : "MISS",
        "Cache-Control": "public, max-age=3600",
      });
      res.end(result.buffer);
      return;
    }

    // ---------------- PRINTABLE WORKSHEET GENERATOR ----------------
    if (pathname === "/api/worksheet" && req.method === "GET") {
      const user = requireAuth(req, res);
      if (!user) return;
      const grade = Math.max(0, Math.min(4, Number(url.searchParams.get("grade") ?? 1)));
      const topicParam = url.searchParams.get("topic") || "all";
      const theme = url.searchParams.get("theme") || "general";
      const profileId = url.searchParams.get("profileId") || "";
      const count = Math.max(4, Math.min(12, Number(url.searchParams.get("count") ?? 8)));

      const gradeObj = curriculum.grades.find((g) => g.id === grade) || curriculum.grades[1];
      let candidateTopics = gradeObj.topics.map((t) => t.id);

      if (topicParam === "weak" && profileId) {
        const store = readStore();
        const prof = store.profiles.find((p) => p.id === profileId && p.ownerId === user.id);
        if (prof && prof.mastery) {
          const weak = candidateTopics
            .map((tid) => {
              const m = prof.mastery[tid] || { correct: 0, total: 0 };
              const rate = m.total > 0 ? m.correct / m.total : 0.5;
              return { tid, rate, total: m.total };
            })
            .sort((a, b) => a.rate - b.rate)
            .slice(0, 3)
            .map((x) => x.tid);
          if (weak.length > 0) candidateTopics = weak;
        }
      } else if (topicParam && topicParam !== "all" && topicParam !== "weak") {
        candidateTopics = [topicParam];
      }

      const items = [];
      const seenPrompts = new Set();
      let guard = 0;
      while (items.length < count && guard < count * 5) {
        guard += 1;
        const tid = candidateTopics[items.length % candidateTopics.length];
        const ex = generateExercise(grade, tid, theme);
        if (!seenPrompts.has(ex.prompt)) {
          seenPrompts.add(ex.prompt);
          const topicMeta = gradeObj.topics.find((t) => t.id === ex.topicId);
          items.push({
            number: items.length + 1,
            topicTitle: topicMeta ? topicMeta.title : ex.topicId,
            prompt: ex.prompt,
            answer: ex.answer,
            explanation: ex.explanation,
          });
        }
      }

      return sendJson(res, 200, {
        grade: gradeObj.id,
        gradeName: gradeObj.name,
        subject: gradeObj.subject,
        generatedAt: new Date().toISOString(),
        items,
      });
    }

    // ---------------- COMPETITIONS BANK & PHOTO SCANNER ----------------
    if (pathname === "/api/competitions" && req.method === "GET") {
      const user = requireAuth(req, res);
      if (!user) return;
      const gradeParam = url.searchParams.get("grade");
      const items = getVisibleCompetitions(DATA_DIR, user.id, gradeParam);
      return sendJson(res, 200, {
        items: items.map((it) => ({
          ...it,
          canDelete: it.ownerId === user.id,
        })),
      });
    }

    if (pathname === "/api/competitions/scan" && req.method === "POST") {
      const user = requireAuth(req, res);
      if (!user) return;
      const body = await readJsonBody(req, 12 * 1024 * 1024);
      const grade = Math.max(0, Math.min(4, Number(body.grade ?? 3)));
      const source = String(body.source || "Concurs").trim().slice(0, 40);
      const visibility = body.visibility === "shared" || body.visibility === "both" ? body.visibility : "private";
      const text = String(body.text || "").trim();
      const imageBase64 = body.imageBase64 || null;
      const imageMimeType = body.imageMimeType || "image/jpeg";

      if (!text && !imageBase64) {
        return sendJson(res, 400, { error: "Încarcă o poză sau scrie enunțul problemei de concurs." });
      }

      const all = readCompetitions(DATA_DIR);
      const created = [];

      if (visibility === "private" || visibility === "both") {
        const scanned = await scanOrRemixCompetitionProblem({
          curriculum,
          gradeId: grade,
          source,
          mode: "scan_private",
          text,
          imageBase64,
          imageMimeType,
        });
        const item = {
          id: `comp-${Date.now()}-p`,
          ownerId: user.id,
          ownerName: user.displayName || user.username,
          visibility: "private",
          grade,
          source,
          ...scanned,
          createdAt: new Date().toISOString(),
        };
        all.unshift(item);
        created.push(item);
      }

      if (visibility === "shared" || visibility === "both") {
        const originalShared = await scanOrRemixCompetitionProblem({
          curriculum,
          gradeId: grade,
          source: `Stil ${source}`,
          mode: "scan_shared_original",
          text: created[0] ? `${created[0].prompt}\n${text}` : text,
          imageBase64: created[0] ? null : imageBase64,
          imageMimeType,
        });
        const sharedItem = {
          id: `comp-${Date.now()}-s`,
          ownerId: user.id,
          ownerName: user.displayName || user.username,
          visibility: "shared",
          grade,
          source: `Stil ${source}`,
          ...originalShared,
          createdAt: new Date().toISOString(),
        };
        all.unshift(sharedItem);
        created.push(sharedItem);
      }

      writeCompetitions(DATA_DIR, all);
      return sendJson(res, 201, {
        ok: true,
        created,
        items: getVisibleCompetitions(DATA_DIR, user.id, grade).map((it) => ({
          ...it,
          canDelete: it.ownerId === user.id,
        })),
      });
    }

    if (pathname.startsWith("/api/competitions/") && pathname.endsWith("/remix") && req.method === "POST") {
      const user = requireAuth(req, res);
      if (!user) return;
      const id = decodeURIComponent(pathname.slice("/api/competitions/".length, -"/remix".length));
      const all = readCompetitions(DATA_DIR);
      const base = all.find((it) => it.id === id && (it.visibility === "shared" || it.ownerId === user.id));
      if (!base) return sendJson(res, 404, { error: "Problema nu a fost găsită." });

      const body = await readJsonBody(req, 64 * 1024);
      const remixed = await scanOrRemixCompetitionProblem({
        curriculum,
        gradeId: base.grade,
        source: base.source,
        mode: "remix",
        text: `${base.title}: ${base.prompt} (Răspuns original: ${base.answer})`,
      });

      const newItem = {
        id: `comp-${Date.now()}-r`,
        ownerId: user.id,
        ownerName: user.displayName || user.username,
        visibility: body.saveShared ? "shared" : "private",
        grade: base.grade,
        source: base.source.startsWith("Stil ") ? base.source : `Stil ${base.source}`,
        ...remixed,
        createdAt: new Date().toISOString(),
      };

      if (body.save) {
        all.unshift(newItem);
        writeCompetitions(DATA_DIR, all);
      }

      return sendJson(res, 200, { ok: true, item: { ...newItem, canDelete: true } });
    }

    if (pathname.startsWith("/api/competitions/") && req.method === "DELETE") {
      const user = requireAuth(req, res);
      if (!user) return;
      const id = decodeURIComponent(pathname.slice("/api/competitions/".length));
      const all = readCompetitions(DATA_DIR);
      const next = all.filter((it) => !(it.id === id && it.ownerId === user.id));
      if (next.length === all.length) {
        return sendJson(res, 404, { error: "Poți șterge doar problemele încărcate de tine." });
      }
      writeCompetitions(DATA_DIR, next);
      return sendJson(res, 200, { ok: true });
    }

    // ---------------- MOCK COMPETITION TEST GENERATOR ----------------
    if (pathname === "/api/competitions/mock-test" && req.method === "POST") {
      const user = requireAuth(req, res);
      if (!user) return;
      const body = await readJsonBody(req, 64 * 1024);
      const grade = Math.max(0, Math.min(4, Number(body.grade ?? 3)));
      const count = Math.max(3, Math.min(12, Number(body.count ?? 5)));
      const sourceFilter = String(body.source || "all").trim();
      const materialId = String(body.materialId || "").trim();
      const theme = String(body.theme || "general");

      let pool = getVisibleCompetitions(DATA_DIR, user.id, grade);
      if (materialId) {
        pool = pool.filter((it) => it.materialId === materialId);
      } else if (sourceFilter && sourceFilter !== "all") {
        const needle = sourceFilter.toLowerCase();
        pool = pool.filter((it) => String(it.source || "").toLowerCase().includes(needle));
      }

      // Shuffle competition pool
      const shuffled = [...pool].sort(() => Math.random() - 0.5);
      const questions = [];
      const seenPrompts = new Set();

      for (const item of shuffled) {
        if (questions.length >= count) break;
        seenPrompts.add(item.prompt);
        questions.push({
          id: item.id,
          source: item.source || "Concurs",
          title: item.title,
          prompt: item.prompt,
          choices: item.choices || [],
          answer: item.answer,
          trapWarning: item.trapWarning || "",
          explanation: item.explanation || "",
        });
      }

      // Top up with grade curriculum exercises if bank has fewer items than requested
      const gradeObj = curriculum.grades.find((g) => g.id === grade) || curriculum.grades[1];
      let guard = 0;
      while (questions.length < count && guard < count * 5) {
        guard += 1;
        const t = gradeObj.topics[questions.length % gradeObj.topics.length];
        const ex = generateExercise(grade, t.id, theme);
        if (!seenPrompts.has(ex.prompt)) {
          seenPrompts.add(ex.prompt);
          questions.push({
            id: `ex-${Date.now()}-${questions.length}`,
            source: `Programă ${gradeObj.code}`,
            title: t.title,
            prompt: ex.prompt,
            choices: ex.choices || [],
            answer: ex.answer,
            trapWarning: ex.hints?.[0] || "",
            explanation: ex.explanation || "",
          });
        }
      }

      return sendJson(res, 200, {
        grade,
        gradeName: gradeObj.name,
        total: questions.length,
        fromBankCount: Math.min(shuffled.length, count),
        questions,
      });
    }

    // ---------------- ADMIN MATERIALS LIBRARY & AI INGESTION ----------------
    if (pathname === "/api/admin/materials" && req.method === "GET") {
      const admin = requireAdmin(req, res);
      if (!admin) return;
      const materials = readMaterials(DATA_DIR);
      const comps = readCompetitions(DATA_DIR);
      const usersStore = readUsersStore();

      const byGrade = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0 };
      for (const c of comps) {
        const g = Number(c.grade);
        if (byGrade[g] !== undefined) byGrade[g] += 1;
      }

      return sendJson(res, 200, {
        materials,
        stats: {
          totalMaterials: materials.length,
          totalCompetitions: comps.length,
          totalUsers: (usersStore.users || []).length,
          byGrade,
        },
      });
    }

    if (pathname === "/api/admin/materials/upload" && req.method === "POST") {
      const admin = requireAdmin(req, res);
      if (!admin) return;
      const body = await readJsonBody(req, 20 * 1024 * 1024);
      const fileName = String(body.fileName || "material").slice(0, 120);
      const mimeType = String(body.mimeType || "text/plain").slice(0, 120);
      const source = String(body.source || "Concurs").trim().slice(0, 40);
      const gradeMode = body.gradeMode === "auto" ? "auto" : Number(body.gradeMode ?? 3);
      const visibility = body.visibility === "private" ? "private" : "shared";
      const problemCount = Math.max(1, Math.min(8, Number(body.problemCount || 4)));
      const fileBase64 = body.fileBase64 || null;
      const textContent = String(body.textContent || "").trim();

      if (!fileBase64 && !textContent) {
        return sendJson(res, 400, { error: "Încarcă un fișier (PDF, poză, DOCX, TXT) sau lipește text." });
      }

      const result = await ingestAdminMaterialWithGemini({
        curriculum,
        gradeMode,
        source,
        visibility,
        problemCount,
        fileName,
        mimeType,
        fileBase64,
        textContent,
      });

      const materialId = `mat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const materialRecord = {
        id: materialId,
        uploadedBy: admin.username,
        fileName,
        mimeType,
        source,
        visibility,
        detectedGrade: result.detectedGrade,
        title: result.title,
        summary: result.summary,
        keyConcepts: result.keyConcepts,
        problemsGenerated: result.problems.length,
        model: result.model,
        createdAt: new Date().toISOString(),
      };

      const materials = readMaterials(DATA_DIR);
      materials.unshift(materialRecord);
      writeMaterials(DATA_DIR, materials);

      const comps = readCompetitions(DATA_DIR);
      const addedProblems = result.problems.map((pr, idx) => ({
        id: `comp-${Date.now()}-${idx}`,
        materialId,
        ownerId: admin.id,
        ownerName: admin.displayName || admin.username,
        visibility,
        grade: pr.grade,
        source: visibility === "shared" && !source.startsWith("Stil ") ? `Stil ${source}` : source,
        title: pr.title,
        prompt: pr.prompt,
        choices: pr.choices,
        answer: pr.answer,
        trapWarning: pr.trapWarning,
        hints: pr.hints,
        explanation: pr.explanation,
        parentTip: pr.parentTip,
        createdAt: new Date().toISOString(),
      }));

      comps.unshift(...addedProblems);
      writeCompetitions(DATA_DIR, comps);

      return sendJson(res, 201, {
        ok: true,
        material: materialRecord,
        addedCount: addedProblems.length,
      });
    }

    if (pathname.startsWith("/api/admin/materials/") && pathname.endsWith("/generate") && req.method === "POST") {
      const admin = requireAdmin(req, res);
      if (!admin) return;
      const matId = decodeURIComponent(pathname.slice("/api/admin/materials/".length, -"/generate".length));
      const materials = readMaterials(DATA_DIR);
      const mat = materials.find((m) => m.id === matId);
      if (!mat) return sendJson(res, 404, { error: "Materialul nu a fost găsit." });

      const body = await readJsonBody(req, 64 * 1024);
      const count = Math.max(1, Math.min(8, Number(body.count || 3)));

      const comps = readCompetitions(DATA_DIR);
      const existingExamples = comps
        .filter((c) => c.materialId === matId)
        .slice(0, 4)
        .map((c) => `- ${c.title}: ${c.prompt}`)
        .join("\n");

      const result = await ingestAdminMaterialWithGemini({
        curriculum,
        gradeMode: mat.detectedGrade,
        source: mat.source,
        visibility: "shared",
        problemCount: count,
        fileName: mat.fileName,
        mimeType: "text/plain",
        textContent: `Titlu material: ${mat.title}\nRezumat: ${mat.summary}\nConcepte cheie: ${(mat.keyConcepts || []).join(", ")}\nExemple anterioare (NU le repeta, creează probleme NOI diferite!):\n${existingExamples}`,
      });

      const added = result.problems.map((pr, idx) => ({
        id: `comp-${Date.now()}-g${idx}`,
        materialId: matId,
        ownerId: admin.id,
        ownerName: admin.displayName || admin.username,
        visibility: "shared",
        grade: mat.detectedGrade,
        source: mat.source.startsWith("Stil ") ? mat.source : `Stil ${mat.source}`,
        title: pr.title,
        prompt: pr.prompt,
        choices: pr.choices,
        answer: pr.answer,
        trapWarning: pr.trapWarning,
        hints: pr.hints,
        explanation: pr.explanation,
        parentTip: pr.parentTip,
        createdAt: new Date().toISOString(),
      }));

      comps.unshift(...added);
      writeCompetitions(DATA_DIR, comps);

      mat.problemsGenerated = (mat.problemsGenerated || 0) + added.length;
      writeMaterials(DATA_DIR, materials);

      return sendJson(res, 200, { ok: true, addedCount: added.length, material: mat });
    }

    if (pathname.startsWith("/api/admin/materials/") && req.method === "DELETE") {
      const admin = requireAdmin(req, res);
      if (!admin) return;
      const matId = decodeURIComponent(pathname.slice("/api/admin/materials/".length));
      const deleteProblems = url.searchParams.get("deleteProblems") === "true";

      const materials = readMaterials(DATA_DIR);
      const nextMats = materials.filter((m) => m.id !== matId);
      if (nextMats.length === materials.length) {
        return sendJson(res, 404, { error: "Materialul nu a fost găsit." });
      }
      writeMaterials(DATA_DIR, nextMats);

      if (deleteProblems) {
        const comps = readCompetitions(DATA_DIR);
        writeCompetitions(DATA_DIR, comps.filter((c) => c.materialId !== matId));
      }

      return sendJson(res, 200, { ok: true });
    }

    // Export / Import parent family data (JSON backup for moving between Mac -> Home Server -> AWS)
    if (pathname === "/api/export" && req.method === "GET") {
      const user = requireAuth(req, res);
      if (!user) return;
      const store = readStore();
      const exportPayload = {
        app: "MateJoacă",
        version: 1,
        exportedAt: new Date().toISOString(),
        parent: { username: user.username, displayName: user.displayName },
        profiles: getUserProfiles(store, user.id).map(({ ownerId, ...rest }) => rest),
      };
      return sendJson(res, 200, exportPayload, {
        "Content-Disposition": `attachment; filename="matejoaca-backup-${user.username}.json"`,
      });
    }

    if (pathname === "/api/import" && req.method === "POST") {
      const user = requireAuth(req, res);
      if (!user) return;
      const body = await readJsonBody(req, 4 * 1024 * 1024);
      if (!Array.isArray(body.profiles)) {
        return sendJson(res, 400, { error: "Fișier backup invalid (lipsește lista de profiluri)." });
      }

      const store = readStore();
      // Replace current user's profiles with imported ones
      store.profiles = (store.profiles || []).filter((p) => p.ownerId !== user.id);
      for (const p of body.profiles.slice(0, 12)) {
        store.profiles.push({
          id: String(p.id || `kid-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
          ownerId: user.id,
          name: String(p.name || "Elev").slice(0, 40),
          grade: Math.max(0, Math.min(4, Number(p.grade ?? 1))),
          avatar: String(p.avatar || "🦊").slice(0, 8),
          theme: String(p.theme || "general").slice(0, 20),
          stars: Number(p.stars || 0),
          streak: Number(p.streak || 0),
          mastery: p.mastery && typeof p.mastery === "object" ? p.mastery : {},
          mistakes: Array.isArray(p.mistakes) ? p.mistakes.slice(0, 25) : [],
        });
      }
      writeStore(store);
      return sendJson(res, 200, { ok: true, profiles: getUserProfiles(store, user.id) });
    }

    // Static frontend
    serveStatic(req, res, pathname);
  } catch (err) {
    console.error("[Server error]", err);
    sendJson(res, 500, { error: err.message || "Internal server error" });
  }
});

server.listen(PORT, HOST, () => {
  const ips = getLocalIPs();
  console.log(`\n🦊 MateJoacă v${APP_VERSION} (Matematică 0–IV România) — Creat de: ${APP_AUTHOR}`);
  console.log(`   Pe acest sistem: http://localhost:${PORT}`);
  if (ips.length > 0) {
    for (const ip of ips) {
      console.log(`   Pe tablete/WiFi: http://${ip}:${PORT}`);
    }
  }
  console.log(`   Date salvate în: ${DATA_DIR}`);
  console.log(`   Gemini AI:       ${isGeminiConfigured() ? "✅ Configurat (" + (process.env.GEMINI_MODEL || "gemini-helium") + " + TTS: " + getTtsModel() + ")" : "⚠️  Neconfigurat (funcționează exercițiile offline; adaugă GEMINI_API_KEY în .env)"}\n`);
});
