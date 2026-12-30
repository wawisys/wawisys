import { sql, type SQL } from "drizzle-orm";
import { SEARCH_REPLACEMENTS } from "./storefront-search.js";

/** Spalte wie normalizeSearch() vereinheitlicht */
export const normalized = (column: SQL): SQL =>
  SEARCH_REPLACEMENTS.reduce(
    (value, [from, to]) => sql`replace(${value}, ${from}, ${to})`,
    sql`lower(${column})`,
  );

/** Spalte wie normalizeCode() vereinheitlicht: nur Buchstaben und Ziffern */
export const normalizedCode = (column: SQL): SQL =>
  sql`regexp_replace(${normalized(column)}, '[^a-z0-9]', '', 'g')`;
