#!/usr/bin/env node
// Lizenzhinweise für alles, was in einem Image ausgeliefert wird (THIRD-PARTY-NOTICES.md im Repo).
// Schreibt je Paket Name, Version, Lizenz, Herkunft und die Lizenz-/NOTICE-Texte.
//
//   node scripts/drittlizenzen.mjs <ausgabe.txt> [--pnpm <licenses.json>] [Ordner …]
//
// --pnpm: Ausgabe von `pnpm --filter <app> licenses list --prod --json` – alle Pakete, die die App
// ausliefert, auch die, die Next.js in den Server-Code bündelt. Die Texte kommen aus der
// vollständigen Installation (der Standalone-Ordner von Next.js enthält keine Lizenzdateien).
// Ordner: werden nach Paketen durchsucht (z. B. npm und corepack des Basis-Images).
//
// Ohne Abhängigkeiten, damit es in jeder Build-Stufe läuft.
import {
  existsSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

const [out, ...rest] = process.argv.slice(2);
const pnpmIndex = rest.indexOf("--pnpm");
const pnpmJson = pnpmIndex >= 0 ? rest[pnpmIndex + 1] : null;
const roots = rest.filter((_, i) => pnpmIndex < 0 || (i !== pnpmIndex && i !== pnpmIndex + 1));
if (!out || (roots.length === 0 && !pnpmJson)) {
  console.error(
    "Aufruf: node scripts/drittlizenzen.mjs <ausgabe.txt> [--pnpm <licenses.json>] [Ordner …]",
  );
  process.exit(1);
}

// Standardtexte für Pakete, die ihren Lizenztext nicht mitliefern (scripts/lizenztexte/)
const STANDARD_TEXTS = path.join(path.dirname(new URL(import.meta.url).pathname), "lizenztexte");
const appendedStandard = new Set();

const LICENSE_FILE = /^(licen[cs]e|copying|notice|authors|third[-_]party[-_]notices)([.-].*)?$/i;
const packages = new Map(); // name@version → { name, version, license, source, dir }
const seenDirs = new Set();

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function repoUrl(pkg) {
  const repo = typeof pkg.repository === "string" ? pkg.repository : pkg.repository?.url;
  const url = repo ?? pkg.homepage ?? "";
  return url
    .replace(/^git\+/, "")
    .replace(/^git:\/\//, "https://")
    .replace(/\.git$/, "")
    .replace(/^github:/, "https://github.com/");
}

function licenseOf(pkg) {
  if (typeof pkg.license === "string") return pkg.license;
  if (pkg.license?.type) return pkg.license.type;
  if (Array.isArray(pkg.licenses)) return pkg.licenses.map((l) => l.type ?? l).join(" OR ");
  return "unbekannt (siehe Lizenztext)";
}

function visit(dir) {
  let real;
  try {
    real = realpathSync(dir);
  } catch {
    return;
  }
  if (seenDirs.has(real)) return;
  seenDirs.add(real);

  const pkg = readJson(path.join(real, "package.json"));
  // Nur echte Pakete (Name und Version), nicht Unterordner mit {"type":"module"}
  if (pkg?.name && pkg.version) {
    // pnpm legt Abhängigkeiten als Geschwister ab (…/.pnpm/x@1/node_modules/{x,y}) – mit ansehen
    const parent = path.dirname(pkg.name.startsWith("@") ? path.dirname(real) : real);
    if (path.basename(parent) === "node_modules") visit(parent);
  }
  if (pkg?.name && pkg.version && !pkg.name.startsWith("@wawisys/")) {
    const key = `${pkg.name}@${pkg.version}`;
    if (!packages.has(key)) {
      packages.set(key, {
        name: pkg.name,
        version: pkg.version,
        license: licenseOf(pkg),
        source: repoUrl(pkg),
        dir: real,
      });
    }
  }

  let entries;
  try {
    entries = readdirSync(real, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = path.join(real, entry.name);
    const isDir = entry.isDirectory() || (entry.isSymbolicLink() && safeIsDir(full));
    if (isDir && entry.name !== ".bin") visit(full);
  }
}

function safeIsDir(p) {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function licenseTexts(dir) {
  let names;
  try {
    names = readdirSync(dir)
      .filter((n) => LICENSE_FILE.test(n))
      .sort();
  } catch {
    return [];
  }
  return names
    .filter((n) => statSync(path.join(dir, n)).isFile())
    .map((n) => ({ file: n, text: readFileSync(path.join(dir, n), "utf8").trim() }));
}

if (pnpmJson) {
  for (const entries of Object.values(readJson(pnpmJson) ?? {})) {
    for (const e of entries) {
      e.versions.forEach((version, i) => {
        const dir = e.paths?.[i] ?? e.paths?.[0] ?? "";
        const pkg = readJson(path.join(dir, "package.json")) ?? {};
        const key = `${e.name}@${version}`;
        if (!e.name.startsWith("@wawisys/") && !packages.has(key)) {
          packages.set(key, {
            name: e.name,
            version,
            license: e.license ?? licenseOf(pkg),
            source: repoUrl(pkg) || e.homepage || "",
            dir,
          });
        }
      });
    }
  }
}
for (const root of roots) if (existsSync(root)) visit(root);

const list = [...packages.values()].sort((a, b) =>
  a.name === b.name ? a.version.localeCompare(b.version) : a.name.localeCompare(b.name),
);

const lines = [
  "Lizenzhinweise zu Software Dritter in diesem Image",
  "=================================================",
  "",
  "wawisys selbst steht unter der GNU Affero General Public License v3.0 (LICENSE-wawisys.txt).",
  "Die folgenden Pakete sind mit ihren eigenen Lizenzen enthalten. Pakete des Betriebssystems",
  "(Alpine Linux) stehen in alpine-pakete.txt. Quellcode der GPL- und LGPL-Teile: siehe",
  "https://github.com/wawisys/wawisys/blob/main/THIRD-PARTY-NOTICES.md (schriftliches Angebot).",
  "",
  `Pakete: ${list.length}`,
  "",
];

for (const p of list) {
  lines.push("-".repeat(78), `${p.name} ${p.version}`, `Lizenz: ${p.license}`);
  if (p.source) lines.push(`Herkunft: ${p.source}`);
  // libvips von sharp: gebündelte Bibliotheken mit Versionen und Quellcode-Verweis
  const versions = readJson(path.join(p.dir, "versions.json"));
  if (p.name.startsWith("@img/sharp-libvips-") && versions) {
    lines.push(
      "Enthält vorkompilierte Bibliotheken (u. a. libvips, LGPL-3.0-or-later):",
      ...Object.entries(versions).map(([lib, v]) => `  ${lib} ${v}`),
      `Quellcode und Build-Skripte: https://github.com/lovell/sharp-libvips/tree/v${p.version}`,
      `Lizenzen der gebündelten Bibliotheken: https://github.com/lovell/sharp-libvips/blob/v${p.version}/THIRD-PARTY-NOTICES.md`,
    );
  }
  const texts = licenseTexts(p.dir);
  for (const { file, text } of texts) lines.push("", `[${file}]`, text);
  if (texts.length === 0) {
    if (/LGPL-3\.0/.test(p.license)) {
      lines.push("", "Lizenztexte: LGPL-3.0 und GPL-3.0 am Ende dieser Datei.");
      appendedStandard.add("LGPL-3.0").add("GPL-3.0");
    } else if (/Apache-2\.0/.test(p.license)) {
      lines.push("", "Lizenztext: Apache-2.0 am Ende dieser Datei.");
      appendedStandard.add("Apache-2.0");
    } else {
      lines.push(
        "",
        "Das Paket liefert keinen eigenen Lizenztext mit; maßgeblich ist die Herkunft oben.",
      );
    }
  }
  lines.push("");
}

for (const id of appendedStandard) {
  lines.push(
    "=".repeat(78),
    id,
    "=".repeat(78),
    readFileSync(path.join(STANDARD_TEXTS, `${id}.txt`), "utf8"),
  );
}

writeFileSync(out, lines.join("\n") + "\n");
console.log(`${list.length} Pakete → ${out}`);
