// Gemini Interactions API integration (v1 for tutor, v1beta for Gemini 3.8 TTS)
// Grounded strictly in the official Romanian primary math curriculum (Grades 0-4)
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const GEMINI_API_URL = "https://generativelanguage.googleapis.com/v1/interactions";
const GEMINI_BETA_API_URL = "https://generativelanguage.googleapis.com/v1beta/interactions";
const ALLOWED_VOICES = new Set(["Kore", "Aoede", "Leda", "Puck", "Sulafat", "Zephyr"]);
const TUTOR_FALLBACK_MODELS = [
  "gemini-helium",
  "gemini-4-hydrogen",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
];
const TTS_FALLBACK_MODELS = [
  "gemini-3.8-flash-lite-tts",
  "gemini-3.8-flash-tts",
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableStatus(status) {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

export function getTutorModel() {
  return (process.env.GEMINI_MODEL && process.env.GEMINI_MODEL.trim()) || "gemini-helium";
}

export function getTtsModel() {
  return (process.env.GEMINI_TTS_MODEL && process.env.GEMINI_TTS_MODEL.trim()) || "gemini-3.8-flash-lite-tts";
}

export function isGeminiConfigured() {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 10);
}

function buildSystemInstruction(curriculum, gradeId, mode, childProfile) {
  const grade = curriculum.grades.find((g) => g.id === Number(gradeId)) || curriculum.grades[1];
  const conv = curriculum.ro_conventions;
  const kidName = childProfile?.name || "elev";
  const kidInterest = childProfile?.theme || "jocuri și povești";

  const baseCurriculumBlock = `
CONTEXT CURRICULUM ROMÂNIA (STRICT OBLIGATORIU):
- Clasa: ${grade.name} (${grade.age}), Materie: ${grade.subject}
- Concentru numeric maxim: 0 – ${grade.maxNumber}
- Convenții românești obligatorii: împărțirea se scrie cu ":", înmulțirea cu "×" sau "·", zecimalele cu ",", miile cu ".".
- Terminologie școlară românească: ${JSON.stringify(conv.terminology)}
- Metode PERMISE la această clasă:
  ${grade.allowedMethods.map((m) => `• ${m}`).join("\n  ")}
- Metode INTERZISE (NU folosi niciodată la această clasă!):
  ${grade.forbiddenMethods.map((m) => `• ${m}`).join("\n  ")}
`.trim();

  if (mode === "parent_copilot") {
    return `Ești un formator pedagogic român pentru învățământul primar care ajută un PĂRINTE să explice matematica copilului său (${grade.name}, ${grade.age}).
${baseCurriculumBlock}

REGULI DE RĂSPUNS PENTRU PĂRINTE (în limba română, clar și structurat în 30 de secunde de citit):
1. **Ce cere programa școlară la ${grade.name}**: spune exact metoda corectă de la școală.
2. **Ce să NU folosești încă**: avertizează părintele ce metode de clase mai mari să evite (ex. fără ecuații cu x!).
3. **Cum explici pe înțelesul vârstei (Analogie)**: dă o analogie concretă din viața de zi cu zi (poți folosi tema preferată a copilului: ${kidInterest}).
4. **2–3 întrebări ghidate pe care să i le pui copilului**: ca să descopere singur răspunsul, fără frustrare.
5. **Rezolvare model (exact cum se scrie pe caiet)**: clar, cu plan de rezolvare sau pași scurți.
Dacă primești o poză cu un exercițiu sau caiet, transcrie scurt enunțul și observă dacă există o greșeală specifică pe care părintele o poate corecta cu blândețe.`;
  }

  return `Ești „MateJoacă”, un tutor prietenos, răbdător și încurajator de matematică pentru copii din România.
Vorbești direct cu ${kidName}, elev în ${grade.name} (${grade.age}). Îi plac lucrurile legate de: ${kidInterest}.
${baseCurriculumBlock}

REGULI PEDAGOGICE STRICTE (MOD COPIL):
- Scrie ÎNTOTDEAUNA în limba română caldă, simplă, potrivită pentru ${grade.age}.
- Răspunsuri SCURTE: maximum 2–4 propoziții scurte sau 3 buline. Copiii își pierd răbdarea la texte lungi!
- METODĂ SOCRATICĂ: NU da niciodată răspunsul final din prima! Împarte exercițiul în pași foarte mici și pune O SINGURĂ întrebare simplă la finalul fiecărui mesaj.
- Dacă copilul greșește: laudă încercarea („Aproape!”, „Bună încercare!”), arată cu blândețe unde s-a încurcat și oferă un mic indiciu vizual sau o analogie.
- Dacă copilul cere „Explică-mi altfel”, schimbă complet explicația folosind o analogie cu ${kidInterest}, mere, LEGO sau bani.
- Dacă primești o poză cu o temă sau cu ciorna copilului: verifică întâi ce a scris copilul, laudă pașii corecți, și ghidează-l doar la următorul pas.
- Respectă STRICT lista de metode permise și interzise pentru ${grade.name}.`;
}

function extractTextFromInteraction(data) {
  if (!data) return "";
  if (typeof data.output_text === "string" && data.output_text.trim()) {
    return data.output_text.trim();
  }
  const steps = Array.isArray(data.steps) ? data.steps : [];
  const parts = [];
  for (const step of steps) {
    if (step?.type === "model_output" && Array.isArray(step.content)) {
      for (const item of step.content) {
        if (item?.type === "text" && item.text) {
          parts.push(item.text);
        }
      }
    }
  }
  if (parts.length > 0) return parts.join("\n").trim();

  // Fallback for alternative outputs field
  if (Array.isArray(data.outputs)) {
    for (const item of data.outputs) {
      if (item?.type === "text" && item.text) parts.push(item.text);
    }
  }
  return parts.join("\n").trim();
}

export async function askGeminiTutor({
  curriculum,
  gradeId,
  mode = "kid_tutor",
  message = "",
  imageBase64 = null,
  imageMimeType = "image/jpeg",
  previousInteractionId = null,
  childProfile = null,
}) {
  if (!isGeminiConfigured()) {
    return {
      configured: false,
      interactionId: null,
      reply:
        mode === "parent_copilot"
          ? "🔑 **Cheia Gemini API nu este încă configurată.**\n\nPoți folosi deja toate exercițiile interactive, vizualizările și caietul cu pătrățele 100% offline!\n\nCa să activezi Tutorul AI, Mod Părinte și citirea pozelor din teme (gratuit):\n1. Intră pe Google AI Studio și creează o cheie gratuită (`GEMINI_API_KEY`).\n2. Creează fișierul `.env` din `.env.example` și pune `GEMINI_API_KEY=cheia_ta`.\n3. Repornește `./start.sh`."
          : "🔑 Salut! Încă nu am conectat cheia mea de AI (`GEMINI_API_KEY`), dar putem rezolva împreună toate exercițiile din tab-ul **Exersează**!\n\nRoagă un părinte să adauge cheia gratuită din Google AI Studio în fișierul `.env`.",
    };
  }

  const systemInstruction = buildSystemInstruction(curriculum, gradeId, mode, childProfile);
  const inputParts = [];

  if (message && message.trim()) {
    inputParts.push({ type: "text", text: message.trim() });
  } else if (imageBase64) {
    inputParts.push({
      type: "text",
      text:
        mode === "parent_copilot"
          ? "Te rog analizează această poză cu exercițiul/tema și explică-mi ca părinte cum să îl ajut pe copil conform programei românești."
          : "Te rog uită-te la această poză cu tema sau ciorna mea și ajută-mă pas cu pas, fără să îmi dai direct răspunsul final!",
    });
  }

  if (imageBase64) {
    // Strip data URL prefix if present
    const cleaned = imageBase64.includes(",") ? imageBase64.split(",")[1] : imageBase64;
    inputParts.push({
      type: "image",
      data: cleaned,
      mime_type: imageMimeType || "image/jpeg",
    });
  }

  const primaryModel = getTutorModel();
  const modelsToTry = [primaryModel, ...TUTOR_FALLBACK_MODELS.filter((m) => m !== primaryModel)];
  const apiKey = process.env.GEMINI_API_KEY.trim();
  const formattedInput = inputParts.length === 1 && inputParts[0].type === "text" ? inputParts[0].text : inputParts;

  let lastError = null;

  for (let i = 0; i < modelsToTry.length; i++) {
    const model = modelsToTry[i];
    const isFallback = i > 0;
    const payload = {
      model,
      system_instruction: systemInstruction,
      input: formattedInput,
      store: true,
    };

    // Only reuse previous_interaction_id on the primary model (avoid cross-model 400 errors on failover)
    if (previousInteractionId && !isFallback) {
      payload.previous_interaction_id = previousInteractionId;
    }

    let resp = await fetch(GEMINI_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify(payload),
    });

    if (resp.status === 404) {
      resp = await fetch(GEMINI_BETA_API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify(payload),
      });
    }

    if (resp.ok) {
      if (isFallback) {
        console.log(`[Gemini Tutor] Failover succeeded on ${model}`);
      }
      const data = await resp.json();
      const reply = extractTextFromInteraction(data);
      return {
        configured: true,
        interactionId: data.id || null,
        model,
        reply: reply || "Nu am primit un răspuns text. Încearcă să reformulezi sau să retrimiți poza.",
      };
    }

    const errText = await resp.text();
    console.error(`[Gemini Tutor] HTTP ${resp.status} (model=${model}): ${errText.slice(0, 300)}`);
    lastError = `Gemini API HTTP ${resp.status} (${model}): ${errText.slice(0, 260)}`;

    if (isRetryableStatus(resp.status) || resp.status === 404) {
      await sleep(500);
      continue;
    }
    break;
  }

  throw new Error(lastError || "Gemini API unavailable");
}

