# 🦊 MateJoacă — Tutor Matematică Clasele 0–IV (România)

> **Versiune:** `v1.3.0`  
> **Creat de:** Sebastian M  
> **Programă școlară:** Oficială România — OMEN 3418/2013 (CP–II) & OMEN 5003/2014 (III–IV)

**MateJoacă** este o aplicație web ușoară (**PWA**) și un **Tutor AI** de matematică pentru copii de **Clasa Pregătitoare – Clasa a IV-a**, construită să ruleze rapid pe orice dispozitiv (**Surface Pro 7 cu 4 GB RAM**, **iPad vechi**, **tabletă Android**, **telefoane**, **Mac M1**, **Ubuntu Server** sau **AWS Free Tier**) cu **0 dependențe externe npm**.

---

## ✨ Funcționalități principale

- **📚 Programa oficială România (Clasele 0–IV):**
  - 5 clase, 25 de lecții cu convenții românești (`:`, `×`, `,`, `.`) și terminologie exactă de la școală (*termeni, descăzut, cât/rest, trecere peste ordin, metoda figurativă, metoda mersului invers*).
  - Reguli stricte **Ce DA / Ce NU încă** per clasă (de ex. **fără ecuații cu `x`** în clasele 0–IV).
- **🎯 Mod Copil (`Exersează` & `Recapitulare`):**
  - Generator determinist de exerciții (merge 100% și fără internet/cheie AI).
  - Vizualizări interactive (*zeci și unități*, completare la 10, balanță `☐`, tabla înmulțirii vizuală, **Metoda figurativă cu segmente**, fracții, perimetru/arie).
  - **✏️ Caiet cu pătrățele (Canvas)** cu suport deget / stylus / Surface Pen / Apple Pencil și buton **„Verifică ciorna cu AI”**.
  - **💡 Indicii pas cu pas** + recapitulare automată a greșelilor + teme pe gustul copilului (*LEGO, Minecraft, Fotbal, Animale, Spațiu*).
- **🤖 Tutor AI Socratic & 👨‍👩‍👧‍👦 Mod Părinte („Cum să-i explic?”):**
  - **Mod Copil:** ghidează pas cu pas fără să dea direct răspunsul final; acceptă **poze din teme/caiet**.
  - **Mod Părinte:** din text sau poză la culegere generează în 30s metoda oficială de la școală, ce să NU predai încă, o analogie pe vârsta copilului și 2–3 întrebări ghidate.
  - **Failover automat** între modelele Gemini la vârfuri de trafic (`503`/`429`).
- **🔊 Voce Naturală în Română (Google Gemini TTS):**
  - `gemini-3.8-flash-lite-tts` cu selector de voce (*Kore, Aoede, Leda, Sulafat, Puck, Zephyr*) și **cache WAV local** (`data/tts-cache/`), cu fallback automat pe vocea dispozitivului.
- **🔐 Autentificare Părinte, Onboarding pe Clasǎ & Backup:**
  - Conturi de părinte izolate (parole `scrypt` + cookie `HttpOnly` pe 30 de zile).
  - La primul login, alegi clasa (0–IV) pentru primul profil de copil; poți adăuga, edita sau șterge profiluri oricând.
  - **Export / Import JSON** în 1 click din **Mod Părinte** + utilitar CLI pentru resetare parolă.

---

## 🚀 Pornire rapidă

### Varianta A — Docker pe Server Ubuntu / Linux / AWS EC2 (Recomandat)
```bash
git clone git@github.com:sebastian-mihalache/matejoaca.git ~/matejoaca
cd ~/matejoaca
cp .env.example .env
openssl rand -hex 32   # pune rezultatul la SESSION_SECRET în .env
nano .env              # adaugă GEMINI_API_KEY și SESSION_SECRET

mkdir -p data && sudo chown -R 1000:1000 data
docker compose up -d --build
curl http://localhost:3000/api/health
```
Deschide pe tablete/telefoane din rețeaua Wi-Fi: `http://<IP-SERVER>:3000` sau `http://<hostname>.local:3000`.

