// Deterministic Romanian Math Exercise Engine (Grades 0-4)
// Follows official OMEN 3418/2013 (CP-II) and OMEN 5003/2014 (III-IV)

const THEMES = {
  general: { item: "mere", emoji: "🍎", kids: ["Ana", "Matei", "Sofia", "Luca", "Ioana", "Radu"] },
  lego: { item: "piese LEGO", emoji: "🧱", kids: ["Matei", "Luca", "Ana", "Vlad", "Elena", "Tudor"] },
  fotbal: { item: "mingi", emoji: "⚽", kids: ["Radu", "Luca", "Andrei", "Maria", "David", "Alex"] },
  animale: { item: "cățeluși", emoji: "🐶", kids: ["Sofia", "Ioana", "Maya", "Mara", "Matei", "Daria"] },
  minecraft: { item: "cuburi de diamant", emoji: "💎", kids: ["Alex", "David", "Luca", "Vlad", "Sofia", "Tudor"] },
  spatiu: { item: "steluțe", emoji: "⭐", kids: ["Elena", "Matei", "Sofia", "Andrei", "Ioana", "Radu"] },
};

function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function getTheme(themeKey) {
  return THEMES[themeKey] || THEMES.general;
}

function toRoman(num) {
  const map = [
    [1000, "M"], [900, "CM"], [500, "D"], [400, "CD"],
    [100, "C"], [90, "XC"], [50, "L"], [40, "XL"],
    [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"],
  ];
  let n = num;
  let out = "";
  for (const [val, sym] of map) {
    while (n >= val) {
      out += sym;
      n -= val;
    }
  }
  return out;
}

function makeChoices(correct, offsets, minVal = 0) {
  const set = new Set([String(correct)]);
  for (const off of offsets) {
    const candidate = Number(correct) + off;
    if (Number.isFinite(candidate) && candidate >= minVal) {
      set.add(String(candidate));
    }
    if (set.size >= 4) break;
  }
  let bump = 1;
  while (set.size < 4) {
    set.add(String(Number(correct) + bump));
    bump += 1;
  }
  return Array.from(set).sort(() => Math.random() - 0.5);
}

export function generateExercise(gradeId, topicId, themeKey = "general") {
  const theme = getTheme(themeKey);
  const g = Number(gradeId);

  if (g === 0) return generateGrade0(topicId, theme);
  if (g === 1) return generateGrade1(topicId, theme);
  if (g === 2) return generateGrade2(topicId, theme);
  if (g === 3) return generateGrade3(topicId, theme);
  return generateGrade4(topicId, theme);
}

// ---------------- CLASA PREGĂTITOARE (0) ----------------
function generateGrade0(topicId, theme) {
  if (topicId === "g0-numere") {
    const mode = randInt(0, 1);
    if (mode === 0) {
      const step = pick([2, 5]);
      const start = step === 2 ? randInt(1, 8) * 2 : pick([5, 10, 15]);
      const seq = [start, start + step, start + step * 2, start + step * 3];
      const answer = start + step * 4;
      return {
        grade: 0,
        topicId,
        type: "number",
        prompt: `Continuă șirul numărând din ${step} în ${step}: ${seq.join(", ")}, ___`,
        speechText: `Continuă șirul numărând din ${step} în ${step}: ${seq.join(", ")}. Ce număr urmează?`,
        answer: String(answer),
        choices: makeChoices(answer, [-step, 1, step, -1], 0),
        visual: { type: "sequence", items: [...seq, "?"], step },
        hints: [
          `De la un număr la altul adăugăm mereu câte ${step}.`,
          `Pornește de la ${seq[3]} și mai numără ${step} pași înainte!`,
        ],
        explanation: `Adăugăm ${step} la ${seq[3]}: ${seq[3]} + ${step} = ${answer}.`,
        parentTip: `Lăsați copilul să numere din ${step} în ${step} pe degete sau sărind peste pătrățele pe o foaie.`,
      };
    }
    const a = randInt(3, 25);
    let b = randInt(3, 25);
    while (b === a) b = randInt(3, 25);
    const bigger = Math.max(a, b);
    return {
      grade: 0,
      topicId,
      type: "choice",
      prompt: `Care număr este MAI MARE dintre ${a} și ${b}?`,
      speechText: `Care număr este mai mare dintre ${a} și ${b}?`,
      answer: String(bigger),
      choices: [String(a), String(b)],
      visual: { type: "compare_dots", a, b, emoji: theme.emoji },
      hints: [
        `Numărul care vine mai târziu când numărăm (1, 2, 3...) este mai mare.`,
        `Privește cele două grupe de ${theme.item} — unde sunt mai multe?`,
      ],
      explanation: `${bigger} este mai mare decât ${Math.min(a, b)}.`,
      parentTip: `Asociați numerele cu mulțimi concrete (boabe, cuburi) și întrebați „unde sunt mai multe?”.`,
    };
  }

  if (topicId === "g0-geometrie") {
    const items = [
      { q: "Ce formă are o roată de bicicletă?", a: "Cerc", choices: ["Cerc", "Pătrat", "Triunghi", "Dreptunghi"], hint: "Este rotundă și nu are colțuri." },
      { q: "Ce formă are un zar de joc?", a: "Cub", choices: ["Cub", "Sferă", "Triunghi", "Cerc"], hint: "Are 6 fețe egale ca niște pătrate." },
      { q: "Ce formă are o minge de fotbal?", a: "Sferă", choices: ["Sferă", "Cub", "Pătrat", "Dreptunghi"], hint: "Se rostogolește în orice direcție." },
      { q: "Câte colțuri are un triunghi?", a: "3", choices: ["3", "4", "0", "5"], hint: "Numele lui începe cu «tri» — ca la tricicletă!" },
    ];
    const picked = pick(items);
    return {
      grade: 0,
      topicId,
      type: "choice",
      prompt: picked.q,
      speechText: picked.q,
      answer: picked.a,
      choices: picked.choices.sort(() => Math.random() - 0.5),
      visual: { type: "badge", text: "Geometrie în jurul nostru 🔺🟦⚪" },
      hints: [picked.hint, "Privește obiecte din cameră care au aceeași formă!"],
      explanation: `Răspunsul corect este: ${picked.a}.`,
      parentTip: `Căutați împreună prin cameră 2-3 obiecte cu această formă (ușa = dreptunghi, ceasul = cerc).`,
    };
  }

  if (topicId === "g0-masurari") {
    const items = [
      { q: "Câte zile are o săptămână?", a: "7", choices: ["7", "5", "10", "12"], hint: "Numără: Luni, Marți, Miercuri, Joi, Vineri, Sâmbătă, Duminică." },
      { q: "Ai o bancnotă de 5 lei și una de 1 leu. Câți lei ai în total?", a: "6", choices: ["6", "5", "4", "10"], hint: "Pune 5 și încă 1 împreună!" },
      { q: "Câte anotimpuri are un an?", a: "4", choices: ["4", "3", "7", "12"], hint: "Primăvara, vara, toamna, iarna." },
    ];
    const picked = pick(items);
    return {
      grade: 0,
      topicId,
      type: "choice",
      prompt: picked.q,
      speechText: picked.q,
      answer: picked.a,
      choices: picked.choices.sort(() => Math.random() - 0.5),
      visual: { type: "badge", text: "Măsurări & Timp ⏰💰" },
      hints: [picked.hint, "Numără încet pe degete!"],
      explanation: `Răspunsul corect este ${picked.a}.`,
      parentTip: `Folosiți bani reali (1, 5, 10 lei) și un calendar de perete pentru joaca de zi cu zi.`,
    };
  }

  // Default: g0-operatii (0-31 +/- 1..5)
  const isAdd = Math.random() > 0.45;
  const delta = randInt(1, 5);
  const a = isAdd ? randInt(3, 18) : randInt(6, 20);
  const answer = isAdd ? a + delta : a - delta;
  const kid = pick(theme.kids);
  const prompt = isAdd
    ? `${kid} are ${a} ${theme.item} și mai primește ${delta}. Câte ${theme.item} are acum? (${a} + ${delta})`
    : `${kid} are ${a} ${theme.item} și oferă ${delta}. Câte ${theme.item} îi mai rămân? (${a} - ${delta})`;

  return {
    grade: 0,
    topicId: "g0-operatii",
    type: "number",
    prompt,
    speechText: prompt,
    answer: String(answer),
    choices: makeChoices(answer, [-2, -1, 1, 2], 0),
    visual: { type: "counting", a, b: delta, op: isAdd ? "+" : "-", emoji: theme.emoji },
    hints: [
      isAdd ? `Când mai primește, ADUNĂM (+). Pornește de la ${a} și numără ${delta} înainte.` : `Când oferă, SCĂDEM (-). Pornește de la ${a} și numără ${delta} înapoi.`,
      `Numără simbolurile ${theme.emoji} de mai jos!`,
    ],
    explanation: isAdd ? `${a} + ${delta} = ${answer}.` : `${a} - ${delta} = ${answer}.`,
    parentTip: `Încurajați copilul să „țină numărul mare (${a}) în minte” și să numere pe degete doar ${delta} pași.`,
  };
}

// ---------------- CLASA I ----------------
function generateGrade1(topicId, theme) {
  if (topicId === "g1-numere") {
    const mode = randInt(0, 2);
    if (mode === 0) {
      const z = randInt(1, 9);
      const u = randInt(1, 9);
      const num = z * 10 + u;
      return {
        grade: 1,
        topicId,
        type: "number",
        prompt: `Care număr este format din ${z} zeci și ${u} unități?`,
        speechText: `Care număr este format din ${z} zeci și ${u} unități?`,
        answer: String(num),
        choices: makeChoices(num, [10, -10, 1, u * 10 + z - num], 0),
        visual: { type: "tens_units", tens: z, units: u },
        hints: [
          `Cifra zecilor (${z}) stă în STÂNGA, iar cifra unităților (${u}) stă în DREAPTA.`,
          `${z} zeci înseamnă ${z * 10}, plus ${u} unități...`,
        ],
        explanation: `${z} zeci = ${z * 10}, iar ${z * 10} + ${u} = ${num}.`,
        parentTip: `Folosiți grămăjoare de câte 10 bețișoare/creioane (Zeci) și bețișoare libere (Unități).`,
      };
    }
    if (mode === 1) {
      const num = randInt(11, 98);
      const isEven = num % 2 === 0;
      return {
        grade: 1,
        topicId,
        type: "choice",
        prompt: `Numărul ${num} este PAR (cu soț) sau IMPAR (fără soț)?`,
        speechText: `Numărul ${num} este par sau impar?`,
        answer: isEven ? "Par" : "Impar",
        choices: ["Par", "Impar"],
        visual: { type: "tens_units", tens: Math.floor(num / 10), units: num % 10 },
        hints: [
          `Ne uităm DOAR la ultima cifră (cifra unităților): ${num % 10}.`,
          `Numerele pare se termină în 0, 2, 4, 6 sau 8.`,
        ],
        explanation: `Ultima cifră a lui ${num} este ${num % 10}, deci numărul este ${isEven ? "PAR" : "IMPAR"}.`,
        parentTip: `Spuneți-i copilului regula simplă: „Ne uităm doar la ultima cifră — poate face perechi de câte 2 fără să rămână vreunul singur?”.`,
      };
    }
    // Rotunjire la zeci
    let num = randInt(12, 88);
    while (num % 10 === 0 || num % 10 === 5) num = randInt(12, 88);
    const low = Math.floor(num / 10) * 10;
    const high = low + 10;
    const answer = num % 10 < 5 ? low : high;
    return {
      grade: 1,
      topicId,
      type: "choice",
      prompt: `Rotunjește numărul ${num} la cea mai apropiată ZECE:`,
      speechText: `Rotunjește numărul ${num} la cea mai apropiată zece.`,
      answer: String(answer),
      choices: [String(low), String(high)],
      visual: { type: "number_line", min: low, max: high, target: num },
      hints: [
        `Numărul ${num} stă între ${low} și ${high}. De care este mai aproape?`,
        `Dacă cifra unităților este 1, 2, 3, 4 coborâm la ${low}; dacă este 5, 6, 7, 8, 9 urcăm la ${high}.`,
      ],
      explanation: `${num} este mai aproape de ${answer} decât de ${answer === low ? high : low}.`,
      parentTip: `Desenați o axă de la ${low} la ${high} și întrebați spre care capăt face mai puțini pași.`,
    };
  }

  if (topicId === "g1-fara-trecere") {
    const isAdd = Math.random() > 0.45;
    let a, b;
    if (isAdd) {
      const z1 = randInt(1, 6), z2 = randInt(1, 9 - z1);
      const u1 = randInt(1, 6), u2 = randInt(1, 9 - u1);
      a = z1 * 10 + u1;
      b = z2 * 10 + u2;
    } else {
      const z1 = randInt(3, 9), z2 = randInt(1, z1 - 1);
      const u1 = randInt(3, 9), u2 = randInt(1, u1);
      a = z1 * 10 + u1;
      b = z2 * 10 + u2;
    }
    const answer = isAdd ? a + b : a - b;
    const op = isAdd ? "+" : "-";
    return {
      grade: 1,
      topicId,
      type: "number",
      prompt: `Calculează (fără trecere peste ordin):  ${a} ${op} ${b} = ?`,
      speechText: `Cât face ${a} ${isAdd ? "plus" : "minus"} ${b}?`,
      answer: String(answer),
      choices: makeChoices(answer, [-10, 10, -1, 1], 0),
      visual: { type: "tens_units_op", a, b, op },
      hints: [
        `Calculăm separat ZECILE și separat UNITĂȚILE!`,
        isAdd
          ? `Zeci: ${Math.floor(a / 10)} + ${Math.floor(b / 10)} = ${Math.floor(answer / 10)}. Unități: ${a % 10} + ${b % 10} = ${answer % 10}.`
          : `Zeci: ${Math.floor(a / 10)} - ${Math.floor(b / 10)} = ${Math.floor(answer / 10)}. Unități: ${a % 10} - ${b % 10} = ${answer % 10}.`,
      ],
      explanation: `Zecile: ${Math.floor(a / 10) * 10} ${op} ${Math.floor(b / 10) * 10} = ${Math.floor(answer / 10) * 10}. Unitățile: ${a % 10} ${op} ${b % 10} = ${answer % 10}. Rezultat: ${answer}.`,
      parentTip: `Subliniați cu o culoare cifrele zecilor și cu alta cifrele unităților — aici nu se trece peste ordin!`,
    };
  }

  if (topicId === "g1-cu-trecere-20") {
    const isAdd = Math.random() > 0.45;
    const roll = Math.random();

    if (isAdd) {
      // Tip A (~30%): 0-20 clasic (6..9 + b)
      if (roll < 0.30) {
        const a = randInt(6, 9);
        const toTen = 10 - a;
        const b = randInt(toTen + 1, 9);
        const rest = b - toTen;
        const answer = a + b;
        return {
          grade: 1,
          topicId,
          type: "number",
          prompt: `Calculează cu trecere peste ordin:  ${a} + ${b} = ?`,
          speechText: `Cât face ${a} plus ${b}? Încearcă să completezi întâi până la 10!`,
          answer: String(answer),
          choices: makeChoices(answer, [-2, -1, 1, 2], 10),
          visual: { type: "ten_frame_add", a, b, toTen, rest, emoji: theme.emoji },
          hints: [
            `Cât îi mai trebuie lui ${a} ca să ajungă la 10? (${toTen}!)`,
            `Descompunem pe ${b} în ${toTen} + ${rest}. Atunci ${a} + ${toTen} = 10, iar 10 + ${rest} = ?`,
          ],
          explanation: `${a} + ${b} = ${a} + ${toTen} + ${rest} = 10 + ${rest} = ${answer}.`,
          parentTip: `Exersați „prietenii lui 10” (8+2, 7+3, 9+1, 6+4) ca să nu numere 1 câte 1.`,
        };
      }

      // Tip B (~45%): 2 cifre + 1 cifră cu trecere peste 20 sau 30 (sumă 21..38)
      if (roll < 0.75) {
        const tens = pick([1, 2]);
        const u = randInt(3, 9);
        const a = tens * 10 + u;
        const nextTen = (tens + 1) * 10; // 20 sau 30
        const toNext = nextTen - a;
        const b = randInt(toNext + 1, 9);
        const rest = b - toNext;
        const answer = a + b;
        return {
          grade: 1,
          topicId,
          type: "number",
          prompt: `Calculează cu trecere peste ordin (0–40):  ${a} + ${b} = ?`,
          speechText: `Cât face ${a} plus ${b}? Completează întâi până la ${nextTen}!`,
          answer: String(answer),
          choices: makeChoices(answer, [-10, -2, -1, 1, 2], 11),
          visual: {
            type: "steps_card",
            steps: [
              `Pas 1 (completăm până la ${nextTen}): ${a} + ${toNext} = ${nextTen}`,
              `Pas 2 (adăugăm ce a rămas din ${b}): ${nextTen} + ${rest} = ?`,
            ],
          },
          hints: [
            `Cât îi mai trebuie lui ${a} ca să ajungă la zecea rotundă ${nextTen}? (${toNext}!)`,
            `Descompunem pe ${b} în ${toNext} + ${rest}. Facem ${a} + ${toNext} = ${nextTen}, apoi ${nextTen} + ${rest} = ?`,
          ],
          explanation: `${a} + ${b} = ${a} + ${toNext} + ${rest} = ${nextTen} + ${rest} = ${answer}.`,
          parentTip: `Același truc ca la 10, doar că acum „țintim” zecea următoare (${nextTen})! Întrebați: „Cât mai trebuie din ${a} până la ${nextTen}?”.`,
        };
      }

      // Tip C (~25%): 2 cifre + 2 cifre cu trecere peste ordin, sumă <= 40 (ex. 17 + 15 = 32)
      const u1 = randInt(5, 9);
      const u2 = randInt(11 - u1, 9);
      const a = 10 + u1;
      const b = 10 + u2;
      const aPlus10 = a + 10;
      const to30 = 30 - aPlus10;
      const rest = u2 - to30;
      const answer = a + b;
      return {
        grade: 1,
        topicId,
        type: "number",
        prompt: `Calculează cu trecere peste ordin (0–40):  ${a} + ${b} = ?`,
        speechText: `Cât face ${a} plus ${b}? Adună întâi zecea, apoi unitățile!`,
        answer: String(answer),
        choices: makeChoices(answer, [-10, -2, -1, 1, 2], 20),
        visual: {
          type: "steps_card",
          steps: [
            `Pas 1 (adunăm zecea din ${b}): ${a} + 10 = ${aPlus10}`,
            `Pas 2 (completăm până la 30): ${aPlus10} + ${to30} = 30`,
            `Pas 3 (adăugăm restul): 30 + ${rest} = ?`,
          ],
        },
        hints: [
          `Adună întâi zecea din ${b}: ${a} + 10 = ${aPlus10}. Acum mai ai de adunat ${u2}.`,
          `Din ${aPlus10} până la 30 mai trebuie ${to30}, apoi adaugă restul (${rest}): 30 + ${rest} = ?`,
        ],
        explanation: `${a} + ${b} = (${a} + 10) + ${u2} = ${aPlus10} + ${to30} + ${rest} = 30 + ${rest} = ${answer}.`,
        parentTip: `Descompuneți al doilea număr în zeci și unități (${b} = 10 + ${u2}), adunați întâi 10, apoi treceți peste 30!`,
      };
    } else {
      // SCĂDERI CU TRECERE PESTE ORDIN (0-40)
      // Tip A (~30%): 11..18 - 1 cifră (trece sub 10)
      if (roll < 0.30) {
        const a = randInt(11, 18);
        const toTen = a - 10;
        const b = randInt(toTen + 1, 9);
        const rest = b - toTen;
        const answer = a - b;
        return {
          grade: 1,
          topicId,
          type: "number",
          prompt: `Calculează cu trecere peste ordin:  ${a} - ${b} = ?`,
          speechText: `Cât face ${a} minus ${b}? Scade întâi până la 10!`,
          answer: String(answer),
          choices: makeChoices(answer, [-2, -1, 1, 2], 0),
          visual: { type: "ten_frame_sub", a, b, toTen, rest, targetTen: 10 },
          hints: [
            `Scădem întâi din ${a} ca să ajungem la 10: scădem ${toTen}!`,
            `Din ${b} am scăzut deja ${toTen}, deci mai avem de scăzut ${rest} din 10: cât face 10 - ${rest}?`,
          ],
          explanation: `${a} - ${b} = ${a} - ${toTen} - ${rest} = 10 - ${rest} = ${answer}.`,
          parentTip: `Scăderea în doi pași „până la 10” (${a} - ${toTen} = 10, apoi 10 - ${rest} = ${answer}) este baza pentru toate scăderile mai mari.`,
        };
      }

      // Tip B (~45%): 21..38 - 1 cifră (trece sub 20 sau 30)
      if (roll < 0.75) {
        const prevTen = pick([20, 30]);
        const u = randInt(1, 8);
        const a = prevTen + u;
        const toTen = u;
        const b = randInt(u + 1, 9);
        const rest = b - toTen;
        const answer = a - b;
        return {
          grade: 1,
          topicId,
          type: "number",
          prompt: `Calculează cu trecere peste ordin (0–40):  ${a} - ${b} = ?`,
          speechText: `Cât face ${a} minus ${b}? Scade întâi până la ${prevTen}!`,
          answer: String(answer),
          choices: makeChoices(answer, [-2, -1, 1, 2, 10], 10),
          visual: { type: "ten_frame_sub", a, b, toTen, rest, targetTen: prevTen },
          hints: [
            `Coborâm întâi din ${a} până la zecea rotundă ${prevTen}: scădem ${toTen}!`,
            `Din ${b} am scăzut ${toTen}, deci mai avem de scăzut ${rest} din ${prevTen}: cât face ${prevTen} - ${rest}?`,
          ],
          explanation: `${a} - ${b} = ${a} - ${toTen} - ${rest} = ${prevTen} - ${rest} = ${answer}.`,
          parentTip: `Întrebați copilul: „Cât scădem din ${a} ca să ajungem exact la ${prevTen}?”, apoi scădeți restul din ${prevTen}!`,
        };
      }

      // Tip C (~25%): 31..38 - 12..19 cu trecere peste ordin (ex. 34 - 18 = 16)
      const u1 = randInt(1, 8);
      const a = 30 + u1;
      const u2 = randInt(u1 + 1, 9);
      const b = 10 + u2;
      const afterTen = a - 10; // 21..28
      const to20 = u1;
      const rest = u2 - u1;
      const answer = a - b;
      return {
        grade: 1,
        topicId,
        type: "number",
        prompt: `Calculează cu trecere peste ordin (0–40):  ${a} - ${b} = ?`,
        speechText: `Cât face ${a} minus ${b}? Scade întâi zecea, apoi unitățile!`,
        answer: String(answer),
        choices: makeChoices(answer, [-2, -1, 1, 2, 10], 5),
        visual: {
          type: "steps_card",
          steps: [
            `Pas 1 (scădem zecea din ${b}): ${a} - 10 = ${afterTen}`,
            `Pas 2 (coborâm la 20): ${afterTen} - ${to20} = 20`,
            `Pas 3 (scădem restul): 20 - ${rest} = ?`,
          ],
        },
        hints: [
          `Scade întâi zecea din ${b}: ${a} - 10 = ${afterTen}. Acum mai ai de scăzut ${u2}.`,
          `Coborâm la 20 (${afterTen} - ${to20} = 20), apoi mai scădem ${rest}: cât face 20 - ${rest}?`,
        ],
        explanation: `${a} - ${b} = (${a} - 10) - ${u2} = ${afterTen} - ${to20} - ${rest} = 20 - ${rest} = ${answer}.`,
        parentTip: `Scădeți în pași mici: întâi 10 (${a} - 10 = ${afterTen}), apoi până la 20, apoi restul — așa copilul calculează în minte fără greșeală!`,
      };
    }
  }

  if (topicId === "g1-termen-necunoscut") {
    const mode = randInt(0, 1);
    if (mode === 0) {
      const x = randInt(3, 12);
      const b = randInt(4, 15);
      const sum = x + b;
      return {
        grade: 1,
        topicId,
        type: "number",
        prompt: `Află numărul ascuns în căsuță:  ☐ + ${b} = ${sum}`,
        speechText: `Ce număr ascuns plus ${b} face ${sum}?`,
        answer: String(x),
        choices: makeChoices(x, [-2, -1, 1, 2], 0),
        visual: { type: "balance", left: `☐ + ${b}`, right: `${sum}` },
        hints: [
          `Gândește-te ca la o balanță: ce număr adăugat la ${b} ne dă ${sum}?`,
          `Ca să aflăm un termen necunoscut la adunare, scădem din sumă termenul cunoscut: ${sum} - ${b}.`,
        ],
        explanation: `☐ = ${sum} - ${b} = ${x}. Verificare: ${x} + ${b} = ${sum}.`,
        parentTip: `În Clasa I folosim o căsuță ☐ (NU litera x!). Întrebați: „Cât mai pun lângă ${b} ca să ajung la ${sum}?”`,
      };
    } else {
      const b = randInt(3, 9);
      const res = randInt(4, 10);
      const x = b + res;
      return {
        grade: 1,
        topicId,
        type: "number",
        prompt: `Află numărul ascuns în căsuță:  ☐ - ${b} = ${res}`,
        speechText: `Din ce număr scădem ${b} ca să rămână ${res}?`,
        answer: String(x),
        choices: makeChoices(x, [-2, -1, 1, 2], 0),
        visual: { type: "balance", left: `☐ - ${b}`, right: `${res}` },
        hints: [
          `Numărul din căsuță este mai MARE decât ${res}, pentru că am scăzut din el!`,
          `Pune la loc ce ai scăzut: ${res} + ${b} = ?`,
        ],
        explanation: `☐ = ${res} + ${b} = ${x}. Verificare: ${x} - ${b} = ${res}.`,
        parentTip: `Spuneți o poveste: „Aveai niște bomboane, ai mâncat ${b} și ți-au rămas ${res}. Câte aveai la început?”.`,
      };
    }
  }

  if (topicId === "g1-geometrie-masurari") {
    const items = [
      { q: "Pe ceas, acul mic este la 3 și acul mare la 12. Cât este ceasul?", a: "3:00 (ora 3 fix)", choices: ["3:00 (ora 3 fix)", "3:30 (3 și jumătate)", "12:00 (ora 12 fix)", "6:00 (ora 6 fix)"], hint: "Când acul mare arată 12, este oră FIXĂ!" },
      { q: "Pe ceas, acul mic a trecut de 4 și acul mare arată 6. Cât este ceasul?", a: "4:30 (4 și jumătate)", choices: ["4:30 (4 și jumătate)", "4:00 (ora 4 fix)", "6:00 (ora 6 fix)", "6:30 (6 și jumătate)"], hint: "Când acul mare este jos, la 6, este și JUMĂTATE." },
      { q: "O carte costă 15 lei. Plătești cu o bancnotă de 20 de lei. Ce rest primești?", a: "5 lei", choices: ["5 lei", "10 lei", "15 lei", "35 lei"], hint: "Scade prețul cărții din banii dați: 20 - 15." },
      { q: "Care dintre următoarele este un CORP geometric (3D), nu o figură plană?", a: "Cilindru", choices: ["Cilindru", "Pătrat", "Triunghi", "Cerc"], hint: "O cutie de suc sau o rolă de hârtie are această formă!" },
    ];
    const picked = pick(items);
    return {
      grade: 1,
      topicId,
      type: "choice",
      prompt: picked.q,
      speechText: picked.q,
      answer: picked.a,
      choices: picked.choices.sort(() => Math.random() - 0.5),
      visual: { type: "badge", text: "Geometrie, Ceas & Lei 🕒📏💵" },
      hints: [picked.hint, "Citește cu atenție încă o dată!"],
      explanation: `Răspunsul corect este: ${picked.a}.`,
      parentTip: `La ceas, exersați cu un ceas analogic real: acul mare la 12 = fix, la 6 = jumătate.`,
    };
  }

  // g1-probleme (1-2 operations, Romanian phrasing)
  const k1 = theme.kids[0];
  const k2 = theme.kids[1];
  const a = randInt(11, 24);
  const diff = randInt(3, 5);
  const second = a + diff;
  const total = a + second;
  const twoStep = Math.random() > 0.45 && (a % 10) + (second % 10) <= 9;

  if (twoStep) {
    return {
      grade: 1,
      topicId: "g1-probleme",
      type: "number",
      prompt: `${k1} are ${a} ${theme.item}. ${k2} are cu ${diff} mai multe decât ${k1}. Câte ${theme.item} au ÎN TOTAL cei doi copii?`,
      speechText: `${k1} are ${a} ${theme.item}. ${k2} are cu ${diff} mai multe. Câte au în total?`,
      answer: String(total),
      choices: makeChoices(total, [-diff, -10, 10, 2], 0),
      visual: {
        type: "steps_card",
        steps: [`1. ${k1}: ${a}`, `2. ${k2}: cu ${diff} mai multe (${a} + ${diff})`, `3. Împreună: ?`],
      },
      hints: [
        `Problema are 2 pași! Pasul 1: Află câte are ${k2} („cu ${diff} mai multe” înseamnă ADUNARE: ${a} + ${diff}).`,
        `Pasul 2: ${k2} are ${second}. Acum adună ce au amândoi: ${a} + ${second} = ?`,
      ],
      explanation: `Pas 1: ${k2} are ${a} + ${diff} = ${second}. Pas 2: În total au ${a} + ${second} = ${total} ${theme.item}.`,
      parentTip: `Copiii de Clasa I se opresc des după Pasul 1! Întrebați mereu: „Am răspuns deja la întrebarea de la final (ÎN TOTAL)?”.`,
    };
  }

  return {
    grade: 1,
    topicId: "g1-probleme",
    type: "number",
    prompt: `${k1} are ${a} ${theme.item}, iar ${k2} are cu ${diff} mai multe. Câte ${theme.item} are ${k2}?`,
    speechText: `${k1} are ${a} ${theme.item}, iar ${k2} are cu ${diff} mai multe. Câte ${theme.item} are ${k2}?`,
    answer: String(second),
    choices: makeChoices(second, [-diff * 2, -1, 1, 2], 0),
    visual: { type: "steps_card", steps: [`${k1}: ${a} ${theme.emoji}`, `${k2}: ${a} + ${diff} = ?`] },
    hints: [
      `Expresia „cu ${diff} mai multe” ne arată că facem ADUNARE (+).`,
      `Calculează ${a} + ${diff}.`,
    ],
    explanation: `${a} + ${diff} = ${second} ${theme.item}.`,
    parentTip: `Subliniați împreună cuvintele-cheie: „cu ... mai mult” → +, „cu ... mai puțin” → −.`,
  };
}

// ---------------- CLASA A II-A ----------------
function generateGrade2(topicId, theme) {
  if (topicId === "g2-inmultire-impartire") {
    const isMul = Math.random() > 0.45;
    const f1 = randInt(2, 9);
    const f2 = randInt(2, 9);
    const prod = f1 * f2;
    if (isMul) {
      return {
        grade: 2,
        topicId,
        type: "number",
        prompt: `Calculează (tabla înmulțirii):  ${f1} × ${f2} = ?`,
        speechText: `Cât face ${f1} ori ${f2}?`,
        answer: String(prod),
        choices: makeChoices(prod, [-f1, f1, -2, 2], 0),
        visual: { type: "mul_grid", rows: f1, cols: f2, emoji: theme.emoji },
        hints: [
          `Înmulțirea este o adunare repetată: adunăm pe ${f2} de ${f1} ori.`,
          `Privește tabelul de mai jos: ${f1} rânduri cu câte ${f2} simboluri.`,
        ],
        explanation: `${f1} × ${f2} = ${prod}.`,
        parentTip: `Priviți împreună tabla ca pe un dreptunghi de rânduri și coloane — ajută copilul să înțeleagă, nu doar să tocească!`,
      };
    }
    return {
      grade: 2,
      topicId,
      type: "number",
      prompt: `Calculează (tabla împărțirii):  ${prod} : ${f1} = ?`,
      speechText: `Cât face ${prod} împărțit la ${f1}?`,
      answer: String(f2),
      choices: makeChoices(f2, [-1, 1, 2, -2], 1),
      visual: { type: "mul_grid", rows: f1, cols: f2, emoji: theme.emoji },
      hints: [
        `Gândește-te la proba prin înmulțire: cu ce înmulțesc pe ${f1} ca să obțin ${prod}?`,
        `${f1} × ? = ${prod}`,
      ],
      explanation: `${prod} : ${f1} = ${f2}, deoarece ${f2} × ${f1} = ${prod}.`,
      parentTip: `Împărțirea se leagă mereu de înmulțire: „De câte ori încape ${f1} în ${prod}?”.`,
    };
  }

  if (topicId === "g2-ordinea-fractii") {
    const a = randInt(4, 15);
    const b = randInt(2, 6);
    const c = randInt(2, 7);
    const answer = a + b * c;
    return {
      grade: 2,
      topicId,
      type: "number",
      prompt: `Respectă ordinea operațiilor:  ${a} + ${b} × ${c} = ?`,
      speechText: `Calculează ${a} plus ${b} ori ${c}, respectând ordinea operațiilor.`,
      answer: String(answer),
      choices: makeChoices(answer, [(a + b) * c - answer, -b, b, 2], 0),
      visual: { type: "steps_card", steps: [`Pas 1 (prioritate ×): ${b} × ${c} = ?`, `Pas 2 (apoi +): ${a} + rezultatul`] },
      hints: [
        `Atenție! NU calculăm de la stânga la dreapta! Înmulțirea are prioritate față de adunare.`,
        `Fă întâi ${b} × ${c} = ${b * c}, apoi adună cu ${a}!`,
      ],
      explanation: `Întâi ${b} × ${c} = ${b * c}, apoi ${a} + ${b * c} = ${answer}.`,
      parentTip: `Încercuiți împreună înmulțirile și împărțirile cu creionul înainte de a începe calculul.`,
    };
  }

  // Default g2-numere-adunari
  const isAdd = Math.random() > 0.45;
  const a = isAdd ? randInt(125, 580) : randInt(420, 890);
  const b = isAdd ? randInt(118, 390) : randInt(125, 385);
  const answer = isAdd ? a + b : a - b;
  const op = isAdd ? "+" : "-";
  return {
    grade: 2,
    topicId: "g2-numere-adunari",
    type: "number",
    prompt: `Calculează (până la 1.000):  ${a} ${op} ${b} = ?`,
    speechText: `Cât face ${a} ${isAdd ? "plus" : "minus"} ${b}? Folosește ciorna cu pătrățele dacă ai nevoie!`,
    answer: String(answer),
    choices: makeChoices(answer, [-10, 10, -100, 100], 0),
    visual: { type: "column_calc", a, b, op },
    hints: [
      `Scrie numerele unul sub altul pe ciorna cu pătrățele: unități sub unități, zeci sub zeci, sute sub sute.`,
      `Începe întotdeauna de la DREAPTA (cifra unităților)!`,
    ],
    explanation: `${a} ${op} ${b} = ${answer}.`,
    parentTip: `Deschideți „Caietul cu pătrățele” din aplicație ca să scrie calculul în coloană, exact ca la școală.`,
  };
}

// ---------------- CLASA A III-A ----------------
function generateGrade3(topicId, theme) {
  if (topicId === "g3-numere-romane") {
    const mode = randInt(0, 1);
    if (mode === 0) {
      const n = pick([4, 6, 9, 14, 16, 19, 24, 27, 29, 34, 38]);
      const rom = toRoman(n);
      const askArabic = Math.random() > 0.5;
      if (askArabic) {
        return {
          grade: 3,
          topicId,
          type: "number",
          prompt: `Scrie cu cifre arabe numărul roman:  ${rom}`,
          speechText: `Ce număr reprezintă cifrele romane ${rom}?`,
          answer: String(n),
          choices: makeChoices(n, [-2, -1, 1, 2], 1),
          visual: { type: "badge", text: `I = 1  |  V = 5  |  X = 10   →   ${rom}` },
          hints: [
            `Amintește-ți: I = 1, V = 5, X = 10.`,
            `Când I este înaintea lui V (IV = 4) sau a lui X (IX = 9), se SCADE!`,
          ],
          explanation: `${rom} = ${n}.`,
          parentTip: `În Clasa a III-a se învață doar I, V și X (numere până la 39). L, C, D, M sunt în Clasa a IV-a.`,
        };
      }
      const wrongNums = [n - 1, n + 1, n === 4 ? 6 : n === 9 ? 11 : n + 2].filter((x) => x > 0 && x <= 39);
      const choices = Array.from(new Set([rom, ...wrongNums.map(toRoman)])).slice(0, 4).sort(() => Math.random() - 0.5);
      return {
        grade: 3,
        topicId,
        type: "choice",
        prompt: `Cum se scrie numărul ${n} cu cifre romane (I, V, X)?`,
        speechText: `Cum se scrie numărul ${n} cu cifre romane?`,
        answer: rom,
        choices,
        visual: { type: "badge", text: `I = 1  |  V = 5  |  X = 10` },
        hints: [
          `Descompune ${n} în zeci (X) și unități: ${Math.floor(n / 10) * 10} + ${n % 10}.`,
          `Un simbol (I sau X) se poate repeta de cel mult 3 ori la rând!`,
        ],
        explanation: `${n} se scrie ${rom}.`,
        parentTip: `Regula de aur: niciun simbol nu apare de 4 ori la rând (de aceea 4 este IV, nu IIII; 9 este IX, nu VIIII).`,
      };
    }
    // Rotunjire la sute / mii
    const num = randInt(1240, 8860);
    const roundTo = pick([100, 1000]);
    const label = roundTo === 100 ? "SUTE" : "MII";
    const answer = Math.round(num / roundTo) * roundTo;
    return {
      grade: 3,
      topicId,
      type: "number",
      prompt: `Rotunjește numărul ${num.toLocaleString("ro-RO")} la ordinul de ${label}:`,
      speechText: `Rotunjește numărul ${num} la ${label.toLowerCase()}.`,
      answer: String(answer),
      choices: makeChoices(answer, [-roundTo, roundTo, roundTo / 2, -roundTo / 2], 0),
      visual: { type: "badge", text: `Mii • Sute • Zeci • Unități  →  ${num}` },
      hints: [
        `Uită-te la cifra imediat din DREAPTA ordinului de ${label.toLowerCase()}.`,
        `Dacă acea cifră este 0, 1, 2, 3, 4 rotunjim prin lipsă; dacă este 5, 6, 7, 8, 9 rotunjim prin adaos!`,
      ],
      explanation: `${num} rotunjit la ${label.toLowerCase()} este ${answer}.`,
      parentTip: `Acoperiți cifrele din dreapta cu degetul și uitați-vă doar la prima cifră de după linia de rotunjire.`,
    };
  }

  if (topicId === "g3-adunari-scaderi") {
    const isAdd = Math.random() > 0.45;
    const a = isAdd ? randInt(1250, 5400) : randInt(4200, 9500);
    const b = isAdd ? randInt(1180, 4200) : randInt(1350, 3980);
    const answer = isAdd ? a + b : a - b;
    const op = isAdd ? "+" : "-";
    return {
      grade: 3,
      topicId,
      type: "number",
      prompt: `Calculează (0–10.000):  ${a} ${op} ${b} = ?`,
      speechText: `Cât face ${a} ${isAdd ? "plus" : "minus"} ${b}?`,
      answer: String(answer),
      choices: makeChoices(answer, [-100, 100, -10, 10], 0),
      visual: { type: "column_calc", a, b, op },
      hints: [
        `Deschide „Caietul cu pătrățele” și scrie numerele în coloană, aliniate la dreapta.`,
        isAdd
          ? `Fii atent la ce ții minte (1 în minte) când suma unei coloane trece de 9!`
          : `Fii atent la împrumutul de la ordinul următor când cifra de sus e mai mică decât cea de jos!`,
      ],
      explanation: `${a} ${op} ${b} = ${answer}. Poți verifica prin proba operației!`,
      parentTip: `Încurajați copilul să facă PROBA inversă (la scădere, adună rezultatul cu scăzătorul).`,
    };
  }

  if (topicId === "g3-inmultire") {
    const mode = randInt(0, 2);
    if (mode === 0) {
      const a = randInt(12, 95);
      const mult = pick([10, 100]);
      const answer = a * mult;
      return {
        grade: 3,
        topicId,
        type: "number",
        prompt: `Înmulțire rapidă:  ${a} × ${mult} = ?`,
        speechText: `Cât face ${a} ori ${mult}?`,
        answer: String(answer),
        choices: makeChoices(answer, [a * 10 - answer, -mult, mult, 10], 0),
        visual: { type: "badge", text: `${a} × ${mult}  →  adaugă zerourile!` },
        hints: [
          `Când înmulțim cu 10 adăugăm un zero la final; cu 100 adăugăm două zerouri!`,
          `Câte zerouri are ${mult}?`,
        ],
        explanation: `${a} × ${mult} = ${answer}.`,
        parentTip: `Spuneți regula scurt: „Copiem numărul și lipim la coadă câte zerouri are 10 sau 100”.`,
      };
    }
    const a = mode === 1 ? randInt(23, 89) : randInt(124, 486);
    const b = randInt(3, 8);
    const answer = a * b;
    return {
      grade: 3,
      topicId,
      type: "number",
      prompt: `Calculează produsul:  ${a} × ${b} = ?`,
      speechText: `Cât face ${a} înmulțit cu ${b}?`,
      answer: String(answer),
      choices: makeChoices(answer, [-b, b, -10, 10], 0),
      visual: { type: "column_calc", a, b, op: "×" },
      hints: [
        `Înmulțește pe rând cu ${b}: întâi unitățile (${a % 10} × ${b}), apoi zecile${a >= 100 ? ", apoi sutele" : ""}!`,
        `Nu uita să aduni ce ai ținut în minte la ordinul următor!`,
      ],
      explanation: `${a} × ${b} = ${answer}.`,
      parentTip: `Dacă greșește des, verificați dacă problema e la tabla înmulțirii sau la „ținerea în minte” (să scrie cifra ținută în minte mic, deasupra coloanei).`,
    };
  }

  if (topicId === "g3-impartire-rest") {
    const divisor = randInt(3, 8);
    const quotient = randInt(4, 11);
    const remainder = randInt(1, divisor - 1);
    const dividend = divisor * quotient + remainder;
    return {
      grade: 3,
      topicId,
      type: "quotient_remainder",
      prompt: `Împărțire cu rest:  ${dividend} : ${divisor} = ?  (scrie: cât rest r, ex: ${quotient} rest ${remainder} — sau alege mai jos)`,
      speechText: `Cât face ${dividend} împărțit la ${divisor}, și ce rest rămâne?`,
      answer: `${quotient} rest ${remainder}`,
      choices: [
        `${quotient} rest ${remainder}`,
        `${quotient - 1} rest ${remainder + divisor}`,
        `${quotient} rest ${(remainder % (divisor - 1)) + 1 === remainder ? 0 : (remainder % (divisor - 1)) + 1}`,
        `${quotient + 1} rest ${remainder}`,
      ].sort(() => Math.random() - 0.5),
      visual: {
        type: "steps_card",
        steps: [
          `Căutăm cel mai mare multiplu al lui ${divisor} mai mic decât ${dividend}.`,
          `Regulă obligatorie: RESTUL trebuie să fie mai mic decât ${divisor}!`,
          `Proba: ${divisor} × cât + rest = ${dividend}`,
        ],
      },
      hints: [
        `De câte ori încape ${divisor} în ${dividend}? Încearcă ${divisor} × ${quotient} = ${divisor * quotient}.`,
        `Scade ${dividend} - ${divisor * quotient} ca să afli restul!`,
      ],
      explanation: `${dividend} : ${divisor} = ${quotient} rest ${remainder}. Probă: ${divisor} × ${quotient} + ${remainder} = ${dividend}, și ${remainder} < ${divisor}.`,
      parentTip: `Verificați mereu regula de aur cu copilul: „Restul (${remainder}) este mai mic decât împărțitorul (${divisor})?”.`,
    };
  }

  if (topicId === "g3-ordinea-paranteze") {
    const p1 = randInt(6, 18);
    const p2 = randInt(3, 12);
    const mul = randInt(2, 6);
    const extra = randInt(5, 25);
    const inner = p1 + p2;
    const answer = extra + inner * mul;
    return {
      grade: 3,
      topicId,
      type: "number",
      prompt: `Calculează respectând ordinea operațiilor:  ${extra} + (${p1} + ${p2}) × ${mul} = ?`,
      speechText: `Calculează ${extra} plus, paranteză ${p1} plus ${p2}, închis paranteza, ori ${mul}.`,
      answer: String(answer),
      choices: makeChoices(answer, [extra + p1 + p2 * mul - answer, -mul, mul, 10], 0),
      visual: {
        type: "steps_card",
        steps: [
          `1. Paranteza rotundă (): ${p1} + ${p2} = ?`,
          `2. Înmulțirea (×): rezultatul × ${mul}`,
          `3. Adunarea (+): ${extra} + ...`,
        ],
      },
      hints: [
        `Pasul 1: Rezolvăm ÎNTÂI ce este în paranteza rotundă: ${p1} + ${p2} = ${inner}.`,
        `Pasul 2: Înmulțirea are prioritate! ${inner} × ${mul} = ${inner * mul}. Apoi adună ${extra}!`,
      ],
      explanation: `${extra} + (${p1} + ${p2}) × ${mul} = ${extra} + ${inner} × ${mul} = ${extra} + ${inner * mul} = ${answer}.`,
      parentTip: `Învățați copilul să rescrie tot exercițiul pe rândul următor, înlocuind doar operația calculată — așa dispare 80% din greșelile de neatenție!`,
    };
  }

  if (topicId === "g3-metoda-figurativa") {
    const mode = randInt(0, 1);
    const k1 = theme.kids[0];
    const k2 = theme.kids[1];
    if (mode === 0) {
      // Sum and ratio: k2 has times * k1, total = S
      const times = pick([2, 3, 4]);
      const unit = randInt(6, 18);
      const total = unit * (times + 1);
      const askSecond = Math.random() > 0.5;
      const answer = askSecond ? unit * times : unit;
      return {
        grade: 3,
        topicId,
        type: "number",
        prompt: `${k1} și ${k2} au împreună ${total} ${theme.item}. ${k2} are de ${times} ori mai multe decât ${k1}. Câte ${theme.item} are ${askSecond ? k2 : k1}?`,
        speechText: `${k1} și ${k2} au împreună ${total} ${theme.item}. ${k2} are de ${times} ori mai multe decât ${k1}. Câte are ${askSecond ? k2 : k1}?`,
        answer: String(answer),
        choices: makeChoices(answer, [unit, -unit, times, -times], 1),
        visual: {
          type: "figurativa",
          rows: [
            { label: k1, segments: 1 },
            { label: k2, segments: times },
          ],
          totalLabel: `Total: ${total} (${times + 1} segmente egale)`,
        },
        hints: [
          `Desenăm segmente egale (metoda figurativă): 1 segment pentru ${k1} și ${times} segmente pentru ${k2}. Câte segmente egale sunt în total? (${times + 1}!)`,
          `Aflăm 1 segment (cât are ${k1}): ${total} : ${times + 1} = ${unit}.${askSecond ? ` Apoi pentru ${k2}: ${unit} × ${times} = ?` : ""}`,
        ],
        explanation: `Sunt 1 + ${times} = ${times + 1} segmente egale. 1 segment (${k1}) = ${total} : ${times + 1} = ${unit}. ${k2} = ${unit} × ${times} = ${unit * times}.`,
        parentTip: `FOARTE IMPORTANT în Clasa a III-a: NU rezolvați cu ecuații cu x! Folosiți exact diagrama cu segmente de mai sus (Metoda figurativă).`,
      };
    } else {
      // Metoda mersului invers
      const start = randInt(5, 14);
      const mul = randInt(2, 4);
      const add = randInt(4, 15);
      const result = start * mul + add;
      return {
        grade: 3,
        topicId,
        type: "number",
        prompt: `Metoda mersului invers: M-am gândit la un număr. L-am înmulțit cu ${mul}, apoi am adunat ${add} și am obținut ${result}. La ce număr m-am gândit?`,
        speechText: `M-am gândit la un număr. L-am înmulțit cu ${mul}, am adunat ${add} și am obținut ${result}. La ce număr m-am gândit?`,
        answer: String(start),
        choices: makeChoices(start, [-2, -1, 1, 2], 1),
        visual: {
          type: "steps_card",
          steps: [
            `Drumul înainte:  ?  →  × ${mul}  →  + ${add}  →  ${result}`,
            `Drumul ÎNAPOI (operații inverse):  ${result}  →  - ${add}  →  : ${mul}  →  ?`,
          ],
        },
        hints: [
          `Mergem de la sfârșit spre început și facem operațiile INVERSE! Inversul lui + ${add} este - ${add}.`,
          `${result} - ${add} = ${result - add}. Acum inversul lui × ${mul} este : ${mul}: cât face ${result - add} : ${mul}?`,
        ],
        explanation: `Mergem invers: ${result} - ${add} = ${result - add}; apoi ${result - add} : ${mul} = ${start}. Probă: ${start} × ${mul} + ${add} = ${result}.`,
        parentTip: `Desenați săgeți înainte (×, +) și dedesubt săgeți înapoi cu operațiile inverse (-, :). Copiii adoră „drumul de întoarcere”!`,
      };
    }
  }

  // g3-fractii-geometrie
  const mode = randInt(0, 2);
  if (mode === 0) {
    const denom = pick([4, 5, 6, 8]);
    const a = randInt(1, denom - 2);
    let b = randInt(1, denom - 1);
    while (b === a) b = randInt(1, denom - 1);
    const bigger = Math.max(a, b);
    return {
      grade: 3,
      topicId: "g3-fractii-geometrie",
      type: "choice",
      prompt: `Care fracție este MAI MARE dintre  ${a}/${denom}  și  ${b}/${denom}?`,
      speechText: `Care fracție este mai mare dintre ${a} pe ${denom} și ${b} pe ${denom}?`,
      answer: `${bigger}/${denom}`,
      choices: [`${a}/${denom}`, `${b}/${denom}`],
      visual: { type: "fraction_compare", a, b, denom },
      hints: [
        `Ambele fracții au același numitor (${denom}), adică pizza a fost tăiată în ${denom} felii egale.`,
        `Este mai mare fracția cu mai multe felii (numărătorul mai mare)!`,
      ],
      explanation: `La același numitor (${denom}), comparăm numărătorii: ${bigger} > ${Math.min(a, b)}, deci ${bigger}/${denom} este mai mare.`,
      parentTip: `Folosiți analogia cu feliile de pizza sau pătrățelele de ciocolată împărțite în ${denom} bucăți egale.`,
    };
  }
  if (mode === 1) {
    const L = randInt(5, 14);
    const l = randInt(3, L - 1);
    const p = 2 * (L + l);
    return {
      grade: 3,
      topicId: "g3-fractii-geometrie",
      type: "number",
      prompt: `Un dreptunghi are lungimea de ${L} cm și lățimea de ${l} cm. Care este PERIMETRUL dreptunghiului (în cm)?`,
      speechText: `Un dreptunghi are lungimea de ${L} centimetri și lățimea de ${l} centimetri. Care este perimetrul lui?`,
      answer: String(p),
      choices: makeChoices(p, [L + l - p, L * l - p, -2, 2], 1),
      visual: { type: "rect_perimeter", L, l },
      hints: [
        `Perimetrul este „gardul” din jurul dreptunghiului: suma TUTUROR celor 4 laturi!`,
        `Adună: ${L} + ${l} + ${L} + ${l}  (sau 2 × ${L} + 2 × ${l}).`,
      ],
      explanation: `P = ${L} + ${l} + ${L} + ${l} = ${p} cm.`,
      parentTip: `Copiii uită des să adune toate cele 4 laturi (adună doar L + l). Reamintiți imaginea gardului care înconjoară toată grădina.`,
    };
  }
  const angles = [
    { q: "Ce fel de unghi formează colțul unei pagini de caiet (sau al unui pătrat)?", a: "Unghi drept", choices: ["Unghi drept", "Unghi ascuțit", "Unghi obtuz"] },
    { q: "Un unghi mai MIC decât unghiul drept se numește:", a: "Unghi ascuțit", choices: ["Unghi ascuțit", "Unghi drept", "Unghi obtuz"] },
    { q: "Un unghi mai MARE decât unghiul drept se numește:", a: "Unghi obtuz", choices: ["Unghi obtuz", "Unghi ascuțit", "Unghi drept"] },
  ];
  const ang = pick(angles);
  return {
    grade: 3,
    topicId: "g3-fractii-geometrie",
    type: "choice",
    prompt: ang.q,
    speechText: ang.q,
    answer: ang.a,
    choices: ang.choices.sort(() => Math.random() - 0.5),
    visual: { type: "badge", text: "Unghiuri: Ascuțit 📐 | Drept ∟ | Obtuz" },
    hints: [
      `Compară cu colțul unei foi de hârtie (echelonul/echerul) — acela e unghiul DREPT!`,
      `Ascuțit = mai strâns (înțeapă); Obtuz = mai deschis/larg.`,
    ],
    explanation: `Răspunsul corect este: ${ang.a}.`,
    parentTip: `Testați cu colțul unui caiet sau al unui echer direct pe obiecte din casă!`,
  };
}

// ---------------- CLASA A IV-A ----------------
function generateGrade4(topicId, theme) {
  if (topicId === "g4-numere-romane") {
    const n = pick([45, 58, 94, 140, 250, 420, 560, 900, 1450, 2026]);
    const rom = toRoman(n);
    return {
      grade: 4,
      topicId,
      type: "number",
      prompt: `Scrie cu cifre arabe numărul roman:  ${rom}`,
      speechText: `Ce număr reprezintă cifrele romane ${rom}?`,
      answer: String(n),
      choices: makeChoices(n, [-10, 10, -50, 50], 1),
      visual: { type: "badge", text: `I=1 | V=5 | X=10 | L=50 | C=100 | D=500 | M=1000` },
      hints: [
        `Folosește cheia: L=50, C=100, D=500, M=1000.`,
        `Descompune ${rom} de la stânga la dreapta (atenție la perechile cu scădere: XL=40, XC=90, CD=400, CM=900).`,
      ],
      explanation: `${rom} = ${n}.`,
      parentTip: `Ajutați copilul să grupeze mai întâi miile (M), apoi sutele (C/D), zecile (X/L) și unitățile (I/V).`,
    };
  }

  if (topicId === "g4-fractii") {
    const denom = pick([4, 5, 6, 8]);
    const numer = randInt(2, denom - 1);
    const mult = randInt(3, 9);
    const total = denom * mult;
    const answer = numer * mult;
    return {
      grade: 4,
      topicId,
      type: "number",
      prompt: `Află ${numer}/${denom} din ${total}:`,
      speechText: `Cât reprezintă ${numer} pe ${denom} din ${total}?`,
      answer: String(answer),
      choices: makeChoices(answer, [-mult, mult, -2, 2], 1),
      visual: {
        type: "steps_card",
        steps: [
          `Pas 1: Împărțim întregul (${total}) la numitor (${denom}) → aflăm 1 parte`,
          `Pas 2: Înmulțim 1 parte cu numărătorul (${numer})`,
        ],
      },
      hints: [
        `Întâi aflăm 1/${denom} din ${total}: calculează ${total} : ${denom} = ${mult}.`,
        `Apoi luăm ${numer} părți: ${mult} × ${numer} = ?`,
      ],
      explanation: `${total} : ${denom} = ${mult}; apoi ${mult} × ${numer} = ${answer}.`,
      parentTip: `Regula de aur: „Împărțim la cel de JOS (numitor), înmulțim cu cel de SUS (numărător)”.`,
    };
  }

  if (topicId === "g4-probleme-geometrie") {
    const L = randInt(5, 12);
    const l = randInt(3, 9);
    const area = L * l;
    return {
      grade: 4,
      topicId,
      type: "number",
      prompt: `Care este ARIA unui dreptunghi cu lungimea de ${L} cm și lățimea de ${l} cm (în cm²)?`,
      speechText: `Care este aria unui dreptunghi cu lungimea de ${L} centimetri și lățimea de ${l} centimetri?`,
      answer: String(area),
      choices: makeChoices(area, [2 * (L + l) - area, -L, L, 2], 1),
      visual: { type: "rect_perimeter", L, l, showArea: true },
      hints: [
        `Nu confunda cu perimetrul! Aria măsoară suprafața din INTERIOR (câte pătrățele de 1×1 încap înăuntru).`,
        `Aria dreptunghiului = Lungime × lățime = ${L} × ${l}.`,
      ],
      explanation: `Aria = L × l = ${L} × ${l} = ${area} cm².`,
      parentTip: `Reamintiți diferența: Perimetrul = gardul (adunăm laturile), Aria = iarba din curte (înmulțim L × l).`,
    };
  }

  // g4-operatii-paranteze
  const a = randInt(4, 12);
  const b = randInt(2, 6);
  const c = randInt(3, 9);
  const d = randInt(2, 4);
  const inner = (a + b) * c;
  const answer = d * (inner - 10);
  return {
    grade: 4,
    topicId: "g4-operatii-paranteze",
    type: "number",
    prompt: `Calculează (paranteze rotunde și pătrate):  ${d} × [(${a} + ${b}) × ${c} - 10] = ?`,
    speechText: `Calculează ${d} ori paranteză pătrată, paranteză rotundă ${a} plus ${b}, închis paranteza rotundă, ori ${c} minus 10, închis paranteza pătrată.`,
    answer: String(answer),
    choices: makeChoices(answer, [-10, 10, -d * 5, d * 5], 0),
    visual: {
      type: "steps_card",
      steps: [
        `1. Paranteza rotundă (): ${a} + ${b} = ${a + b}`,
        `2. Paranteza pătrată [] devine (): ${a + b} × ${c} - 10`,
        `3. Înmulțește rezultatul cu ${d}`,
      ],
    },
    hints: [
      `Pasul 1: (${a} + ${b}) = ${a + b}.`,
      `Pasul 2: În paranteza pătrată facem întâi înmulțirea: ${a + b} × ${c} = ${inner}, apoi ${inner} - 10 = ${inner - 10}. La final × ${d}!`,
    ],
    explanation: `${d} × [${a + b} × ${c} - 10] = ${d} × [${inner} - 10] = ${d} × ${inner - 10} = ${answer}.`,
    parentTip: `Cereți copilului să transforme paranteza pătrată [] în paranteză rotundă () imediat ce a dispărut prima paranteză rotundă.`,
  };
}