function extractAudioFromInteraction(data) {
  if (!data) return null;
  if (data.output_audio?.data) {
    return {
      data: data.output_audio.data,
      mimeType: data.output_audio.mime_type || "audio/wav",
    };
  }
  const steps = Array.isArray(data.steps) ? data.steps : [];
  let lastAudio = null;
  for (const step of steps) {
    if (step?.type === "model_output" && Array.isArray(step.content)) {
      for (const item of step.content) {
        if (item?.type === "audio" && item.data) {
          lastAudio = {
            data: item.data,
            mimeType: item.mime_type || "audio/wav",
          };
        }
      }
    }
  }
  return lastAudio;
}

function cleanTextForSpeech(raw) {
  return String(raw || "")
    .replace(/[*_`#]+/g, " ")
    .replace(/\p{Extended_Pictographic}|\uFE0F|\u200D/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 900);
}

export async function synthesizeGeminiSpeech({
  text,
  voice = "Kore",
  style = "warm, cheerful, patient primary-school teacher speaking clear natural Romanian to a child",
  cacheDir = null,
}) {
  if (!isGeminiConfigured()) {
    return { configured: false };
  }

  const cleanedText = cleanTextForSpeech(text);
  if (!cleanedText) {
    throw new Error("Empty text for TTS");
  }

  const selectedVoice = ALLOWED_VOICES.has(voice) ? voice : "Kore";
  const ttsModel = getTtsModel();

  let cacheFile = null;
  if (cacheDir) {
    try {
      fs.mkdirSync(cacheDir, { recursive: true });
      const hash = crypto
        .createHash("sha256")
        .update(`${ttsModel}|${selectedVoice}|${style}|${cleanedText}`)
        .digest("hex")
        .slice(0, 24);
      cacheFile = path.join(cacheDir, `${hash}.wav`);
      if (fs.existsSync(cacheFile)) {
        return {
          configured: true,
          cached: true,
          mimeType: "audio/wav",
          buffer: fs.readFileSync(cacheFile),
        };
      }
    } catch {
      cacheFile = null;
    }
  }

  const primaryTtsModel = getTtsModel();
  const ttsModelsToTry = [primaryTtsModel, ...TTS_FALLBACK_MODELS.filter((m) => m !== primaryTtsModel)];
  const apiKey = process.env.GEMINI_API_KEY.trim();
  let audio = null;
  let lastTtsError = null;

  for (let i = 0; i < ttsModelsToTry.length; i++) {
    const ttsModelAttempt = ttsModelsToTry[i];
    const payload = {
      model: ttsModelAttempt,
      input: [
        {
          type: "user_input",
          content: [
            {
              type: "text",
              text: cleanedText,
              annotations: [
                {
                  type: "speech_metadata",
                  style,
                },
              ],
            },
          ],
        },
      ],
      response_format: {
        type: "audio",
      },
      generation_config: {
        speech_config: [{ voice: selectedVoice }],
      },
      store: false,
    };

    const resp = await fetch(GEMINI_BETA_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify(payload),
    });

    if (resp.ok) {
      const data = await resp.json();
      audio = extractAudioFromInteraction(data);
      if (audio?.data) break;
      lastTtsError = `Gemini TTS (${ttsModelAttempt}) did not return audio data`;
      continue;
    }

    const errText = await resp.text();
    console.error(`[Gemini TTS] HTTP ${resp.status} (model=${ttsModelAttempt}): ${errText.slice(0, 300)}`);
    lastTtsError = `Gemini TTS HTTP ${resp.status} (${ttsModelAttempt}): ${errText.slice(0, 260)}`;
    if (isRetryableStatus(resp.status) || resp.status === 404) {
      await sleep(400);
      continue;
    }
    break;
  }

  if (!audio?.data) {
    throw new Error(lastTtsError || "Gemini TTS did not return audio data");
  }

  const buffer = Buffer.from(audio.data, "base64");

  if (cacheFile) {
    try {
      fs.writeFileSync(cacheFile, buffer);
      // Keep cache tidy (max 200 clips)
      const files = fs.readdirSync(cacheDir).filter((f) => f.endsWith(".wav"));
      if (files.length > 200) {
        const sorted = files
          .map((f) => ({ f, m: fs.statSync(path.join(cacheDir, f)).mtimeMs }))
          .sort((a, b) => a.m - b.m);
        for (let i = 0; i < sorted.length - 160; i++) {
          fs.unlinkSync(path.join(cacheDir, sorted[i].f));
        }
      }
    } catch {
      // Ignore cache write errors
    }
  }

  return {
    configured: true,
    cached: false,
    mimeType: audio.mimeType || "audio/wav",
    buffer,
  };
}

function parseJsonFromModelText(rawText) {
  if (!rawText) throw new Error("Răspuns gol de la Gemini");
  const trimmed = rawText.trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;
  const firstBrace = candidate.indexOf("{");
  const lastBrace = candidate.lastIndexOf("}");
  if (firstBrace === -1 || lastBrace === -1) {
    throw new Error("Modelul nu a returnat un obiect JSON valid.");
  }
  return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
}

export async function scanOrRemixCompetitionProblem({
  curriculum,
  gradeId,
  source = "Concurs",
  mode = "scan_private", // "scan_private" | "scan_shared_original" | "remix"
  text = "",
  imageBase64 = null,
  imageMimeType = "image/jpeg",
}) {
  if (!isGeminiConfigured()) {
    throw new Error("GEMINI_API_KEY nu este configurată în .env — este necesară pentru scanarea pozelor și generarea variantelor.");
  }

  const grade = curriculum.grades.find((g) => g.id === Number(gradeId)) || curriculum.grades[3];
  const systemInstruction = `Ești un profesor român de matematică primară specializat pe concursuri (Gazeta Matematică Junior, LuminaMath, Cangurul, Comper) pentru ${grade.name} (${grade.age}).
Reguli curriculum obligatorii pentru ${grade.name}:
- Concentru numeric maxim: 0 – ${grade.maxNumber}
- Convenții românești: ":" pentru împărțire, "×" pentru înmulțire, "," pentru zecimale.
- Metode PERMISE: ${grade.allowedMethods.join("; ")}
- Metode INTERZISE (NU folosi niciodată!): ${grade.forbiddenMethods.join("; ")}

Răspunde STRICT cu un singur obiect JSON valid (fără alte comentarii în afara JSON-ului) cu această structură exactă:
{
  "title": "Titlu scurt și atractiv (3-6 cuvinte)",
  "prompt": "Enunțul clar al problemei în limba română",
  "choices": ["varianta1", "varianta2", "varianta3", "varianta4"],
  "answer": "varianta corectă exact identică cu una dintre choices",
  "trapWarning": "O propoziție scurtă despre capcana de atenție din enunț",
  "hints": [
    "Indiciul 1 (fără răspunsul final)",
    "Indiciul 2 (ghidaj concret)",
    "Indiciul 3 (ultimul pas înainte de calcul)"
  ],
  "explanation": "Rezolvare completă pas cu pas exact după metoda din ${grade.name} (FĂRĂ ecuații cu x!)",
  "parentTip": "Sfat practic de 1-2 propoziții pentru părinte: cum să explice pe înțelesul vârstei"
}
VERIFICĂ CU MAXIMĂ ATENȚIE calculele matematice astfel încât "answer" să fie 100% corect matematic și inclus în "choices" (4 variante distincte).`;

  let userPrompt = "";
  if (mode === "scan_shared_original") {
    userPrompt = `Analizează problema din poza/textul atașat (sursă orientativă: ${source}, ${grade.name}).
IMPORTANT PENTRU DREPTURI DE AUTOR: NU copia textul original!
Extrage DOAR ideea matematică / mecanismul de logică / tipul de capcană și creează o PROBLEMĂ 100% ORIGINALĂ în română, cu ALTE numere, ALTĂ poveste și ALTE personaje, potrivită pentru ${grade.name}, ca să poată fi partajată legal cu toți elevii de pe server.
${text ? `Text adițional: ${text}` : ""}`;
  } else if (mode === "remix") {
    userPrompt = `Creează o VARIANTĂ NOUĂ, 100% originală a următoarei probleme de concurs (${source}, ${grade.name}), păstrând aceeași idee matematică și același tip de logică, dar schimbând numerele, personajele și contextul:
${text}`;
  } else {
    userPrompt = `Extrage problema de matematică din poza/textul atașat pentru uzul privat al familiei (${source}, ${grade.name}). Transcrie fidel enunțul în limba română, rezolv-o 100% corect matematic fără metode interzise la ${grade.name}, creează 4 variante plauzibile de răspuns (dacă nu sunt deja în poză), semnalează capcana de atenție și scrie 3 indicii progresive + sfat pentru părinte.
${text ? `Text adițional: ${text}` : ""}`;
  }

  const inputParts = [{ type: "text", text: userPrompt }];
  if (imageBase64) {
    const cleaned = imageBase64.includes(",") ? imageBase64.split(",")[1] : imageBase64;
    inputParts.push({
      type: "image",
      data: cleaned,
      mime_type: imageMimeType || "image/jpeg",
    });
  }

  const primaryModel = getTutorModel();
  const modelsToTry = [primaryModel, ...TUTOR_FALLBACK_MODELS.filter((m) => m !== primaryModel)];
  const apiKey = process.env.GEMINI_API_KEY.trim();
  const formattedInput = inputParts.length === 1 ? inputParts[0].text : inputParts;

  let lastError = null;
  for (let i = 0; i < modelsToTry.length; i++) {
    const model = modelsToTry[i];
    const payload = {
      model,
      system_instruction: systemInstruction,
      input: formattedInput,
      store: false,
    };

    let resp = await fetch(GEMINI_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify(payload),
    });

    if (resp.status === 404) {
      resp = await fetch(GEMINI_BETA_API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify(payload),
      });
    }

    if (resp.ok) {
      const data = await resp.json();
      const raw = extractTextFromInteraction(data);
      const parsed = parseJsonFromModelText(raw);
      const answerStr = String(parsed.answer ?? "").trim();
      let choices = Array.isArray(parsed.choices)
        ? parsed.choices.map((c) => String(c).trim()).filter(Boolean)
        : [];
      if (answerStr && !choices.includes(answerStr)) {
        choices.unshift(answerStr);
      }
      choices = Array.from(new Set(choices)).slice(0, 4);

      return {
        title: String(parsed.title || "Problemă de concurs").slice(0, 80),
        prompt: String(parsed.prompt || "").trim(),
        choices,
        answer: answerStr,
        trapWarning: String(parsed.trapWarning || "Citește enunțul de două ori și subliniază cuvintele-cheie!").trim(),
        hints: Array.isArray(parsed.hints) && parsed.hints.length >= 2
          ? parsed.hints.map((h) => String(h).trim()).slice(0, 3)
          : ["Desenează problema pe caietul cu pătrățele!", "Verifică dacă ai folosit toate datele din enunț."],
        explanation: String(parsed.explanation || "").trim(),
        parentTip: String(parsed.parentTip || "Încurajați copilul să explice cu cuvintele lui ce cere întrebarea.").trim(),
        model,
      };
    }

    const errText = await resp.text();
    console.error(`[Gemini Scan] HTTP ${resp.status} (model=${model}): ${errText.slice(0, 300)}`);
    lastError = `Gemini API HTTP ${resp.status} (${model}): ${errText.slice(0, 220)}`;
    if (isRetryableStatus(resp.status) || resp.status === 404) {
      await sleep(500);
      continue;
    }
    break;
  }

  throw new Error(lastError || "Nu am putut procesa problema cu Gemini.");
}

export async function ingestAdminMaterialWithGemini({
  curriculum,
  gradeMode = "auto", // "auto" or 0..4
  source = "Concurs",
  visibility = "shared", // "shared" (copyright-safe originals) | "private" (exact family extraction)
  problemCount = 4,
  fileName = "material",
  mimeType = "text/plain",
  fileBase64 = null,
  textContent = "",
}) {
  if (!isGeminiConfigured()) {
    throw new Error("GEMINI_API_KEY nu este configurată în .env — necesară pentru citirea materialelor și generarea problemelor.");
  }

  const count = Math.max(1, Math.min(8, Number(problemCount) || 4));
  const isAutoGrade = gradeMode === "auto" || gradeMode === "" || gradeMode === null || gradeMode === undefined;
  const fixedGrade = isAutoGrade ? null : Math.max(0, Math.min(4, Number(gradeMode)));

  const gradesSummary = curriculum.grades
    .map(
      (g) =>
        `• Clasa ${g.id} (${g.name}, ${g.age}, max ${g.maxNumber}): PERMIS: ${g.allowedMethods.slice(0, 4).join("; ")} | INTERZIS: ${g.forbiddenMethods.slice(0, 3).join("; ")}`
    )
    .join("\n");

  const gradeConstraint = isAutoGrade
    ? `Detectează automat clasa potrivită din România (0, 1, 2, 3 sau 4) pe baza dificultății și numerelor din material!`
    : `Clasa este FIXĂ: Clasa ${fixedGrade} (${curriculum.grades.find((g) => g.id === fixedGrade)?.name}). Respectă STRICT regulile acestei clase!`;

  const copyrightRule =
    visibility === "shared"
      ? `IMPORTANT PENTRU PARTAJARE CU TOȚI UTILIZATORII: Extrage conceptele, structura și capcanele din material, dar generează ${count} probleme 100% ORIGINALE în română (cu ALTE numere, ALTE personaje și ALTĂ poveste) ca să poată fi partajate legal cu toți elevii.`
      : `Extrage și structurează ${count} probleme reprezentative din material pentru uzul privat al familiei, verificând 100% corectitudinea matematică.`;

  const systemInstruction = `Ești un coordonator pedagogic român pentru învățământul primar (clasele 0–IV) și concursuri școlare (Gazeta Matematică Junior, LuminaMath, Cangurul, Comper).
Programa oficială România pe clase:
${gradesSummary}

Convenții românești obligatorii: ":" pentru împărțire, "×" pentru înmulțire, "," pentru zecimale. FĂRĂ ecuații cu x în clasele 0–IV!
${gradeConstraint}
${copyrightRule}

Răspunde STRICT cu un singur obiect JSON valid (fără comentarii în afara JSON-ului):
{
  "detectedGrade": 3,
  "title": "Titlu clar și scurt pentru acest material",
  "summary": "Rezumat clar în 2-3 propoziții al conținutului citit din material",
  "keyConcepts": ["concept 1", "concept 2", "concept 3"],
  "problems": [
    {
      "title": "Titlu scurt (3-6 cuvinte)",
      "grade": 3,
      "prompt": "Enunț clar în limba română",
      "choices": ["varianta1", "varianta2", "varianta3", "varianta4"],
      "answer": "varianta corectă exact identică cu una dintre choices",
      "trapWarning": "Capcana de atenție din enunț",
      "hints": ["Indiciu 1", "Indiciu 2", "Indiciu 3"],
      "explanation": "Rezolvare completă pas cu pas conform programei clasei (FĂRĂ x!)",
      "parentTip": "Sfat scurt pentru părinte"
    }
  ]
}
VERIFICĂ ATENT toate calculele matematice din fiecare problemă astfel încât "answer" să fie 100% corect și prezent în "choices" (4 variante distincte).`;

  const inputParts = [
    {
      type: "text",
      text: `Citește și procesează acest material educațional (fișier: "${fileName}", sursă: "${source}"). ${
        textContent ? `\nText / conținut atașat:\n${textContent.slice(0, 18000)}` : ""
      }`,
    },
  ];

  if (fileBase64) {
    const cleaned = fileBase64.includes(",") ? fileBase64.split(",")[1] : fileBase64;
    if (mimeType && mimeType.startsWith("image/")) {
      inputParts.push({
        type: "image",
        data: cleaned,
        mime_type: mimeType,
      });
    } else if (
      mimeType === "application/pdf" ||
      mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
      mimeType === "application/vnd.openxmlformats-officedocument.presentationml.presentation" ||
      mimeType === "application/vnd.oasis.opendocument.text"
    ) {
      inputParts.push({
        type: "document",
        data: cleaned,
        mime_type: mimeType,
      });
    }
  }

  const primaryModel = getTutorModel();
  const modelsToTry = [primaryModel, ...TUTOR_FALLBACK_MODELS.filter((m) => m !== primaryModel)];
  const apiKey = process.env.GEMINI_API_KEY.trim();
  const formattedInput = inputParts.length === 1 ? inputParts[0].text : inputParts;

  let lastError = null;
  for (let i = 0; i < modelsToTry.length; i++) {
    const model = modelsToTry[i];
    const payload = {
      model,
      system_instruction: systemInstruction,
      input: formattedInput,
      store: false,
    };

    let resp = await fetch(GEMINI_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify(payload),
    });

    if (resp.status === 404) {
      resp = await fetch(GEMINI_BETA_API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify(payload),
      });
    }

    if (resp.ok) {
      const data = await resp.json();
      const raw = extractTextFromInteraction(data);
      const parsed = parseJsonFromModelText(raw);
      const detectedGrade =
        fixedGrade !== null
          ? fixedGrade
          : Math.max(0, Math.min(4, Number.isFinite(Number(parsed.detectedGrade)) ? Number(parsed.detectedGrade) : 3));

      const rawProblems = Array.isArray(parsed.problems) ? parsed.problems : [];
      const problems = rawProblems
        .map((pr, idx) => {
          const ans = String(pr.answer ?? "").trim();
          let choices = Array.isArray(pr.choices) ? pr.choices.map((c) => String(c).trim()).filter(Boolean) : [];
          if (ans && !choices.includes(ans)) choices.unshift(ans);
          choices = Array.from(new Set(choices)).slice(0, 4);
          const pGrade =
            fixedGrade !== null
              ? fixedGrade
              : Math.max(0, Math.min(4, Number.isFinite(Number(pr.grade)) ? Number(pr.grade) : detectedGrade));

          return {
            title: String(pr.title || `Problemă ${idx + 1}`).slice(0, 80),
            grade: pGrade,
            prompt: String(pr.prompt || "").trim(),
            choices,
            answer: ans,
            trapWarning: String(pr.trapWarning || "Citește cu atenție fiecare cuvânt din enunț!").trim(),
            hints:
              Array.isArray(pr.hints) && pr.hints.length >= 2
                ? pr.hints.map((h) => String(h).trim()).slice(0, 3)
                : ["Desenează problema pe caiet!", "Verifică dacă ai folosit toate datele."],
            explanation: String(pr.explanation || "").trim(),
            parentTip: String(pr.parentTip || "Încurajați copilul să explice pașii cu cuvintele lui.").trim(),
          };
        })
        .filter((pr) => pr.prompt && pr.answer);

      return {
        detectedGrade,
        title: String(parsed.title || fileName).slice(0, 100),
        summary: String(parsed.summary || "Material procesat cu succes.").slice(0, 600),
        keyConcepts: Array.isArray(parsed.keyConcepts)
          ? parsed.keyConcepts.map((k) => String(k).trim()).filter(Boolean).slice(0, 8)
          : [],
        problems,
        model,
      };
    }

    const errText = await resp.text();
    console.error(`[Gemini Material] HTTP ${resp.status} (model=${model}): ${errText.slice(0, 300)}`);
    lastError = `Gemini API HTTP ${resp.status} (${model}): ${errText.slice(0, 220)}`;
    if (isRetryableStatus(resp.status) || resp.status === 404) {
      await sleep(600);
      continue;
    }
    break;
  }

  throw new Error(lastError || "Nu am putut citi materialul cu Gemini.");
}
