// Competition Problem Bank (Gazeta Matematică Junior, LuminaMath, Cangurul, Comper)
// Supports both private family scans and copyright-safe original shared variations for all users
import fs from "node:fs";
import path from "node:path";

const STARTER_PROBLEMS = [
  {
    id: "comp-starter-g1-1",
    ownerId: "system",
    ownerName: "MateJoacă",
    visibility: "shared",
    grade: 1,
    source: "Stil LuminaMath",
    title: "Coada la înghețată",
    prompt: "La coadă la înghețată stau 9 copii. Ana este a 4-a din față. Câți copii stau ÎN SPATELE Anei?",
    choices: ["5", "4", "6", "3"],
    answer: "5",
    trapWarning: "Atenție! Ana se numără printre cei 4 din față — nu o scădea de două ori!",
    hints: [
      "Desenează 9 cerculețe pe caietul cu pătrățele și colorează-l pe al 4-lea (Ana).",
      "Numără câte cerculețe au rămas după al 4-lea!",
      "9 - 4 = ?",
    ],
    explanation: "Până la Ana (inclusiv ea) sunt 4 copii. În spatele ei rămân 9 - 4 = 5 copii.",
    parentTip: "Folosiți 9 piese LEGO sau creioane în șir — copilul de Clasa I vede imediat diferența între «al 4-lea» și «4 în față».",
    createdAt: "2026-12-30T12:00:00.000Z",
  },
  {
    id: "comp-starter-g1-2",
    ownerId: "system",
    ownerName: "MateJoacă",
    visibility: "shared",
    grade: 1,
    source: "Stil GMJ",
    title: "Mâinile prietenilor",
    prompt: "3 prieteni intră într-o cameră. Fiecare ridică AMBELE mâini ca să salute. Câte mâini sunt ridicate în total?",
    choices: ["6", "3", "5", "8"],
    answer: "6",
    trapWarning: "Cuvântul-cheie este «AMBELE mâini» (adică 2 mâini pentru fiecare copil!).",
    hints: [
      "Câte mâini ridică un singur copil? (2 mâini!)",
      "Adună din 2 în 2 pentru toți cei 3 prieteni: 2 + 2 + 2.",
      "2 + 2 = 4, iar 4 + 2 = ?",
    ],
    explanation: "Fiecare copil are 2 mâini: 2 + 2 + 2 = 6 mâini ridicate.",
    parentTip: "În Clasa I nu folosim încă înmulțirea (3 × 2), ci adunarea repetată 2 + 2 + 2 sau număratul din 2 în 2.",
    createdAt: "2026-12-30T12:00:00.000Z",
  },
  {
    id: "comp-starter-g2-1",
    ownerId: "system",
    ownerName: "MateJoacă",
    visibility: "shared",
    grade: 2,
    source: "Stil Cangurul",
    title: "Tăieturile sforii",
    prompt: "Matei vrea să taie o panglică în 5 bucăți egale. Câte TĂIETURI trebuie să facă cu foarfeca?",
    choices: ["4", "5", "6", "3"],
    answer: "4",
    trapWarning: "Capcană clasică de concurs! Numărul de tăieturi este mereu cu 1 MAI MIC decât numărul de bucăți!",
    hints: [
      "Încearcă mai întâi pe ceva mic: ca să faci 2 bucăți, câte tăieturi faci? (Doar 1!)",
      "Desenează o linie pe caiet și taie-o până obții 5 bucăți — numără liniuțele făcute.",
      "Pentru 5 bucăți ai nevoie de 5 - 1 = ? tăieturi.",
    ],
    explanation: "Cu fiecare tăietură apare o bucată în plus. Pentru 5 bucăți facem 5 - 1 = 4 tăieturi.",
    parentTip: "Tăiați real o fâșie de hârtie în 5 bucăți și numărați tăieturile — copilul nu va mai uita niciodată această capcană!",
    createdAt: "2026-12-30T12:00:00.000Z",
  },
  {
    id: "comp-starter-g3-1",
    ownerId: "system",
    ownerName: "MateJoacă",
    visibility: "shared",
    grade: 3,
    source: "Stil GMJ",
    title: "Bilele din două cutii",
    prompt: "În două cutii sunt împreună 36 de bile. Dacă mutăm 4 bile din prima cutie în a doua, în ambele cutii vor fi ACELAȘI număr de bile. Câte bile erau LA ÎNCEPUT în prima cutie?",
    choices: ["22", "18", "20", "26"],
    answer: "22",
    trapWarning: "Atenție! Mutarea a 4 bile schimbă diferența cu 8, nu cu 4 — mergi invers de la starea finală!",
    hints: [
      "Folosește metoda mersului invers! La final sunt tot 36 de bile, împărțite EGAL în 2 cutii. Câte sunt în fiecare cutie la final?",
      "36 : 2 = 18 bile în fiecare cutie la final.",
      "Acum dă înapoi cele 4 bile în prima cutie: 18 + 4 = ?",
    ],
    explanation: "La final fiecare cutie are 36 : 2 = 18 bile. Dăm înapoi cele 4 bile mutate: prima cutie avea 18 + 4 = 22 bile (iar a doua 18 - 4 = 14; verificare: 22 + 14 = 36).",
    parentTip: "NU folosiți ecuații cu x! Metoda mersului invers (împărțim totalul la 2, apoi dăm bilele înapoi) este exact rezolvarea de nota 10 la Clasa a III-a.",
    createdAt: "2026-12-30T12:00:00.000Z",
  },
  {
    id: "comp-starter-g3-2",
    ownerId: "system",
    ownerName: "MateJoacă",
    visibility: "shared",
    grade: 3,
    source: "Stil LuminaMath",
    title: "Restul cel mai mare",
    prompt: "Într-o împărțire cu rest, împărțitorul este 7, iar câtul este 6. Care este CEL MAI MARE deîmpărțit posibil?",
    choices: ["48", "42", "49", "47"],
    answer: "48",
    trapWarning: "Regula de aur a împărțirii cu rest: RESTUL este strict mai mic decât împărțitorul (deci cel mai mare rest la 7 este 6, NU 7!).",
    hints: [
      "Amintește-ți formula probei: Deîmpărțit = Împărțitor × Cât + Rest.",
      "Dacă împărțitorul este 7, care este cel mai mare rest posibil? (Strict mai mic decât 7 → 6!)",
      "Calculează: 7 × 6 + 6 = ?",
    ],
    explanation: "Cel mai mare rest posibil este 7 - 1 = 6. Deîmpărțitul = 7 × 6 + 6 = 42 + 6 = 48.",
    parentTip: "Întrebarea aceasta apare aproape anual la LuminaMath și GMJ! Exersați regula: cel mai mare rest = împărțitorul minus 1.",
    createdAt: "2026-12-30T12:00:00.000Z",
  },
  {
    id: "comp-starter-g4-1",
    ownerId: "system",
    ownerName: "MateJoacă",
    visibility: "shared",
    grade: 4,
    source: "Stil LuminaMath",
    title: "Perimetrul pătratelor lipite",
    prompt: "Lipim două pătrate identice, fiecare cu latura de 5 cm, unul lângă altul ca să formăm un dreptunghi. Care este PERIMETRUL dreptunghiului obținut (în cm)?",
    choices: ["30", "40", "25", "35"],
    answer: "30",
    trapWarning: "Capcană! Nu aduna pur și simplu perimetrele (20 + 20 = 40), pentru că două laturi intră în INTERIOR și nu mai fac parte din margine!",
    hints: [
      "Desenează cele două pătrate lipite pe caietul cu pătrățele!",
      "Cât are lungimea noului dreptunghi? (5 + 5 = 10 cm) Și cât are lățimea? (5 cm)",
      "Perimetrul = 10 + 5 + 10 + 5 (sau numără cele 6 segmente de câte 5 cm de pe margine!).",
    ],
    explanation: "Dreptunghiul format are L = 10 cm și l = 5 cm. Perimetrul = 2 × (10 + 5) = 30 cm.",
    parentTip: "Cereți copilului să traseze cu creion roșu doar conturul exterior al figurii lipite — vede instant cele 6 segmente de 5 cm.",
    createdAt: "2026-12-30T12:00:00.000Z",
  },
];

export function ensureCompetitionsStore(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const file = path.join(dataDir, "concursuri.json");
  if (!fs.existsSync(file)) {
    fs.writeFileSync(file, JSON.stringify({ items: STARTER_PROBLEMS }, null, 2), "utf8");
  }
  return file;
}

export function readCompetitions(dataDir) {
  const file = ensureCompetitionsStore(dataDir);
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    return Array.isArray(data.items) ? data.items : [];
  } catch {
    return [...STARTER_PROBLEMS];
  }
}

export function writeCompetitions(dataDir, items) {
  const file = ensureCompetitionsStore(dataDir);
  fs.writeFileSync(file, JSON.stringify({ items }, null, 2), "utf8");
}

export function getVisibleCompetitions(dataDir, userId, gradeFilter = null) {
  const all = readCompetitions(dataDir);
  return all.filter((item) => {
    const allowed = item.visibility === "shared" || item.ownerId === userId;
    if (!allowed) return false;
    if (gradeFilter !== null && gradeFilter !== "" && !Number.isNaN(Number(gradeFilter))) {
      return Number(item.grade) === Number(gradeFilter);
    }
    return true;
  });
}
