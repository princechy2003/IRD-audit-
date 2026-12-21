import {
  fail, requireRegulator, requireRole, requireUser, requireLicenseeAdmin, requireOrgAccess, str, num, isValidDate,
  writeAudit, notifyOrg, notifyRole, notifyUsers, tx, today, addDays, nextReference, PERM,
} from "../../lib/helpers.js";
import { camelize, camelizeAll } from "../mappers.js";
import { refreshOrgStatus } from "./licensing.js";

const INSPECTION_SELECT = `
  SELECT i.*, o.legal_name AS org_name, l.license_no, ip.permit_no, a.reference_no AS application_reference, u.full_name AS inspector_name
  FROM inspections i
  JOIN organizations o ON o.id = i.org_id
  LEFT JOIN licenses l ON l.id = i.license_id
  LEFT JOIN import_permits ip ON ip.id = i.permit_id
  LEFT JOIN applications a ON a.id = i.application_id
  LEFT JOIN users u ON u.id = i.inspector_id`;

const COMPLAINT_SELECT = `
  SELECT c.*, o.legal_name AS org_name, u.full_name AS assignee_name
  FROM complaints c
  LEFT JOIN organizations o ON o.id = c.org_id
  LEFT JOIN users u ON u.id = c.assigned_to`;

const CASE_SELECT = `
  SELECT c.*, o.legal_name AS org_name, cp.reference_no AS complaint_ref, i.inspection_no, u.full_name AS assignee_name
  FROM cases c
  JOIN organizations o ON o.id = c.org_id
  LEFT JOIN complaints cp ON cp.id = c.complaint_id
  LEFT JOIN inspections i ON i.id = c.inspection_id
  LEFT JOIN users u ON u.id = c.assigned_officer_id`;

async function fetchInspection(db, id) {
  const [[row]] = await db.query(`${INSPECTION_SELECT} WHERE i.id = ? LIMIT 1`, [id]);
  return row ? camelize(row) : null;
}
async function fetchComplaint(db, id) {
  const [[row]] = await db.query(`${COMPLAINT_SELECT} WHERE c.id = ? LIMIT 1`, [id]);
  return row ? camelize(row) : null;
}
async function fetchCase(db, id) {
  const [[row]] = await db.query(`${CASE_SELECT} WHERE c.id = ? LIMIT 1`, [id]);
  return row ? camelize(row) : null;
}
async function firstEnforcementOfficer(conn) {
  const [[u]] = await conn.query("SELECT id FROM users WHERE role = 'ENFORCEMENT_OFFICER' AND status = 'ACTIVE' ORDER BY id LIMIT 1");
  return u?.id || null;
}

const COMPLAINT_FLOW = {
  NEW: ["TRIAGED", "INVESTIGATING", "DISMISSED"],
  TRIAGED: ["INVESTIGATING", "DISMISSED", "RESOLVED"],
  INVESTIGATING: ["RESOLVED"],
  RESOLVED: ["CLOSED"],
  DISMISSED: ["CLOSED"],
  CLOSED: [],
};

