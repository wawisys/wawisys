import { parsePrice } from "@wawisys/db/catalog";
import { parseTiers } from "@wawisys/db/groups";
import type { GroupPriceInput } from "@wawisys/db";
import type { GroupPriceField, GroupPriceMapping } from "./group-price-fields.js";
import type { Table } from "./parse.js";

/* Preisliste einer Kundengruppe aus einer Datei (Sprint C17): Zellen lesen, ohne Datenbank */

export interface GroupPriceProblem {
  line: number;
  message: string;
}

export function parseGroupPriceRows(
  table: Table,
  mapping: GroupPriceMapping,
): { rows: GroupPriceInput[]; problems: GroupPriceProblem[] } {
  const rows: GroupPriceInput[] = [];
  const problems: GroupPriceProblem[] = [];
  table.rows.forEach((cells, i) => {
    const line = i + 2;
    const cell = (field: GroupPriceField) => {
      const index = mapping[field];
      return index === undefined ? "" : (cells[index] ?? "").trim();
    };
    // Der Export stellt Zellen wie „-A1“ ein Hochkomma voran (Schutz vor Formeln in Excel)
    const sku = cell("sku").replace(/^'(?=[=+\-@])/, "");
    const priceText = cell("price");
    const tiers = parseTiers(cell("tiers"));
    // Nichts eingetragen (z. B. nicht ausgefüllte Zeilen der heruntergeladenen Liste)
    if (!priceText && tiers === null) return;
    if (!sku) {
      problems.push({ line, message: "Artikelnummer fehlt." });
      return;
    }
    const remove = /^(keine?r?|-|–)$/i.test(priceText);
    const price = !priceText ? undefined : remove ? null : parsePrice(priceText);
    if (price === null && !remove) {
      problems.push({ line, message: `Preis „${priceText}“ – bitte wie 8,50 angeben.` });
      return;
    }
    if (typeof tiers === "string") {
      problems.push({ line, message: tiers });
      return;
    }
    rows.push({ line, sku, price, tiers: tiers ?? undefined });
  });
  return { rows, problems };
}
