import crypto from "node:crypto";
import {
  fail, requireRegulator, requireLicensee, requireLicenseeAdmin, requireUser, requireOrgAccess,
  str, writeAudit, notifyOrg, notifyRole, tx, today, addMonths,
  nextReference, sanitizeLike, PERM, parseJson,
} from "../../lib/helpers.js";
import { camelize, camelizeAll, mapLicense } from "../mappers.js";

const APP_SELECT = `
  SELECT a.*, o.legal_name AS org_name, o.org_type, o.city AS org_city,
         lt.name AS license_type_name, lt.code AS license_type_code, lt.applies_to,
         r.full_name AS reviewer_name, pl.license_no AS parent_license_no
  FROM applications a
  JOIN organizations o ON o.id = a.org_id
  JOIN license_types lt ON lt.id = a.license_type_id
  LEFT JOIN users r ON r.id = a.reviewer_id
  LEFT JOIN licenses pl ON pl.id = a.parent_license_id`;

const LICENSE_SELECT = `
  SELECT l.*, lt.name AS license_type_name, lt.code AS license_type_code, lt.applies_to,
         o.legal_name AS org_name, o.org_type, o.city AS org_city, u.full_name AS issued_by_name
  FROM licenses l
  JOIN license_types lt ON lt.id = l.license_type_id
  JOIN organizations o ON o.id = l.org_id
  LEFT JOIN users u ON u.id = l.issued_by`;

const CHARGEABLE = ["SUBMITTED", "UNDER_REVIEW", "INFO_REQUESTED"];

export async function refreshOrgStatus(conn, orgId) {
  const [rows] = await conn.query("SELECT status, expires_at FROM licenses WHERE org_id = ?", [orgId]);
  const t = today();
  const active = rows.filter((r) => r.status === "ACTIVE" && String(r.expires_at).slice(0, 10) >= t).length;
  const suspended = rows.filter((r) => r.status === "SUSPENDED").length;
  const revoked = rows.filter((r) => r.status === "REVOKED").length;
  let status = "PENDING";
  if (active > 0) status = "ACTIVE";
  else if (suspended > 0) status = "SUSPENDED";
  else if (revoked > 0) status = "REVOKED";
  await conn.query("UPDATE organizations SET status = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?", [status, orgId]);
  return status;
}

async function fetchApplication(pool, id) {
  const [[row]] = await pool.query(`${APP_SELECT} WHERE a.id = ? LIMIT 1`, [id]);
  return row ? camelize(row) : null;
}

async function fetchLicense(pool, id) {
  const [[row]] = await pool.query(`${LICENSE_SELECT} WHERE l.id = ? LIMIT 1`, [id]);
  return row ? mapLicense(row) : null;
}

function validatePayload(payload) {
  const p = payload && typeof payload === "object" ? payload : {};
  if (p.declaration !== true) fail("Confirm the declaration before submitting the application.");
  const directors = Array.isArray(p.directors) ? p.directors.filter((d) => d && String(d.name || "").trim()) : [];
  if (!directors.length) fail("Add at least one director or proprietor.");
  const premises = p.premises || {};
  if (!String(premises.address || "").trim() || !String(premises.city || "").trim()) fail("Provide the proposed premises address and city.");
  const docs = Array.isArray(p.documents_declared) ? p.documents_declared.filter(Boolean) : [];
  if (docs.length < 3) fail("Confirm the documents you have prepared. At least three document types are required.");
  return { ...p, directors, premises, documents_declared: docs };
}

