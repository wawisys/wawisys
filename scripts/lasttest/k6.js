/*
 * Lasttest der Storefront mit k6 – Aufruf über scripts/lasttest/start.mjs (setzt die IDs der
 * Server-Aktionen aus dem Build). Ein Besuch: Start, Liste, Produkt; jeder 10. legt in den
 * Warenkorb und bestellt per Vorkasse.
 *   MODE=alle   zufällige Shops aus .daten/shops.json   MODE=einer  nur last-0010
 *   MODE=heiss  200 Käufer gleichzeitig auf 50 Stück (Überverkauf)
 *   STUFEN=4,8,12,16  je Stufe 1 min konstante Besuche/s; sonst RATE und DAUER (Rampe)
 */
import http from "k6/http";
import { check, sleep } from "k6";
import { SharedArray } from "k6/data";
import { Trend, Counter } from "k6/metrics";

const ALL = new SharedArray("shops", () => JSON.parse(open("./.daten/shops.json")));
const MODE = __ENV.MODE || "alle";
const BASE = "http://localhost:3201";
const ADD = __ENV.ADD_ACTION;
const ORDER = __ENV.ORDER_ACTION;
const RATE = Number(__ENV.RATE || 50);
const DAUER = __ENV.DAUER || "3m";

const tPage = new Trend("t_seite", true);
const tAdd = new Trend("t_warenkorb", true);
const tOrder = new Trend("t_bestellung", true);
const orders = new Counter("bestellungen");
const rejected = new Counter("abgelehnt");

export const options =
  MODE === "heiss"
    ? {
        scenarios: {
          heiss: { executor: "per-vu-iterations", vus: 200, iterations: 1, maxDuration: "2m" },
        },
      }
    : {
        scenarios: {
          besuch: {
            executor: "ramping-arrival-rate",
            startRate: 2,
            timeUnit: "1s",
            preAllocatedVUs: 200,
            maxVUs: 2000,
            stages: __ENV.STUFEN
              ? __ENV.STUFEN.split(",").flatMap((r) => [
                  { target: Number(r), duration: "10s" },
                  { target: Number(r), duration: "50s" },
                ])
              : [
                  { target: RATE, duration: DAUER },
                  { target: RATE, duration: "1m" },
                ],
          },
        },
        thresholds: { http_req_failed: ["rate<0.01"] },
      };

// Server-Aktion mit Formular: Next erwartet multipart/form-data (k6 schickt Objekte sonst urlencoded)
const BOUNDARY = "----k6wawisys";
function multipart(f) {
  // „0“ (Wurzel) muss zuletzt kommen; JS sortiert Zahlschlüssel nach vorn
  const e = Object.entries(f)
    .filter(([k]) => k !== "0")
    .concat([["0", f[0]]]);
  return (
    e
      .map(
        ([k, v]) => `--${BOUNDARY}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`,
      )
      .join("") + `--${BOUNDARY}--\r\n`
  );
}
const pick = (a) => a[Math.floor(Math.random() * a.length)];
function shop() {
  if (MODE === "heiss") return ALL.find((s) => s.s === "last-heiss");
  if (MODE === "einer") return ALL.find((s) => s.s === "last-0010");
  for (;;) {
    const s = pick(ALL);
    if (s.s !== "last-heiss") return s;
  }
}
const hdr = (s, extra = {}) => ({ Host: `${s.s}.localhost:3201`, ...extra });
function page(s, path, tag) {
  const r = http.get(`${BASE}${path}`, { headers: hdr(s), tags: { name: tag } });
  check(r, { [`${tag} 200`]: (x) => x.status === 200 });
  tPage.add(r.timings.duration);
  return r;
}

function buy(s, product) {
  const origin = `http://${s.s}.localhost:3201`;
  const a = http.post(`${BASE}/produkt/${product[0]}`, JSON.stringify([product[1], 1, null]), {
    headers: hdr(s, {
      "Next-Action": ADD,
      Accept: "text/x-component",
      "Content-Type": "text/plain;charset=UTF-8",
      Origin: origin,
    }),
    tags: { name: "warenkorb" },
  });
  check(a, { "warenkorb 200": (x) => x.status === 200 });
  // Cookie ist „Secure“ (live HTTPS); lokal über HTTP reichen wir ihn selbst weiter
  const c = Object.values(a.cookies)
    .flat()
    .map((x) => `${x.name}=${x.value}`)
    .join("; ");
  tAdd.add(a.timings.duration);
  const kr = http.get(`${BASE}/kasse`, { headers: hdr(s, { Cookie: c }), tags: { name: "kasse" } });
  check(kr, { "kasse 200": (x) => x.status === 200 });
  tPage.add(kr.timings.duration);
  const f = {
    _1_$ACTION_REF_1: "",
    "_1_$ACTION_1:0": JSON.stringify({ id: ORDER, bound: "$@1" }),
    "_1_$ACTION_1:1": '[{"error":null}]',
    _1_$ACTION_KEY: "k0",
    _1_email: `k6-${__VU}-${__ITER}-${Date.now()}@example.com`,
    _1_phone: "",
    _1_shipName: "Erika Last",
    _1_shipCompany: "",
    _1_shipStreet: "Hauptstr. 1",
    _1_shipStreet2: "",
    _1_shipPostalCode: "10115",
    _1_shipCity: "Berlin",
    _1_shipCountry: "DE",
    _1_payment: "prepayment",
    _1_note: "",
    0: '[{"error":null},"$K1"]',
  };
  const o = http.post(`${BASE}/kasse`, multipart(f), {
    headers: hdr(s, {
      "Next-Action": ORDER,
      Accept: "text/x-component",
      Origin: origin,
      Cookie: c,
      "Content-Type": `multipart/form-data; boundary=${BOUNDARY}`,
    }),
    redirects: 0,
    tags: { name: "bestellung" },
  });
  tOrder.add(o.timings.duration);
  const ok = String(o.headers["X-Action-Redirect"] || o.headers["Location"] || "").includes(
    "/bestellung/",
  );
  if (ok) orders.add(1);
  else rejected.add(1);
  check(o, { "bestellung angenommen": () => ok || MODE === "heiss" });
}

export default function () {
  const s = shop();
  if (MODE === "heiss") {
    buy(s, s.p[0]);
    return;
  }
  // Besuch: Start, Liste, 1–2 Produkte; jeder 10. kauft
  page(s, "/", "start");
  page(s, "/alle", "alle");
  const p = pick(s.p);
  page(s, `/produkt/${p[0]}`, "produkt");
  if (Math.random() < 0.1) buy(s, p);
}
