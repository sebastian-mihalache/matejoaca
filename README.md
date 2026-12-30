# 🦊 MateJoacă — Tutor Matematică Clasele 0–IV (România)

Aplicație web ușoară (PWA) + Tutor AI pentru copii de clasele **Pregătitoare – a IV-a**, aliniată la programele oficiale din România (**OMEN 3418/2013** și **OMEN 5003/2014**).

Funcționează din browser pe **Mac M1**, **Surface Pro 7 (4 GB RAM)**, **iPad vechi**, **tabletă Android** și **telefoane**, fără să încarce dispozitivele și fără dependențe grele.

## Ce include

1. **🎯 Mod Copil (`Exersează`)** — funcționează 100% și fără cheie AI:
   - Exerciții generate determinist pentru toate cele 5 clase (**CP, I, II, III, IV**), cu focus pe **Clasa I** și **Clasa a III-a**.
   - Vizualizări interactive: *zeci și unități*, completare la 10 (*trecere peste ordin*), balanță (*termen necunoscut ☐*), tabla înmulțirii vizuală, **Metoda figurativă (segmente)**, fracții, perimetru/arie.
   - **🔊 Citire cu voce în română** (gratuit, cu vocea nativă a dispozitivului).
   - **✏️ Caiet cu pătrățele (HTML5 Canvas)** — suport deget / stylus / Surface Pen, cu buton direct **„Verifică ciorna cu AI”**.
   - **💡 Scară de indicii** (Indiciu 1 → Indiciu 2 → Rezolvare pas cu pas) + **Sfat pentru părinte**.
2. **🤖 Tutor AI & Temă (Foto / Chat)**:
   - Metodă socratică strictă (nu dă direct răspunsul final, pune pași mici și laudă efortul).
   - Poți încărca o **poză cu tema / caietul** (comprimată automat pentru tablete vechi).
   - Respectă strict ce metode sunt **permise** și **interzise** la fiecare clasă (ex: fără ecuații cu `x` în Clasa a III-a!).
3. **🔁 Recapitulare**:
   - Urmărește progresul pe lecții și reține automat greșelile recente pentru revizuire.
4. **👨‍👩‍👧‍👦 Mod Părinte („Cum să-i explic?”)**:
   - Introduci un exercițiu sau faci o poză și primești în 30 secunde: metoda oficială de la școală, ce să NU predai încă, analogie pe vârsta copilului și 2 întrebări ghidate.
   - Ghid rapid *Ce DA / Ce NU* pe fiecare clasă + editor de profiluri pentru copii (nume, clasă, avatar, temă preferată: LEGO, Minecraft, Fotbal, Animale, Spațiu).

---

## Pornire rapidă pe Mac M1

```bash
./start.sh
```

Apoi deschide în browser:
- Pe acest Mac: `http://localhost:3000`
- Pe **Surface Pro 7 / iPad vechi / Android / telefoane** (pe același Wi-Fi): deschide linkul `http://<IP-ul-Mac-ului>:3000` afișat în terminal (și în tab-ul **Mod Părinte**).

### Activare Tutor AI & Foto (Gratuit cu Gemini API)

1. Creează o cheie gratuită în Google AI Studio (`GEMINI_API_KEY`).
2. Copiază `.env.example` în `.env`:
   ```bash
   cp .env.example .env
   ```
3. Adaugă cheia ta în `.env`:
   ```env
   GEMINI_API_KEY=cheia_ta_aici
   ```
4. Repornește `./start.sh`.

---

## Git & Migrare ulterioară

Fișierele sensibile (`.env` și datele copiilor din `data/`) sunt deja ignorate în `.gitignore`.

### Inițializare Git:
```bash
git init
git add .
git commit -m "Initial MateJoaca RO 0-4 math tutor MVP"
```

### Migrare mai târziu:
- **Calculator vechi (Windows / Linux):** instalează Node.js 18+, copiază repo-ul și rulează `node server/server.mjs`. Pentru HTTPS pe tablete (cameră live / microfon), poți adăuga un **Cloudflare Tunnel** gratuit.
- **Google Firebase / Cloud Run / Vercel / AWS:** frontend-ul din `public/` este complet static, iar backend-ul din `server/` are 0 dependențe externe și poate fi mutat direct într-un container / Cloud Function / Firebase App Hosting.
