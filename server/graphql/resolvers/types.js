import { parseJson, today, daysBetween } from "../../lib/helpers.js";
import { camelize, camelizeAll, mapLicense } from "../mappers.js";

async function loadOrgLicenses(pool, orgId) {
  const [rows] = await pool.query(
    `SELECT l.*, lt.name AS license_type_name, lt.code AS license_type_code, lt.applies_to,
            o.legal_name AS org_name, o.org_type, o.city AS org_city, u.full_name AS issued_by_name
     FROM licenses l
     JOIN license_types lt ON lt.id = l.license_type_id
     JOIN organizations o ON o.id = l.org_id
     LEFT JOIN users u ON u.id = l.issued_by
     WHERE l.org_id = ? ORDER BY l.expires_at DESC`,
    [orgId]
  );
  return rows.map(mapLicense);
}

async function loadPaymentFor(pool, field, id) {
  if (!id) return null;
  const [[row]] = await pool.query(
    `SELECT p.*, o.legal_name AS org_name, u.full_name AS verifier_name
     FROM payments p JOIN organizations o ON o.id = p.org_id
     LEFT JOIN users u ON u.id = p.verified_by
     WHERE p.${field} = ? ORDER BY p.id DESC LIMIT 1`,
    [id]
  );
  return row ? camelize(row) : null;
}

