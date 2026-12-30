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
