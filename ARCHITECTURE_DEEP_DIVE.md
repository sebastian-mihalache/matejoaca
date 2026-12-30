# 🧠 MateJoacă — Ghid Extins de Arhitectură & Concepte (Pentru Învățare)

> **Versiune:** `v1.2.0` • **Creat de:** Sebastian M  
> Scris special ca ghid de studiu pentru cineva cu background în **Cloud Operations** care vrea să înțeleagă *cum* și *de ce* a fost construită aplicația din punct de vedere **software engineering, securitate web, AI și infrastructură**.

---

## 1. De ce am ales această arhitectură (Decizii cheie)

### De ce Web App (PWA) și NU aplicație nativă iOS/Android/Windows?
- **Hardware constrâns:** Un Surface Pro 7 cu 4 GB RAM și un iPad vechi nu pot rula modele AI locale și suferă cu aplicații Electron grele (~500 MB RAM).
- **Zero fricțiune la update:** Modifici codul o singură dată pe server (`git pull && docker compose up -d --build`) și toate cele 5 dispozitive primesc versiunea nouă instant la refresh.
- **PWA (`public/manifest.json`):** Permite „Add to Home Screen” pe iPad/Android/Surface, arătând ca o aplicație nativă, dar consumând sub 30 MB în browser.

### De ce Node.js cu 0 dependențe externe (`package.json` fără `dependencies`)?
- În lumea JavaScript, un proiect clasic trage sute de pachete din `npm` (vulnerabilități, breaking changes, build lent în Docker).
- Node.js modern (`v22+`) include nativ tot ce ne trebuie: `node:http` (server web), `fetch` (client HTTP pentru Gemini API), `node:crypto` (`scrypt`, `HMAC`, `SHA-256`), `node:fs` (fișiere).
- **Rezultat:** Imaginea Docker se construiește în ~9 secunde, consumă **~50 MB RAM** și rulează identic pe ARM64 (Mac M1, AWS Graviton `t4g.micro`, Raspberry Pi) și x86_64 (PC vechi, AWS `t3.micro`).

```mermaid
flowchart LR
    Devices["📱 Tablete & Telefoane\n(Surface / iPad / Android)"]
    Server["🐳 Container Docker\nNode.js (server.mjs)\nPort 3000"]
    Data[("💾 Volum ./data\nusers.json\nprofiles.json\nconcursuri.json\ntts-cache/*.wav")]
    Gemini["✨ Google Gemini API\n(Tutor + Vision + TTS)"]

    Devices <-->|"HTTP / HTTPS\nJSON + WAV"| Server
    Server <--> Data
    Server <-->|"HTTPS + Failover\n(x-goog-api-key)"| Gemini
```

---

## 2. Cel mai important principiu în aplicații AI: Determinism + LLM

O greșeală clasică a aplicațiilor AI pentru școală este să lași LLM-ul să inventeze exercițiile și să verifice calculele. LLM-urile sunt probabilistice și pot greși ocazional la aritmetică sau pot introduce metode din clase mai mari (ex. ecuații cu `x` în Clasa a III-a).

**Cum am rezolvat în MateJoacă (arhitectură hibridă):**
1. **Cod determinist (`server/exercise-engine.mjs`):**
   - Generează numerele și calculează răspunsul exact prin matematică pură în JavaScript → **0% halucinații la exerciții și verificare**.
   - Returnează și structura de date pentru widget-urile vizuale (ex. `{ type: "figurativa", rows: [{ label: "Ana", segments: 1 }, { label: "Matei", segments: 3 }] }`), pe care browserul o desenează grafic.
2. **Knowledge Base structurat (`curriculum/ro-math-0-4.json`):**
   - Conține explicit `allowedMethods` și `forbiddenMethods` pentru fiecare clasă (0–IV).
3. **LLM Grounded (`server/ai-tutor.mjs`):**
   - Primește **dinamic** în `system_instruction` exact regulile clasei copilului activ.
   - Îi dăm AI-ului ceea ce face cel mai bine: **empatie, explicații în română naturală, analogii pe tema preferată a copilului, citire de poze cu scris de mână și structurare de probleme de concurs**.

---

## 3. Cum funcționează Securitatea & Autentificarea (`server/auth.mjs`)

