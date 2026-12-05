#!/usr/bin/env node
/*
 * Füllt einen Shop über die REST-API mit dem Demo-Katalog „nordfaden“ (Merino und Leinen):
 * 20 Artikel in 5 Kategorien, Varianten mit Lücken, Bestände inkl. niedriger und ausverkaufter.
 * Bilder sind erzeugte Stoffmuster (Platzhalter, keine Produktfotos).
 *
 *   WAWISYS_API_KEY=wws_… node scripts/demo-katalog.mjs https://app.wawisys.com
 *
 * Wiederholbar: gleiche SKUs aktualisieren statt doppelt anzulegen; Bilder nur bei neuen Artikeln.
 * Braucht einen Schlüssel mit products:write.
 */
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(
  path.join(path.dirname(fileURLToPath(import.meta.url)), "../packages/media/package.json"),
);
const sharp = require("sharp");

const base = (process.argv[2] ?? "http://localhost:3100").replace(/\/$/, "");
const key = process.env.WAWISYS_API_KEY;
if (!key) {
  console.error("WAWISYS_API_KEY fehlt.");
  process.exit(1);
}

const COLORS = {
  Natur: "#e6dccb",
  Sand: "#d4bf9c",
  Salbei: "#9db298",
  Nachtblau: "#2e3c5a",
  Rost: "#b0613a",
  Anthrazit: "#3c3e43",
  Rosé: "#d8a7a1",
  Senf: "#c49c3c",
};

