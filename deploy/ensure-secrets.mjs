#!/usr/bin/env node
// Vor jedem `mw stack deploy` (docs/DEPLOYMENT.md): ergänzt in deploy/.env einmalig
// ENCRYPTION_KEYS ("k1:<base64 32 Byte>", randomBytes) und prüft das Format eines vorhandenen
// Werts. Gibt nie einen Wert aus; die Datei behält bzw. bekommt die Rechte 600.
// Aufruf: node deploy/ensure-secrets.mjs [pfad]   (Standard: deploy/.env)
import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const file = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, ".env"));
const FORMAT = /^[a-z0-9]{1,8}:[A-Za-z0-9+/]{43}=(,[a-z0-9]{1,8}:[A-Za-z0-9+/]{43}=)*$/;

if (!existsSync(file)) {
  console.error(`${file} fehlt – erst aus deploy/.env.example anlegen.`);
  process.exit(1);
}
const text = readFileSync(file, "utf8");
const line = text.split(/\r?\n/).find((l) => l.startsWith("ENCRYPTION_KEYS="));
const value =
  line
    ?.slice("ENCRYPTION_KEYS=".length)
    .trim()
    .replace(/^"(.*)"$/, "$1") ?? "";

if (value) {
  if (!FORMAT.test(value)) {
    console.error("ENCRYPTION_KEYS hat nicht das Format k1:<base64 32 Byte>[,k0:…] – Abbruch.");
    process.exit(1);
  }
  console.log("ENCRYPTION_KEYS vorhanden.");
} else {
  const fresh = `ENCRYPTION_KEYS=k1:${randomBytes(32).toString("base64")}`;
  const next = line
    ? text.replace(line, fresh)
    : `${text}${text.endsWith("\n") || text === "" ? "" : "\n"}${fresh}\n`;
  writeFileSync(file, next, { mode: 0o600 });
  console.log(
    "ENCRYPTION_KEYS erzeugt (nicht ausgegeben) – jetzt aus deploy/.env in den Passwortmanager kopieren.",
  );
}
try {
  chmodSync(file, 0o600);
} catch {
  // Windows kennt die Unix-Rechte nicht
}
