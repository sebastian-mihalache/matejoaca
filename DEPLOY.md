# 🚀 Ghid Export, Server Propriu & AWS Free Tier — MateJoacă

Proiectul are **0 dependențe externe npm**, consumă **~50 MB RAM** și rulează identic pe **Mac M1**, un **server Linux acasă / mini-PC** sau în **AWS Free Tier** (inclusiv ARM64 Graviton).

---

## 1. Export & Migrare Date (de pe Mac pe noul server)

Ai două variante simple ca să nu pierzi progresul copiilor:
- **Varianta din browser (1 click):** Intră în **Mod Părinte → Cont Părinte & Export** → **⬇️ Exportă backup (JSON)**. Pe noul server, creezi contul de părinte și apeși **⬆️ Importă backup**.
- **Varianta Ops (folder complet):** Copiezi direct folderul `data/` (`users.json`, `profiles.json`, `.session_secret`, `tts-cache/`) pe noul server.

---

## 2. Ce pui pe serverul tău dedicat (PC vechi / Mini-PC / VPS)

### Cerințe minime reale
- **CPU:** 1 vCPU / orice procesor (x86_64 sau ARM64 / Raspberry Pi 4–5)
- **RAM:** 512 MB – 1 GB (aplicația folosește ~40–60 MB RAM)
- **Disk:** 1–2 GB liber (codul + cache audio WAV auto-curățat la max 200 fișiere)

### Stack recomandat pe server
1. **OS:** Ubuntu Server 24.04 LTS (sau Debian 12)
2. **Runtime:** **Docker + Docker Compose** (cel mai curat pentru update-uri din Git și rollback)
3. **HTTPS gratuit** (obligatoriu ca iPad/Android să permită cameră/microfon din browser):
   - **Dacă serverul e acasă (fără IP static / fără port forwarding):** **Cloudflare Tunnel (`cloudflared`)** — 100% gratuit, HTTPS automat, zero porturi deschise în router!
   - **Dacă ai IP public / VPS:** decomentează serviciul **Caddy** din `docker-compose.yml` — primești certificat Let's Encrypt automat cu 1 singură linie.

### Pași de deploy cu Docker pe serverul tău
```bash
git clone <repo-ul-tau> matejoaca
cd matejoaca
cp .env.example .env
nano .env
# Adaugă: GEMINI_API_KEY=..., SESSION_SECRET=$(openssl rand -hex 32)
# Opțional: ALLOW_REGISTRATION=false (după ce îți creezi contul)

docker compose up -d --build
docker compose logs -f
```

Verificare healthcheck:
```bash
curl http://localhost:3000/api/health
```

### HTTPS gratuit acasă în 5 minute cu Cloudflare Tunnel (fără port forwarding!)
1. Creează un cont gratuit Cloudflare și intră în **Zero Trust → Networks → Tunnels → Create a tunnel → Cloudflared**.
2. Copiază **Token-ul** tunelului (șirul de după `--token ...`) și pune-l în `~/matejoaca/.env`:
   ```env
   CLOUDFLARE_TUNNEL_TOKEN=eyJh...tokenul_tau
   COOKIE_SECURE=true
   ```
3. În Cloudflare, la **Public Hostname** al tunelului, setează:
   - Subdomain + Domain (ex. `mate.domeniul-tau.ro`)
   - Service: **HTTP** → URL: **`matejoaca:3000`** *(numele containerului din rețeaua Docker!)*
4. Decomentează blocul `cloudflared:` din `docker-compose.yml` și rulează:
   ```bash
   docker compose up -d
   ```
5. Gata! Ai HTTPS automat din browser oriunde (acasă sau la bunici), iar pe iPad/Android merg nativ camera și microfonul, fără niciun port deschis în router.

---

## 3. Deploy în AWS Free Tier (Cloud Ops Edition)

> **⚠️ Regula #0 în AWS:** Înainte să pornești orice resursă, creează în **AWS Budgets** un **Zero-Spend Budget** (alertă pe email la `$0.01` / `$1`). Așa ai zero surprize la factură.

### Varianta A — Cea mai simplă acum: AWS EC2 Free Tier (12 luni gratis)
- **Instanță:** `t3.micro` (x86) sau `t4g.micro` (ARM64 Graviton — foarte eficientă, Free Tier 750h/lună)
- **Regiune:** `eu-central-1` (Frankfurt) — latență foarte mică din România (~25–35 ms)
- **Storage:** 15–20 GB `gp3` EBS (Free Tier oferă până la 30 GB EBS)
- **OS:** Ubuntu 24.04 LTS sau Amazon Linux 2023
- **Securitate (Best Practice Ops):**
  - Security Group: deschide **doar `80` și `443`** către `0.0.0.0/0` (NU expune portul `3000` și NU lăsa portul `22` deschis la toată lumea — folosește **AWS Systems Manager Session Manager** sau SSH restricționat la IP-ul tău).
  - Instalează Docker + Docker Compose, clonează repo-ul și activează blocul **Caddy** din `docker-compose.yml` cu un domeniu gratuit (**DuckDNS**) sau domeniul tău `.ro` (cu `COOKIE_SECURE=true` în `.env`).
- **Backup automat gratis:** Un cron job zilnic care copiază `data/profiles.json` și `data/users.json` într-un bucket **Amazon S3** privat (Free Tier: 5 GB) cu `aws s3 cp`.

### Varianta B — AWS Always Free (Serverless — pentru când expiră 12 luni sau vrei SaaS public)
Dacă după faza de test cu copiii vrei să îl deschizi public cu abonamente și cost \$0 la trafic mic (fără server de administrat):
- **Frontend (`public/`):** **Amazon S3 + CloudFront** (Always Free: 1 TB transfer/lună, HTTPS gratuit via ACM).
- **Backend API (`server/`):** **AWS Lambda + API Gateway / Lambda Function URL** (Always Free: 1 milion request-uri/lună). Codul din `exercise-engine.mjs`, `ai-tutor.mjs` și `auth.mjs` este modular și intră direct într-un handler Lambda!
- **Bază de date:** **Amazon DynamoDB** (Always Free: 25 GB stocare, 25 WCU / 25 RCU — înlocuiește doar funcțiile `readStore/writeStore` și `readUsersStore/writeUsersStore` din `server.mjs`).
- **Secrete:** **AWS Systems Manager Parameter Store** (Standard tier = Always Free) pentru `GEMINI_API_KEY` și `SESSION_SECRET`.
- **Plăți abonament (ulterior):** **Stripe Checkout + Webhook** pe o rută Lambda.

---

## 4. Checklist rapid înainte să deschizi serverul la prieteni / alți părinți
1. Setează `SESSION_SECRET` generat aleator (`openssl rand -hex 32`).
2. Activează HTTPS (`COOKIE_SECURE=true` în `.env`).
3. Dacă e doar pentru familia ta, după ce îți creezi contul de părinte, setează `ALLOW_REGISTRATION=false` și repornește containerul.
4. Dacă inviți și alți părinți, treci cheia `GEMINI_API_KEY` pe **Pay-as-you-go (Paid Tier)** în Google AI Studio (datele nu sunt folosite pentru antrenare și rate limits sunt mari, la cost de câțiva cenți/copil/lună).
