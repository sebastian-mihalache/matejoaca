# 🦊 MateJoacă — Rezumat Proiect & Ghid Operațional

**MateJoacă** este o aplicație web ușoară (**PWA**) + **Tutor AI** de matematică pentru învățământul primar din România (**Clasa Pregătitoare – Clasa a IV-a**), gândită inițial pentru uzul familiei (**Clasa I** și **Clasa a III-a**) și pregătită să ruleze pe orice dispozitiv (Surface Pro 7 cu 4 GB RAM, iPad vechi, tabletă Android, telefoane, Mac) și să poată evolua spre **AWS / produs public**.

---

## 1. Ce am construit și funcționează deja

### 📚 Curriculum Oficial România (0–IV)
- Aliniat la programele oficiale **OMEN 3418/2013** (CP – Clasa a II-a) și **OMEN 5003/2014** (Clasele a III-a și a IV-a), stocat structurat în `curriculum/ro-math-0-4.json`.
- Respectă convențiile și terminologia românească (`:`, `×`, `,`, `.`, *termeni, descăzut, cât/rest, trecere peste ordin, metoda figurativă, metoda mersului invers*).
- Impune reguli stricte **Ce DA / Ce NU încă** per clasă (de exemplu: **fără ecuații cu `x`** în clasele I–IV).

### 🎯 Mod Copil (`Exersează` & `Recapitulare`)
- **Motor determinist de exerciții** (`server/exercise-engine.mjs`) acoperind **5 clase / 25 lecții** (funcționează 100% și fără internet/AI).
- **Vizualizări interactive:** *zeci și unități*, cutia lui 10 (*trecere peste ordin*), balanță (`☐`), tabla înmulțirii vizuală, **Metoda figurativă (segmente egale)**, fracții vizuale, perimetru/arie.
- **✏️ Caiet cu pătrățele (HTML5 Canvas):** suport deget, stylus, Surface Pen, Apple Pencil, cu buton direct **„Verifică ciorna cu AI”**.
- **💡 Scară de indicii** (Indiciu 1 → Indiciu 2 → Rezolvare pas cu pas) + **Sfat pentru părinte** + **Recapitulare greșeli** automată.
- Teme personalizabile pe interesele copilului (*LEGO, Minecraft, Fotbal, Animale, Spațiu*).

### 🤖 Tutor AI Socratic, Mod Părinte & Voce Naturală (Google Gemini)
- **Tutor AI Copil** (`server/ai-tutor.mjs`): răspunsuri scurte, prietenoase, metodă socratică (nu dă răspunsul final din prima), suport pentru **poze la teme/caiet** (comprimate automat pentru tablete vechi).
- **👨‍👩‍👧‍👦 Mod Părinte („Cum să-i explic?”):** introduci un exercițiu sau faci poză la manual/culegere și primești în 30 secunde: metoda oficială de la școală, ce să NU predai încă, analogie pe vârsta copilului, 2–3 întrebări ghidate și model de caiet.
- **🔊 Voce Naturală Google Gemini TTS (`POST /api/tts`):**
  - Model `gemini-3.8-flash-lite-tts` cu stil cald de învățătoare în română + selector de voce (*Kore, Aoede, Leda, Sulafat, Puck, Zephyr*) în Mod Părinte.
  - **Cache WAV local** (`data/tts-cache/`) + cache în browser pentru redare instant fără consum repetat de API.
  - Fallback automat pe vocea locală a browserului (cu fix pentru `voiceschanged` și preferință pentru voci *Natural/Enhanced*).
- **Reziliență / Failover automat:**
  - Tutor AI: `gemini-helium` → `gemini-4-hydrogen` → `gemini-3.5-flash-lite` → `gemini-3.1-flash-lite` (la `503`/`429`/`404`).
  - TTS: `gemini-3.8-flash-lite-tts` → `gemini-3.8-flash-tts` → voce locală.

### 🔐 Autentificare Părinte, Izolare Date & Backup
- **Autentificare zero-dependențe** (`server/auth.mjs`): parole hash-uite cu `scrypt` + salt aleator, cookie `HttpOnly` semnat HMAC-SHA256 (sesiune 30 de zile, upgrade automat la `Secure` pe HTTPS).
- **Izolare per cont de părinte:** fiecare părinte vede doar profilurile propriilor copii; flag `ALLOW_REGISTRATION=false` pentru server strict privat.
- **Backup & Migrare în 1 click:** `GET /api/export` și `POST /api/import` (JSON) direct din **Mod Părinte**.

---

## 2. Arhitectura & Structura Fișierelor

Backend Node.js cu **0 dependențe externe npm** (~50 MB RAM în producție) + Frontend static PWA.