export const typeResolvers = {
  AuthPayload: {
    org: async (parent, _a, { pool }) => {
      if (parent.org) return parent.org;
      if (!parent.user?.orgId) return null;
      const [[row]] = await pool.query("SELECT * FROM organizations WHERE id = ?", [parent.user.orgId]);
      return camelize(row);
    },
  },

  Organization: {
    profile: (p) => parseJson(p.profile, {}),
    premises: async (p, _a, { pool }) => {
      const [rows] = await pool.query("SELECT * FROM premises WHERE org_id = ? AND status = 'ACTIVE' ORDER BY id", [p.id]);
      return camelizeAll(rows);
    },
    licenses: async (p, _a, { pool }) => loadOrgLicenses(pool, p.id),
    activeLicenses: async (p, _a, { pool, user }) => {
      // Public callers only see the count of active authorisations; full licence data comes from the register.
      const [rows] = await pool.query("SELECT status, expires_at FROM licenses WHERE org_id = ?", [p.id]);
      return rows.filter((r) => r.status === "ACTIVE" && String(r.expires_at).slice(0, 10) >= today()).length;
    },
  },

  License: {
    daysToExpiry: (p) => daysBetween(today(), String(p.expiresAt).slice(0, 10)),
    issuedByName: (p) => p.issuedByName || null,
  },

  LicenseType: {
    requiresInspection: (p) => Boolean(p.requiresInspection),
    isActive: (p) => Boolean(p.isActive),
    requiredDocuments: (p) => parseJson(p.requiredDocuments, []),
  },

  Fee: {
    isActive: (p) => Boolean(p.isActive),
  },

  Notification: {
    isRead: (p) => Boolean(p.isRead),
  },

  Document: {
    downloadUrl: (p) => `/api/documents/${p.id}`,
  },

  Payment: {
    relatedReference: async (p, _a, { pool }) => {
      if (p.relatedReference) return p.relatedReference;
      if (p.applicationId) {
        const [[r]] = await pool.query("SELECT reference_no FROM applications WHERE id = ?", [p.applicationId]);
        return r?.reference_no || null;
      }
      if (p.permitId) {
        const [[r]] = await pool.query("SELECT COALESCE(permit_no, reference_no) AS ref FROM import_permits WHERE id = ?", [p.permitId]);
        return r?.ref || null;
      }
      if (p.caseId) {
        const [[r]] = await pool.query("SELECT case_no FROM cases WHERE id = ?", [p.caseId]);
        return r?.case_no || null;
      }
      return null;
    },
  },

  Application: {
    payload: (p) => parseJson(p.payload, {}),
    documents: async (p, _a, { pool }) => {
      const [rows] = await pool.query(
        `SELECT d.*, u.full_name AS uploaded_by_name FROM documents d
         LEFT JOIN users u ON u.id = d.uploaded_by
         WHERE d.entity_type = 'APPLICATION' AND d.entity_id = ? ORDER BY d.id DESC`,
        [p.id]
      );
      return camelizeAll(rows);
    },
    feeVerified: async (p, _a, { pool }) => {
      const [[r]] = await pool.query("SELECT COUNT(*) AS n FROM payments WHERE application_id = ? AND status = 'VERIFIED'", [p.id]);
      return r.n > 0;
    },
    payment: (p, _a, { pool }) => loadPaymentFor(pool, "application_id", p.id),
    inspections: async (p, _a, { pool }) => {
      const [rows] = await pool.query(
        `SELECT i.*, o.legal_name AS org_name, u.full_name AS inspector_name, a.reference_no AS application_reference,
                l.license_no, ip.permit_no
         FROM inspections i JOIN organizations o ON o.id = i.org_id
         LEFT JOIN users u ON u.id = i.inspector_id
         LEFT JOIN applications a ON a.id = i.application_id
         LEFT JOIN licenses l ON l.id = i.license_id
         LEFT JOIN import_permits ip ON ip.id = i.permit_id
         WHERE i.application_id = ? ORDER BY i.id DESC`,
        [p.id]
      );
      return camelizeAll(rows);
    },
    inspectionPassed: async (p, _a, { pool }) => {
      const [[lt]] = await pool.query("SELECT requires_inspection FROM license_types WHERE id = ?", [p.licenseTypeId]);
      if (!lt?.requires_inspection) return true;
      const [[r]] = await pool.query(
        "SELECT COUNT(*) AS n FROM inspections WHERE application_id = ? AND status = 'COMPLETED' AND outcome IN ('PASSED','CONDITIONAL')",
        [p.id]
      );
      return r.n > 0;
    },
  },

  Inspection: {
    checklist: (p) => parseJson(p.checklist, []),
  },

  ImportPermit: {
    feeVerified: async (p, _a, { pool }) => {
      const [[r]] = await pool.query("SELECT COUNT(*) AS n FROM payments WHERE permit_id = ? AND status = 'VERIFIED'", [p.id]);
      return r.n > 0;
    },
    payment: (p, _a, { pool }) => loadPaymentFor(pool, "permit_id", p.id),
    shipment: async (p, _a, { pool }) => {
      const [[row]] = await pool.query("SELECT * FROM shipments WHERE permit_id = ? LIMIT 1", [p.id]);
      return row ? camelize(row) : null;
    },
    vehiclesReceived: async (p, _a, { pool }) => {
      const [[r]] = await pool.query("SELECT COUNT(*) AS n FROM vehicles WHERE permit_id = ?", [p.id]);
      return r.n;
    },
    remainingQuantity: async (p, _a, { pool }) => {
      const [[r]] = await pool.query("SELECT COUNT(*) AS n FROM vehicles WHERE permit_id = ?", [p.id]);
      return Math.max(0, p.quantity - r.n);
    },
  },

  Vehicle: {
    sale: async (p, _a, { pool }) => {
      const [[row]] = await pool.query(
        `SELECT s.*, CONCAT(v.make, ' ', v.model, COALESCE(CONCAT(' ', v.variant), '')) AS vehicle_label, v.vin,
                c.full_name AS customer_name, c.phone AS customer_phone, u.full_name AS salesperson_name
         FROM sales s JOIN vehicles v ON v.id = s.vehicle_id JOIN customers c ON c.id = s.customer_id
         LEFT JOIN users u ON u.id = s.salesperson_id
         WHERE s.vehicle_id = ? LIMIT 1`,
        [p.id]
      );
      return row ? camelize(row) : null;
    },
  },

  SparePart: {
    lowStock: (p) => Number(p.stockQty) <= Number(p.reorderLevel),
  },

  Case: {
    actions: async (p, _a, { pool }) => {
      const [rows] = await pool.query(
        `SELECT ca.*, u.full_name AS actor_name FROM case_actions ca LEFT JOIN users u ON u.id = ca.actor_id
         WHERE ca.case_id = ? ORDER BY ca.created_at DESC, ca.id DESC`,
        [p.id]
      );
      return camelizeAll(rows);
    },
    penaltyPayments: async (p, _a, { pool }) => {
      const [rows] = await pool.query(
        `SELECT p.*, o.legal_name AS org_name, u.full_name AS verifier_name
         FROM payments p JOIN organizations o ON o.id = p.org_id LEFT JOIN users u ON u.id = p.verified_by
         WHERE p.case_id = ? AND p.payable_type = 'PENALTY' ORDER BY p.id DESC`,
        [p.id]
      );
      return camelizeAll(rows);
    },
    canAppeal: (p) => p.status === "DECIDED" && p.appealStatus === "NONE" && !!p.appealDeadline && String(p.appealDeadline).slice(0, 10) >= today(),
  },

  AuditLog: {
    metadata: (p) => parseJson(p.metadata, {}),
  },
};