### A. De ce NU putem citi parola în clar (`scrypt` + Salt)
Când un părinte creează un cont sau setează un PIN de 4 cifre:
1. Generăm un **salt aleator** de 16 bytes (`crypto.randomBytes(16)`), unic pentru fiecare utilizator.
2. Calculăm `crypto.scryptSync(parola, salt, 64)` — o funcție criptografică **încetinită intenționat (memory-hard)**, greu de spart prin brute-force chiar dacă cineva ar fura fișierul `users.json`.
3. Salvăm doar `salt:hash`. La login, re-calculăm hash-ul parolei introduse cu același salt și comparăm cu `crypto.timingSafeEqual()` (care previne atacurile de tip *timing attack*, măsurând același timp indiferent unde diferă caracterele).

### B. Cum funcționează Sesiunea pe 30 de zile (Cookie semnat HMAC-SHA256)
- În loc să ținem o tabelă de sesiuni în memorie (care s-ar șterge la fiecare `docker compose restart`!), semnăm un mic payload JSON `{ uid, username, exp }` cu o cheie secretă (`SESSION_SECRET`) folosind **HMAC-SHA256**.
- Cookie-ul trimis browserului are 3 flag-uri esențiale de securitate:
  - **`HttpOnly`**: JavaScript-ul din pagină NU poate citi cookie-ul (protecție împotriva furtului prin XSS).
  - **`SameSite=Lax`**: protejează împotriva atacurilor CSRF din alte site-uri.
  - **`Secure`** *(activat automat când `COOKIE_SECURE=true` sau când un reverse proxy trimite header-ul `X-Forwarded-Proto: https`)*: browserul trimite cookie-ul exclusiv prin conexiune criptată HTTPS.
- **Avantaj Cloud Ops:** Dacă vreodată rulezi 2–3 containere în paralel în AWS (ECS / Lambda) cu același `SESSION_SECRET`, sesiunea utilizatorului este validă pe orice instanță (stateless auth)!

### C. Izolarea datelor (Multi-Tenancy simplu)
- Fiecare profil de copil are un `ownerId` (ID-ul contului de părinte).
- Pe server, **fiecare** rută protejată verifică `p.ownerId === user.id` (niciodată nu avem încredere doar în ce trimite browserul!).
- La banca de concursuri (`data/concursuri.json`), fiecare problemă are `visibility: "private"` (vizibilă doar dacă `ownerId === user.id`) sau `visibility: "shared"` (vizibilă pentru toți utilizatorii, generată ca variantă 100% originală pentru a evita problemele de copyright).

---

## 4. Cum funcționează AI-ul, Failover-ul și Cache-ul TTS (`server/ai-tutor.mjs`)

### A. Failover automat pe lanț de modele (Circuit-breaker / Retry pattern)
Ai văzut live în testare că `gemini-helium` a întors `HTTP 503 (high demand)`. Într-un sistem rezilient:
- Definim o listă ordonată de modele compatibile:
  - Tutor / Scanner: `gemini-helium` → `gemini-4-hydrogen` → `gemini-3.5-flash-lite` → `gemini-3.1-flash-lite`
  - Voce TTS: `gemini-3.8-flash-lite-tts` → `gemini-3.8-flash-tts` → fallback browser local
- Dacă un model răspunde cu `429` (rate limit), `500/502/503/504` (erori tranzitorii) sau `404`, serverul așteaptă ~500 ms și încearcă automat următorul model — utilizatorul (copilul) nici nu simte că a fost o problemă!
- **Detaliu subtil:** Când trecem pe un model de rezervă, **nu** mai trimitem `previous_interaction_id` creat pe primul model, ca să evităm erori `400` cross-model.

### B. Compresie poze pe client (înainte de upload)
O poză de pe telefon/iPad are 4–8 MB (4000×3000 px). Dacă o trimiți brută:
- Încarcă greu pe Wi-Fi, consumă RAM pe iPad vechi și costă mai mulți tokeni/timp la Gemini.
- În `public/app.js` (`compressImageFile`), redimensionăm poza în browser într-un `<canvas>` invizibil la **max 1024px** JPEG (`0.82` calitate) → scade de la **5 MB la ~120 KB**, păstrând scrisul de mână perfect lizibil!

### C. Content-Addressed Caching pentru Gemini TTS (`SHA-256`)
- Generarea vocii cu AI durează ~1–2 secunde și consumă un apel API.
- Pentru a face aplicația rapidă și economică, calculăm un hash **SHA-256** din `(model + voce + stil + text)` și salvăm audio-ul WAV în `data/tts-cache/<hash>.wav`.
- A doua oară când aplicația spune *„Bravo! Răspuns corect!”* sau copilul reascultă enunțul, serverul găsește fișierul pe disk (**Cache HIT**, header `X-TTS-Cache: HIT`) și îl livrează în **< 5 ms**, cu **0 apeluri la Google**!
- Cache-ul se auto-curăță când depășește 200 de fișiere (eviction pe baza celei mai vechi date de modificare — *LRU/oldest-first*), ca să nu umple niciodată discul serverului.