export const complianceResolvers = {
  Query: {
    inspections: async (_p, { status, orgId }, ctx) => {
      const user = requireUser(ctx);
      const params = [];
      let sql = `${INSPECTION_SELECT} WHERE 1 = 1`;
      if (PERM.regulator.includes(user.role)) {
        if (orgId) {
          sql += " AND i.org_id = ?";
          params.push(orgId);
        }
      } else {
        sql += " AND i.org_id = ?";
        params.push(user.org_id);
      }
      if (status) {
        sql += " AND i.status = ?";
        params.push(status.toUpperCase());
      }
      sql += " ORDER BY FIELD(i.status,'IN_PROGRESS','SCHEDULED','COMPLETED','CANCELLED'), i.scheduled_date DESC";
      const [rows] = await ctx.pool.query(sql, params);
      return camelizeAll(rows);
    },

    complaints: async (_p, { status }, ctx) => {
      const user = requireUser(ctx);
      const params = [];
      let sql = `${COMPLAINT_SELECT} WHERE 1 = 1`;
      if (!PERM.regulator.includes(user.role)) {
        sql += " AND c.org_id = ?";
        params.push(user.org_id);
      }
      if (status) {
        sql += " AND c.status = ?";
        params.push(status.toUpperCase());
      }
      sql += " ORDER BY FIELD(c.status,'NEW','TRIAGED','INVESTIGATING','RESOLVED','DISMISSED','CLOSED'), FIELD(c.priority,'URGENT','HIGH','MEDIUM','LOW'), c.created_at DESC";
      const [rows] = await ctx.pool.query(sql, params);
      return camelizeAll(rows);
    },

    cases: async (_p, { status, orgId }, ctx) => {
      const user = requireUser(ctx);
      const params = [];
      let sql = `${CASE_SELECT} WHERE 1 = 1`;
      if (PERM.regulator.includes(user.role)) {
        if (orgId) {
          sql += " AND c.org_id = ?";
          params.push(orgId);
        }
      } else {
        sql += " AND c.org_id = ?";
        params.push(user.org_id);
      }
      if (status) {
        sql += " AND c.status = ?";
        params.push(status.toUpperCase());
      }
      sql += " ORDER BY FIELD(c.status,'OPEN','INVESTIGATING','HEARING','APPEALED','DECIDED','CLOSED'), c.created_at DESC";
      const [rows] = await ctx.pool.query(sql, params);
      return camelizeAll(rows);
    },

    case: async (_p, { id }, ctx) => {
      requireUser(ctx);
      const c = await fetchCase(ctx.pool, id);
      if (!c) fail("Case not found.", "NOT_FOUND");
      requireOrgAccess(ctx, c.orgId);
      return c;
    },
  },

  Mutation: {
    scheduleInspection: async (_p, { input }, ctx) => {
      const user = requireRegulator(ctx, PERM.inspections);
      const type = String(input.inspectionType || "").toUpperCase();
      if (!["LICENSING", "RENEWAL", "IMPORT_GOODS", "COMPLIANCE", "FOLLOW_UP"].includes(type)) fail("Select a valid inspection type.");
      if (!isValidDate(input.scheduledDate)) fail("Enter a valid inspection date.");
      if (input.scheduledDate < today()) fail("Inspection date cannot be in the past.");
      const [[org]] = await ctx.pool.query("SELECT id, legal_name FROM organizations WHERE id = ?", [input.orgId]);
      if (!org) fail("Organisation not found.", "NOT_FOUND");
      const [[inspector]] = await ctx.pool.query("SELECT id, full_name, role FROM users WHERE id = ? AND status = 'ACTIVE'", [input.inspectorId]);
      if (!inspector || !["INSPECTOR", "SUPER_ADMIN"].includes(inspector.role)) fail("Select an active inspector.");

      let licenseId = input.licenseId || null;
      let applicationId = input.applicationId || null;
      let permitId = input.permitId || null;
      if (["LICENSING", "RENEWAL"].includes(type)) {
        if (!applicationId) fail("A licensing inspection must be linked to an application.");
        const [[a]] = await ctx.pool.query("SELECT id, org_id FROM applications WHERE id = ?", [applicationId]);
        if (!a || a.org_id !== org.id) fail("The application does not belong to the selected organisation.");
        if (licenseId) {
          const [[l]] = await ctx.pool.query("SELECT id, org_id FROM licenses WHERE id = ?", [licenseId]);
          if (!l || l.org_id !== org.id) fail("The licence does not belong to the selected organisation.");
        }
      } else if (type === "IMPORT_GOODS") {
        if (!permitId) fail("An import goods inspection must be linked to an import permit.");
        const [[p]] = await ctx.pool.query("SELECT id, org_id, license_id FROM import_permits WHERE id = ?", [permitId]);
        if (!p || p.org_id !== org.id) fail("The import permit does not belong to the selected organisation.");
        licenseId = licenseId || p.license_id;
      } else {
        if (!licenseId) fail("A compliance inspection must be linked to a licence.");
        const [[l]] = await ctx.pool.query("SELECT id, org_id FROM licenses WHERE id = ?", [licenseId]);
        if (!l || l.org_id !== org.id) fail("The licence does not belong to the selected organisation.");
      }
      const year = new Date().getUTCFullYear();
      const inspectionNo = await nextReference(ctx.pool, "inspections", "inspection_no", `INS-${year}-`);
      const [res] = await ctx.pool.query(
        `INSERT INTO inspections (inspection_no, org_id, license_id, permit_id, application_id, inspection_type, scheduled_date, inspector_id, status, outcome, checklist, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'SCHEDULED', 'PENDING', ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())`,
        [inspectionNo, org.id, licenseId, permitId, applicationId, type, input.scheduledDate, inspector.id, JSON.stringify([]), user.id]
      );
      await writeAudit(ctx, ctx.pool, { action: "INSPECTION_SCHEDULED", entityType: "INSPECTION", entityId: res.insertId, description: `Scheduled ${type.toLowerCase().replace("_", " ")} inspection ${inspectionNo} for ${org.legal_name} on ${input.scheduledDate}; assigned to ${inspector.full_name}.` });
      await notifyOrg(ctx.pool, org.id, { title: "Inspection scheduled", message: `${inspectionNo} (${type.replace("_", " ").toLowerCase()}) is scheduled for ${input.scheduledDate}. Keep premises, registers and records available for the inspector.`, category: "INSPECTION", severity: "WARNING", link: "/app/compliance" });
      await notifyUsers(ctx.pool, [inspector.id], { title: "New inspection assigned", message: `${inspectionNo} — ${org.legal_name}, scheduled for ${input.scheduledDate}.`, category: "INSPECTION", severity: "INFO", link: "/regulator/inspections" });
      return fetchInspection(ctx.pool, res.insertId);
    },

    completeInspection: async (_p, { id, outcome, findings, checklist, correctiveActionDue }, ctx) => {
      const user = requireRole(ctx, ["INSPECTOR", "SUPER_ADMIN"], "Only the assigned inspector or a super administrator can complete an inspection.");
      const result = await tx(ctx.pool, async (conn) => {
        const [rows] = await conn.query(`${INSPECTION_SELECT} WHERE i.id = ? FOR UPDATE`, [id]);
        const ins = rows[0];
        if (!ins) fail("Inspection not found.", "NOT_FOUND");
        if (user.role === "INSPECTOR" && ins.inspector_id !== user.id) fail("Only the assigned inspector can complete this inspection.", "FORBIDDEN");
        if (!["SCHEDULED", "IN_PROGRESS"].includes(ins.status)) fail(`Inspection ${ins.inspection_no} is already ${ins.status.toLowerCase()}.`);
        const resultOutcome = String(outcome || "").toUpperCase();
        if (!["PASSED", "CONDITIONAL", "FAILED"].includes(resultOutcome)) fail("Outcome must be PASSED, CONDITIONAL or FAILED.");
        const cleanFindings = str(findings, 5000, "Findings");
        if (cleanFindings.length < 10) fail("Record inspection findings in at least 10 characters.");
        const due = correctiveActionDue ? str(correctiveActionDue, 10) : null;
        if (due && !isValidDate(due)) fail("Enter a valid corrective action due date.");
        if (resultOutcome === "FAILED" && !due) fail("Set a corrective action due date for a failed inspection.");
        if (due && due < today() && resultOutcome === "FAILED") fail("Corrective action due date cannot be in the past.");
        let checkItems = [];
        if (checklist !== undefined && checklist !== null) {
          if (!Array.isArray(checklist)) fail("Checklist must be a list of items.");
          checkItems = checklist.map((item) => ({
            item: str(item.item, 200, "Checklist item"),
            result: ["PASS", "FAIL", "NOT_APPLICABLE", "PENDING"].includes(String(item.result || "").toUpperCase()) ? String(item.result).toUpperCase() : "PENDING",
            note: str(item.note || "", 300, "Checklist note"),
          }));
        }
        await conn.query(
          `UPDATE inspections SET status = 'COMPLETED', outcome = ?, findings = ?, checklist = ?, conducted_date = ?, completed_at = UTC_TIMESTAMP(), corrective_action_due = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?`,
          [resultOutcome, cleanFindings, JSON.stringify(checkItems), today(), due, ins.id]
        );
        await writeAudit(ctx, conn, { action: "INSPECTION_COMPLETED", entityType: "INSPECTION", entityId: ins.id, description: `Completed inspection ${ins.inspection_no} for ${ins.org_name}. Outcome: ${resultOutcome}.`, metadata: { outcome: resultOutcome } });
        const sev = resultOutcome === "FAILED" ? "CRITICAL" : resultOutcome === "CONDITIONAL" ? "WARNING" : "INFO";
        await notifyOrg(conn, ins.org_id, {
          title: `Inspection ${resultOutcome.toLowerCase()}`,
          message: `${ins.inspection_no}: ${cleanFindings}${due ? ` Corrective action due by ${due}.` : ""}`,
          category: "INSPECTION", severity: sev, link: "/app/compliance",
        });
        if (resultOutcome === "FAILED") {
          const officer = await firstEnforcementOfficer(conn);
          const year = new Date().getUTCFullYear();
          const caseNo = await nextReference(conn, "cases", "case_no", `CASE-${year}-`);
          const [c] = await conn.query(
            `INSERT INTO cases (case_no, org_id, inspection_id, title, case_type, status, priority, assigned_officer_id, allegation, created_by, created_at, updated_at)
             VALUES (?, ?, ?, ?, 'INSPECTION_FAILURE', 'OPEN', 'HIGH', ?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())`,
            [caseNo, ins.org_id, ins.id, `Inspection failure — ${ins.inspection_no}`, officer, `Statutory inspection ${ins.inspection_no} failed. Findings: ${cleanFindings}`.slice(0, 5000), user.id]
          );
          await conn.query("INSERT INTO case_actions (case_id, actor_id, action_type, description, created_at) VALUES (?, ?, 'NOTE', ?, UTC_TIMESTAMP())", [c.insertId, user.id, `Case opened automatically from failed inspection ${ins.inspection_no}. Corrective action due ${due}.`]);
          await writeAudit(ctx, conn, { action: "CASE_OPENED", entityType: "CASE", entityId: c.insertId, description: `Opened enforcement case ${caseNo} from failed inspection ${ins.inspection_no} for ${ins.org_name}.` });
          if (officer) await notifyUsers(conn, [officer], { title: "New enforcement case from failed inspection", message: `${caseNo}: ${ins.org_name} — ${ins.inspection_no}. Review findings and issue a notice.`, category: "ENFORCEMENT", severity: "WARNING", link: "/regulator/enforcement" });
          await notifyOrg(conn, ins.org_id, { title: "Enforcement case opened", message: `Case ${caseNo} was opened after inspection ${ins.inspection_no} failed. Corrective action is due by ${due}.`, category: "ENFORCEMENT", severity: "CRITICAL", link: "/app/compliance" });
        }
        return ins.id;
      });
      return fetchInspection(ctx.pool, result);
    },

    triageComplaint: async (_p, { id, status, priority, note }, ctx) => {
      const user = requireRegulator(ctx, PERM.enforcement);
      const target = String(status || "").toUpperCase();
      const complaint = await fetchComplaint(ctx.pool, id);
      if (!complaint) fail("Complaint not found.", "NOT_FOUND");
      if (!COMPLAINT_FLOW[complaint.status]?.includes(target)) fail(`Complaint cannot move from ${complaint.status} to ${target}.`);
      const cleanNote = note ? str(note, 3000, "Note") : null;
      if (["DISMISSED", "RESOLVED"].includes(target) && (!cleanNote || cleanNote.length < 5)) fail("Record the reason or resolution note.");
      let newPriority = complaint.priority;
      if (priority) {
        newPriority = String(priority).toUpperCase();
        if (!["LOW", "MEDIUM", "HIGH", "URGENT"].includes(newPriority)) fail("Select a valid priority.");
      }
      await tx(ctx.pool, async (conn) => {
        await conn.query(
          `UPDATE complaints SET status = ?, priority = ?, assigned_to = COALESCE(assigned_to, ?),
             resolution_notes = CASE WHEN ? IN ('RESOLVED','DISMISSED') THEN ? ELSE resolution_notes END, updated_at = UTC_TIMESTAMP() WHERE id = ?`,
          [target, newPriority, user.id, target, cleanNote, id]
        );
        const action = target === "TRIAGED" ? "COMPLAINT_TRIAGED" : target === "DISMISSED" ? "COMPLAINT_DISMISSED" : target === "RESOLVED" ? "COMPLAINT_RESOLVED" : target === "CLOSED" ? "COMPLAINT_CLOSED" : "COMPLAINT_UPDATED";
        await writeAudit(ctx, conn, { action, entityType: "COMPLAINT", entityId: id, description: `Complaint ${complaint.referenceNo} moved from ${complaint.status} to ${target}${cleanNote ? `: ${cleanNote}` : "."}` });
        if (complaint.orgId) {
          const titles = { TRIAGED: "Complaint triaged", INVESTIGATING: "Complaint under investigation", RESOLVED: "Complaint resolved", DISMISSED: "Complaint dismissed", CLOSED: "Complaint closed" };
          const sev = target === "INVESTIGATING" ? "WARNING" : "INFO";
          await notifyOrg(conn, complaint.orgId, { title: titles[target] || "Complaint status updated", message: `${complaint.referenceNo}: ${cleanNote || `Status is now ${target.toLowerCase()}.`}`, category: "ENFORCEMENT", severity: sev, link: "/app/compliance" });
        }
      });
      return fetchComplaint(ctx.pool, id);
    },

    openCase: async (_p, { input }, ctx) => {
      const user = requireRegulator(ctx, PERM.enforcement);
      const orgId = input.orgId;
      const [[org]] = await ctx.pool.query("SELECT id, legal_name FROM organizations WHERE id = ?", [orgId]);
      if (!org) fail("Organisation not found.", "NOT_FOUND");
      const title = str(input.title, 220, "Case title");
      const allegation = str(input.allegation, 5000, "Allegation");
      if (title.length < 5) fail("Enter a case title.");
      if (allegation.length < 10) fail("Describe the allegation in at least 10 characters.");
      const caseType = String(input.caseType || "ENFORCEMENT").toUpperCase();
      if (!["ENFORCEMENT", "COMPLAINT", "INSPECTION_FAILURE"].includes(caseType)) fail("Select a valid case type.");
      const priority = String(input.priority || "MEDIUM").toUpperCase();
      if (!["LOW", "MEDIUM", "HIGH", "URGENT"].includes(priority)) fail("Select a valid priority.");
      let complaint = null;
      if (input.complaintId) {
        const [[c]] = await ctx.pool.query("SELECT * FROM complaints WHERE id = ?", [input.complaintId]);
        if (!c) fail("Complaint not found.");
        if (c.org_id && c.org_id !== org.id) fail("The complaint is linked to a different organisation.");
        if (["CLOSED", "DISMISSED"].includes(c.status)) fail("A closed or dismissed complaint cannot be opened as a case.");
        complaint = c;
      }
      if (input.inspectionId) {
        const [[i]] = await ctx.pool.query("SELECT id, org_id FROM inspections WHERE id = ?", [input.inspectionId]);
        if (!i || i.org_id !== org.id) fail("The inspection does not belong to the selected organisation.");
      }
      let assigneeId = input.assigneeId || null;
      if (assigneeId) {
        const [[a]] = await ctx.pool.query("SELECT id, role, status FROM users WHERE id = ?", [assigneeId]);
        if (!a || a.status !== "ACTIVE" || !["ENFORCEMENT_OFFICER", "SUPER_ADMIN"].includes(a.role)) fail("Select an active enforcement officer.");
      } else {
        assigneeId = user.role === "ENFORCEMENT_OFFICER" ? user.id : await firstEnforcementOfficer(ctx.pool);
      }
      const result = await tx(ctx.pool, async (conn) => {
        const year = new Date().getUTCFullYear();
        const caseNo = await nextReference(conn, "cases", "case_no", `CASE-${year}-`);
        const [res] = await conn.query(
          `INSERT INTO cases (case_no, org_id, complaint_id, inspection_id, title, case_type, status, priority, assigned_officer_id, allegation, created_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 'OPEN', ?, ?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())`,
          [caseNo, org.id, input.complaintId || null, input.inspectionId || null, title, caseType, priority, assigneeId, allegation, user.id]
        );
        await conn.query("INSERT INTO case_actions (case_id, actor_id, action_type, description, created_at) VALUES (?, ?, 'NOTE', ?, UTC_TIMESTAMP())", [res.insertId, user.id, `Case opened. Allegation: ${allegation}`]);
        if (complaint) {
          await conn.query("UPDATE complaints SET status = 'INVESTIGATING', org_id = COALESCE(org_id, ?), assigned_to = COALESCE(assigned_to, ?), updated_at = UTC_TIMESTAMP() WHERE id = ?", [org.id, assigneeId, complaint.id]);
        }
        await writeAudit(ctx, conn, { action: "CASE_OPENED", entityType: "CASE", entityId: res.insertId, description: `Opened ${caseType.toLowerCase()} case ${caseNo} against ${org.legal_name}: ${title}.` });
        await notifyOrg(conn, org.id, { title: "Enforcement case opened", message: `Case ${caseNo} was opened: ${title}. An enforcement officer will contact your compliance officer.`, category: "ENFORCEMENT", severity: "CRITICAL", link: "/app/compliance" });
        if (assigneeId) await notifyUsers(conn, [assigneeId], { title: "Case assigned to you", message: `${caseNo}: ${org.legal_name} — ${title}.`, category: "ENFORCEMENT", severity: "WARNING", link: "/regulator/enforcement" });
        return res.insertId;
      });
      return fetchCase(ctx.pool, result);
    },

    addCaseAction: async (_p, { caseId, actionType, description }, ctx) => {
      const user = requireRegulator(ctx, PERM.enforcement);
      const type = String(actionType || "").toUpperCase();
      if (!["NOTE", "NOTICE", "SHOW_CAUSE"].includes(type)) fail("Use NOTE, NOTICE or SHOW_CAUSE for case actions.");
      const text = str(description, 3000, "Description");
      if (text.length < 3) fail("Enter a description for the case action.");
      const c = await fetchCase(ctx.pool, caseId);
      if (!c) fail("Case not found.", "NOT_FOUND");
      if (["CLOSED", "DECIDED", "APPEALED"].includes(c.status)) fail(`Case ${c.caseNo} is ${c.status.toLowerCase()}; notes cannot be added at this stage.`);
      await ctx.pool.query("INSERT INTO case_actions (case_id, actor_id, action_type, description, created_at) VALUES (?, ?, ?, ?, UTC_TIMESTAMP())", [caseId, user.id, type, text]);
      await writeAudit(ctx, ctx.pool, { action: "CASE_ACTION_ADDED", entityType: "CASE", entityId: caseId, description: `${type.replace("_", " ")} added to ${c.caseNo}: ${text.slice(0, 200)}` });
      if (type === "NOTICE" || type === "SHOW_CAUSE") {
        await notifyOrg(ctx.pool, c.orgId, { title: type === "SHOW_CAUSE" ? "Show-cause notice issued" : "Enforcement notice issued", message: `Case ${c.caseNo}: ${text}`, category: "ENFORCEMENT", severity: "CRITICAL", link: "/app/compliance" });
      }
      return fetchCase(ctx.pool, caseId);
    },

    decideCase: async (_p, { caseId, decision, findings, penaltyAmount, sanction }, ctx) => {
      const user = requireRegulator(ctx, PERM.enforcement);
      const cleanDecision = str(decision, 5000, "Decision");
      const cleanFindings = str(findings, 5000, "Findings");
      if (cleanDecision.length < 5) fail("Enter the decision and the orders made.");
      if (cleanFindings.length < 10) fail("Record the case findings.");
      const penalty = num(penaltyAmount ?? 0, "Penalty amount", { min: 0, max: 1e12 });
      const cleanSanction = String(sanction || "NONE").toUpperCase();
      if (!["NONE", "WARNING", "SUSPEND_LICENSE", "REVOKE_LICENSE"].includes(cleanSanction)) fail("Select a valid sanction.");
      await tx(ctx.pool, async (conn) => {
        const [rows] = await conn.query(`${CASE_SELECT} WHERE c.id = ? FOR UPDATE`, [caseId]);
        const c = rows[0];
        if (!c) fail("Case not found.", "NOT_FOUND");
        if (["DECIDED", "APPEALED", "CLOSED"].includes(c.status)) fail(`Case ${c.case_no} is already ${c.status.toLowerCase()}.`);
        let licenses = [];
        if (["SUSPEND_LICENSE", "REVOKE_LICENSE"].includes(cleanSanction)) {
          [licenses] = await conn.query(
            cleanSanction === "SUSPEND_LICENSE"
              ? "SELECT * FROM licenses WHERE org_id = ? AND status = 'ACTIVE' AND expires_at >= CURDATE() FOR UPDATE"
              : "SELECT * FROM licenses WHERE org_id = ? AND status IN ('ACTIVE','SUSPENDED') FOR UPDATE",
            [c.org_id]
          );
          if (!licenses.length) fail("There is no active or suspended licence available for this sanction.");
        }
        const t = today();
        const deadline = addDays(t, 30);
        await conn.query(
          `UPDATE cases SET status = 'DECIDED', decision = ?, findings = ?, decision_date = ?, appeal_deadline = ?, penalty_amount = ?, appeal_status = 'NONE', updated_at = UTC_TIMESTAMP() WHERE id = ?`,
          [cleanDecision, cleanFindings, t, deadline, penalty, caseId]
        );
        await conn.query("INSERT INTO case_actions (case_id, actor_id, action_type, description, created_at) VALUES (?, ?, 'DECISION', ?, UTC_TIMESTAMP())", [caseId, user.id, `Decision: ${cleanDecision}`]);
        let payRef = null;
        if (penalty > 0) {
          const year = new Date().getUTCFullYear();
          payRef = await nextReference(conn, "payments", "reference_no", `PAY-${year}-`);
          await conn.query(
            "INSERT INTO payments (org_id, reference_no, payable_type, case_id, amount, status, notes, created_by, created_at, updated_at) VALUES (?, ?, 'PENALTY', ?, ?, 'PENDING', ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())",
            [c.org_id, payRef, caseId, penalty, `Administrative penalty under ${c.case_no}`, user.id]
          );
          await conn.query("INSERT INTO case_actions (case_id, actor_id, action_type, description, created_at) VALUES (?, ?, 'PENALTY', ?, UTC_TIMESTAMP())", [caseId, user.id, `Penalty invoice ${payRef} for NPR ${penalty.toLocaleString("en-IN")} generated.`]);
          await writeAudit(ctx, conn, { action: "PAYMENT_INVOICED", entityType: "PAYMENT", entityId: payRef, description: `Issued penalty invoice ${payRef} for NPR ${penalty.toLocaleString("en-IN")} under ${c.case_no}.` });
        }
        for (const lic of licenses) {
          const target = cleanSanction === "SUSPEND_LICENSE" ? "SUSPENDED" : "REVOKED";
          const reason = `Enforcement order ${c.case_no}: ${cleanDecision}`.slice(0, 2000);
          await conn.query("UPDATE licenses SET status = ?, status_reason = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?", [target, reason, lic.id]);
          await conn.query("INSERT INTO case_actions (case_id, actor_id, action_type, description, created_at) VALUES (?, ?, ?, ?, UTC_TIMESTAMP())", [caseId, user.id, target === "SUSPENDED" ? "LICENSE_SUSPENSION" : "LICENSE_REVOCATION", `${lic.license_no} ${target === "SUSPENDED" ? "suspended" : "revoked"} under this order.`]);
          await writeAudit(ctx, conn, { action: `LICENSE_${target}`, entityType: "LICENSE", entityId: lic.id, description: `${target === "SUSPENDED" ? "Suspended" : "Revoked"} ${lic.license_no} under ${c.case_no}.` });
        }
        if (licenses.length) await refreshOrgStatus(conn, c.org_id);
        await writeAudit(ctx, conn, { action: "CASE_DECIDED", entityType: "CASE", entityId: caseId, description: `Decided ${c.case_no}: ${cleanDecision.slice(0, 200)}${penalty > 0 ? ` Penalty NPR ${penalty.toLocaleString("en-IN")}.` : ""}${cleanSanction !== "NONE" ? ` Sanction: ${cleanSanction}.` : ""}`, metadata: { penalty, sanction: cleanSanction } });
        await notifyOrg(conn, c.org_id, {
          title: "Enforcement decision issued",
          message: `${c.case_no}: ${cleanDecision}${penalty > 0 ? ` Penalty payable: NPR ${penalty.toLocaleString("en-IN")} (invoice ${payRef}).` : ""} You may appeal before ${deadline}.`,
          category: "ENFORCEMENT", severity: "CRITICAL", link: "/app/compliance",
        });
      });
      return fetchCase(ctx.pool, caseId);
    },

    fileAppeal: async (_p, { caseId, grounds }, ctx) => {
      const user = requireLicenseeAdmin(ctx);
      const text = str(grounds, 5000, "Grounds of appeal");
      if (text.length < 20) fail("State the grounds of appeal in at least 20 characters.");
      const c = await fetchCase(ctx.pool, caseId);
      if (!c) fail("Case not found.", "NOT_FOUND");
      if (c.orgId !== user.org_id) fail("You can only appeal cases against your own organisation.", "FORBIDDEN");
      if (c.status !== "DECIDED" || c.appealStatus !== "NONE") fail("This case is not open for appeal.");
      if (!c.appealDeadline || String(c.appealDeadline).slice(0, 10) < today()) fail("The appeal deadline has passed.");
      await tx(ctx.pool, async (conn) => {
        await conn.query("INSERT INTO case_actions (case_id, actor_id, action_type, description, created_at) VALUES (?, ?, 'APPEAL', ?, UTC_TIMESTAMP())", [caseId, user.id, `Appeal filed: ${text}`]);
        await conn.query("UPDATE cases SET status = 'APPEALED', appeal_status = 'FILED', appeal_filed_at = UTC_TIMESTAMP(), updated_at = UTC_TIMESTAMP() WHERE id = ?", [caseId]);
        await writeAudit(ctx, conn, { action: "APPEAL_FILED", entityType: "CASE", entityId: caseId, description: `Appeal filed against ${c.caseNo} by ${user.full_name}.` });
        await notifyRole(conn, ["ENFORCEMENT_OFFICER", "SUPER_ADMIN"], { title: "Appeal filed", message: `${c.orgName} appealed ${c.caseNo}. Review the grounds and record the appeal decision.`, category: "ENFORCEMENT", severity: "WARNING", link: "/regulator/enforcement" });
      });
      return fetchCase(ctx.pool, caseId);
    },

    resolveAppeal: async (_p, { caseId, outcome, note }, ctx) => {
      const user = requireRegulator(ctx, PERM.enforcement);
      const result = String(outcome || "").toUpperCase();
      if (!["UPHELD", "OVERTURNED"].includes(result)) fail("Appeal outcome must be UPHELD or OVERTURNED.");
      const cleanNote = str(note, 3000, "Appeal note");
      if (cleanNote.length < 10) fail("Record the reasons for the appeal decision.");
      const c = await fetchCase(ctx.pool, caseId);
      if (!c) fail("Case not found.", "NOT_FOUND");
      if (c.status !== "APPEALED" || c.appealStatus !== "FILED") fail("This case has no pending appeal.");
      await tx(ctx.pool, async (conn) => {
        await conn.query("UPDATE cases SET status = 'CLOSED', appeal_status = ?, appeal_outcome = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?", [result, cleanNote, caseId]);
        await conn.query("INSERT INTO case_actions (case_id, actor_id, action_type, description, created_at) VALUES (?, ?, 'DECISION', ?, UTC_TIMESTAMP())", [caseId, user.id, `Appeal ${result.toLowerCase()}: ${cleanNote}`]);
        await writeAudit(ctx, conn, { action: "APPEAL_RESOLVED", entityType: "CASE", entityId: caseId, description: `Appeal in ${c.caseNo} ${result.toLowerCase()}: ${cleanNote.slice(0, 200)}`, metadata: { outcome: result } });
        await notifyOrg(conn, c.orgId, {
          title: `Appeal ${result.toLowerCase()}`,
          message: `${c.caseNo}: ${cleanNote}${result === "OVERTURNED" ? " Any licence reinstatement is recorded separately by the licensing officer." : ""}`,
          category: "ENFORCEMENT", severity: "INFO", link: "/app/compliance",
        });
      });
      return fetchCase(ctx.pool, caseId);
    },
  },
};
