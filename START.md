# 🚀 Ghid Rapid de Pornire — MateJoacă (Mac M1)

Acest fișier conține pașii exacți pentru a porni aplicația, a conecta tabletele copiilor, a activa AI-ul gratuit și a urca proiectul pe Git.

---

## 1. Pornirea aplicației pe Mac M1

Deschide **Terminal** și rulează:

```bash
cd ~/Documents/AI-Joaca
./start.sh
```

Vei vedea în terminal două linkuri, de exemplu:
- **Pe acest Mac:** `http://localhost:3000`
- **Pe tablete / telefoane (Wi-Fi):** `http://192.168.x.x:3000`

> Pentru a opri aplicația: apasă `Ctrl + C` în fereastra de Terminal.

---

## 2. Conectarea dispozitivelor (Surface Pro 7, iPad vechi, Android, telefoane)

1. Asigură-te că tableta/telefonul este pe **același Wi-Fi** cu Mac-ul.
2. Deschide browserul (**Safari** pe iPad, **Edge/Chrome** pe Surface, **Chrome** pe Android).
3. Scrie linkul `http://192.168.x.x:3000` afișat în Terminal (sau îl găsești și în tab-ul **Mod Părinte** din aplicație).
4. *(Opțional)* Adaugă aplicația pe ecranul principal ca iconiță:
   - **iPad (Safari):** butonul **Share** (pătratul cu săgeată sus) → **Add to Home Screen**.
   - **Android (Chrome):** meniul `⋮` → **Add to Home screen / Install app**.
   - **Windows Surface (Edge/Chrome):** iconița de instalare din dreapta barei de adrese.

> **Sfat:** Exercițiile din **Exersează**, **Caietul cu pătrățele**, **Citirea cu voce** și **Recapitulare** merg **100% fără cheie AI**!

---

## 3. Activarea Tutorului AI, Mod Părinte & Poze din Teme (Gratuit)

1. Intră pe [Google AI Studio — API Keys](https://aistudio.google.com/apikey) și generează o cheie gratuită (**Create API Key**).
2. În Terminal, în folderul proiectului:
   ```bash
   cd ~/Documents/AI-Joaca
   cp .env.example .env
   open -e .env
   ```
3. Lipește cheia ta după `GEMINI_API_KEY=` și salvează (`Cmd + S`):
   ```env
   GEMINI_API_KEY=AIza...cheia_ta_aici
   GEMINI_MODEL=gemini-helium
   GEMINI_TTS_MODEL=gemini-3.8-flash-lite-tts
   PORT=3000
   ```
4. Repornește aplicația (`Ctrl + C`, apoi `./start.sh`).
   În terminal va apărea: `Gemini AI: ✅ Configurat (gemini-helium)`.
   Vocea naturală **Google Gemini TTS** se activează automat (poți alege vocea preferată: *Kore, Aoede, Leda, Sulafat, Puck, Zephyr* din **Mod Părinte → Setări Voce**).

---

## 4. Personalizare pentru cei doi copii

1. Deschide aplicația și intră pe tab-ul **👨‍👩‍👧‍👦 Mod Părinte**.
2. La **Profiluri Copii**, apasă **Editează** pe `Elev Clasa I` și `Elev Clasa a III-a`:
   - Pune numele/poreclele copiilor.
   - Alege tema lor preferată (*LEGO, Minecraft, Fotbal, Animale, Spațiu*) — problemele de matematică se vor adapta automat cu obiectele care le plac!
   - Alege avatarul preferat.

---

## 5. Salvare în Git (GitHub / GitLab)

Fișierele `.env` (cheia API) și `data/` (progresul copiilor) sunt deja protejate în `.gitignore` și NU vor fi urcate pe Git.

```bash
cd ~/Documents/AI-Joaca
git init
git add .
git commit -m "Initial MateJoaca RO 0-4 math tutor MVP"
```

Apoi conectează la repository-ul tău gol creat pe GitHub/GitLab:
```bash
git branch -M main
git remote add origin https://github.com/<user-ul-tau>/<nume-repo>.git
git push -u origin main
```

---

## 6. Unde sunt fișierele proiectului

- `curriculum/ro-math-0-4.json` — Programa oficială România (Clasele 0–IV) + metode permise/interzise.
- `server/exercise-engine.mjs` — Generatorul determinist de exerciții și vizualizări.
- `server/ai-tutor.mjs` — Integrarea cu Gemini AI (Mod Copil Socratic + Mod Părinte + Poze).
- `server/server.mjs` — Serverul local Node.js (0 dependențe externe).
- `public/` — Interfața web (PWA) pentru copii și părinți.
- `data/profiles.json` — Progresul, steluțele și greșelile copiilor (creat automat la pornire).
