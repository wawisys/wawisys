import { defineConfig } from "drizzle-kit";

// Migrationen laufen als Besitzer-Rolle (docker/postgres/init-roles.sh), nie als App-Rolle.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema/index.ts",
  out: "./drizzle",
  dbCredentials: {
    url:
      process.env.MIGRATION_DATABASE_URL ??
      "postgres://wawisys_owner:wawisys_owner@localhost:5462/wawisys",
  },
  casing: "snake_case",
  strict: true,
});
