import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { generateExercise } from "./exercise-engine.mjs";
import { askGeminiTutor, getTtsModel, isGeminiConfigured, synthesizeGeminiSpeech } from "./ai-tutor.mjs";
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
        user: user ? { id: user.id, username: user.username, displayName: user.displayName } : null,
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
          user: { id: newUser.id, username: newUser.username, displayName: newUser.displayName },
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
          user: { id: user.id, username: user.username, displayName: user.displayName },
        },
        { "Set-Cookie": buildSessionCookie(token, req) }
      );
    }

    if (pathname === "/api/auth/logout" && req.method === "POST") {
      return sendJson(res, 200, { ok: true }, { "Set-Cookie": buildClearSessionCookie(req) });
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
