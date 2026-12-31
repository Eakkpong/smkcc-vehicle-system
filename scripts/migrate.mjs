import fs from "fs/promises";
import path from "path";
import pg from "pg";

const { Pool } = pg;

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is required");
  }

  const pool = new Pool({ connectionString });
  const migrationFiles = [
    "0001_initial_schema.sql",
    "0002_driver_job_token.sql",
    "0003_phase2_and_revision.sql",
    "0004_fuel_funding_source.sql",
    "0005_passenger_names.sql",
    "0006_system_admin_role.sql",
  ];

  console.log("Running SMKCC Vehicle System production migrations...");
  for (const file of migrationFiles) {
    const sqlPath = path.join(process.cwd(), "drizzle", file);
    const sql = await fs.readFile(sqlPath, "utf8");
    await pool.query(sql);
    console.log(`Applied ${file}`);
  }

  // Ensure strictly 2 college-owned vehicles exist (1 VAN + 1 PICKUP)
  await pool.query(`
    INSERT INTO vehicles (vehicle_type, name, plate_number, brand_model, seat_capacity, status)
    VALUES
      ('VAN', 'รถตู้ราชการ (วิทยาลัยชุมชนสมุทรสาคร)', 'นข-0001 สมุทรสาคร', 'Toyota Commuter (แก้ไขทะเบียนจริงได้ในหน้า /fleet)', 13, 'ACTIVE'),
      ('PICKUP', 'รถกระบะราชการ (วิทยาลัยชุมชนสมุทรสาคร)', 'กข-0002 สมุทรสาคร', 'Isuzu D-Max 4 ประตู (แก้ไขทะเบียนจริงได้ในหน้า /fleet)', 5, 'ACTIVE')
    ON CONFLICT (vehicle_type) DO NOTHING;
  `);

  console.log("Migrations and 2-vehicle initialization completed successfully.");
  await pool.end();
}

main().catch((err) => {
  console.error("Production migration failed:", err);
  process.exit(1);
});
