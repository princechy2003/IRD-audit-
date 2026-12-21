import { isRegulator, today } from "./lib/helpers.js";

function csvCell(value) {
  if (value === null || value === undefined) return "";
  let s = typeof value === "object" ? JSON.stringify(value) : String(value);
  // Neutralise spreadsheet formula injection in text fields.
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function toCsv(columns, rows) {
  const lines = [columns.map((c) => csvCell(c.label)).join(",")];
  for (const row of rows) lines.push(columns.map((c) => csvCell(row[c.key])).join(","));
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

const REGULATOR_ONLY = new Set(["organizations", "audit"]);

export async function buildExport(type, user, pool) {
  const regulator = isRegulator(user);
  const scopeParams = regulator ? [] : [user.org_id];
  const t = type.toLowerCase();

  const defs = {
    licenses: {
      scope: "l",
      columns: [
        ["License number", "license_no"], ["Licensee", "legal_name"], ["Organisation type", "org_type"], ["Licence type", "license_type"],
        ["Status", "status"], ["Issued", "issued_at"], ["Expires", "expires_at"], ["Conditions", "conditions"], ["Status reason", "status_reason"],
      ],
      sql: `SELECT l.license_no, o.legal_name, o.org_type, lt.name AS license_type,
                   CASE WHEN l.status = 'ACTIVE' AND l.expires_at < CURDATE() THEN 'EXPIRED' ELSE l.status END AS status,
                   l.issued_at, l.expires_at, l.conditions, l.status_reason
            FROM licenses l JOIN organizations o ON o.id = l.org_id JOIN license_types lt ON lt.id = l.license_type_id
            WHERE 1 = 1 ${regulator ? "" : "AND l.org_id = ?"} ORDER BY l.license_no`,
    },
    applications: {
      columns: [
        ["Reference", "reference_no"], ["Licensee", "legal_name"], ["Licence type", "license_type"], ["Application type", "application_type"],
        ["Status", "status"], ["Submitted", "submitted_at"], ["Decided", "decided_at"], ["Decision reason", "decision_reason"],
      ],
      sql: `SELECT a.reference_no, o.legal_name, lt.name AS license_type, a.application_type, a.status, a.submitted_at, a.decided_at, a.decision_reason
            FROM applications a JOIN organizations o ON o.id = a.org_id JOIN license_types lt ON lt.id = a.license_type_id
            WHERE 1 = 1 ${regulator ? "" : "AND a.org_id = ?"} ORDER BY a.created_at DESC`,
    },
    permits: {
      columns: [
        ["Reference", "reference_no"], ["Permit number", "permit_no"], ["Licensee", "legal_name"], ["Permit type", "permit_type"], ["Status", "status"],
        ["Supplier", "supplier_name"], ["Invoice", "invoice_no"], ["Currency", "currency"], ["Invoice value", "invoice_value"], ["CIF value", "cif_value"],
        ["Quantity", "quantity"], ["HS code", "hs_code"], ["Valid from", "valid_from"], ["Valid until", "valid_until"], ["Decision reason", "decision_reason"],
      ],
      sql: `SELECT ip.reference_no, ip.permit_no, o.legal_name, ip.permit_type, ip.status, ip.supplier_name, ip.invoice_no, ip.currency,
                   ip.invoice_value, ip.cif_value, ip.quantity, ip.hs_code, ip.valid_from, ip.valid_until, ip.decision_reason
            FROM import_permits ip JOIN organizations o ON o.id = ip.org_id
            WHERE 1 = 1 ${regulator ? "" : "AND ip.org_id = ?"} ORDER BY ip.created_at DESC`,
    },
    payments: {
      columns: [
        ["Reference", "reference_no"], ["Licensee", "legal_name"], ["Payable type", "payable_type"], ["Related to", "related_to"], ["Amount (NPR)", "amount"],
        ["Method", "method"], ["Status", "status"], ["Transaction reference", "transaction_ref"], ["Paid at", "paid_at"], ["Receipt", "receipt_no"], ["Verified by", "verifier"],
      ],
      sql: `SELECT p.reference_no, o.legal_name, p.payable_type,
                   COALESCE(a.reference_no, ip.permit_no, ip.reference_no, c.case_no) AS related_to,
                   p.amount, p.method, p.status, p.transaction_ref, p.paid_at, p.receipt_no, u.full_name AS verifier
            FROM payments p JOIN organizations o ON o.id = p.org_id
            LEFT JOIN applications a ON a.id = p.application_id
            LEFT JOIN import_permits ip ON ip.id = p.permit_id
            LEFT JOIN cases c ON c.id = p.case_id
            LEFT JOIN users u ON u.id = p.verified_by
            WHERE 1 = 1 ${regulator ? "" : "AND p.org_id = ?"} ORDER BY p.created_at DESC`,
    },
    inspections: {
      columns: [
        ["Inspection number", "inspection_no"], ["Licensee", "legal_name"], ["Type", "inspection_type"], ["Scheduled", "scheduled_date"], ["Conducted", "conducted_date"],
        ["Status", "status"], ["Outcome", "outcome"], ["Inspector", "inspector"], ["Findings", "findings"],
      ],
      sql: `SELECT i.inspection_no, o.legal_name, i.inspection_type, i.scheduled_date, i.conducted_date, i.status, i.outcome, u.full_name AS inspector, i.findings
            FROM inspections i JOIN organizations o ON o.id = i.org_id LEFT JOIN users u ON u.id = i.inspector_id
            WHERE 1 = 1 ${regulator ? "" : "AND i.org_id = ?"} ORDER BY i.scheduled_date DESC`,
    },
    complaints: {
      columns: [
        ["Reference", "reference_no"], ["Licensee", "legal_name"], ["Subject", "subject"], ["Category", "category"], ["Status", "status"],
        ["Priority", "priority"], ["Assigned to", "assignee"], ["Created", "created_at"], ["Resolution", "resolution_notes"],
      ],
      sql: `SELECT c.reference_no, o.legal_name, c.subject, c.category, c.status, c.priority, u.full_name AS assignee, c.created_at, c.resolution_notes
            FROM complaints c LEFT JOIN organizations o ON o.id = c.org_id LEFT JOIN users u ON u.id = c.assigned_to
            WHERE 1 = 1 ${regulator ? "" : "AND c.org_id = ?"} ORDER BY c.created_at DESC`,
    },
    cases: {
      columns: [
        ["Case number", "case_no"], ["Licensee", "legal_name"], ["Title", "title"], ["Type", "case_type"], ["Status", "status"], ["Priority", "priority"],
        ["Decision date", "decision_date"], ["Appeal status", "appeal_status"], ["Penalty (NPR)", "penalty_amount"], ["Decision", "decision"],
      ],
      sql: `SELECT c.case_no, o.legal_name, c.title, c.case_type, c.status, c.priority, c.decision_date, c.appeal_status, c.penalty_amount, c.decision
            FROM cases c JOIN organizations o ON o.id = c.org_id
            WHERE 1 = 1 ${regulator ? "" : "AND c.org_id = ?"} ORDER BY c.created_at DESC`,
    },
    vehicles: {
      columns: [
        ["Licensee", "legal_name"], ["Stock code", "stock_code"], ["Make", "make"], ["Model", "model"], ["Variant", "variant"], ["Year", "year"],
        ["VIN", "vin"], ["Engine number", "engine_no"], ["Colour", "color"], ["Fuel", "fuel_type"], ["Condition", "vehicle_type"], ["Status", "status"],
        ["Cost price", "cost_price"], ["Selling price", "selling_price"], ["Import permit", "permit_no"], ["Branch", "branch"], ["Received", "received_at"],
      ],
      sql: `SELECT o.legal_name, v.stock_code, v.make, v.model, v.variant, v.year, v.vin, v.engine_no, v.color, v.fuel_type, v.vehicle_type, v.status,
                   v.cost_price, v.selling_price, ip.permit_no, v.branch, v.received_at
            FROM vehicles v JOIN organizations o ON o.id = v.org_id LEFT JOIN import_permits ip ON ip.id = v.permit_id
            WHERE 1 = 1 ${regulator ? "" : "AND v.org_id = ?"} ORDER BY v.created_at DESC`,
    },
    sales: {
      columns: [
        ["Invoice", "invoice_no"], ["Licensee", "legal_name"], ["Vehicle", "vehicle_label"], ["VIN", "vin"], ["Customer", "customer_name"], ["Sale date", "sale_date"],
        ["Sale price", "sale_price"], ["Discount", "discount"], ["Taxable amount", "taxable_amount"], ["VAT", "tax_amount"], ["Total", "total_amount"],
        ["Payment mode", "payment_mode"], ["Registration status", "registration_status"], ["Registration number", "registration_no"], ["Salesperson", "salesperson"],
      ],
      sql: `SELECT s.invoice_no, o.legal_name, CONCAT(v.make, ' ', v.model, COALESCE(CONCAT(' ', v.variant), '')) AS vehicle_label, v.vin,
                   c.full_name AS customer_name, s.sale_date, s.sale_price, s.discount, s.taxable_amount, s.tax_amount, s.total_amount, s.payment_mode,
                   s.registration_status, s.registration_no, u.full_name AS salesperson
            FROM sales s JOIN organizations o ON o.id = s.org_id JOIN vehicles v ON v.id = s.vehicle_id JOIN customers c ON c.id = s.customer_id
            LEFT JOIN users u ON u.id = s.salesperson_id
            WHERE 1 = 1 ${regulator ? "" : "AND s.org_id = ?"} ORDER BY s.sale_date DESC`,
    },
    organizations: {
      columns: [
        ["Organisation code", "org_code"], ["Legal name", "legal_name"], ["Trading name", "trade_name"], ["Type", "org_type"], ["Registration no", "registration_no"],
        ["PAN / VAT", "pan_vat_no"], ["Email", "email"], ["Phone", "phone"], ["City", "city"], ["Province", "province"], ["Status", "status"], ["Risk rating", "risk_rating"],
      ],
      sql: `SELECT org_code, legal_name, trade_name, org_type, registration_no, pan_vat_no, email, phone, city, province, status, risk_rating
            FROM organizations ORDER BY org_code`,
    },
    audit: {
      columns: [
        ["Timestamp (UTC)", "created_at"], ["Actor", "actor_name"], ["Role", "actor_role"], ["Action", "action"], ["Entity type", "entity_type"],
        ["Entity ID", "entity_id"], ["Description", "description"], ["IP address", "ip_address"],
      ],
      sql: `SELECT created_at, actor_name, actor_role, action, entity_type, entity_id, description, ip_address
            FROM audit_logs ORDER BY created_at DESC, id DESC LIMIT 5000`,
    },
  };

  const def = defs[t];
  if (!def) return null;
  if (REGULATOR_ONLY.has(t) && !regulator) return { forbidden: true };
  const [rows] = await pool.query(def.sql, scopeParams);
  return { filename: `${t}-${today()}.csv`, csv: toCsv(def.columns.map(([label, key]) => ({ label, key })), rows) };
}
