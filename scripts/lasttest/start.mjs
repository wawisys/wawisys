#!/usr/bin/env node
/*
 * Startet die gebaute Storefront (standalone) gegen wawisys_last auf Port 3201, führt k6 aus und
 * beendet sie wieder. Vorher: db.sh, daten.mjs und `pnpm --filter @wawisys/storefront build`.
 *
 *   node scripts/lasttest/start.mjs MODE=alle STUFEN=4,8,12,16
 *   node scripts/lasttest/start.mjs MODE=heiss
 */
import { spawn, spawnSync } from "node:child_process";
import { cpSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(HERE, "../../apps/storefront");
const STANDALONE = path.join(APP, ".next/standalone/apps/storefront");

// IDs der Server-Aktionen ändern sich mit jedem Build – aus dem Manifest lesen
const manifest = JSON.parse(
  readFileSync(path.join(APP, ".next/server/server-reference-manifest.json"), "utf8"),
);
const actionId = (name) => {
  const hit = Object.entries(manifest.node).find(([, v]) => v.exportedName === name);
  if (!hit) throw new Error(`Server-Aktion ${name} nicht im Build`);
  return hit[0];
};
cpSync(path.join(APP, ".next/static"), path.join(STANDALONE, ".next/static"), { recursive: true });

const server = spawn("node", ["server.js"], {
  cwd: STANDALONE,
  stdio: "ignore",
  env: {
    ...process.env,
    PORT: "3201",
    HOSTNAME: "0.0.0.0",
    NODE_ENV: "production",
    DATABASE_URL: "postgres://wawisys_app:wawisys_app@localhost:5462/wawisys_last",
    PAYMENT_SECRET: "lokal-nur-fuer-entwicklung-mindestens-32-zeichen-zahlung",
  },
});
try {
  for (let i = 0; ; i++) {
    const ok = await fetch("http://localhost:3201/health").then(
      (r) => r.ok,
      () => false,
    );
    if (ok) break;
    if (i > 60) throw new Error("Storefront startet nicht");
    await new Promise((r) => setTimeout(r, 500));
  }
  const env = Object.fromEntries(process.argv.slice(2).map((a) => a.split("=")));
  const k6 = spawnSync(
    "k6",
    [
      "run",
      "-q",
      ...Object.entries({
        ...env,
        ADD_ACTION: actionId("addToCartAction"),
        ORDER_ACTION: actionId("placeOrderAction"),
      }).flatMap(([k, v]) => ["-e", `${k}=${v}`]),
      path.join(HERE, "k6.js"),
    ],
    { stdio: "inherit" },
  );
  process.exitCode = k6.status ?? 1;
} finally {
  server.kill();
}
