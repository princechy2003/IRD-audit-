export const now = new Date();
export const Y = now.getUTCFullYear();

export function iso(offsetDays = 0) {
  const d = new Date(now);
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

export function ts(offsetDays = 0, hour = 10) {
  const d = new Date(now);
  d.setUTCDate(d.getUTCDate() + offsetDays);
  d.setUTCHours(hour, 15, 0, 0);
  return d.toISOString().slice(0, 19).replace("T", " ");
}

export function sequence(prefix, width = 4, start = 0) {
  let n = start;
  return () => `${prefix}${String(++n).padStart(width, "0")}`;
}

export function createInserter(conn) {
  return async function ins(table, obj) {
    const keys = Object.keys(obj).filter((k) => obj[k] !== undefined);
    const values = keys.map((k) => {
      const v = obj[k];
      if (v === undefined) return null;
      if (v !== null && typeof v === "object" && !(v instanceof Date)) return JSON.stringify(v);
      return v;
    });
    const sql = `INSERT INTO \`${table}\` (${keys.map((k) => `\`${k}\``).join(", ")}) VALUES (${keys
      .map(() => "?")
      .join(", ")})`;
    const [result] = await conn.query(sql, values);
    return result.insertId;
  };
}

export async function truncateAll(conn) {
  const tables = [
    "audit_logs",
    "notifications",
    "case_actions",
    "cases",
    "complaints",
    "inspections",
    "expenses",
    "spare_parts",
    "service_jobs",
    "purchase_orders",
    "suppliers",
    "payments",
    "fee_schedule",
    "inquiries",
    "sales",
    "customers",
    "vehicles",
    "shipments",
    "import_permits",
    "licenses",
    "documents",
    "applications",
    "license_types",
    "sessions",
    "users",
    "premises",
    "organizations",
    "settings",
  ];
  await conn.query("SET FOREIGN_KEY_CHECKS=0");
  for (const t of tables) await conn.query(`TRUNCATE TABLE \`${t}\``);
  await conn.query("SET FOREIGN_KEY_CHECKS=1");
}
