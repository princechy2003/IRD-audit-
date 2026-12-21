import mysql from "mysql2/promise";

let pool;

export function getPool() {
  if (!pool) {
    const common = {
      user: process.env.DB_USER || "regtrade",
      password: process.env.DB_PASSWORD || "",
      database: process.env.DB_NAME || "regtrade360",
      waitForConnections: true,
      connectionLimit: 12,
      queueLimit: 0,
      charset: "utf8mb4",
      timezone: "Z",
      dateStrings: true,
      decimalNumbers: true,
      multipleStatements: false,
    };
    pool = process.env.DB_SOCKET
      ? mysql.createPool({ ...common, socketPath: process.env.DB_SOCKET })
      : mysql.createPool({
          ...common,
          host: process.env.DB_HOST || "127.0.0.1",
          port: Number(process.env.DB_PORT || 3306),
        });
  }
  return pool;
}

export async function closePool() {
  if (pool) {
    await pool.end();
    pool = undefined;
  }
}