### Varianta B — Local pe Mac M1 (Dezvoltare)
```bash
cd ~/Documents/AI-Joaca
cp .env.example .env
# adaugă GEMINI_API_KEY în .env
./start.sh
```
Deschide `http://localhost:3000`.

---

## 🔄 Comenzi utile (Update & Administrare Useri)

### Actualizare server din Git (păstrează datele din `./data`)
```bash
cd ~/matejoaca && git pull && docker compose up -d --build
```

### Listare useri & Resetare parolă părinte
```bash
# În Docker (Ubuntu):
docker compose exec matejoaca node server/reset-password.mjs list
docker compose exec matejoaca node server/reset-password.mjs <username> <parola_noua>

# Local (Mac):
node server/reset-password.mjs list
node server/reset-password.mjs <username> <parola_noua>
```

---

## 📖 Documentație suplimentară
- [GHID_PARINTI.md](GHID_PARINTI.md) — **Tutorial simplu pentru părinți și copii** (fără termeni tehnici)
- [PROJECT_SUMMARY.md](PROJECT_SUMMARY.md) — **Rezumat scurt & Cheat Sheet Ops** (comenzi zilnice Mac / Ubuntu)
- [ARCHITECTURE_DEEP_DIVE.md](ARCHITECTURE_DEEP_DIVE.md) — **Ghid extins de arhitectură & învățare** (cum și de ce funcționează fiecare componentă: Auth `scrypt`/HMAC, AI failover, cache TTS SHA-256, Docker, Cloudflare, AWS)
- [START.md](START.md) — Ghid rapid de pornire pe Mac
- [DEPLOY.md](DEPLOY.md) — Ghid server propriu, HTTPS (Caddy / Cloudflare Tunnel) și **AWS Free Tier**

---

## 🧾 Istoric versiuni (Changelog)

- **`v1.3.0`** — 🛠️ **Zona Administrator** (rol Admin, upload multiplu **PDF / Poze / DOCX / TXT** pe clase sau **„la grămadă”** cu auto-detecție clasă, citire & rezumat AI, bibliotecă de materiale cu buton **„+3 probleme noi”** și **„Test din material”**) + **🏆 Pregătire Concursuri** cu **⏱️ Simulare Test / Concurs** (cronometru, navigare întrebări, punctaj 0–100, revizuire greșeli & printare test cu barem).
- **`v1.2.1`** — Extins **Clasa I: Adunări și scăderi cu trecere peste ordin până la 40** (generare aleatorie: `0–20`, 2 cifre ± 1 cifră peste `20`/`30`, și 2 cifre ± 2 cifre până la `40`, cu descompunere vizuală pas cu pas).
- **`v1.2.0`** — 🏆 **Mod Concurs** (GMJ / LuminaMath / Cangurul / Comper) cu **scanare din poză → bază de date** (Privat exact + Variantă 100% originală partajată pentru toți + buton „🎲 Variantă similară”), 🔒 **PIN Părinte (4 cifre)**, 🎉 **Confetti & Trofee/Insigne**, 📊 **Raport Părinte + 🖨️ Generator Fișe Printabile (PDF/Hârtie cu barem separat)**, 🌐 config **Cloudflare Tunnel HTTPS** în `docker-compose.yml`.
- **`v1.1.0`** — Autentificare părinte (`scrypt` + cookie 30 zile), ecran de onboarding cu alegere clasă (0–IV), ștergere profiluri, export/import backup JSON, voce naturală **Google Gemini TTS** cu cache WAV local, failover automat între modelele Gemini, `Dockerfile` + `docker-compose.yml`, CLI resetare parolă.
- **`v1.0.0`** — Versiunea inițială: programa oficială România (0–IV), 25 de lecții interactive cu vizualizări, caiet cu pătrățele, Tutor AI Socratic, Mod Părinte „Cum să-i explic?” și suport poze teme.

---

*Creat de: **Sebastian M***
