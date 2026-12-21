import { GraphQLError } from "graphql";

export const REGULATOR_ROLES = ["SUPER_ADMIN", "LICENSING_OFFICER", "INSPECTOR", "ENFORCEMENT_OFFICER", "FINANCE_OFFICER"];
export const LICENSEE_ROLES = ["LICENSEE_ADMIN", "LICENSEE_STAFF"];

export const PERM = {
  licensing: ["SUPER_ADMIN", "LICENSING_OFFICER"],
  inspections: ["SUPER_ADMIN", "INSPECTOR", "LICENSING_OFFICER"],
  enforcement: ["SUPER_ADMIN", "ENFORCEMENT_OFFICER"],
  finance: ["SUPER_ADMIN", "FINANCE_OFFICER"],
  superAdmin: ["SUPER_ADMIN"],
  regulator: REGULATOR_ROLES,
  licensee: LICENSEE_ROLES,
  licenseeAdmin: ["LICENSEE_ADMIN"],
  anyAdmin: ["SUPER_ADMIN", "LICENSEE_ADMIN"],
};

export function fail(message, code = "BAD_USER_INPUT") {
  throw new GraphQLError(message, { extensions: { code } });
}

export function isRegulator(user) {
  return !!user && REGULATOR_ROLES.includes(user.role);
}

export function requireUser(ctx) {
  if (!ctx.user) fail("You must sign in to do this.", "UNAUTHENTICATED");
  return ctx.user;
}

export function requireRole(ctx, roles, message = "You do not have permission to do this.") {
  const user = requireUser(ctx);
  if (!roles.includes(user.role)) fail(message, "FORBIDDEN");
  return user;
}

export function requireRegulator(ctx, roles = REGULATOR_ROLES) {
  return requireRole(ctx, roles, "This action is limited to authorised regulator officers.");
}

export function requireLicensee(ctx, roles = LICENSEE_ROLES) {
  const user = requireRole(ctx, roles, "This action is limited to licensee accounts.");
  if (!user.org_id) fail("Your account is not linked to a licensee organisation.", "FORBIDDEN");
  return user;
}

export function requireLicenseeAdmin(ctx) {
  return requireLicensee(ctx, PERM.licenseeAdmin);
}

export function requireOrgAccess(ctx, orgId) {
  const user = requireUser(ctx);
  if (!isRegulator(user) && Number(user.org_id) !== Number(orgId)) {
    fail("You can only access records that belong to your organisation.", "FORBIDDEN");
  }
  return user;
}

// ---------- Dates (UTC, stored as DATE / DATETIME strings) ----------
export function today() {
  return new Date().toISOString().slice(0, 10);
}

export function addDays(dateStr, days) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function addMonths(dateStr, months) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return d.toISOString().slice(0, 10);
}

export function daysBetween(fromDate, toDate) {
  const a = new Date(`${fromDate}T00:00:00Z`).getTime();
  const b = new Date(`${toDate}T00:00:00Z`).getTime();
  return Math.round((b - a) / 86400000);
}

// ---------- Validation ----------
export function str(v, max = 500, label = "Value") {
  const s = v === undefined || v === null ? "" : String(v).trim();
  if (s.length > max) fail(`${label} must be ${max} characters or fewer.`);
  return s;
}

export function num(v, label = "Value", { min = -Infinity, max = Infinity } = {}) {
  const n = Number(v);
  if (!Number.isFinite(n)) fail(`${label} must be a number.`);
  if (n < min) fail(`${label} must be at least ${min}.`);
  if (n > max) fail(`${label} must be at most ${max}.`);
  return n;
}

export function emailValid(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || "").trim());
}

export function passwordProblem(password, contextWords = []) {
  const p = String(password || "");
  if (p.length < 12) return "Password must be at least 12 characters long.";
  if (p.length > 128) return "Password must be 128 characters or fewer.";
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(p)).length;
  if (classes < 3) return "Password must use at least three of: lowercase letters, uppercase letters, numbers and symbols.";
  const lower = p.toLowerCase();
  for (const w of ["password", "123456", "qwerty", "letmein", "welcome", "regtrade", "ttra", ...contextWords]) {
    if (w && w.length >= 4 && lower.includes(String(w).toLowerCase())) {
      return "Password must not contain your name, email, organisation or common words.";
    }
  }
  return null;
}