```text
~/Documents/AI-Joaca/
├── curriculum/
│   └── ro-math-0-4.json          # Programa oficială RO (CP–IV) + guardrails
├── server/
│   ├── server.mjs                # Server HTTP, rute API, /api/health, export/import
│   ├── auth.mjs                  # Login părinte (scrypt + HMAC HttpOnly cookie)
│   ├── exercise-engine.mjs       # Generator determinist de exerciții + vizualizări
│   └── ai-tutor.mjs              # Gemini Interactions API + TTS + failover + cache
├── public/
│   ├── index.html                # Interfață PWA (Copil, Tutor, Recap, Părinte, Login)
│   ├── app.js                    # Logică UI, Canvas caiet, Gemini TTS, compresie poze
│   ├── styles.css                # Design responsive touch/stylus
│   └── manifest.json             # PWA Add to Home Screen
├── Dockerfile                    # Imagine node:22-alpine multi-arch (ARM64 + x86_64)
├── docker-compose.yml            # Container + volum ./data + Caddy HTTPS opțional
├── .dockerignore
├── .env.example                  # Template variabile de mediu
├── .gitignore                    # Protejează .env și data/
├── start.sh                      # Pornire rapidă pe Mac M1
├── START.md                      # Ghid rapid Mac
├── DEPLOY.md                     # Ghid server propriu & AWS Free Tier
└── PROJECT_SUMMARY.md            # Acest document
```

---

## 3. Infrastructura Actuală (Live acasă)

| Componentă | Locație / Detalii |
| :--- | :--- |
| **Stație Dev (Mac M1)** | `~/Documents/AI-Joaca` (mutat din iCloud pentru viteză și Git) |
| **Git Repository (Private)** | `git@github.com:sebastian-mihalache/matejoaca.git` (branch `main`, SSH `~/.ssh/cheiegit`) |
| **Server Producție Acasă** | Ubuntu Server **`sbt-home`** (Wi-Fi IP fix, Docker + Docker Compose, UFW porturi `22` & `3000`, `avahi-daemon`) |
| **Acces Git de pe Ubuntu** | Deploy Key SSH read-only (`~/.ssh/matejoaca_deploy`) |
| **URL Acces pe Wi-Fi** | `http://sbt-home.local:3000` sau `http://<IP-UBUNTU>:3000` |
| **Date Persistente** | `~/matejoaca/data` montat în `/app/data` (UID `1000:1000`) |

---

## 4. Cheat Sheet Operațional (Comenzi de zi cu zi)

### După modificări pe Mac (sau alt PC)
```bash
cd ~/Documents/AI-Joaca
git add .
git commit -m "Descriere modificare"
git push
```

### Actualizare pe Serverul Ubuntu (`sbt-home`) — 5 secunde, fără pierdere de date
```bash
cd ~/matejoaca
git pull
docker compose up -d --build
curl http://localhost:3000/api/health
```

### Verificare loguri & status pe Ubuntu
```bash
docker compose ps
docker compose logs --tail=50
```

### Blocare înregistrări noi (după crearea contului de părinte)
În `~/matejoaca/.env`, schimbă `ALLOW_REGISTRATION=false`, apoi:
```bash
docker compose up -d
```

---

## 5. Roadmap (Ce urmează pe parcurs)

1. **Testare reală cu cei doi copii (Clasa I & Clasa a III-a):** ajustare exerciții după culegerile/manualele lor și unde au nevoie de extra practică.
2. **🏆 Mod Concurs (GMJ / LuminaMath / Cangurul / Comper):**
   - Import din poză → bancă personală de probleme salvată local (`data/concursuri.json`).
   - Antrenor anti-capcane (subliniere cuvinte-cheie, testare variante grilă, desene/tabele — fără algebră).
3. **HTTPS gratuit pe serverul de acasă:** adăugare **Cloudflare Tunnel (`cloudflared`)** în `docker-compose.yml` + `COOKIE_SECURE=true` în `.env` (pentru cameră/microfon direct în Safari pe iPad și acces din afara casei, fără port forwarding).
4. **Migrare Cloud / AWS Free Tier & eventual produs cu abonament:**
   - **Faza Beta (12 luni Free Tier):** EC2 `t4g.micro` / `t3.micro` (`eu-central-1`) + Docker + Caddy HTTPS + AWS Budgets alertă \$1 + backup zilnic `data/` în S3.
   - **Faza Public / SaaS Always Free:** `public/` pe S3 + CloudFront, API pe AWS Lambda, DB pe DynamoDB (25 GB Always Free), secrete în SSM Parameter Store, Gemini API Paid Tier (fără training pe date + rate limits mari), plăți recurente cu **Stripe**.
   - *(Legal public: doar probleme originale „Stil Concurs” în banca publică; pozele din culegeri rămân strict analiză privată pe contul fiecărui părinte.)*