### D. Structured Output (Poză → JSON → Exercițiu interactiv)
Pentru **Mod Concurs**, îi cerem lui Gemini să răspundă strict în format JSON (`title, prompt, choices, answer, trapWarning, hints, explanation, parentTip`). În `parseJsonFromModelText()` curățăm eventualele blocuri markdown ```` ```json ... ``` ```` și validăm/sanitizăm fiecare câmp înainte de salvare, astfel încât un răspuns imperfect al modelului să nu strice niciodată baza de date.

---

## 5. Cum funcționează Frontend-ul & Printarea (`public/`)

- **Zero build step (Vanilla JS + CSS):** Nu ai Webpack, Babel sau Vite; poți inspecta exact codul care rulează în browser cu *Inspect Element*, iar sintaxa conservatoare (`var`, `function`) garantează compatibilitatea inclusiv pe Safari de pe iPad-uri vechi.
- **Caietul cu pătrățele (`<canvas>`):** Ascultă atât evenimente de mouse (`mousedown/move/up`) cât și touch/stylus (`touchstart/move/end` cu `{ passive: false }` și CSS `touch-action: none` ca pagina să nu facă scroll în timp ce copilul scrie). Când apeși *„Verifică ciorna cu AI”*, combinăm fundalul alb cu liniile desenate și exportăm un JPEG pe care îl trimitem la Gemini Vision!
- **Fișe Printabile (`@media print`):** În loc să instalăm biblioteci grele de generare PDF pe server (gen Puppeteer/Chromium, care consumă 400 MB!), deschidem o fereastră curată HTML cu CSS `@media print` și `page-break-before: always` pentru **Baremul Părintelui** — browserul generează PDF nativ impecabil cu 0 KB extra pe server.

---

## 6. Infrastructură: Docker, Permisiuni Linux & Cloud

### De ce a fost nevoie de `chown -R 1000:1000 ~/matejoaca/data` pe Ubuntu?
- În `Dockerfile`, rulăm Node ca user non-root `USER node` (care are **UID 1000** în imaginea Alpine) — best practice de securitate, ca un eventual atac în aplicație să nu aibă drepturi de `root`.
- Când Docker montează un folder nou `./data:/app/data` care nu exista pe host, daemon-ul Docker îl creează ca `root:root` (`755`), iar userul `node` (UID 1000) primește `EACCES`. Rulând `chown -R 1000:1000`, aliniem proprietarul folderului de pe host cu UID-ul procesului din container.

### De ce Deploy Key read-only pe Ubuntu (și nu cheia personală de pe Mac)?
- **Principiul privilegiului minim (Least Privilege):** Serverul Ubuntu are nevoie doar să **citească** (`git pull`) repo-ul `matejoaca`, nu să facă push și nu să aibă acces la celelalte repo-uri ale tale. Dacă serverul ar fi compromis, atacatorul nu poate modifica codul de pe GitHub.

### De ce Cloudflare Tunnel vs Port Forwarding în Router?
- **Port forwarding clasic:** Expui IP-ul casei pe internet, trebuie să gestionezi IP dinamic (DDNS), porturile 80/443 deschise în router și firewall.
- **Cloudflare Tunnel (`cloudflared`):** Containerul din rețeaua ta inițiază o conexiune **outbound** criptată către Cloudflare. **0 porturi deschise în router**, protecție DDoS gratuită și **HTTPS automat** (necesar pe iPad/Android pentru cameră și microfon).

### Cum ar arăta migrarea la AWS Serverless (pentru produs public cu abonamente)
Datorită separării curate a fișierelor pe care am făcut-o din prima zi:
- `public/*` → **Amazon S3 + CloudFront** (static, cost ~\$0).
- `server/exercise-engine.mjs`, `server/ai-tutor.mjs`, `server/auth.mjs` → **rămân aproape identice** într-o funcție **AWS Lambda**.
- Singurul strat pe care îl înlocuiești la scalare mare este persistența JSON (`readStore/writeStore` din `server.mjs`) cu **Amazon DynamoDB** (sau **Supabase/PostgreSQL**) + webhook **Stripe** pentru abonamente!