export function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function parseJson(value, fallback = null) {
  if (value === null || value === undefined) return fallback;
  if (typeof value === "object") return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

// ---------- Reference numbers ----------
// Generates sequential public references such as APP-2026-0015. Uniqueness is
// also enforced by unique indexes; callers should retry on duplicate errors.
export async function nextReference(conn, table, column, prefix, width = 4, start = 0) {
  const [rows] = await conn.query(
    `SELECT \`${column}\` AS v FROM \`${table}\` WHERE \`${column}\` LIKE ? ORDER BY CHAR_LENGTH(\`${column}\`) DESC, \`${column}\` DESC LIMIT 1`,
    [`${prefix}%`]
  );
  let n = start;
  if (rows.length) {
    const tail = String(rows[0].v).slice(prefix.length);
    if (/^\d+$/.test(tail)) n = parseInt(tail, 10);
  }
  return `${prefix}${String(n + 1).padStart(width, "0")}`;
}

// ---------- Audit log ----------
export async function writeAudit(ctx, conn, { action, entityType, entityId = null, description, metadata = {}, actor = null }) {
  const user = actor || ctx.user;
  const meta = metadata && Object.keys(metadata).length ? JSON.stringify(metadata) : null;
  await conn.query(
    `INSERT INTO audit_logs (actor_id, actor_name, actor_role, action, entity_type, entity_id, description, ip_address, user_agent, metadata, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())`,
    [
      user?.id || null,
      user?.full_name || actor?.full_name || "Public",
      user?.role || actor?.role || "PUBLIC",
      action,
      entityType,
      entityId != null ? String(entityId) : null,
      String(description).slice(0, 600),
      ctx.ip || null,
      (ctx.userAgent || "").slice(0, 255) || null,
      meta,
    ]
  );
}

// ---------- Notifications ----------
export async function notifyOrg(conn, orgId, { title, message, category = "GENERAL", severity = "INFO", link = null }) {
  if (!orgId) return;
  await conn.query(
    "INSERT INTO notifications (org_id, title, message, category, severity, link, created_at) VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())",
    [orgId, title, message, category, severity, link]
  );
}

export async function notifyUsers(conn, userIds, payload) {
  for (const userId of userIds) {
    await conn.query(
      "INSERT INTO notifications (user_id, title, message, category, severity, link, created_at) VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())",
      [userId, payload.title, payload.message, payload.category || "GENERAL", payload.severity || "INFO", payload.link || null]
    );
  }
}

export async function notifyRole(conn, roles, payload) {
  const placeholders = roles.map(() => "?").join(", ");
  const [rows] = await conn.query(`SELECT id FROM users WHERE role IN (${placeholders}) AND status = 'ACTIVE'`, roles);
  await notifyUsers(conn, rows.map((r) => r.id), payload);
}

// ---------- Misc ----------
export async function tx(pool, fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}

export function sanitizeLike(q) {
  return `%${String(q || "").trim().replace(/[%_]/g, "\\$&")}%`;
}

// Maps settings rows (sk/value) to the public settings shape.
export function mapPublicSettings(rows) {
  const map = Object.fromEntries((rows || []).map((r) => [r.sk, r.value]));
  return {
    agencyName: map.agency_name || "Trade & Transport Regulatory Authority",
    agencyShort: map.agency_short || "TTRA",
    agencyTagline: map.agency_tagline || "",
    country: map.country || "Nepal",
    currency: map.currency || "NPR",
    currencySymbol: map.currency_symbol || "Rs.",
    supportEmail: map.support_email || "",
    supportPhone: map.support_phone || "",
    address: map.address || "",
    registerNotice: map.public_register_notice || "",
    environmentLabel: map.environment_label || "Demonstration environment",
    paymentMode: map.payment_mode || "demo",
    dataRetentionYears: map.data_retention_years || "7",
  };
}
