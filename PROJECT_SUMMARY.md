# 🦊 MateJoacă — Documentație Completă (Aplicație, Useri, Git, Server Ubuntu & AWS)

**MateJoacă** este o aplicație web ușoară (**PWA**) + **Tutor AI** de matematică pentru învățământul primar din România (**Clasa Pregătitoare – Clasa a IV-a**), gândită inițial pentru familie (**Clasa I** și **Clasa a III-a**) și construită modular ca să ruleze pe **Mac M1**, **Ubuntu Server acasă**, **Surface Pro 7 (4 GB RAM)**, **iPad vechi**, **Android**, **telefoane** și ulterior în **AWS Free Tier**.

---

## 1. Aplicația — Ce include și cum funcționează

### 📚 Programa Oficială România (`curriculum/ro-math-0-4.json`)
- Aliniată la **OMEN 3418/2013** (CP – Clasa a II-a) și **OMEN 5003/2014** (Clasele a III-a și a IV-a).
- Convenții românești (`:`, `×`, `,`, `.`) și terminologie de la școală (*termeni, descăzut, cât/rest, trecere peste ordin, metoda figurativă, metoda mersului invers*).
- Guardrails **Ce DA / Ce NU încă** per clasă (fără ecuații cu `x` în clasele 0–IV).

### 🎯 Mod Copil (`Exersează` & `Recapitulare`)
- **Motor determinist** (`server/exercise-engine.mjs`): 5 clase, 25 de lecții, funcționează 100% și offline.
- **Vizualizări interactive:** *zeci și unități*, cutia lui 10 (*trecere peste ordin*), balanță (`☐`), tabla înmulțirii vizuală, **Metoda figurativă (segmente)**, fracții, perimetru/arie.
- **✏️ Caiet cu pătrățele (HTML5 Canvas):** desen cu deget / Surface Pen / Apple Pencil + buton **„Verifică ciorna cu AI”**.
- **💡 Indicii progresive** (Pas 1 → Pas 2 → Rezolvare) + **Sfat pentru părinte** + **Recapitulare greșeli** + teme favorite (*LEGO, Minecraft, Fotbal, Animale, Spațiu*).

### 🤖 Tutor AI, Mod Părinte & Voce Google Gemini (`server/ai-tutor.mjs`)
- **Tutor AI Copil (Socratic):** răspunsuri scurte, nu dă direct răspunsul final, citește poze cu teme/ciorne (comprimate automat pentru tablete vechi).
- **👨‍👩‍👧‍👦 Mod Părinte („Cum să-i explic?”):** din text sau poză la culegere primești în 30s metoda oficială, ce să NU predai încă, analogie pe vârsta copilului, 2–3 întrebări ghidate și model de caiet.
- **🔊 Voce Naturală Google Gemini TTS (`POST /api/tts`):**
  - Model `gemini-3.8-flash-lite-tts` cu stil de învățătoare caldă în română, selector de voce (*Kore, Aoede, Leda, Sulafat, Puck, Zephyr*) în Mod Părinte.
  - **Cache WAV pe disk (`data/tts-cache/`)** + cache în browser (frazele repetate se redau instant, fără apel API).
  - Fallback automat pe vocea locală a dispozitivului.
- **Failover automat la vârfuri de trafic (`503` / `429` / `404`):**
  - Tutor AI: `gemini-helium` → `gemini-4-hydrogen` → `gemini-3.5-flash-lite` → `gemini-3.1-flash-lite`
  - Voce TTS: `gemini-3.8-flash-lite-tts` → `gemini-3.8-flash-tts` → voce locală

### 🔐 Autentificare Părinte, Useri & Backup (`server/auth.mjs`, `server/reset-password.mjs`)
- **Parole hash-uite cu `scrypt` + salt aleator** în `data/users.json` (nu se salvează niciodată în clar).
- **Sesiune 30 de zile** în cookie `HttpOnly` semnat HMAC-SHA256 (te loghezi o dată pe tabletele copiilor; upgrade automat la `Secure` pe HTTPS).
- **Izolare date per părinte:** fiecare cont vede doar propriii copii (`data/profiles.json`).
- **Backup / Migrare 1-click:** `GET /api/export` și `POST /api/import` (JSON) în **Mod Părinte**.
- **Server privat:** după ce ți-ai creat contul, poți pune `ALLOW_REGISTRATION=false` în `.env`.

---

## 2. Structura Proiectului (`~/Documents/AI-Joaca`)

```text
~/Documents/AI-Joaca/
├── curriculum/ro-math-0-4.json   # Programa oficială RO (0–IV) + guardrails
├── server/
│   ├── server.mjs                # Server HTTP Node.js (0 dependențe npm), /api/health
│   ├── auth.mjs                  # Auth părinte (scrypt + HMAC HttpOnly cookie)
│   ├── exercise-engine.mjs       # Generator exerciții + vizualizări
│   ├── ai-tutor.mjs              # Gemini Interactions API + TTS + failover + cache
│   └── reset-password.mjs        # Utilitar CLI listare useri & resetare parolă
├── public/                       # Frontend PWA (index.html, app.js, styles.css, manifest.json)
├── Dockerfile                    # node:22-alpine multi-arch (ARM64 + x86_64), user node (1000)
├── docker-compose.yml            # Container + volum ./data + Caddy HTTPS opțional
├── .dockerignore / .gitignore    # Exclude .env și data/
├── .env.example                  # Template configurare
├── start.sh                      # Pornire rapidă pe Mac M1
├── START.md                      # Ghid rapid Mac
├── DEPLOY.md                     # Ghid complet server propriu & AWS Free Tier
└── PROJECT_SUMMARY.md            # Acest document
```

