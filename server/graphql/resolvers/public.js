import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import {
  fail, requireUser, str, emailValid, passwordProblem, writeAudit,
  notifyRole, tx, nextReference, sanitizeLike, mapPublicSettings,
} from "../../lib/helpers.js";
import { camelize, camelizeAll, mapLicense, mapUser } from "../mappers.js";

const COOKIE_NAME = () => process.env.SESSION_COOKIE || "rt_session";
const ABSOLUTE_HOURS = () => Number(process.env.SESSION_ABSOLUTE_HOURS || 8);
const IDLE_MINUTES = () => Number(process.env.SESSION_IDLE_MINUTES || 30);
const MAX_FAILED = 5;
const LOCK_MINUTES = 15;
// Fixed hash used to equalise timing for unknown accounts. Password: "not-a-real-password".
const DUMMY_HASH = "$2a$10$Qw8jXfB0mM4xJ8wJj1V0Ue5qQxN1yq0Y2l1x5fRk0xWm8jZ4b5G7e";

function tokenHash(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: "strict",
    secure: String(process.env.COOKIE_SECURE || "false") === "true",
    path: "/",
    maxAge: ABSOLUTE_HOURS() * 3600 * 1000,
  };
}

async function createSession(ctx, conn, userId) {
  const token = crypto.randomBytes(32).toString("hex");
  const id = tokenHash(token);
  await conn.query(
    `INSERT INTO sessions (id, user_id, created_at, last_seen_at, expires_at, ip_address, user_agent)
     VALUES (?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP(), DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? HOUR), ?, ?)`,
    [id, userId, ABSOLUTE_HOURS(), ctx.ip || null, (ctx.userAgent || "").slice(0, 255) || null]
  );
  ctx.res.cookie(COOKIE_NAME(), token, cookieOptions());
  return id;
}

export async function resolveSession(req) {
  const token = req.cookies?.[COOKIE_NAME()];
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const id = tokenHash(token);
  return { id };
}

export async function loadSessionUser(pool, sessionId) {
  const [rows] = await pool.query(
    `SELECT u.id, u.org_id, u.email, u.full_name, u.phone, u.role, u.status, o.legal_name AS org_name,
            s.id AS session_id, s.expires_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     LEFT JOIN organizations o ON o.id = u.org_id
     WHERE s.id = ? AND s.expires_at > UTC_TIMESTAMP()
       AND s.last_seen_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? MINUTE)
       AND u.status = 'ACTIVE'
     LIMIT 1`,
    [sessionId, IDLE_MINUTES()]
  );
  if (!rows.length) return null;
  await pool.query("UPDATE sessions SET last_seen_at = UTC_TIMESTAMP() WHERE id = ?", [sessionId]);
  const user = rows[0];
  return {
    id: user.id, org_id: user.org_id, email: user.email, full_name: user.full_name, phone: user.phone,
    role: user.role, status: user.status, org_name: user.org_name, sessionId,
  };
}

function clearSessionCookie(ctx) {
  ctx.res.clearCookie(COOKIE_NAME(), { httpOnly: true, sameSite: "strict", secure: String(process.env.COOKIE_SECURE || "false") === "true", path: "/" });
}

const PUBLIC_COMPLAINT_WINDOW = new Map();
function checkPublicComplaintRate(ip) {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const entry = PUBLIC_COMPLAINT_WINDOW.get(ip) || { start: now, count: 0 };
  if (now - entry.start > windowMs) {
    entry.start = now;
    entry.count = 0;
  }
  entry.count += 1;
  PUBLIC_COMPLAINT_WINDOW.set(ip, entry);
  if (PUBLIC_COMPLAINT_WINDOW.size > 5000) {
    for (const [key, value] of PUBLIC_COMPLAINT_WINDOW) if (now - value.start > windowMs) PUBLIC_COMPLAINT_WINDOW.delete(key);
  }
  if (entry.count > 6) fail("Too many complaints from this network. Try again later.", "RATE_LIMITED");
}

