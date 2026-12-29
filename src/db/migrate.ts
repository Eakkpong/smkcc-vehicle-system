import fs from "fs/promises";
import path from "path";

try {
  process.loadEnvFile();
} catch {
  // .env optional in container environments
}

import { pool } from "./index";

async function migrate() {
  const migrationFiles = [
    "0001_initial_schema.sql",
    "0002_driver_job_token.sql",
    "0003_phase2_and_revision.sql",
    "0004_fuel_funding_source.sql",
  ];
  console.log("Running SMKCC Vehicle System migrations...");
  for (const file of migrationFiles) {
    const sqlPath = path.join(process.cwd(), "drizzle", file);
    const sql = await fs.readFile(sqlPath, "utf8");
    await pool.query(sql);
    console.log(`Applied ${file}`);
  }
  console.log("All migrations completed successfully (including append-only & no-delete triggers).");
  await pool.end();
}

migrate().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