---

## 3. Setup Git & Stație Dev (Mac M1)

- **Folder local:** `~/Documents/AI-Joaca` *(mutat din iCloud Drive)*
- **GitHub Private Repo:** `git@github.com:sebastian-mihalache/matejoaca.git` (branch `main`)
- **Cheie SSH pe Mac:** `~/.ssh/cheiegit` (și `~/.ssh/cheiegit.pub` adăugată în GitHub → Settings → SSH keys)
- **Config SSH pe Mac (`~/.ssh/config`):**
  ```sshconfig
  Host github.com
    HostName github.com
    User git
    IdentityFile ~/.ssh/cheiegit
    UseKeychain yes
    AddKeysToAgent yes
  ```
- **Push modificări de pe Mac (sau alt PC):**
  ```bash
  cd ~/Documents/AI-Joaca
  git add .
  git commit -m "Descriere modificare"
  git push
  ```

---

## 4. Setup Server Dedicat Ubuntu (`sbt-home`)

### Ce este instalat și configurat pe Ubuntu
1. **Rețea Wi-Fi cu IP fix:** rezervat din router (DHCP Reservation pe MAC) sau Netplan static.
2. **Pachete de bază:** `git`, `curl`, `ca-certificates`, `avahi-daemon` (pentru `http://sbt-home.local:3000`), `ufw`.
3. **Firewall (`ufw`):** porturi deschise `OpenSSH (22)` și `3000/tcp`.
4. **Docker + Docker Compose:** instalat din scriptul oficial Docker, userul `sebastian` în grupul `docker`.
5. **Acces GitHub read-only (Deploy Key):**
   - Cheie generată pe Ubuntu: `~/.ssh/matejoaca_deploy` (`.pub` adăugată în GitHub → `matejoaca` → Settings → Deploy keys, read-only).
   - Configurată în `~/.ssh/config` pentru `github.com`.
6. **Aplicația clonată în:** `~/matejoaca`
7. **Configurare `.env` (NU este pe Git):**
   ```env
   GEMINI_API_KEY=AIza...
   GEMINI_MODEL=gemini-helium
   GEMINI_TTS_MODEL=gemini-3.8-flash-lite-tts
   PORT=3000
   SESSION_SECRET=<generat cu openssl rand -hex 32>
   ALLOW_REGISTRATION=true   # pune false când vrei serverul strict privat
   COOKIE_SECURE=            # pune true când adaugi HTTPS (Cloudflare Tunnel / Caddy)
   ```
8. **Permisiuni volum persistent `./data`:**
   ```bash
   sudo chown -R 1000:1000 ~/matejoaca/data
   ```
9. **Acces de pe tablete & telefoane (Surface Pro 7, iPad, Android, Mac):**
   - `http://sbt-home.local:3000`
   - sau `http://<IP-WiFi-Ubuntu>:3000` *(vezi IP-ul cu `hostname -I` pe Ubuntu)*

---

## 5. Administrare Useri & Resetare Parolă

> **Important:** Parolele sunt stocate **hash-uite (`scrypt`)**, deci **nu** pot fi citite în clar din `data/users.json` (așa e sigur). Poți însă vedea lista de useri și **reseta parola în 5 secunde**, fără să pierzi profilurile sau steluțele copiilor.

### Pe serverul Ubuntu (`sbt-home`, în Docker)
```bash
# Vezi ce useri există:
cd ~/matejoaca
docker compose exec matejoaca node server/reset-password.mjs list

# Resetează parola unui user (ex: sebastian):
docker compose exec matejoaca node server/reset-password.mjs sebastian ParolaNoua123
```

### Pe Mac (dacă rulezi local fără Docker)
```bash
cd ~/Documents/AI-Joaca
node server/reset-password.mjs list
node server/reset-password.mjs sebastian ParolaNoua123
```

---

## 6. Comenzi Zilnice (Ops Cheat Sheet pe Ubuntu)

```bash
# Update la ultima versiune de pe GitHub (păstrează toate datele din ./data):
cd ~/matejoaca && git pull && docker compose up -d --build

# Status & Healthcheck:
docker compose ps
curl http://localhost:3000/api/health

# Loguri live / ultimele 50 linii:
docker compose logs --tail=50
docker compose logs -f

# Restart simplu (ex. după ce modifici .env):
docker compose up -d
```

---

## 7. Pași Următori (Roadmap)

1. **Testare reală cu cei doi copii (Clasa I & Clasa a III-a)** și ajustarea exercițiilor pe culegerile lor.
2. **🏆 Mod Concurs (GMJ / LuminaMath / Cangurul):** import din poză în bancă personală locală + antrenor anti-capcane.
3. **HTTPS gratuit acasă (fără port forwarding):** adăugare **Cloudflare Tunnel (`cloudflared`)** în `docker-compose.yml` + `COOKIE_SECURE=true` în `.env` (pentru cameră/microfon pe iPad/Android și acces de oriunde).
4. **Migrare AWS Free Tier** *(detalii complete în `DEPLOY.md`)*:
   - **Faza Beta (12 luni Free Tier):** EC2 `t4g.micro` / `t3.micro` (`eu-central-1`) + Docker + Caddy HTTPS + AWS Budgets alertă \$1 + backup zilnic `data/` în S3.
   - **Faza Public / Abonament (Always Free):** S3 + CloudFront + AWS Lambda + DynamoDB + SSM Parameter Store + Gemini Paid Tier + Stripe.
