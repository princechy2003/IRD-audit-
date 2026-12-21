import bcrypt from "bcryptjs";
import {
  fail, requireUser, requireRegulator, requireRole, requireLicensee, requireLicenseeAdmin, isRegulator,
  str, num, emailValid, passwordProblem, writeAudit, notifyOrg, notifyUsers, tx, today,
  addDays, nextReference, sanitizeLike, mapPublicSettings, PERM, REGULATOR_ROLES, LICENSEE_ROLES,
} from "../../lib/helpers.js";
import { camelize, camelizeAll } from "../mappers.js";

function monthBuckets(n = 6) {
  const now = new Date();
  const out = [];
  for (let i = n - 1; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    out.push({ key: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`, label: d.toLocaleString("en-US", { month: "short", timeZone: "UTC" }) });
  }
  return out;
}

async function fetchPayment(db, id) {
  const [[row]] = await db.query(
    `SELECT p.*, o.legal_name AS org_name, u.full_name AS verifier_name
     FROM payments p JOIN organizations o ON o.id = p.org_id LEFT JOIN users u ON u.id = p.verified_by WHERE p.id = ?`,
    [id]
  );
  return row ? camelize(row) : null;
}

async function fetchOrg(db, id) {
  const [[row]] = await db.query("SELECT * FROM organizations WHERE id = ?", [id]);
  return row ? camelize(row) : null;
}

async function fetchUser(db, id) {
  const [[row]] = await db.query(
    "SELECT u.id, u.email, u.full_name, u.phone, u.role, u.status, u.org_id, o.legal_name AS org_name, u.last_login_at, u.created_at FROM users u LEFT JOIN organizations o ON o.id = u.org_id WHERE u.id = ?",
    [id]
  );
  return row ? camelize(row) : null;
}

export const adminResolvers = {
  Query: {
    me: async (_p, _a, ctx) => {
      const u = requireUser(ctx);
      const [rows] = await ctx.pool.query(
        "SELECT u.id, u.email, u.full_name, u.phone, u.role, u.status, u.org_id, o.legal_name AS org_name, u.last_login_at, u.created_at FROM users u LEFT JOIN organizations o ON o.id = u.org_id WHERE u.id = ?",
        [u.id]
      );
      return rows.length ? camelize(rows[0]) : null;
    },

    myOrg: async (_p, _a, ctx) => {
      const u = requireUser(ctx);
      if (!u.org_id) return null;
      return fetchOrg(ctx.pool, u.org_id);
    },

    myDashboard: async (_p, _a, ctx) => {
      const u = requireLicensee(ctx);
      const orgId = u.org_id;
      const t = today();
      const [[counts]] = await ctx.pool.query(
        `SELECT
          (SELECT COUNT(*) FROM licenses WHERE org_id = ? AND status = 'ACTIVE' AND expires_at >= ?) AS active_licenses,
          (SELECT COUNT(*) FROM licenses WHERE org_id = ? AND status = 'ACTIVE' AND expires_at >= ? AND expires_at <= ?) AS expiring_soon,
          (SELECT COUNT(*) FROM vehicles WHERE org_id = ? AND status = 'AVAILABLE') AS available_stock,
          (SELECT COUNT(*) FROM vehicles WHERE org_id = ? AND status IN ('IN_TRANSIT','CUSTOMS')) AS vehicles_in_transit,
          (SELECT COUNT(*) FROM sales WHERE org_id = ? AND status = 'COMPLETED') AS total_sales,
          (SELECT COUNT(*) FROM sales WHERE org_id = ? AND status = 'COMPLETED' AND YEAR(sale_date) = YEAR(?) AND MONTH(sale_date) = MONTH(?)) AS sales_this_month,
          (SELECT COALESCE(SUM(total_amount),0) FROM sales WHERE org_id = ? AND status = 'COMPLETED' AND YEAR(sale_date) = YEAR(?) AND MONTH(sale_date) = MONTH(?)) AS revenue_this_month,
          (SELECT COALESCE(SUM(total_amount),0) FROM sales WHERE org_id = ? AND status = 'COMPLETED') AS revenue_total,
          (SELECT COUNT(*) FROM import_permits WHERE org_id = ? AND status IN ('SUBMITTED','UNDER_REVIEW','INFO_REQUESTED')) AS pending_permits,
          (SELECT COUNT(*) FROM complaints WHERE org_id = ? AND status IN ('NEW','TRIAGED','INVESTIGATING')) AS open_complaints,
          (SELECT COUNT(*) FROM cases WHERE org_id = ? AND status IN ('OPEN','INVESTIGATING','HEARING','APPEALED')) AS open_cases,
          (SELECT COALESCE(SUM(amount),0) FROM payments WHERE org_id = ? AND status = 'PENDING') AS pending_fees,
          (SELECT COUNT(*) FROM notifications WHERE (org_id = ? OR user_id = ?) AND is_read = 0) AS unread_notifications,
          (SELECT COUNT(*) FROM inspections WHERE org_id = ? AND outcome = 'FAILED' AND conducted_date >= DATE_SUB(?, INTERVAL 365 DAY)) AS failed_inspections`,
        [
          orgId, t, orgId, t, addDays(t, 45), orgId, orgId, orgId, orgId, t, t, orgId, t, t, orgId, orgId, orgId, orgId, orgId, orgId, orgId, orgId, t,
        ]
      );
      const c = camelize(counts);
      const complianceScore = Math.max(0, Math.min(100, 100 - c.openCases * 10 - c.openComplaints * 4 - c.failedInspections * 8));

      const buckets = monthBuckets(6);
      const [salesRows] = await ctx.pool.query(
        "SELECT DATE_FORMAT(sale_date, '%Y-%m') AS ym, COALESCE(SUM(total_amount),0) AS total, COUNT(*) AS n FROM sales WHERE org_id = ? AND status = 'COMPLETED' AND sale_date >= ? GROUP BY ym",
        [orgId, `${buckets[0].key}-01`]
      );
      const salesBy = Object.fromEntries(salesRows.map((r) => [r.ym, r]));
      const salesTrend = buckets.map((b) => ({ label: b.label, value: Number(salesBy[b.key]?.total || 0), count: Number(salesBy[b.key]?.n || 0) }));

      const [stockRows] = await ctx.pool.query("SELECT status, COUNT(*) AS n FROM vehicles WHERE org_id = ? GROUP BY status", [orgId]);
      const stockByStatus = stockRows.map((r) => ({ label: r.status, value: Number(r.n), count: Number(r.n) }));

      return {
        activeLicenses: Number(c.activeLicenses), expiringSoon: Number(c.expiringSoon), availableStock: Number(c.availableStock),
        vehiclesInTransit: Number(c.vehiclesInTransit), totalSales: Number(c.totalSales), salesThisMonth: Number(c.salesThisMonth),
        revenueThisMonth: Number(c.revenueThisMonth), revenueTotal: Number(c.revenueTotal), pendingPermits: Number(c.pendingPermits),
        openComplaints: Number(c.openComplaints), openCases: Number(c.openCases), pendingFees: Number(c.pendingFees),
        unreadNotifications: Number(c.unreadNotifications), complianceScore, salesTrend, stockByStatus,
      };
    },

    regulatorDashboard: async (_p, _a, ctx) => {
      requireRegulator(ctx);
      const t = today();
      const [[counts]] = await ctx.pool.query(
        `SELECT
          (SELECT COUNT(*) FROM applications WHERE status IN ('SUBMITTED','INFO_REQUESTED')) AS pending_applications,
          (SELECT COUNT(*) FROM applications WHERE status = 'UNDER_REVIEW') AS under_review_applications,
          (SELECT COUNT(*) FROM licenses WHERE status = 'ACTIVE' AND expires_at >= ?) AS active_licenses,
          (SELECT COUNT(*) FROM licenses WHERE status = 'ACTIVE' AND expires_at >= ? AND expires_at <= ?) AS expiring_soon,
          (SELECT COUNT(*) FROM import_permits WHERE status IN ('SUBMITTED','UNDER_REVIEW','INFO_REQUESTED')) AS permits_under_review,
          (SELECT COUNT(*) FROM inspections WHERE status IN ('SCHEDULED','IN_PROGRESS')) AS scheduled_inspections,
          (SELECT COUNT(*) FROM cases WHERE status IN ('OPEN','INVESTIGATING','HEARING','APPEALED')) AS open_cases,
          (SELECT COUNT(*) FROM complaints WHERE status = 'NEW') AS new_complaints,
          (SELECT COUNT(*) FROM payments WHERE status = 'PENDING') AS pending_payments,
          (SELECT COALESCE(SUM(amount),0) FROM payments WHERE status = 'VERIFIED') AS revenue_collected,
          (SELECT COUNT(DISTINCT org_id) FROM licenses WHERE status = 'ACTIVE' AND expires_at >= ?) AS licensed_organizations,
          (SELECT COUNT(DISTINCT l.org_id) FROM licenses l JOIN license_types lt ON lt.id = l.license_type_id WHERE l.status = 'ACTIVE' AND l.expires_at >= ? AND lt.applies_to = 'DEALER') AS active_dealers,
          (SELECT COUNT(DISTINCT l.org_id) FROM licenses l JOIN license_types lt ON lt.id = l.license_type_id WHERE l.status = 'ACTIVE' AND l.expires_at >= ? AND lt.applies_to = 'IMPORTER') AS active_importers,
          (SELECT COUNT(*) FROM vehicles) AS vehicles_registered`,
        [t, t, addDays(t, 45), t, t, t, t]
      );
      const c = camelize(counts);

      const [appRows] = await ctx.pool.query("SELECT status AS label, COUNT(*) AS value FROM applications GROUP BY status ORDER BY value DESC");
      const [licRows] = await ctx.pool.query(
        "SELECT lt.name AS label, COUNT(*) AS value FROM licenses l JOIN license_types lt ON lt.id = l.license_type_id WHERE l.status = 'ACTIVE' AND l.expires_at >= ? GROUP BY lt.name ORDER BY value DESC",
        [t]
      );
      const [permitRows] = await ctx.pool.query("SELECT status AS label, COUNT(*) AS value FROM import_permits GROUP BY status ORDER BY value DESC");
      const buckets = monthBuckets(6);
      const [revRows] = await ctx.pool.query(
        "SELECT DATE_FORMAT(COALESCE(paid_at, verified_at, created_at), '%Y-%m') AS ym, COALESCE(SUM(amount),0) AS total FROM payments WHERE status = 'VERIFIED' AND COALESCE(paid_at, verified_at, created_at) >= ? GROUP BY ym",
        [`${buckets[0].key}-01 00:00:00`]
      );
      const revBy = Object.fromEntries(revRows.map((r) => [r.ym, r.total]));
      const revenueByMonth = buckets.map((b) => ({ label: b.label, value: Number(revBy[b.key] || 0) }));

      const toPoints = (rows) => rows.map((r) => ({ label: r.label, value: Number(r.value), count: Number(r.value) }));
      return {
        pendingApplications: Number(c.pendingApplications), underReviewApplications: Number(c.underReviewApplications),
        activeLicenses: Number(c.activeLicenses), expiringSoon: Number(c.expiringSoon), permitsUnderReview: Number(c.permitsUnderReview),
        scheduledInspections: Number(c.scheduledInspections), openCases: Number(c.openCases), newComplaints: Number(c.newComplaints),
        pendingPayments: Number(c.pendingPayments), revenueCollected: Number(c.revenueCollected), licensedOrganizations: Number(c.licensedOrganizations),
        activeDealers: Number(c.activeDealers), activeImporters: Number(c.activeImporters), vehiclesRegistered: Number(c.vehiclesRegistered),
        applicationsByStatus: toPoints(appRows), licensesByType: toPoints(licRows), permitsByStatus: toPoints(permitRows), revenueByMonth,
      };
    },

    payments: async (_p, { status, search }, ctx) => {
      const user = requireUser(ctx);
      const params = [];
      let sql = `SELECT p.*, o.legal_name AS org_name, u.full_name AS verifier_name
                 FROM payments p JOIN organizations o ON o.id = p.org_id LEFT JOIN users u ON u.id = p.verified_by WHERE 1 = 1`;
      if (!isRegulator(user)) {
        sql += " AND p.org_id = ?";
        params.push(user.org_id);
      }
      if (status) {
        sql += " AND p.status = ?";
        params.push(status.toUpperCase());
      }
      if (search) {
        sql += " AND (p.reference_no LIKE ? OR p.receipt_no LIKE ? OR p.transaction_ref LIKE ? OR o.legal_name LIKE ?)";
        const like = sanitizeLike(search);
        params.push(like, like, like, like);
      }
      sql += " ORDER BY FIELD(p.status,'PENDING','VERIFIED','REJECTED','REFUNDED'), p.created_at DESC";
      const [rows] = await ctx.pool.query(sql, params);
      return camelizeAll(rows);
    },

    notifications: async (_p, _a, ctx) => {
      const u = requireUser(ctx);
      const [rows] = await ctx.pool.query(
        "SELECT * FROM notifications WHERE user_id = ? OR (org_id = ? AND user_id IS NULL) ORDER BY created_at DESC, id DESC LIMIT 60",
        [u.id, u.org_id || 0]
      );
      return camelizeAll(rows);
    },

    organizations: async (_p, { search, status }, ctx) => {
      requireRegulator(ctx);
      const params = [];
      let sql = "SELECT * FROM organizations WHERE 1 = 1";
      if (search) {
        sql += " AND (legal_name LIKE ? OR trade_name LIKE ? OR org_code LIKE ? OR registration_no LIKE ?)";
        const like = sanitizeLike(search);
        params.push(like, like, like, like);
      }
      if (status) {
        sql += " AND status = ?";
        params.push(status.toUpperCase());
      }
      sql += " ORDER BY FIELD(status,'PENDING','ACTIVE','SUSPENDED','REVOKED'), legal_name";
      const [rows] = await ctx.pool.query(sql, params);
      return camelizeAll(rows);
    },

    users: async (_p, { search, role, status, orgId }, ctx) => {
      const user = requireUser(ctx);
      if (!isRegulator(user) && user.role !== "LICENSEE_ADMIN") fail("You do not have permission to view user accounts.", "FORBIDDEN");
      const params = [];
      let sql = `SELECT u.id, u.email, u.full_name, u.phone, u.role, u.status, u.org_id, o.legal_name AS org_name, u.last_login_at, u.created_at
                 FROM users u LEFT JOIN organizations o ON o.id = u.org_id WHERE 1 = 1`;
      if (!isRegulator(user)) {
        sql += " AND u.org_id = ?";
        params.push(user.org_id);
      } else if (orgId) {
        sql += " AND u.org_id = ?";
        params.push(orgId);
      }
      if (search) {
        sql += " AND (u.full_name LIKE ? OR u.email LIKE ? OR o.legal_name LIKE ?)";
        const like = sanitizeLike(search);
        params.push(like, like, like);
      }
      if (role) {
        sql += " AND u.role = ?";
        params.push(role.toUpperCase());
      }
      if (status) {
        sql += " AND u.status = ?";
        params.push(status.toUpperCase());
      }
      sql += " ORDER BY FIELD(u.role,'SUPER_ADMIN','LICENSING_OFFICER','INSPECTOR','ENFORCEMENT_OFFICER','FINANCE_OFFICER','LICENSEE_ADMIN','LICENSEE_STAFF'), u.full_name";
      const [rows] = await ctx.pool.query(sql, params);
      return camelizeAll(rows);
    },

    auditLogs: async (_p, { action, search, limit }, ctx) => {
      requireRegulator(ctx);
      const params = [];
      let sql = "SELECT * FROM audit_logs WHERE 1 = 1";
      if (action) {
        sql += " AND action = ?";
        params.push(action.toUpperCase());
      }
      if (search) {
        sql += " AND (description LIKE ? OR actor_name LIKE ? OR entity_id LIKE ? OR entity_type LIKE ?)";
        const like = sanitizeLike(search);
        params.push(like, like, like, like);
      }
      const n = Math.min(Math.max(parseInt(limit || 200, 10) || 200, 1), 500);
      sql += ` ORDER BY created_at DESC, id DESC LIMIT ${n}`;
      const [rows] = await ctx.pool.query(sql, params);
      return camelizeAll(rows);
    },

    documents: async (_p, { entityType, entityId }, ctx) => {
      const u = requireUser(ctx);
      const types = ["ORGANIZATION", "APPLICATION", "PERMIT", "INSPECTION", "CASE", "VEHICLE", "SALE"];
      const type = String(entityType || "").toUpperCase();
      if (!types.includes(type)) fail("Select a valid document category.");
      const params = [type];
      let sql = `SELECT d.*, us.full_name AS uploaded_by_name FROM documents d LEFT JOIN users us ON us.id = d.uploaded_by WHERE d.entity_type = ?`;
      if (!isRegulator(u)) {
        sql += " AND d.org_id = ?";
        params.push(u.org_id);
      }
      if (entityId) {
        sql += " AND d.entity_id = ?";
        params.push(entityId);
      }
      sql += " ORDER BY d.created_at DESC, d.id DESC LIMIT 200";
      const [rows] = await ctx.pool.query(sql, params);
      return camelizeAll(rows);
    },
  },

  Mutation: {
    updateOrganizationContact: async (_p, { input }, ctx) => {
      const user = requireLicenseeAdmin(ctx);
      const email = str(input.email, 180, "Email").toLowerCase();
      if (!emailValid(email)) fail("Enter a valid organisation email address.");
      await ctx.pool.query(
        "UPDATE organizations SET trade_name = ?, email = ?, phone = ?, website = ?, address = ?, city = ?, province = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?",
        [str(input.tradeName, 220) || null, email, str(input.phone, 40) || null, str(input.website, 220) || null, str(input.address, 255) || null, str(input.city, 100) || null, str(input.province, 100) || null, user.org_id]
      );
      await writeAudit(ctx, ctx.pool, { action: "ORG_CONTACT_UPDATED", entityType: "ORGANIZATION", entityId: user.org_id, description: "Updated organisation contact and location details." });
      return fetchOrg(ctx.pool, user.org_id);
    },

    inviteStaff: async (_p, { input }, ctx) => {
      const user = requireUser(ctx);
      if (!["SUPER_ADMIN", "LICENSEE_ADMIN"].includes(user.role)) fail("Only administrators can create user accounts.", "FORBIDDEN");
      const email = str(input.email, 180, "Email").toLowerCase();
      if (!emailValid(email)) fail("Enter a valid email address.");
      const fullName = str(input.fullName, 160, "Full name");
      if (fullName.length < 2) fail("Enter the staff member's full name.");
      const role = String(input.role || "").toUpperCase();
      let orgId = null;
      if (user.role === "LICENSEE_ADMIN") {
        if (!["LICENSEE_ADMIN", "LICENSEE_STAFF"].includes(role)) fail("A licensee administrator can only create licensee accounts.");
        orgId = user.org_id;
      } else {
        if (!REGULATOR_ROLES.includes(role)) fail("Select a valid regulator role.");
        orgId = null;
      }
      const problem = passwordProblem(input.temporaryPassword, [email, fullName]);
      if (problem) fail(`Temporary password: ${problem}`);
      const [[existing]] = await ctx.pool.query("SELECT id FROM users WHERE email = ?", [email]);
      if (existing) fail("An account already exists for this email address.");
      const hash = await bcrypt.hash(input.temporaryPassword, 12);
      const [res] = await ctx.pool.query(
        "INSERT INTO users (org_id, email, password_hash, full_name, phone, role, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', UTC_TIMESTAMP())",
        [orgId, email, hash, fullName, str(input.phone, 40) || null, role]
      );
      await writeAudit(ctx, ctx.pool, { action: "USER_CREATED", entityType: "USER", entityId: res.insertId, description: `Created ${role} account for ${fullName} (${email}).` });
      await notifyUsers(ctx.pool, [res.insertId], { title: "Welcome to RegTrade 360", message: "Your account was created by an administrator. Change your temporary password from the account menu (your initials, top right) → Change your password.", category: "ACCOUNT", severity: "INFO", link: user.role.startsWith("LICENSEE") ? "/app/team" : "/regulator" });
      return fetchUser(ctx.pool, res.insertId);
    },

    setUserStatus: async (_p, { userId, status }, ctx) => {
      const actor = requireUser(ctx);
      if (!["SUPER_ADMIN", "LICENSEE_ADMIN"].includes(actor.role)) fail("Only administrators can change account status.", "FORBIDDEN");
      const targetStatus = String(status || "").toUpperCase();
      if (!["ACTIVE", "SUSPENDED"].includes(targetStatus)) fail("Status must be ACTIVE or SUSPENDED.");
      const target = await fetchUser(ctx.pool, userId);
      if (!target) fail("User not found.", "NOT_FOUND");
      if (target.id === actor.id) fail("You cannot suspend your own account.");
      if (actor.role === "LICENSEE_ADMIN") {
        if (target.orgId !== actor.org_id) fail("You can only manage users in your own organisation.", "FORBIDDEN");
        if (!LICENSEE_ROLES.includes(target.role)) fail("You cannot modify regulator accounts.", "FORBIDDEN");
      }
      if (target.role === "SUPER_ADMIN" && actor.role !== "SUPER_ADMIN") fail("Only a super administrator can modify this account.", "FORBIDDEN");
      await tx(ctx.pool, async (conn) => {
        await conn.query("UPDATE users SET status = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?", [targetStatus, target.id]);
        if (targetStatus === "SUSPENDED") await conn.query("DELETE FROM sessions WHERE user_id = ?", [target.id]);
        await writeAudit(ctx, conn, { action: targetStatus === "SUSPENDED" ? "USER_SUSPENDED" : "USER_REACTIVATED", entityType: "USER", entityId: target.id, description: `${targetStatus === "SUSPENDED" ? "Suspended" : "Reactivated"} account ${target.email}. All sessions were revoked.` });
      });
      return fetchUser(ctx.pool, target.id);
    },

    resetUserPassword: async (_p, { userId, newPassword }, ctx) => {
      const actor = requireUser(ctx);
      if (!["SUPER_ADMIN", "LICENSEE_ADMIN"].includes(actor.role)) fail("Only administrators can reset passwords.", "FORBIDDEN");
      const target = await fetchUser(ctx.pool, userId);
      if (!target) fail("User not found.", "NOT_FOUND");
      if (target.id === actor.id) fail("Use the change password form in your profile.");
      if (actor.role === "LICENSEE_ADMIN") {
        if (target.orgId !== actor.org_id) fail("You can only manage users in your own organisation.", "FORBIDDEN");
        if (!LICENSEE_ROLES.includes(target.role)) fail("You cannot modify regulator accounts.", "FORBIDDEN");
      }
      if (target.role === "SUPER_ADMIN" && actor.role !== "SUPER_ADMIN") fail("Only a super administrator can reset this account.", "FORBIDDEN");
      const problem = passwordProblem(newPassword, [target.email, target.fullName]);
      if (problem) fail(problem);
      const hash = await bcrypt.hash(newPassword, 12);
      await ctx.pool.query("UPDATE users SET password_hash = ?, failed_attempts = 0, locked_until = NULL, password_changed_at = UTC_TIMESTAMP() WHERE id = ?", [hash, target.id]);
      await ctx.pool.query("DELETE FROM sessions WHERE user_id = ?", [target.id]);
      await writeAudit(ctx, ctx.pool, { action: "USER_PASSWORD_RESET", entityType: "USER", entityId: target.id, description: `Administrator reset the password for ${target.email}. Sessions revoked.` });
      return true;
    },

    markNotificationRead: async (_p, { id }, ctx) => {
      const user = requireUser(ctx);
      const [[n]] = await ctx.pool.query("SELECT * FROM notifications WHERE id = ?", [id]);
      if (!n) fail("Notification not found.", "NOT_FOUND");
      if (n.user_id !== user.id && !(n.user_id === null && n.org_id === user.org_id)) fail("Notification not found.", "NOT_FOUND");
      await ctx.pool.query("UPDATE notifications SET is_read = 1 WHERE id = ?", [id]);
      return camelize({ ...n, is_read: 1 });
    },

    markAllNotificationsRead: async (_p, _a, ctx) => {
      const u = requireUser(ctx);
      await ctx.pool.query("UPDATE notifications SET is_read = 1 WHERE user_id = ? OR (org_id = ? AND user_id IS NULL)", [u.id, u.org_id || 0]);
      return true;
    },

    deleteDocument: async (_p, { id }, ctx) => {
      const user = requireRole(ctx, PERM.superAdmin, "Only a super administrator can remove a stored document.");
      const [[doc]] = await ctx.pool.query("SELECT * FROM documents WHERE id = ?", [id]);
      if (!doc) fail("Document not found.", "NOT_FOUND");
      await ctx.pool.query("DELETE FROM documents WHERE id = ?", [id]);
      await writeAudit(ctx, ctx.pool, { action: "DOCUMENT_DELETED", entityType: "DOCUMENT", entityId: id, description: `Removed stored document ${doc.file_name} (${doc.document_type}).`, metadata: { fileName: doc.file_name, storedName: doc.stored_name } });
      return true;
    },

    verifyPayment: async (_p, { id, status, transactionRef, note }, ctx) => {
      const user = requireRegulator(ctx, PERM.finance);
      const target = String(status || "").toUpperCase();
      if (!["VERIFIED", "REJECTED"].includes(target)) fail("Status must be VERIFIED or REJECTED.");
      const cleanNote = note ? str(note, 500, "Note") : null;
      const result = await tx(ctx.pool, async (conn) => {
        const [[pay]] = await conn.query("SELECT p.*, o.legal_name AS org_name FROM payments p JOIN organizations o ON o.id = p.org_id WHERE p.id = ? FOR UPDATE", [id]);
        if (!pay) fail("Payment not found.", "NOT_FOUND");
        if (pay.status !== "PENDING") fail(`Payment ${pay.reference_no} is already ${pay.status.toLowerCase()}.`);
        if (target === "VERIFIED") {
          const ref = str(transactionRef, 120, "Transaction reference");
          if (ref.length < 4) fail("Enter the bank or gateway transaction reference.");
          const year = new Date().getUTCFullYear();
          const receipt = await nextReference(conn, "payments", "receipt_no", `RCPT-${year}-`);
          await conn.query(
            `UPDATE payments SET status = 'VERIFIED', method = COALESCE(method, 'BANK_TRANSFER'), transaction_ref = ?, paid_at = COALESCE(paid_at, UTC_TIMESTAMP()),
               verified_by = ?, verified_at = UTC_TIMESTAMP(), receipt_no = ?, notes = CASE WHEN ? IS NULL THEN notes ELSE CONCAT(COALESCE(notes,''), ' — ', ?) END, updated_at = UTC_TIMESTAMP() WHERE id = ?`,
            [ref, user.id, receipt, cleanNote, cleanNote, id]
          );
          await writeAudit(ctx, conn, { action: "PAYMENT_VERIFIED", entityType: "PAYMENT", entityId: id, description: `Verified ${pay.reference_no} for ${pay.org_name} (NPR ${Number(pay.amount).toLocaleString("en-IN")}). Receipt ${receipt}.`, metadata: { transactionRef: ref, receiptNo: receipt } });
          await notifyOrg(conn, pay.org_id, { title: "Payment verified", message: `${pay.reference_no} for NPR ${Number(pay.amount).toLocaleString("en-IN")} is verified. Receipt ${receipt}.`, category: "FINANCE", severity: "INFO", link: "/app/finance" });
        } else {
          if (!cleanNote || cleanNote.length < 5) fail("Record the reason for rejecting the payment.");
          await conn.query("UPDATE payments SET status = 'REJECTED', verified_by = ?, verified_at = UTC_TIMESTAMP(), notes = CONCAT(COALESCE(notes,''), ' — rejected: ', ?), updated_at = UTC_TIMESTAMP() WHERE id = ?", [user.id, cleanNote, id]);
          await writeAudit(ctx, conn, { action: "PAYMENT_REJECTED", entityType: "PAYMENT", entityId: id, description: `Rejected payment ${pay.reference_no} for ${pay.org_name}: ${cleanNote}` });
          await notifyOrg(conn, pay.org_id, { title: "Payment could not be verified", message: `${pay.reference_no}: ${cleanNote}`, category: "FINANCE", severity: "WARNING", link: "/app/finance" });
        }
        return id;
      });
      return fetchPayment(ctx.pool, result);
    },

    saveFee: async (_p, { input }, ctx) => {
      requireRegulator(ctx, PERM.finance);
      const code = str(input.code, 40, "Fee code").toUpperCase();
      if (!/^[A-Z0-9-]{3,40}$/.test(code)) fail("Fee code must use 3–40 uppercase letters, numbers or hyphens.");
      const name = str(input.name, 180, "Fee name");
      if (name.length < 3) fail("Enter the fee name.");
      const appliesTo = String(input.appliesTo || "").toUpperCase();
      if (!["APPLICATION", "PERMIT", "RENEWAL", "INSPECTION", "PENALTY", "OTHER"].includes(appliesTo)) fail("Select a valid fee category.");
      const amount = num(input.amount, "Amount", { min: 0, max: 1e12 });
      const description = str(input.description, 400, "Description") || null;
      const active = input.isActive === undefined || input.isActive === null ? true : Boolean(input.isActive);
      let id = input.id;
      if (id) {
        const [[existing]] = await ctx.pool.query("SELECT id FROM fee_schedule WHERE id = ?", [id]);
        if (!existing) fail("Fee not found.", "NOT_FOUND");
        const [[dupe]] = await ctx.pool.query("SELECT id FROM fee_schedule WHERE code = ? AND id <> ?", [code, id]);
        if (dupe) fail("Another fee already uses this code.");
        await ctx.pool.query("UPDATE fee_schedule SET code = ?, name = ?, applies_to = ?, amount = ?, description = ?, is_active = ? WHERE id = ?", [code, name, appliesTo, amount, description, active ? 1 : 0, id]);
      } else {
        const [[dupe]] = await ctx.pool.query("SELECT id FROM fee_schedule WHERE code = ?", [code]);
        if (dupe) fail("A fee with this code already exists.");
        const [res] = await ctx.pool.query("INSERT INTO fee_schedule (code, name, applies_to, amount, description, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())", [code, name, appliesTo, amount, description, active ? 1 : 0]);
        id = res.insertId;
      }
      await writeAudit(ctx, ctx.pool, { action: "FEE_SAVED", entityType: "FEE", entityId: id, description: `Saved fee ${code} — ${name} (NPR ${amount.toLocaleString("en-IN")}).` });
      const [[row]] = await ctx.pool.query("SELECT * FROM fee_schedule WHERE id = ?", [id]);
      return camelize(row);
    },

    saveSettings: async (_p, { input }, ctx) => {
      requireRegulator(ctx, PERM.superAdmin);
      const agencyName = str(input.agencyName, 180, "Agency name");
      if (!agencyName) fail("Agency name is required.");
      const supportEmail = str(input.supportEmail, 180, "Support email") || "";
      if (supportEmail && !emailValid(supportEmail)) fail("Enter a valid support email address.");
      const retention = str(input.dataRetentionYears, 10) || "7";
      if (!/^[1-9][0-9]?$/.test(retention)) fail("Data retention must be a whole number of years between 1 and 99.");
      const map = {
        agency_name: agencyName,
        agency_tagline: str(input.agencyTagline, 400) || "",
        support_email: supportEmail,
        support_phone: str(input.supportPhone, 60) || "",
        address: str(input.address, 300) || "",
        public_register_notice: str(input.registerNotice, 600) || "",
        data_retention_years: retention,
      };
      await tx(ctx.pool, async (conn) => {
        for (const [sk, value] of Object.entries(map)) {
          await conn.query("INSERT INTO settings (sk, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [sk, value]);
        }
        await writeAudit(ctx, conn, { action: "SETTINGS_UPDATED", entityType: "SETTINGS", entityId: "agency", description: "Updated agency portal settings and public register notice." });
      });
      const [rows] = await ctx.pool.query("SELECT sk, value FROM settings");
      return mapPublicSettings(rows);
    },
  },
};
