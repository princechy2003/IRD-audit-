import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mysql from "mysql2/promise";
import { getPool, closePool } from "./pool.js";
import { seedDatabase } from "./seed.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const reset = process.argv.includes("--reset");

async function main() {
  const schema = await fs.readFile(path.join(__dirname, "schema.sql"), "utf8");

  // For --reset, drop views and tables first. Requires the DB to exist.
  if (reset) {
    const admin = await mysql.createConnection({
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
      ...(process.env.DB_SOCKET
        ? { socketPath: process.env.DB_SOCKET }
        : { host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306) }),
      multipleStatements: true,
    });
    const [rows] = await admin.query(
      "SELECT TABLE_NAME, TABLE_TYPE FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?",
      [process.env.DB_NAME || "regtrade360"]
    );
    await admin.query("SET FOREIGN_KEY_CHECKS=0");
    for (const row of rows) {
      const kind = row.TABLE_TYPE === "VIEW" ? "VIEW" : "TABLE";
      await admin.query(`DROP ${kind} IF EXISTS \`${row.TABLE_NAME}\``);
    }
    await admin.query("SET FOREIGN_KEY_CHECKS=1");
    await admin.end();
    console.log("Dropped existing tables and views.");
  }

  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    const statements = schema
      .split(/;\s*\n/)
      .map((s) => s.trim())
      .filter((s) => s && !s.startsWith("--"));
    for (const stmt of statements) {
      await conn.query(stmt);
    }
    console.log("Schema applied.");
  } finally {
    conn.release();
  }

  const [[{ count }]] = await pool.query("SELECT COUNT(*) AS count FROM users");
  if (reset || count === 0) {
    await seedDatabase(pool);
    console.log("Seed data loaded.");
  } else {
    console.log("Existing data found. Use db:reset to rebuild with seed data.");
  }
  await closePool();
}

main().catch(async (err) => {
  console.error("Database setup failed:", err.message);
  await closePool().catch(() => {});
  process.exit(1);
});