export const licensingResolvers = {
  Query: {
    myLicenses: async (_p, _a, ctx) => {
      const user = requireUser(ctx);
      if (!user.org_id) return [];
      const [rows] = await ctx.pool.query(`${LICENSE_SELECT} WHERE l.org_id = ? ORDER BY l.expires_at DESC`, [user.org_id]);
      return rows.map(mapLicense);
    },

    myApplications: async (_p, _a, ctx) => {
      const user = requireLicensee(ctx);
      const [rows] = await ctx.pool.query(`${APP_SELECT} WHERE a.org_id = ? ORDER BY a.created_at DESC`, [user.org_id]);
      return camelizeAll(rows);
    },

    application: async (_p, { id }, ctx) => {
      const user = requireUser(ctx);
      const app = await fetchApplication(ctx.pool, id);
      if (!app) fail("Application not found.", "NOT_FOUND");
      requireOrgAccess(ctx, app.orgId);
      return app;
    },

    applications: async (_p, { status, search }, ctx) => {
      requireRegulator(ctx);
      const params = [];
      let sql = `${APP_SELECT} WHERE 1 = 1`;
      if (status) {
        sql += " AND a.status = ?";
        params.push(status.toUpperCase());
      }
      if (search) {
        sql += " AND (a.reference_no LIKE ? OR o.legal_name LIKE ? OR o.org_code LIKE ?)";
        const like = sanitizeLike(search);
        params.push(like, like, like);
      }
      sql += " ORDER BY FIELD(a.status,'SUBMITTED','UNDER_REVIEW','INFO_REQUESTED','DRAFT','APPROVED','REJECTED','WITHDRAWN'), a.created_at DESC";
      const [rows] = await ctx.pool.query(sql, params);
      return camelizeAll(rows);
    },

    licenses: async (_p, { search, status, typeCode, orgId }, ctx) => {
      requireRegulator(ctx);
      const params = [];
      let sql = `${LICENSE_SELECT} WHERE 1 = 1`;
      if (search) {
        sql += " AND (l.license_no LIKE ? OR o.legal_name LIKE ? OR o.trade_name LIKE ?)";
        const like = sanitizeLike(search);
        params.push(like, like, like);
      }
      if (typeCode) {
        sql += " AND lt.code = ?";
        params.push(typeCode.toUpperCase());
      }
      if (orgId) {
        sql += " AND l.org_id = ?";
        params.push(orgId);
      }
      sql += " ORDER BY l.expires_at ASC";
      const [rows] = await ctx.pool.query(sql, params);
      let mapped = rows.map(mapLicense);
      if (status) mapped = mapped.filter((r) => r.status === status.toUpperCase());
      return mapped;
    },
  },

  Mutation: {
    saveApplication: async (_p, { input }, ctx) => {
      const user = requireLicenseeAdmin(ctx);
      const typeCode = String(input.licenseTypeCode || "").toUpperCase();
      const [[lt]] = await ctx.pool.query("SELECT * FROM license_types WHERE code = ? AND is_active = 1", [typeCode]);
      if (!lt) fail("Select a valid licence type.");
      const appType = String(input.applicationType || "NEW").toUpperCase();
      if (!["NEW", "RENEWAL", "AMENDMENT"].includes(appType)) fail("Select a valid application type.");
      if (input.id) {
        const existing = await fetchApplication(ctx.pool, input.id);
        if (!existing) fail("Application not found.", "NOT_FOUND");
        if (existing.orgId !== user.org_id) fail("You can only edit your own application.", "FORBIDDEN");
        if (!["DRAFT", "INFO_REQUESTED"].includes(existing.status)) fail("Only draft applications or applications with an information request can be edited.");
        if (existing.licenseTypeCode !== typeCode) fail("The licence type cannot be changed. Create a new application instead.");
        const payload = input.payload && typeof input.payload === "object" ? input.payload : parseJson(existing.payload, {});
        await ctx.pool.query("UPDATE applications SET payload = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?", [JSON.stringify(payload), existing.id]);
        await writeAudit(ctx, ctx.pool, { action: "APPLICATION_DRAFT_SAVED", entityType: "APPLICATION", entityId: existing.id, description: `Updated details for application ${existing.referenceNo}.` });
        return fetchApplication(ctx.pool, existing.id);
      }
      let parentLicenseId = null;
      if (appType !== "NEW") {
        if (!input.parentLicenseId) fail("Select the licence this application relates to.");
        const [[parent]] = await ctx.pool.query("SELECT * FROM licenses WHERE id = ? AND org_id = ?", [input.parentLicenseId, user.org_id]);
        if (!parent) fail("The selected licence does not belong to your organisation.");
        if (parent.license_type_id !== lt.id) fail("The selected licence does not match the application type.");
        if (parent.status === "REVOKED") fail("A revoked licence cannot be renewed or amended. Submit a new application.");
        parentLicenseId = parent.id;
      }
      const [open] = await ctx.pool.query(
        "SELECT reference_no FROM applications WHERE org_id = ? AND license_type_id = ? AND application_type = ? AND status IN ('DRAFT','SUBMITTED','UNDER_REVIEW','INFO_REQUESTED') LIMIT 1",
        [user.org_id, lt.id, appType]
      );
      if (open.length) fail(`An open ${appType.toLowerCase()} application already exists for this licence type (${open[0].reference_no}).`);
      if (appType === "NEW") {
        const [existing] = await ctx.pool.query(
          "SELECT license_no FROM licenses WHERE org_id = ? AND license_type_id = ? AND status IN ('ACTIVE','SUSPENDED') AND expires_at >= CURDATE() LIMIT 1",
          [user.org_id, lt.id]
        );
        if (existing.length) fail(`Your organisation already holds ${existing[0].license_no} for this licence type. Use a renewal or amendment instead.`);
      }
      const payload = input.payload && typeof input.payload === "object" ? input.payload : {};
      const year = new Date().getUTCFullYear();
      const referenceNo = await nextReference(ctx.pool, "applications", "reference_no", `APP-${year}-`);
      const [res] = await ctx.pool.query(
        `INSERT INTO applications (reference_no, org_id, license_type_id, application_type, parent_license_id, status, payload, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'DRAFT', ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())`,
        [referenceNo, user.org_id, lt.id, appType, parentLicenseId, JSON.stringify(payload), user.id]
      );
      await writeAudit(ctx, ctx.pool, { action: "APPLICATION_DRAFT_SAVED", entityType: "APPLICATION", entityId: res.insertId, description: `Saved ${appType.toLowerCase()} application ${referenceNo} for ${lt.name}.` });
      return fetchApplication(ctx.pool, res.insertId);
    },

    submitApplication: async (_p, { id }, ctx) => {
      const user = requireLicenseeAdmin(ctx);
      const result = await tx(ctx.pool, async (conn) => {
        const [rows] = await conn.query(`${APP_SELECT} WHERE a.id = ? FOR UPDATE`, [id]);
        const app = rows[0];
        if (!app) fail("Application not found.", "NOT_FOUND");
        if (app.org_id !== user.org_id) fail("You can only submit your own application.", "FORBIDDEN");
        if (!["DRAFT", "INFO_REQUESTED"].includes(app.status)) fail(`Application ${app.reference_no} cannot be submitted from status ${app.status}.`);
        const resubmission = app.status === "INFO_REQUESTED";
        if (!resubmission) validatePayload(parseJson(app.payload, {}));
        const year = new Date().getUTCFullYear();
        if (!resubmission) {
          const renewal = app.application_type === "RENEWAL";
          const feeCode = `${renewal ? "REN" : "FEE"}-${app.license_type_code}`;
          const [[fee]] = await conn.query("SELECT amount FROM fee_schedule WHERE code = ? AND is_active = 1", [feeCode]);
          const amount = fee ? Number(fee.amount) : Math.round(Number(app.base_fee) * (renewal ? 0.8 : 1));
          const payRef = await nextReference(conn, "payments", "reference_no", `PAY-${year}-`);
          await conn.query(
            `INSERT INTO payments (org_id, reference_no, payable_type, application_id, amount, status, notes, created_by, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, 'PENDING', ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())`,
            [app.org_id, payRef, renewal ? "RENEWAL_FEE" : "LICENSE_FEE", app.id, amount, `${renewal ? "Renewal" : "Application"} fee for ${app.reference_no}`, user.id]
          );
        } else {
          const [[unpaid]] = await conn.query("SELECT COUNT(*) AS n FROM payments WHERE application_id = ? AND status = 'PENDING'", [app.id]);
          if (unpaid.n > 0) fail("Pay the outstanding application fee before resubmitting.");
        }
        await conn.query("UPDATE applications SET status = 'SUBMITTED', submitted_at = UTC_TIMESTAMP(), updated_at = UTC_TIMESTAMP() WHERE id = ?", [app.id]);
        await writeAudit(ctx, conn, { action: resubmission ? "APPLICATION_RESUBMITTED" : "APPLICATION_SUBMITTED", entityType: "APPLICATION", entityId: app.id, description: `${resubmission ? "Resubmitted" : "Submitted"} ${app.reference_no} (${app.application_type}) for ${app.org_name}.` });
        await notifyRole(conn, ["LICENSING_OFFICER", "SUPER_ADMIN"], {
          title: resubmission ? "Application resubmitted after information request" : "New licence application submitted",
          message: `${app.org_name}: ${app.reference_no} — ${app.license_type_name}. Review fees and inspection status before deciding.`,
          category: "LICENSING", severity: "INFO", link: "/regulator/applications",
        });
        return app.id;
      });
      return fetchApplication(ctx.pool, result);
    },

    withdrawApplication: async (_p, { id }, ctx) => {
      const user = requireLicenseeAdmin(ctx);
      const app = await fetchApplication(ctx.pool, id);
      if (!app) fail("Application not found.", "NOT_FOUND");
      if (app.orgId !== user.org_id) fail("You can only withdraw your own application.", "FORBIDDEN");
      if (!["DRAFT", "SUBMITTED", "INFO_REQUESTED"].includes(app.status)) fail(`Application ${app.referenceNo} cannot be withdrawn from status ${app.status}.`);
      await tx(ctx.pool, async (conn) => {
        await conn.query("UPDATE applications SET status = 'WITHDRAWN', decided_at = UTC_TIMESTAMP(), updated_at = UTC_TIMESTAMP() WHERE id = ?", [app.id]);
        await conn.query("UPDATE payments SET status = 'REJECTED', notes = CONCAT(COALESCE(notes, ''), ' — application withdrawn') WHERE application_id = ? AND status = 'PENDING'", [app.id]);
        await writeAudit(ctx, conn, { action: "APPLICATION_WITHDRAWN", entityType: "APPLICATION", entityId: app.id, description: `Withdrew application ${app.referenceNo}.` });
      });
      return fetchApplication(ctx.pool, id);
    },

    payFee: async (_p, { paymentId }, ctx) => {
      const user = requireLicensee(ctx);
      if (String(process.env.PAYMENT_MODE || "demo") !== "demo") {
        fail("Online payment gateway is not configured. Pay by bank transfer and submit the reference for verification.", "PAYMENT_UNAVAILABLE");
      }
      const result = await tx(ctx.pool, async (conn) => {
        const [[pay]] = await conn.query("SELECT * FROM payments WHERE id = ? FOR UPDATE", [paymentId]);
        if (!pay) fail("Fee invoice not found.", "NOT_FOUND");
        if (pay.org_id !== user.org_id) fail("You can only pay fees for your own organisation.", "FORBIDDEN");
        if (pay.status !== "PENDING") fail(`This fee is already ${pay.status.toLowerCase()}.`);
        const year = new Date().getUTCFullYear();
        const receipt = await nextReference(conn, "payments", "receipt_no", `RCPT-${year}-`);
        const txn = `DEMO-${crypto.randomBytes(5).toString("hex").toUpperCase()}`;
        await conn.query(
          `UPDATE payments SET method = 'DEMO', status = 'VERIFIED', transaction_ref = ?, paid_at = UTC_TIMESTAMP(),
             verified_at = UTC_TIMESTAMP(), receipt_no = ?,
             notes = CONCAT(COALESCE(notes, ''), ' — paid via demonstration gateway') , updated_at = UTC_TIMESTAMP()
           WHERE id = ?`,
          [txn, receipt, pay.id]
        );
        await writeAudit(ctx, conn, { action: "PAYMENT_MADE", entityType: "PAYMENT", entityId: pay.id, description: `Paid ${pay.reference_no} (NPR ${Number(pay.amount).toLocaleString("en-IN")}) via demonstration gateway. Receipt ${receipt}.`, metadata: { gateway: "demo", transactionRef: txn, receiptNo: receipt } });
        await notifyOrg(conn, pay.org_id, { title: "Payment receipt issued", message: `Payment ${pay.reference_no} for NPR ${Number(pay.amount).toLocaleString("en-IN")} is confirmed. Receipt ${receipt}.`, category: "FINANCE", severity: "INFO", link: "/app/finance" });
        return pay.id;
      });
      const [[row]] = await ctx.pool.query(
        `SELECT p.*, o.legal_name AS org_name, u.full_name AS verifier_name, a.reference_no AS related_reference
         FROM payments p JOIN organizations o ON o.id = p.org_id LEFT JOIN users u ON u.id = p.verified_by
         LEFT JOIN applications a ON a.id = p.application_id WHERE p.id = ?`,
        [result]
      );
      return camelize(row);
    },

    startApplicationReview: async (_p, { id, note }, ctx) => {
      const user = requireRegulator(ctx, PERM.licensing);
      const app = await fetchApplication(ctx.pool, id);
      if (!app) fail("Application not found.", "NOT_FOUND");
      if (app.status !== "SUBMITTED") fail(`Only submitted applications can move into review. Current status: ${app.status}.`);
      await ctx.pool.query(
        "UPDATE applications SET status = 'UNDER_REVIEW', reviewer_id = ?, review_notes = COALESCE(?, review_notes), updated_at = UTC_TIMESTAMP() WHERE id = ? AND status = 'SUBMITTED'",
        [user.id, note ? str(note, 2000, "Review note") : null, id]
      );
      await writeAudit(ctx, ctx.pool, { action: "APPLICATION_UNDER_REVIEW", entityType: "APPLICATION", entityId: id, description: `Started review of ${app.referenceNo}.` });
      return fetchApplication(ctx.pool, id);
    },

    requestApplicationInfo: async (_p, { id, note }, ctx) => {
      requireRegulator(ctx, PERM.licensing);
      const cleanNote = str(note, 2000, "Information request");
      if (cleanNote.length < 10) fail("Describe the information or correction required.");
      const app = await fetchApplication(ctx.pool, id);
      if (!app) fail("Application not found.", "NOT_FOUND");
      if (!["SUBMITTED", "UNDER_REVIEW"].includes(app.status)) fail(`Cannot request information from an application in status ${app.status}.`);
      await tx(ctx.pool, async (conn) => {
        await conn.query("UPDATE applications SET status = 'INFO_REQUESTED', reviewer_id = ?, review_notes = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?", [ctx.user.id, cleanNote, id]);
        await writeAudit(ctx, conn, { action: "APPLICATION_INFO_REQUESTED", entityType: "APPLICATION", entityId: id, description: `Requested additional information for ${app.referenceNo}.` });
        await notifyOrg(conn, app.orgId, { title: "Additional information requested", message: `${app.referenceNo}: ${cleanNote}`, category: "LICENSING", severity: "WARNING", link: "/app/licensing" });
      });
      return fetchApplication(ctx.pool, id);
    },

    decideApplication: async (_p, { id, decision, reason, conditions }, ctx) => {
      const user = requireRegulator(ctx, PERM.licensing);
      const dec = String(decision || "").toUpperCase();
      if (!["APPROVE", "REJECT"].includes(dec)) fail("Decision must be APPROVE or REJECT.");
      const cleanReason = str(reason, 3000, "Decision reason");
      if (cleanReason.length < 5) fail("Provide a decision reason.");
      const cleanConditions = conditions ? str(conditions, 4000, "Conditions") : null;

      const result = await tx(ctx.pool, async (conn) => {
        const [rows] = await conn.query(
          `SELECT a.*, lt.name AS license_type_name, lt.code AS license_type_code, lt.validity_months, lt.requires_inspection,
                  lt.base_fee, o.legal_name AS org_name, o.status AS org_status, o.province AS org_province
           FROM applications a JOIN license_types lt ON lt.id = a.license_type_id
           JOIN organizations o ON o.id = a.org_id WHERE a.id = ? FOR UPDATE`,
          [id]
        );
        const app = rows[0];
        if (!app) fail("Application not found.", "NOT_FOUND");
        if (dec === "REJECT") {
          if (!CHARGEABLE.includes(app.status)) fail(`Application ${app.reference_no} cannot be rejected from status ${app.status}.`);
          await conn.query("UPDATE applications SET status = 'REJECTED', reviewer_id = ?, decision_reason = ?, decided_at = UTC_TIMESTAMP(), updated_at = UTC_TIMESTAMP() WHERE id = ?", [user.id, cleanReason, id]);
          await writeAudit(ctx, conn, { action: "APPLICATION_REJECTED", entityType: "APPLICATION", entityId: id, description: `Rejected ${app.reference_no} for ${app.org_name}: ${cleanReason}` });
          await notifyOrg(conn, app.org_id, { title: "Application rejected", message: `${app.reference_no} was rejected. Reason: ${cleanReason}`, category: "LICENSING", severity: "CRITICAL", link: "/app/licensing" });
          return id;
        }

        if (!["SUBMITTED", "UNDER_REVIEW"].includes(app.status)) fail(`Application ${app.reference_no} cannot be approved from status ${app.status}.`);
        const [[fee]] = await conn.query("SELECT COUNT(*) AS n FROM payments WHERE application_id = ? AND status = 'VERIFIED'", [id]);
        if (!fee.n) fail("Cannot approve: the application fee has not been verified. Verify the payment in Finance first.", "PRECONDITION_FAILED");
        if (app.requires_inspection) {
          const [[ins]] = await conn.query("SELECT COUNT(*) AS n FROM inspections WHERE application_id = ? AND status = 'COMPLETED' AND outcome IN ('PASSED','CONDITIONAL')", [id]);
          if (!ins.n) fail("Cannot approve: the licence type requires a completed inspection with outcome PASSED or CONDITIONAL. Schedule and complete an inspection first.", "PRECONDITION_FAILED");
        }
        const year = new Date().getUTCFullYear();
        const t = today();
        let licenseNo = null;
        let expiresAt = null;
        if (app.application_type === "NEW") {
          const [existing] = await conn.query("SELECT license_no FROM licenses WHERE org_id = ? AND license_type_id = ? AND status IN ('ACTIVE','SUSPENDED') AND expires_at >= CURDATE() LIMIT 1", [app.org_id, app.license_type_id]);
          if (existing.length) fail(`Cannot approve: the organisation already holds active licence ${existing[0].license_no} of this type.`);
          licenseNo = await nextReference(conn, "licenses", "license_no", `TTRA-${app.license_type_code}-${year}-`);
          expiresAt = addMonths(t, app.validity_months);
          const conditionText = cleanConditions || "Comply with all licence conditions, display the licence at the approved premises, keep statutory registers and submit periodic returns.";
          const [licRes] = await conn.query(
            `INSERT INTO licenses (license_no, org_id, license_type_id, application_id, status, issued_at, expires_at, conditions, issued_by, created_at, updated_at)
             VALUES (?, ?, ?, ?, 'ACTIVE', ?, ?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())`,
            [licenseNo, app.org_id, app.license_type_id, app.id, t, expiresAt, conditionText, user.id]
          );
          await refreshOrgStatus(conn, app.org_id);
          await writeAudit(ctx, conn, { action: "LICENSE_ISSUED", entityType: "LICENSE", entityId: licRes.insertId, description: `Issued ${licenseNo} (${app.license_type_name}) to ${app.org_name}; expires ${expiresAt}.` });
        } else if (app.application_type === "RENEWAL") {
          if (!app.parent_license_id) fail("Cannot approve renewal: the parent licence is missing.");
          const [[parent]] = await conn.query("SELECT * FROM licenses WHERE id = ? FOR UPDATE", [app.parent_license_id]);
          if (!parent) fail("Parent licence not found.");
          if (parent.org_id !== app.org_id || parent.license_type_id !== app.license_type_id) fail("Parent licence does not match this application.");
          if (parent.status === "REVOKED") fail("A revoked licence cannot be renewed. Submit a new application.");
          const base = String(parent.expires_at).slice(0, 10) >= t ? String(parent.expires_at).slice(0, 10) : t;
          expiresAt = addMonths(base, app.validity_months);
          const newStatus = parent.status === "EXPIRED" ? "ACTIVE" : parent.status;
          await conn.query("UPDATE licenses SET expires_at = ?, status = ?, status_reason = NULL, conditions = COALESCE(?, conditions), updated_at = UTC_TIMESTAMP() WHERE id = ?", [expiresAt, newStatus, cleanConditions, parent.id]);
          licenseNo = parent.license_no;
          await refreshOrgStatus(conn, app.org_id);
          await writeAudit(ctx, conn, { action: "LICENSE_RENEWED", entityType: "LICENSE", entityId: parent.id, description: `Renewed ${parent.license_no} for ${app.org_name}; new expiry ${expiresAt}.` });
        } else {
          const upd = parseJson(app.payload, {}).organization_updates;
          if (upd && typeof upd === "object") {
            const allowed = ["trade_name", "email", "phone", "website", "address", "city", "province"];
            const sets = [];
            const vals = [];
            for (const key of allowed) if (typeof upd[key] === "string") { sets.push(`${key} = ?`); vals.push(upd[key].slice(0, 240)); }
            if (sets.length) await conn.query(`UPDATE organizations SET ${sets.join(", ")}, updated_at = UTC_TIMESTAMP() WHERE id = ?`, [...vals, app.org_id]);
          }
          licenseNo = "amendment";
          await writeAudit(ctx, conn, { action: "AMENDMENT_APPROVED", entityType: "APPLICATION", entityId: id, description: `Approved amendment ${app.reference_no} for ${app.org_name}.` });
        }
        await conn.query("UPDATE applications SET status = 'APPROVED', reviewer_id = ?, decision_reason = ?, review_notes = COALESCE(review_notes, ?), decided_at = UTC_TIMESTAMP(), updated_at = UTC_TIMESTAMP() WHERE id = ?", [user.id, cleanReason, cleanReason, id]);
        await writeAudit(ctx, conn, { action: "APPLICATION_APPROVED", entityType: "APPLICATION", entityId: id, description: `Approved ${app.reference_no} for ${app.org_name}.` });
        const msg = app.application_type === "NEW"
          ? `Licence ${licenseNo} has been issued and is valid until ${expiresAt}.`
          : app.application_type === "RENEWAL" ? `Licence ${licenseNo} has been renewed. New expiry date: ${expiresAt}.` : `Amendment ${app.reference_no} has been approved.`;
        await notifyOrg(conn, app.org_id, { title: app.application_type === "NEW" ? "Licence issued" : "Application approved", message: msg, category: "LICENSING", severity: "INFO", link: "/app/licensing" });
        return id;
      });
      return fetchApplication(ctx.pool, result);
    },

    setLicenseStatus: async (_p, { id, status, reason }, ctx) => {
      const user = requireRegulator(ctx, PERM.licensing);
      const target = String(status || "").toUpperCase();
      const cleanReason = str(reason, 2000, "Reason");
      if (cleanReason.length < 5) fail("Provide a reason for changing the licence status.");
      if (!["ACTIVE", "SUSPENDED", "REVOKED"].includes(target)) fail("Status must be ACTIVE, SUSPENDED or REVOKED.");
      await tx(ctx.pool, async (conn) => {
        const [[row]] = await conn.query(`${LICENSE_SELECT} WHERE l.id = ? FOR UPDATE`, [id]);
        if (!row) fail("Licence not found.", "NOT_FOUND");
        if (row.status === target) fail(`Licence ${row.license_no} is already ${target.toLowerCase()}.`);
        if (row.status === "REVOKED" && target !== "REVOKED") fail("A revoked licence cannot be reinstated. The holder must submit a new application.");
        if (target === "ACTIVE" && row.status !== "SUSPENDED") fail("Only a suspended licence can be reinstated.");
        if (String(row.expires_at).slice(0, 10) < today() && target === "ACTIVE") fail("An expired licence cannot be reinstated. The holder must apply for renewal.");
        if (target === "SUSPENDED" && row.status !== "ACTIVE") fail("Only an active licence can be suspended.");
        await conn.query("UPDATE licenses SET status = ?, status_reason = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?", [target, target === "ACTIVE" ? null : cleanReason, id]);
        const orgStatus = await refreshOrgStatus(conn, row.org_id);
        const label = target === "SUSPENDED" ? "suspended" : target === "REVOKED" ? "revoked" : "reinstated";
        await writeAudit(ctx, conn, { action: `LICENSE_${target === "ACTIVE" ? "REINSTATED" : target}`, entityType: "LICENSE", entityId: id, description: `${label[0].toUpperCase() + label.slice(1)} licence ${row.license_no} for ${row.org_name}: ${cleanReason}`, metadata: { orgStatus } });
        await notifyOrg(conn, row.org_id, {
          title: `Licence ${label}`,
          message: `${row.license_no} (${row.license_type_name}) has been ${label}. ${cleanReason}`,
          category: "LICENSING", severity: target === "ACTIVE" ? "INFO" : "CRITICAL", link: "/app/licensing",
        });
      });
      return fetchLicense(ctx.pool, id);
    },
  },
};
