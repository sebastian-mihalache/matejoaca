# 🦊 MateJoacă `v1.3.0` — Rezumat Scurt & Cheat Sheet Ops

> **Creat de:** Sebastian M  
> **Documente surori:**
> - Pentru a învăța *cum* și *de ce* funcționează tehnic fiecare piesă → vezi **[ARCHITECTURE_DEEP_DIVE.md](ARCHITECTURE_DEEP_DIVE.md)**
> - Ghid simplu pentru părinți & copii (fără jargon tehnic) → vezi **[GHID_PARINTI.md](GHID_PARINTI.md)**
> - Ghid complet Docker / Cloudflare Tunnel / AWS Free Tier → vezi **[DEPLOY.md](DEPLOY.md)**

---

## 1. Ce avem gata și funcțional (`v1.3.0`)

| Modul | Ce face | Fișiere |
| :--- | :--- | :--- |
| **Programă RO 0–IV** | OMEN 3418/2013 & 5003/2014, 25 lecții, reguli Ce DA / Ce NU (fără ecuații cu `x`) | `curriculum/ro-math-0-4.json` |
| **Exerciții & Vizualizări** | Generator determinist (merge și offline), zeci/unități, cutia lui 10, balanță, metoda figurativă, fracții, perimetru/arie | `server/exercise-engine.mjs` |
| **Caiet & Motivație** | Caiet cu pătrățele (touch/stylus → trimite la AI), sesiuni de 6 exerciții, **confetti & trofee/insigne** | `public/index.html`, `public/app.js` |
| **Tutor AI & Mod Părinte** | Socratic (pași mici), Mod Părinte 30s, citire poze teme, **failover automat** pe 4 modele Gemini | `server/ai-tutor.mjs` |
| **Voce Naturală Gemini TTS** | `gemini-3.8-flash-lite-tts` + selector 6 voci + **cache WAV local** (`data/tts-cache/`) + fallback local | `server/ai-tutor.mjs`, `server/server.mjs` |
| **🏆 Pregătire Concursuri** | Antrenament + **Simulare Test/Concurs** (5/8/10 întrebări, cronometru, punctaj 0–100, print barem) + scan poză & **Remix AI** | `server/competitions.mjs`, `server/ai-tutor.mjs` |
| **🛠️ Zona Administrator** | Rol Admin (primul user / `ADMIN_USERS`), upload multiplu PDF/Poze/DOCX/TXT **pe clase sau „la grămadă” (auto-detect clasă)**, citire AI & generare automată de probleme/teste | `server/materials.mjs`, `server/server.mjs` |
| **🔐 Auth, PIN & Backup** | User părinte (`scrypt` + cookie `HttpOnly` 30 zile), onboarding pe clasă, **PIN 4 cifre**, Export/Import JSON, CLI reset parolă | `server/auth.mjs`, `server/reset-password.mjs` |
| **🖨️ Raport & Fișe Print** | Statistici copil + generator fișe 6/8/10 exerciții cu pătrățele și barem separat pe pagina 2 | `server/server.mjs`, `public/app.js` |
| **🐳 Infra & Cloud** | Zero dependențe npm (~50 MB RAM), `Dockerfile` multi-arch, `docker-compose.yml` + Cloudflare Tunnel / Caddy | `Dockerfile`, `docker-compose.yml` |

---

## 2. Infrastructura Actuală

- **Dev (Mac M1):** `~/Documents/AI-Joaca` (SSH key: `~/.ssh/cheiegit`)
- **GitHub (Private):** `git@github.com:sebastian-mihalache/matejoaca.git` (`main`)
- **Server Acasă:** Ubuntu Server **`sbt-home`** (Wi-Fi IP fix, Docker + Compose, `avahi-daemon`, UFW `22` & `3000`, Deploy Key read-only `~/.ssh/matejoaca_deploy`)
- **Acces pe Wi-Fi:** `http://sbt-home.local:3000` sau `http://<IP-UBUNTU>:3000`

---

## 3. Cheat Sheet Zilnic (Copy-Paste)

### Push de pe Mac (după modificări)
```bash
cd ~/Documents/AI-Joaca
git add .
git commit -m "Descriere modificare"
git push
```

### Update pe Ubuntu (`sbt-home`) — datele din `./data` rămân intacte
```bash
cd ~/matejoaca && git pull && docker compose up -d --build
curl http://localhost:3000/api/health
```

### Administrare Useri & Resetare Parolă (Ubuntu)
```bash
docker compose exec matejoaca node server/reset-password.mjs list
docker compose exec matejoaca node server/reset-password.mjs <username> <parola_noua>
```

### Loguri & Troubleshooting (Ubuntu)
```bash
docker compose ps
docker compose logs --tail=50
```