/** Ruhiges Stoffmuster in einer Farbe (Leinen: Kreuzgewebe, Merino: feine Rippen) */
async function fabric(hex, kind, seed) {
  const w = 1200;
  const h = 1500;
  const dark = `rgba(0,0,0,${kind === "leinen" ? 0.07 : 0.05})`;
  const light = "rgba(255,255,255,0.08)";
  const step = kind === "leinen" ? 6 : 9;
  const pattern =
    kind === "leinen"
      ? `<pattern id="p" width="${step}" height="${step}" patternUnits="userSpaceOnUse"><rect width="${step}" height="${step}" fill="${hex}"/><path d="M0 0H${step}" stroke="${dark}" stroke-width="2"/><path d="M0 0V${step}" stroke="${light}" stroke-width="2"/></pattern>`
      : `<pattern id="p" width="${step}" height="${step}" patternUnits="userSpaceOnUse"><rect width="${step}" height="${step}" fill="${hex}"/><path d="M${step / 2} 0V${step}" stroke="${dark}" stroke-width="3"/></pattern>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
    <defs>${pattern}
      <radialGradient id="g" cx="${30 + (seed % 40)}%" cy="35%" r="80%"><stop offset="0" stop-color="#fff" stop-opacity="0.22"/><stop offset="1" stop-color="#000" stop-opacity="0.18"/></radialGradient>
    </defs>
    <rect width="100%" height="100%" fill="url(#p)"/>
    <rect width="100%" height="100%" fill="url(#g)"/>
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 82 }).toBuffer();
}

// Kategorie, Titel, Material, Preis (Cent), Größen, Farben, Beschreibung
const SIZES = ["S", "M", "L", "XL"];
const PRODUCTS = [
  [
    "Oberteile",
    "Merino-Shirt Basic",
    "merino",
    4990,
    SIZES,
    ["Natur", "Anthrazit", "Salbei"],
    "Leichtes Shirt aus feiner Merinowolle. Temperaturausgleichend, angenehm auf der Haut und auch nach mehrmaligem Tragen frisch.",
  ],
  [
    "Oberteile",
    "Merino-Longsleeve",
    "merino",
    6490,
    SIZES,
    ["Natur", "Nachtblau"],
    "Langarmshirt aus Merinowolle mit flachen Nähten – als erste Schicht im Winter oder solo im Frühling.",
  ],
  [
    "Oberteile",
    "Leinenhemd Fjord",
    "leinen",
    8990,
    SIZES,
    ["Natur", "Salbei", "Nachtblau"],
    "Hemd aus gewaschenem Leinen mit Perlmuttknöpfen. Wird mit jedem Waschen weicher.",
  ],
  [
    "Oberteile",
    "Leinenbluse Hav",
    "leinen",
    7990,
    ["S", "M", "L"],
    ["Natur", "Rosé"],
    "Lockere Bluse aus Leinen mit Stehkragen. Luftig im Sommer, schön unter einem Pullover.",
  ],
  [
    "Oberteile",
    "Merino-Pullover Grund",
    "merino",
    12900,
    SIZES,
    ["Sand", "Anthrazit", "Senf"],
    "Grobmaschiger Pullover aus Merinowolle. Warm, aber nicht schwer.",
  ],
  [
    "Hosen",
    "Leinenhose Strand",
    "leinen",
    8490,
    SIZES,
    ["Natur", "Sand"],
    "Weite Hose aus Leinen mit Bundfalten und elastischem Bund hinten.",
  ],
  [
    "Hosen",
    "Merino-Leggings",
    "merino",
    5990,
    ["S", "M", "L"],
    ["Anthrazit", "Nachtblau"],
    "Wärmende Leggings aus Merinowolle – unter der Hose oder für ruhige Tage zu Hause.",
  ],
  [
    "Hosen",
    "Leinen-Shorts",
    "leinen",
    5490,
    ["S", "M", "L"],
    ["Natur", "Salbei"],
    "Kurze Hose aus Leinen mit Kordelzug.",
  ],
  [
    "Accessoires",
    "Merino-Mütze Bake",
    "merino",
    3490,
    [],
    ["Natur", "Rost", "Nachtblau", "Senf"],
    "Rippmütze aus Merinowolle, doppelt gestrickt am Rand.",
  ],
  [
    "Accessoires",
    "Leinenschal Dyne",
    "leinen",
    3990,
    [],
    ["Natur", "Salbei", "Rosé"],
    "Leichter Schal aus Leinen mit Fransen.",
  ],
  [
    "Accessoires",
    "Merino-Socken (2er-Pack)",
    "merino",
    2490,
    ["36–38", "39–42", "43–46"],
    ["Anthrazit", "Natur"],
    "Socken aus Merinowolle mit verstärkter Ferse.",
  ],
  [
    "Accessoires",
    "Stirnband Vind",
    "merino",
    2290,
    [],
    ["Rost", "Anthrazit"],
    "Stirnband aus Merinowolle für windige Tage.",
  ],
  [
    "Accessoires",
    "Merino-Handschuhe",
    "merino",
    2990,
    ["S/M", "L/XL"],
    ["Anthrazit"],
    "Feine Handschuhe aus Merinowolle, touchscreen-tauglich an Daumen und Zeigefinger.",
  ],
  [
    "Wohnen",
    "Geschirrtuch Leinen (2er-Set)",
    "leinen",
    1990,
    [],
    ["Natur", "Salbei", "Rost"],
    "Geschirrtücher aus Leinen, saugstark und fusselfrei.",
  ],
  [
    "Wohnen",
    "Kissenbezug Leinen 50×50",
    "leinen",
    2990,
    [],
    ["Natur", "Sand", "Salbei", "Rosé"],
    "Kissenbezug aus gewaschenem Leinen mit verdecktem Reißverschluss.",
  ],
  [
    "Wohnen",
    "Tischdecke Leinen",
    "leinen",
    6990,
    ["140×200", "140×250"],
    ["Natur", "Sand"],
    "Tischdecke aus schwerem Leinen.",
  ],
  [
    "Wohnen",
    "Merino-Plaid",
    "merino",
    14900,
    [],
    ["Sand", "Anthrazit"],
    "Wohndecke aus Merinowolle, 130×180 cm.",
  ],
  [
    "Kinder",
    "Kinder-Body Merino",
    "merino",
    3290,
    ["62", "74", "86", "98"],
    ["Natur", "Salbei"],
    "Body aus weicher Merinowolle für die Kleinsten.",
  ],
  [
    "Kinder",
    "Kindermütze Merino",
    "merino",
    2290,
    ["S", "M"],
    ["Senf", "Rost", "Nachtblau"],
    "Mütze aus Merinowolle mit Ohrenschutz.",
  ],
  [
    "Kinder",
    "Kinder-Leinenkleid",
    "leinen",
    4490,
    ["98", "110", "122"],
    ["Natur", "Rosé"],
    "Kleid aus Leinen mit Taschen.",
  ],
];

const sku = (title, ...parts) =>
  [title, ...parts]
    .join("-")
    .toUpperCase()
    .replaceAll("Ä", "AE")
    .replaceAll("Ö", "OE")
    .replaceAll("Ü", "UE")
    .replaceAll("ß", "SS")
    .replaceAll("É", "E")
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);

async function api(method, url, body, isForm = false) {
  const res = await fetch(`${base}/api/v1${url}`, {
    method,
    headers: {
      Authorization: `Bearer ${key}`,
      ...(isForm ? {} : { "Content-Type": "application/json" }),
    },
    body: isForm ? body : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok)
    throw new Error(`${method} ${url}: ${res.status} ${JSON.stringify(data.error ?? data)}`);
  return { status: res.status, data: data.data };
}

let n = 0;
for (const [category, title, material, price, sizes, colors, description] of PRODUCTS) {
  n++;
  const code = title.split(" ")[0].slice(0, 6) + n;
  const variants = [];
  for (const [ci, color] of colors.entries()) {
    for (const [si, size] of (sizes.length ? sizes : [null]).entries()) {
      // Lücken: die letzte Größe gibt es nicht in jeder Farbe
      if (size && ci > 0 && si === sizes.length - 1 && (n + ci) % 2 === 0) continue;
      const pseudo = (n * 7 + ci * 5 + si * 3) % 11;
      variants.push({
        sku: sku(code, color, size ?? ""),
        price_gross: price + (size === "XL" ? 500 : 0),
        option_values: size ? { Größe: size, Farbe: color } : { Farbe: color },
        stock: pseudo === 0 ? 0 : pseudo <= 2 ? pseudo : pseudo * 3,
        min_stock: 3,
      });
    }
  }
  const { status, data } = await api("POST", "/products", {
    title,
    description,
    category,
    active: true,
    variants,
  });
  if (status === 201) {
    // Titelbild + zweites Bild (Hover), danach je Farbe ein Bild für die Variante
    await api(
      "POST",
      `/products/${data.id}/images`,
      form(await fabric(COLORS[colors[0]], material, n), `${title} in ${colors[0]}`),
      true,
    );
    await api(
      "POST",
      `/products/${data.id}/images`,
      form(await fabric(COLORS[colors[0]], material, n + 17), `${title}, Detail`),
      true,
    );
    for (const color of colors.slice(1)) {
      const first = variants.find((v) => v.option_values.Farbe === color);
      await api(
        "POST",
        `/products/${data.id}/images`,
        form(await fabric(COLORS[color], material, n), `${title} in ${color}`, first.sku),
        true,
      );
    }
  }
  console.log(`${status === 201 ? "neu " : "akt."} ${title} (${variants.length} Varianten)`);
}

function form(buffer, alt, variantSku) {
  const f = new FormData();
  f.append("file", new Blob([buffer], { type: "image/jpeg" }), "bild.jpg");
  f.append("alt", alt);
  if (variantSku) f.append("variant_sku", variantSku);
  return f;
}
