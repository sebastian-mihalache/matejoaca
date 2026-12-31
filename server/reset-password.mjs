#!/usr/bin/env node
// Utility to list parent users or reset a parent's password safely (without losing kids' data)
// Usage:
//   node server/reset-password.mjs list
//   node server/reset-password.mjs <username> <newPassword>

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { hashPassword } from "./auth.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT_DIR, "data"));
const USERS_FILE = path.join(DATA_DIR, "users.json");

if (!fs.existsSync(USERS_FILE)) {
  console.log(`Nu există încă niciun utilizator salvat în ${USERS_FILE}.`);
  process.exit(0);
}

const store = JSON.parse(fs.readFileSync(USERS_FILE, "utf8"));
const users = store.users || [];

const [, , arg1, arg2] = process.argv;

if (!arg1 || arg1 === "list") {
  console.log(`Utilizatori părinte (${USERS_FILE}):`);
  for (const u of users) {
    console.log(`  - username: ${u.username} | role: ${u.role || "parent"} | displayName: ${u.displayName || "-"} | id: ${u.id}`);
  }
  console.log("\nPentru resetare parolă: node server/reset-password.mjs <username> <parola_noua>");
  console.log("Pentru rol admin:       node server/reset-password.mjs admin <username>");
  process.exit(0);
}

if (arg1 === "admin") {
  const target = String(arg2 || "").trim().toLowerCase();
  const u = users.find((x) => x.username === target);
  if (!u) {
    console.error(`Utilizatorul "${target}" nu a fost găsit.`);
    process.exit(1);
  }
  u.role = "admin";
  fs.writeFileSync(USERS_FILE, JSON.stringify(store, null, 2), "utf8");
  console.log(`✅ Utilizatorul "${target}" are acum rol de Administrator!`);
  process.exit(0);
}

const targetUsername = arg1.trim().toLowerCase();
const newPassword = String(arg2 || "");

if (newPassword.length < 4) {
  console.error("Eroare: Parola nouă trebuie să aibă cel puțin 4 caractere.");
  process.exit(1);
}

const user = users.find((u) => u.username === targetUsername);
if (!user) {
  console.error(`Utilizatorul "${targetUsername}" nu a fost găsit. Rulează cu "list" ca să vezi userii.`);
  process.exit(1);
}

user.passwordHash = hashPassword(newPassword);
fs.writeFileSync(USERS_FILE, JSON.stringify(store, null, 2), "utf8");
console.log(`✅ Parola pentru "${targetUsername}" a fost resetată cu succes!`);