export const publicResolvers = {
  Query: {
    publicSettings: async (_p, _a, { pool }) => {
      const [rows] = await pool.query("SELECT sk, value FROM settings");
      return mapPublicSettings(rows);
    },

    feeSchedule: async (_p, _a, { pool }) => {
      const [rows] = await pool.query("SELECT * FROM fee_schedule WHERE is_active = 1 ORDER BY applies_to, id");
      return camelizeAll(rows);
    },

    licenseTypes: async (_p, _a, { pool }) => {
      const [rows] = await pool.query("SELECT * FROM license_types WHERE is_active = 1 ORDER BY id");
      return camelizeAll(rows);
    },

    publicLicenses: async (_p, { search, type, status }, { pool }) => {
      const params = [];
      let sql = `SELECT l.*, lt.name AS license_type_name, lt.code AS license_type_code, lt.applies_to,
                        o.legal_name AS org_name, o.trade_name AS org_trade_name, o.org_type, o.city AS org_city,
                        o.province AS org_province, o.country AS org_country
                 FROM licenses l
                 JOIN license_types lt ON lt.id = l.license_type_id
                 JOIN organizations o ON o.id = l.org_id
                 WHERE 1 = 1`;
      if (search) {
        sql += " AND (l.license_no LIKE ? OR o.legal_name LIKE ? OR o.trade_name LIKE ?)";
        const like = sanitizeLike(search);
        params.push(like, like, like);
      }
      if (type) {
        sql += " AND (lt.code = ? OR lt.applies_to = ?)";
        params.push(type.toUpperCase(), type.toUpperCase());
      }
      sql += " ORDER BY l.license_no";
      const [rows] = await pool.query(sql, params);
      let mapped = rows.map(mapLicense);
      if (status) mapped = mapped.filter((r) => r.status === status.toUpperCase());
      return mapped;
    },

    verifyLicense: async (_p, { licenseNo }, { pool }) => {
      const q = String(licenseNo || "").trim();
      if (!q) return { found: false, valid: false, message: "Enter a licence number to verify." };
      const [rows] = await pool.query(
        `SELECT l.*, lt.name AS license_type_name, lt.code AS license_type_code, lt.applies_to,
                o.legal_name AS org_name, o.trade_name AS org_trade_name, o.org_type, o.city AS org_city,
                o.province AS org_province, o.country AS org_country
         FROM licenses l
         JOIN license_types lt ON lt.id = l.license_type_id
         JOIN organizations o ON o.id = l.org_id
         WHERE l.license_no = ? LIMIT 1`,
        [q]
      );
      if (!rows.length) {
        return { found: false, valid: false, message: "No licence matches this number. Check the number on the certificate or search the public register." };
      }
      const row = rows[0];
      const license = mapLicense(row);
      const status = license.status;
      const valid = status === "ACTIVE";
      const messages = {
        ACTIVE: `Valid licence. Issued to ${row.org_name}. Expires on ${license.expiresAt}.`,
        EXPIRED: `This licence has expired (${license.expiresAt}). The holder is not authorised to operate.`,
        SUSPENDED: `This licence is suspended. The holder may not trade until it is reinstated.`,
        REVOKED: `This licence has been revoked by the Authority.`,
        PENDING_RENEWAL: `This licence is pending renewal.`,
      };
      // Verify is public: return only register-safe organisation fields. Contact details,
      // PAN/VAT and director profiles stay private.
      const [orgRows] = await pool.query(
        "SELECT id, org_code, legal_name, trade_name, org_type, city, province, country, status FROM organizations WHERE id = ?",
        [row.org_id]
      );
      return {
        found: true,
        valid,
        message: messages[status] || "Licence status could not be confirmed.",
        license,
        org: orgRows.length ? camelize(orgRows[0]) : null,
      };
    },

    publicStats: async (_p, _a, { pool }) => {
      const [[a]] = await pool.query(
        `SELECT
          (SELECT COUNT(*) FROM licenses WHERE status = 'ACTIVE' AND expires_at >= CURDATE()) AS activeLicenses,
          (SELECT COUNT(DISTINCT l.org_id) FROM licenses l JOIN license_types lt ON lt.id = l.license_type_id WHERE l.status = 'ACTIVE' AND l.expires_at >= CURDATE() AND lt.applies_to = 'DEALER') AS licensedDealers,
          (SELECT COUNT(DISTINCT l.org_id) FROM licenses l JOIN license_types lt ON lt.id = l.license_type_id WHERE l.status = 'ACTIVE' AND l.expires_at >= CURDATE() AND lt.applies_to = 'IMPORTER') AS licensedImporters,
          (SELECT COUNT(*) FROM import_permits WHERE permit_no IS NOT NULL) AS permitsIssued,
          (SELECT COUNT(*) FROM inspections WHERE status = 'COMPLETED') AS inspectionsCompleted,
          (SELECT COUNT(*) FROM complaints WHERE status IN ('RESOLVED','CLOSED','DISMISSED')) AS complaintsResolved,
          (SELECT COUNT(*) FROM license_types WHERE is_active = 1) AS licenseTypes,
          (SELECT COUNT(*) FROM vehicles WHERE status IN ('AVAILABLE','RESERVED','IN_TRANSIT','CUSTOMS','SOLD')) AS registeredVehicles`
      );
      return camelize(a);
    },

    trackComplaint: async (_p, { referenceNo, email }, { pool }) => {
      const [rows] = await pool.query(
        "SELECT reference_no, subject, status, priority, created_at, updated_at FROM complaints WHERE reference_no = ? AND LOWER(complainant_email) = LOWER(?) LIMIT 1",
        [String(referenceNo || "").trim(), String(email || "").trim()]
      );
      if (!rows.length) fail("No complaint matches that reference number and email address.", "NOT_FOUND");
      return camelize(rows[0]);
    },
  },

  Mutation: {
    login: async (_p, { email, password }, ctx) => {
      const { pool } = ctx;
      const cleanEmail = String(email || "").trim().toLowerCase();
      if (!cleanEmail || !password) fail("Enter your email and password.");
      const [rows] = await pool.query(
        "SELECT u.*, o.legal_name AS org_name FROM users u LEFT JOIN organizations o ON o.id = u.org_id WHERE u.email = ? LIMIT 1",
        [cleanEmail]
      );
      const user = rows[0];
      if (!user) {
        await bcrypt.compare(String(password), DUMMY_HASH).catch(() => {});
        await writeAudit(ctx, pool, { action: "LOGIN_FAILED", entityType: "SESSION", description: `Failed sign-in attempt for unknown email ${cleanEmail}.`, actor: { id: null, full_name: cleanEmail, role: "ANONYMOUS" } });
        fail("Invalid email or password.");
      }
      if (user.locked_until && new Date(`${user.locked_until}Z`).getTime() > Date.now()) {
        await writeAudit(ctx, pool, { action: "LOGIN_BLOCKED", entityType: "SESSION", description: `Sign-in blocked for ${cleanEmail}: account temporarily locked.`, actor: { id: user.id, full_name: user.full_name, role: user.role } });
        fail("Too many failed attempts. This account is locked for 15 minutes.");
      }
      if (user.status !== "ACTIVE") {
        fail("This account is suspended. Contact the system administrator.");
      }
      const ok = await bcrypt.compare(String(password), user.password_hash);
      if (!ok) {
        const [upd] = await pool.query(
          `UPDATE users SET failed_attempts = failed_attempts + 1,
             locked_until = CASE WHEN failed_attempts + 1 >= ? THEN DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? MINUTE) ELSE locked_until END
           WHERE id = ?`,
          [MAX_FAILED, LOCK_MINUTES, user.id]
        );
        await writeAudit(ctx, pool, { action: "LOGIN_FAILED", entityType: "SESSION", description: `Failed sign-in attempt for ${cleanEmail}: invalid password.`, actor: { id: user.id, full_name: user.full_name, role: user.role } });
        fail("Invalid email or password.");
      }
      ctx.user = { id: user.id, org_id: user.org_id, email: user.email, full_name: user.full_name, role: user.role };
      await pool.query("UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login_at = UTC_TIMESTAMP() WHERE id = ?", [user.id]);
      await pool.query("DELETE FROM sessions WHERE expires_at <= UTC_TIMESTAMP()");
      const sessionId = await createSession(ctx, pool, user.id);
      ctx.sessionId = sessionId;
      await writeAudit(ctx, pool, { action: "LOGIN_SUCCESS", entityType: "SESSION", entityId: sessionId, description: `${user.full_name} signed in as ${user.role}.` });
      const [orgRows] = await pool.query("SELECT * FROM organizations WHERE id = ? LIMIT 1", [user.org_id]);
      return { user: { ...mapUser(user), lastLoginAt: null }, org: orgRows.length ? camelize(orgRows[0]) : null };
    },

    logout: async (_p, _a, ctx) => {
      const user = requireUser(ctx);
      await ctx.pool.query("DELETE FROM sessions WHERE id = ?", [user.sessionId]);
      await writeAudit(ctx, ctx.pool, { action: "LOGOUT", entityType: "SESSION", entityId: user.sessionId, description: `${user.full_name} signed out.` });
      clearSessionCookie(ctx);
      return true;
    },

    registerApplicant: async (_p, { input }, ctx) => {
      const { pool } = ctx;
      const orgType = String(input.orgType || "").toUpperCase();
      if (!["DEALER", "IMPORTER", "BOTH"].includes(orgType)) fail("Select dealer, importer or both.");
      const legalName = str(input.legalName, 220, "Registered business name");
      const tradeName = str(input.tradeName, 220, "Trading name") || legalName;
      if (legalName.length < 3) fail("Enter the registered business name.");
      const email = str(input.email, 180, "Email").toLowerCase();
      if (!emailValid(email)) fail("Enter a valid email address.");
      const problem = passwordProblem(input.password, [email, legalName]);
      if (problem) fail(problem);
      const fullName = str(input.fullName, 160, "Full name");
      if (fullName.length < 2) fail("Enter your full name.");
      if (!str(input.registrationNo, 100, "Company registration number")) fail("Company registration number is required.");
      if (!str(input.panVatNo, 100, "PAN / VAT number")) fail("PAN / VAT number is required.");

      const result = await tx(pool, async (conn) => {
        const [existing] = await conn.query("SELECT id FROM users WHERE email = ? LIMIT 1", [email]);
        if (existing.length) fail("An account already exists for this email address.");
        const [rows] = await conn.query("SELECT COALESCE(MAX(id), 0) + 1 AS nxt FROM organizations");
        const orgCode = `ORG-${String(rows[0].nxt).padStart(4, "0")}`;
        const profile = {
          business_scope: "",
          directors: [{ name: fullName, designation: "Managing Director", share_percent: 100 }],
          documents_declared: [],
        };
        const [orgResult] = await conn.query(
          `INSERT INTO organizations (org_code, legal_name, trade_name, org_type, registration_no, pan_vat_no, email, phone, address, city, province, country, status, risk_rating, profile, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Nepal', 'PENDING', 'LOW', ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())`,
          [orgCode, legalName, tradeName, orgType, str(input.registrationNo, 100), str(input.panVatNo, 100), email, str(input.phone, 40) || null, str(input.address, 255) || null, str(input.city, 100) || null, str(input.province, 100) || null, JSON.stringify(profile)]
        );
        const orgId = orgResult.insertId;
        const hash = await bcrypt.hash(input.password, 12);
        const [userResult] = await conn.query(
          `INSERT INTO users (org_id, email, password_hash, full_name, phone, role, status, created_at)
           VALUES (?, ?, ?, ?, ?, 'LICENSEE_ADMIN', 'ACTIVE', UTC_TIMESTAMP())`,
          [orgId, email, hash, fullName, str(input.phone, 40) || null]
        );
        const userId = userResult.insertId;
        ctx.user = { id: userId, full_name: fullName, role: "LICENSEE_ADMIN", org_id: orgId };
        const sessionId = await createSession(ctx, conn, userId);
        await writeAudit(ctx, conn, { action: "ORGANIZATION_REGISTERED", entityType: "ORGANIZATION", entityId: orgId, description: `Registered applicant organisation ${legalName} (${orgCode}) and administrator account.` });
        await notifyRole(conn, ["SUPER_ADMIN", "LICENSING_OFFICER"], {
          title: "New applicant organisation registered",
          message: `${legalName} (${orgCode}) created an account and can now submit a licence application.`,
          category: "LICENSING", severity: "INFO", link: "/regulator/applications",
        });
        return { userId, orgId, orgCode };
      });

      const [userRows] = await pool.query("SELECT u.id, u.email, u.full_name, u.phone, u.role, u.status, u.org_id, o.legal_name AS org_name, u.created_at FROM users u LEFT JOIN organizations o ON o.id = u.org_id WHERE u.id = ?", [result.userId]);
      const [orgRows] = await pool.query("SELECT * FROM organizations WHERE id = ?", [result.orgId]);
      return { user: mapUser(userRows[0]), org: camelize(orgRows[0]) };
    },

    changePassword: async (_p, { currentPassword, newPassword }, ctx) => {
      const user = requireUser(ctx);
      const [[row]] = await ctx.pool.query("SELECT password_hash, email, full_name FROM users WHERE id = ?", [user.id]);
      const ok = await bcrypt.compare(String(currentPassword || ""), row.password_hash);
      if (!ok) fail("Current password is incorrect.");
      const problem = passwordProblem(newPassword, [row.email, row.full_name]);
      if (problem) fail(problem);
      if (await bcrypt.compare(String(newPassword), row.password_hash)) fail("Choose a password you have not used before.");
      const hash = await bcrypt.hash(newPassword, 12);
      await ctx.pool.query("UPDATE users SET password_hash = ?, password_changed_at = UTC_TIMESTAMP() WHERE id = ?", [hash, user.id]);
      await ctx.pool.query("DELETE FROM sessions WHERE user_id = ? AND id <> ?", [user.id, user.sessionId]);
      await writeAudit(ctx, ctx.pool, { action: "PASSWORD_CHANGED", entityType: "USER", entityId: user.id, description: `${user.full_name} changed their password. Other sessions were signed out.` });
      return true;
    },

    updateMyProfile: async (_p, { fullName, phone }, ctx) => {
      const user = requireUser(ctx);
      const name = str(fullName, 160, "Full name");
      if (name.length < 2) fail("Enter your full name.");
      await ctx.pool.query("UPDATE users SET full_name = ?, phone = ? WHERE id = ?", [name, str(phone, 40) || null, user.id]);
      await writeAudit(ctx, ctx.pool, { action: "PROFILE_UPDATED", entityType: "USER", entityId: user.id, description: "Updated own profile name and phone number." });
      const [[row]] = await ctx.pool.query("SELECT u.id, u.email, u.full_name, u.phone, u.role, u.status, u.org_id, o.legal_name AS org_name, u.last_login_at, u.created_at FROM users u LEFT JOIN organizations o ON o.id = u.org_id WHERE u.id = ?", [user.id]);
      return mapUser(row);
    },

    submitPublicComplaint: async (_p, { input }, ctx) => {
      const { pool } = ctx;
      checkPublicComplaintRate(ctx.ip || "unknown");
      const name = str(input.complainantName, 160, "Your name");
      const email = str(input.email, 180, "Email").toLowerCase();
      const phone = str(input.phone, 40, "Phone");
      if (name.length < 2) fail("Enter your name.");
      if (!emailValid(email) && phone.length < 6) fail("Provide an email address or phone number so the Authority can contact you.");
      const subject = str(input.subject, 200, "Subject");
      const description = str(input.description, 5000, "Description");
      if (subject.length < 6) fail("Enter a clear subject for the complaint.");
      if (description.length < 20) fail("Describe the complaint in at least 20 characters.");
      const categories = ["SALES_PRACTICE", "IMPORT_VIOLATION", "UNLICENSED_ACTIVITY", "DOCUMENT_FRAUD", "AFTER_SALES", "PRICING", "OTHER"];
      const category = String(input.category || "OTHER").toUpperCase();
      if (!categories.includes(category)) fail("Select a valid complaint category.");
      let orgId = null;
      if (input.orgId) {
        const [[org]] = await pool.query("SELECT id FROM organizations WHERE id = ?", [input.orgId]);
        if (!org) fail("The selected organisation was not found.");
        orgId = org.id;
      }
      const referenceNo = await nextReference(pool, "complaints", "reference_no", `CMP-${new Date().getUTCFullYear()}-`);
      const priority = ["UNLICENSED_ACTIVITY", "IMPORT_VIOLATION", "DOCUMENT_FRAUD"].includes(category) ? "HIGH" : "MEDIUM";
      const [res] = await pool.query(
        `INSERT INTO complaints (reference_no, complainant_name, complainant_email, complainant_phone, org_id, subject, category, description, status, priority, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'NEW', ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())`,
        [referenceNo, name, email || null, phone || null, orgId, subject, category, description, priority]
      );
      await writeAudit(ctx, pool, { action: "COMPLAINT_FILED", entityType: "COMPLAINT", entityId: res.insertId, description: `Public complaint ${referenceNo} filed${orgId ? ` against organisation #${orgId}` : ""}.`, actor: { id: null, full_name: name, role: "PUBLIC" } });
      await notifyRole(pool, ["ENFORCEMENT_OFFICER", "SUPER_ADMIN"], {
        title: "New public complaint received",
        message: `${referenceNo}: ${subject}. Review and triage the complaint.`,
        category: "ENFORCEMENT", severity: priority === "HIGH" ? "CRITICAL" : "WARNING", link: "/regulator/enforcement",
      });
      return { referenceNo, message: `Complaint received. Keep reference ${referenceNo} and use your email address to track its status.` };
    },
  },
};
