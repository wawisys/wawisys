import { createDb, type Database } from "@wawisys/db";
import { env } from "./env";

// Eine Instanz pro Prozess – im Dev-Server überlebt sie Hot-Reloads über globalThis.
const globalForDb = globalThis as unknown as { wawisysDb?: Database };

export const db = globalForDb.wawisysDb ?? createDb(env.DATABASE_URL);
if (process.env.NODE_ENV !== "production") globalForDb.wawisysDb = db;
