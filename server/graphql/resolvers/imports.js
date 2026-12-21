import {
  fail, requireRegulator, requireLicensee, requireUser, requireOrgAccess, str, num, isValidDate,
  writeAudit, notifyOrg, notifyRole, tx, today, addDays, nextReference, sanitizeLike, PERM,
} from "../../lib/helpers.js";
import { camelize, camelizeAll } from "../mappers.js";

const PERMIT_SELECT = `
  SELECT ip.*, o.legal_name AS org_name, l.license_no, u.full_name AS reviewer_name
  FROM import_permits ip
  JOIN organizations o ON o.id = ip.org_id
  LEFT JOIN licenses l ON l.id = ip.license_id
  LEFT JOIN users u ON u.id = ip.reviewed_by`;

const SHIPMENT_SELECT = `
  SELECT s.*, ip.permit_no, ip.reference_no AS permit_reference, o.legal_name AS org_name
  FROM shipments s
  JOIN import_permits ip ON ip.id = s.permit_id
  JOIN organizations o ON o.id = s.org_id`;

const VIN_RE = /^[A-HJ-NPR-Z0-9]{17}$/;

async function fetchPermit(db, id) {
  const [[row]] = await db.query(`${PERMIT_SELECT} WHERE ip.id = ? LIMIT 1`, [id]);
  return row ? camelize(row) : null;
}

async function fetchShipmentByPermit(db, permitId) {
  const [[row]] = await db.query(`${SHIPMENT_SELECT} WHERE s.permit_id = ? LIMIT 1`, [permitId]);
  return row ? camelize(row) : null;
}

async function loadPermitContext(conn, id, { lock = false } = {}) {
  const [[row]] = await conn.query(
    `SELECT ip.*, l.status AS license_status, l.expires_at AS license_expiry, l.org_id AS license_org,
            lt.code AS license_type_code, lt.applies_to AS license_applies_to, o.legal_name AS org_name
     FROM import_permits ip
     LEFT JOIN licenses l ON l.id = ip.license_id
     LEFT JOIN license_types lt ON lt.id = l.license_type_id
     JOIN organizations o ON o.id = ip.org_id
     WHERE ip.id = ?${lock ? " FOR UPDATE" : ""}`,
    [id]
  );
  return row;
}

function normalizePermit(input, permitType) {
  const supplierName = str(input.supplierName, 220, "Supplier name");
  const supplierCountry = str(input.supplierCountry, 100, "Supplier country");
  const manufacturer = str(input.manufacturer, 160, "Manufacturer");
  const invoiceNo = str(input.invoiceNo, 100, "Commercial invoice number");
  const goodsDescription = str(input.goodsDescription, 500, "Goods description");
  const hsCode = str(input.hsCode, 30, "HS code");
  const currency = (str(input.currency, 8, "Currency") || "USD").toUpperCase();
  const invoiceValue = num(input.invoiceValue, "Invoice value", { min: 0.01, max: 1e12 });
  const freightCost = num(input.freightCost ?? 0, "Freight cost", { min: 0, max: 1e12 });
  const insuranceCost = num(input.insuranceCost ?? 0, "Insurance cost", { min: 0, max: 1e12 });
  const quantity = Math.trunc(num(input.quantity, "Quantity", { min: 1, max: 500 }));
  if (!supplierName) fail("Supplier name is required.");
  if (!invoiceNo) fail("Commercial invoice number is required.");
  if (goodsDescription.length < 10) fail("Describe the goods in at least 10 characters.");
  if (!/^[0-9]{4}(\.[0-9]{2,4})?$/.test(hsCode)) fail("HS code must be 4 digits or a dotted 6/8-digit code (for example 8703.80).");
  if (!/^[A-Z]{3}$/.test(currency)) fail("Currency must be a 3-letter code such as USD or NPR.");
  if (!isValidDate(input.invoiceDate)) fail("Enter a valid invoice date.");
  const expectedArrival = input.expectedArrival ? str(input.expectedArrival, 10, "Expected arrival") : null;
  if (expectedArrival && !isValidDate(expectedArrival)) fail("Enter a valid expected arrival date.");
  const modelYear = input.modelYear ? Math.trunc(num(input.modelYear, "Model year", { min: 1980, max: new Date().getUTCFullYear() + 2 })) : null;
  const vin = str(input.vin, 17, "VIN").toUpperCase() || null;
  if (vin && !VIN_RE.test(vin)) fail("VIN must be 17 characters and must not contain I, O or Q.");
  const make = str(input.make, 100, "Make");
  const model = str(input.model, 120, "Model");
  if (permitType === "VEHICLE_IMPORT" && (!make || !model)) fail("Make and model are required for a vehicle import permit.");
  return {
    permit_type: permitType,
    supplier_name: supplierName, supplier_country: supplierCountry || null, manufacturer: manufacturer || null,
    invoice_no: invoiceNo, invoice_date: input.invoiceDate, currency,
    invoice_value: invoiceValue, freight_cost: freightCost, insurance_cost: insuranceCost,
    cif_value: Math.round((invoiceValue + freightCost + insuranceCost) * 100) / 100,
    hs_code: hsCode, goods_description: goodsDescription,
    make: make || null, model: model || null, variant: str(input.variant, 120, "Variant") || null,
    model_year: modelYear, color: str(input.color, 60, "Colour") || null, quantity, vin,
    origin_country: str(input.originCountry, 100, "Country of origin") || supplierCountry || null,
    port_of_entry: str(input.portOfEntry, 120, "Port of entry") || null, expected_arrival: expectedArrival,
  };
}

export const importResolvers = {
  Query: {
    permits: async (_p, { status, search }, ctx) => {
      const user = requireUser(ctx);
      const params = [];
      let sql = `${PERMIT_SELECT} WHERE 1 = 1`;
      if (!PERM.regulator.includes(user.role)) {
        sql += " AND ip.org_id = ?";
        params.push(user.org_id);
      }
      if (status) {
        sql += " AND ip.status = ?";
        params.push(status.toUpperCase());
      }
      if (search) {
        sql += " AND (ip.reference_no LIKE ? OR ip.permit_no LIKE ? OR ip.invoice_no LIKE ? OR ip.supplier_name LIKE ? OR o.legal_name LIKE ?)";
        const like = sanitizeLike(search);
        params.push(like, like, like, like, like);
      }
      sql += " ORDER BY FIELD(ip.status,'SUBMITTED','UNDER_REVIEW','INFO_REQUESTED','APPROVED','DRAFT','USED','REJECTED','EXPIRED','CANCELLED'), ip.created_at DESC";
      const [rows] = await ctx.pool.query(sql, params);
      return camelizeAll(rows);
    },

    permit: async (_p, { id }, ctx) => {
      requireUser(ctx);
      const permit = await fetchPermit(ctx.pool, id);
      if (!permit) fail("Import permit not found.", "NOT_FOUND");
      requireOrgAccess(ctx, permit.orgId);
      return permit;
    },

    shipments: async (_p, _a, ctx) => {
      const user = requireUser(ctx);
      let sql = `${SHIPMENT_SELECT}`;
      const params = [];
      if (!PERM.regulator.includes(user.role)) {
        sql += " WHERE s.org_id = ?";
        params.push(user.org_id);
      }
      sql += " ORDER BY s.created_at DESC";
      const [rows] = await ctx.pool.query(sql, params);
      return camelizeAll(rows);
    },
  },

  Mutation: {
    savePermit: async (_p, { input }, ctx) => {
      const user = requireLicensee(ctx);
      const permitType = String(input.permitType || "").toUpperCase();
      if (!["VEHICLE_IMPORT", "PARTS_IMPORT"].includes(permitType)) fail("Select vehicle import or parts import.");
      const [[lic]] = await ctx.pool.query(
        "SELECT l.*, lt.code AS type_code, lt.applies_to FROM licenses l JOIN license_types lt ON lt.id = l.license_type_id WHERE l.id = ?",
        [input.licenseId]
      );
      if (!lic || lic.org_id !== user.org_id) fail("Select an importer licence that belongs to your organisation.");
      if (lic.applies_to !== "IMPORTER") fail("Only an importer registration or parts importer permit can support an import permit.");
      const expected = permitType === "VEHICLE_IMPORT" ? "MIR" : "PIP";
      if (lic.type_code !== expected) fail(`A ${permitType === "VEHICLE_IMPORT" ? "vehicle" : "parts"} import permit requires an active ${expected === "MIR" ? "Motor Vehicle Importer Registration" : "Automotive Parts Importer Permit"}.`);
      const fields = normalizePermit(input, permitType);

      if (input.id) {
        const [[existing]] = await ctx.pool.query("SELECT * FROM import_permits WHERE id = ?", [input.id]);
        if (!existing) fail("Permit not found.", "NOT_FOUND");
        if (existing.org_id !== user.org_id) fail("You can only edit your own permit.", "FORBIDDEN");
        if (!["DRAFT", "INFO_REQUESTED"].includes(existing.status)) fail("Only draft permits, or permits with an information request, can be edited.");
        const keys = Object.keys(fields);
        await ctx.pool.query(
          `UPDATE import_permits SET ${keys.map((k) => `\`${k}\` = ?`).join(", ")}, license_id = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?`,
          [...keys.map((k) => fields[k]), lic.id, input.id]
        );
        await writeAudit(ctx, ctx.pool, { action: "PERMIT_DRAFT_SAVED", entityType: "IMPORT_PERMIT", entityId: existing.id, description: `Updated draft permit ${existing.reference_no}.` });
        return fetchPermit(ctx.pool, existing.id);
      }
      const year = new Date().getUTCFullYear();
      const referenceNo = await nextReference(ctx.pool, "import_permits", "reference_no", `IP-${year}-`);
      const keys = Object.keys(fields);
      const [res] = await ctx.pool.query(
        `INSERT INTO import_permits (reference_no, org_id, license_id, status, ${keys.map((k) => `\`${k}\``).join(", ")}, created_by, created_at, updated_at)
         VALUES (?, ?, ?, 'DRAFT', ${keys.map(() => "?").join(", ")}, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())`,
        [referenceNo, user.org_id, lic.id, ...keys.map((k) => fields[k]), user.id]
      );
      await writeAudit(ctx, ctx.pool, { action: "PERMIT_DRAFT_SAVED", entityType: "IMPORT_PERMIT", entityId: res.insertId, description: `Created draft import permit ${referenceNo} (${permitType}).` });
      return fetchPermit(ctx.pool, res.insertId);
    },

    submitPermit: async (_p, { id }, ctx) => {
      const user = requireLicensee(ctx);
      const result = await tx(ctx.pool, async (conn) => {
        const p = await loadPermitContext(conn, id, { lock: true });
        if (!p) fail("Permit not found.", "NOT_FOUND");
        if (p.org_id !== user.org_id) fail("You can only submit your own permit.", "FORBIDDEN");
        if (!["DRAFT", "INFO_REQUESTED"].includes(p.status)) fail(`Permit ${p.reference_no} cannot be submitted from status ${p.status}.`);
        const resubmission = p.status === "INFO_REQUESTED";
        if (!p.license_id) fail("Link an importer licence before submitting.");
        if (p.license_status !== "ACTIVE" || String(p.license_expiry).slice(0, 10) < today()) {
          fail("Your importer registration is not active. Renew or reinstate it before applying for an import permit.");
        }
        const expected = p.permit_type === "VEHICLE_IMPORT" ? "MIR" : "PIP";
        if (p.license_type_code !== expected) fail(`A ${p.permit_type === "VEHICLE_IMPORT" ? "vehicle" : "parts"} import permit requires an active ${expected} licence.`);
        const required = ["supplier_name", "invoice_no", "invoice_date", "goods_description", "hs_code", "quantity"];
        const missing = required.filter((k) => p[k] === null || p[k] === "");
        if (missing.length) fail(`Complete the permit details before submitting: ${missing.join(", ")}.`);
        if (p.permit_type === "VEHICLE_IMPORT" && (!p.make || !p.model)) fail("Make and model are required for a vehicle permit.");
        const year = new Date().getUTCFullYear();
        if (!resubmission) {
          const payRef = await nextReference(conn, "payments", "reference_no", `PAY-${year}-`);
          const feeCode = p.permit_type === "VEHICLE_IMPORT" ? "PERMIT-VEH" : "PERMIT-PARTS";
          const [[fee]] = await conn.query("SELECT amount FROM fee_schedule WHERE code = ? AND is_active = 1", [feeCode]);
          if (!fee) fail("The permit fee is not configured. Contact the Authority.");
          await conn.query(
            `INSERT INTO payments (org_id, reference_no, payable_type, permit_id, amount, status, notes, created_by, created_at, updated_at)
             VALUES (?, ?, 'PERMIT_FEE', ?, ?, 'PENDING', ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())`,
            [p.org_id, payRef, p.id, fee.amount, `Import permit fee for ${p.reference_no}`, user.id]
          );
        }
        await conn.query("UPDATE import_permits SET status = 'SUBMITTED', submitted_at = UTC_TIMESTAMP(), updated_at = UTC_TIMESTAMP() WHERE id = ?", [p.id]);
        await writeAudit(ctx, conn, { action: resubmission ? "PERMIT_RESUBMITTED" : "PERMIT_SUBMITTED", entityType: "IMPORT_PERMIT", entityId: p.id, description: `${resubmission ? "Resubmitted" : "Submitted"} import permit ${p.reference_no} for ${p.org_name}.` });
        await notifyRole(conn, ["LICENSING_OFFICER", "SUPER_ADMIN"], {
          title: "New import permit application",
          message: `${p.org_name}: ${p.reference_no} — ${p.permit_type === "VEHICLE_IMPORT" ? "vehicle" : "parts"} import, ${p.quantity} unit(s). Check fee verification before approval.`,
          category: "IMPORTS", severity: "INFO", link: "/regulator/permits",
        });
        return p.id;
      });
      return fetchPermit(ctx.pool, result);
    },

    deletePermit: async (_p, { id }, ctx) => {
      const user = requireLicensee(ctx);
      const [[p]] = await ctx.pool.query("SELECT * FROM import_permits WHERE id = ?", [id]);
      if (!p) fail("Permit not found.", "NOT_FOUND");
      if (p.org_id !== user.org_id) fail("You can only delete your own draft permit.", "FORBIDDEN");
      if (p.status !== "DRAFT") fail("Only draft permits can be deleted.");
      await ctx.pool.query("DELETE FROM import_permits WHERE id = ?", [id]);
      await writeAudit(ctx, ctx.pool, { action: "PERMIT_DRAFT_DELETED", entityType: "IMPORT_PERMIT", entityId: id, description: `Deleted draft permit ${p.reference_no}.` });
      return true;
    },

    saveShipment: async (_p, { input }, ctx) => {
      const user = requireLicensee(ctx);
      const result = await tx(ctx.pool, async (conn) => {
        const p = await loadPermitContext(conn, input.permitId, { lock: true });
        if (!p) fail("Permit not found.", "NOT_FOUND");
        if (p.org_id !== user.org_id) fail("You can only update shipments for your own permits.", "FORBIDDEN");
        if (p.status !== "APPROVED") fail(`Shipment details can only be edited while the permit is approved. Current permit status: ${p.status}.`);
        if (String(p.valid_until).slice(0, 10) < today()) fail("This import permit has expired. Request an amendment or a new permit.");
        const [[existing]] = await conn.query("SELECT * FROM shipments WHERE permit_id = ? FOR UPDATE", [p.id]);
        if (existing && !["PENDING", "DECLARED"].includes(existing.customs_status)) fail("Customs has already assessed this consignment. Shipment details can no longer be changed.");
        const declarationNo = str(input.declarationNo, 80, "Declaration number") || null;
        const blAwbNo = str(input.blAwbNo, 80, "BL / AWB number") || null;
        const vesselFlight = str(input.vesselFlight, 120, "Vessel / flight") || null;
        const arrivalDate = input.arrivalDate ? str(input.arrivalDate, 10) : null;
        if (arrivalDate && !isValidDate(arrivalDate)) fail("Enter a valid arrival date.");
        const port = str(input.port, 120, "Port") || null;
        const notes = str(input.notes, 2000, "Notes") || null;
        if (existing?.customs_status === "DECLARED" && !declarationNo) fail("Declaration number cannot be removed once the declaration is lodged.");
        if (existing?.customs_status === "DECLARED" && !arrivalDate) fail("Arrival date is required for a lodged customs declaration.");
        const nextStatus = declarationNo ? "DECLARED" : "PENDING";
        if (existing) {
          await conn.query(
            `UPDATE shipments SET declaration_no = ?, bl_awb_no = ?, vessel_flight = ?, arrival_date = ?, port = ?, notes = ?, customs_status = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?`,
            [declarationNo, blAwbNo, vesselFlight, arrivalDate, port, notes, nextStatus, existing.id]
          );
          const action = existing.customs_status !== nextStatus && nextStatus === "DECLARED" ? "SHIPMENT_DECLARED" : "SHIPMENT_UPDATED";
          await writeAudit(ctx, conn, { action, entityType: "SHIPMENT", entityId: existing.id, description: `${nextStatus === "DECLARED" ? "Lodged customs declaration" : "Updated shipment details"} for permit ${p.reference_no}.` });
          if (action === "SHIPMENT_DECLARED") {
            await notifyRole(conn, ["LICENSING_OFFICER", "SUPER_ADMIN"], { title: "Customs declaration lodged", message: `${p.org_name} lodged declaration ${declarationNo} for permit ${p.permit_no || p.reference_no}. Assessment is next.`, category: "IMPORTS", severity: "INFO", link: "/regulator/permits" });
          }
          return p.id;
        }
        const year = new Date().getUTCFullYear();
        const shipmentNo = await nextReference(conn, "shipments", "shipment_no", `SHP-${year}-`);
        const [res] = await conn.query(
          `INSERT INTO shipments (shipment_no, permit_id, org_id, declaration_no, bl_awb_no, vessel_flight, arrival_date, port, customs_status, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())`,
          [shipmentNo, p.id, p.org_id, declarationNo, blAwbNo, vesselFlight, arrivalDate, port || p.port_of_entry, notes, nextStatus]
        );
        await writeAudit(ctx, conn, { action: "SHIPMENT_UPDATED", entityType: "SHIPMENT", entityId: res.insertId, description: `Created shipment record ${shipmentNo} for permit ${p.reference_no}.` });
        if (nextStatus === "DECLARED") {
          await notifyRole(conn, ["LICENSING_OFFICER", "SUPER_ADMIN"], { title: "Customs declaration lodged", message: `${p.org_name} lodged declaration ${declarationNo} for permit ${p.permit_no || p.reference_no}.`, category: "IMPORTS", severity: "INFO", link: "/regulator/permits" });
        }
        return p.id;
      });
      return fetchShipmentByPermit(ctx.pool, result);
    },

    startPermitReview: async (_p, { id, note }, ctx) => {
      const user = requireRegulator(ctx, PERM.licensing);
      const p = await loadPermitContext(ctx.pool, id);
      if (!p) fail("Permit not found.", "NOT_FOUND");
      if (p.status !== "SUBMITTED") fail(`Only submitted permits can move into review. Current status: ${p.status}.`);
      await ctx.pool.query("UPDATE import_permits SET status = 'UNDER_REVIEW', reviewed_by = ?, review_notes = COALESCE(?, review_notes), updated_at = UTC_TIMESTAMP() WHERE id = ?", [user.id, note ? str(note, 2000, "Review note") : null, id]);
      await writeAudit(ctx, ctx.pool, { action: "PERMIT_UNDER_REVIEW", entityType: "IMPORT_PERMIT", entityId: id, description: `Started review of import permit ${p.reference_no}.` });
      return fetchPermit(ctx.pool, id);
    },

    requestPermitInfo: async (_p, { id, note }, ctx) => {
      requireRegulator(ctx, PERM.licensing);
      const clean = str(note, 2000, "Information request");
      if (clean.length < 10) fail("Describe the information required.");
      const p = await loadPermitContext(ctx.pool, id);
      if (!p) fail("Permit not found.", "NOT_FOUND");
      if (!["SUBMITTED", "UNDER_REVIEW"].includes(p.status)) fail(`Cannot request information from a permit in status ${p.status}.`);
      await tx(ctx.pool, async (conn) => {
        await conn.query("UPDATE import_permits SET status = 'INFO_REQUESTED', reviewed_by = ?, review_notes = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?", [ctx.user.id, clean, id]);
        await writeAudit(ctx, conn, { action: "PERMIT_INFO_REQUESTED", entityType: "IMPORT_PERMIT", entityId: id, description: `Requested additional information for permit ${p.reference_no}.` });
        await notifyOrg(conn, p.org_id, { title: "Information requested on import permit", message: `${p.reference_no}: ${clean}`, category: "IMPORTS", severity: "WARNING", link: "/app/imports" });
      });
      return fetchPermit(ctx.pool, id);
    },

    decidePermit: async (_p, { id, decision, reason, validUntil }, ctx) => {
      const user = requireRegulator(ctx, PERM.licensing);
      const dec = String(decision || "").toUpperCase();
      if (!["APPROVE", "REJECT"].includes(dec)) fail("Decision must be APPROVE or REJECT.");
      const cleanReason = str(reason, 3000, "Decision reason");
      if (cleanReason.length < 5) fail("Provide a decision reason.");
      const result = await tx(ctx.pool, async (conn) => {
        const p = await loadPermitContext(conn, id, { lock: true });
        if (!p) fail("Permit not found.", "NOT_FOUND");
        if (dec === "REJECT") {
          if (!["SUBMITTED", "UNDER_REVIEW", "INFO_REQUESTED"].includes(p.status)) fail(`Permit ${p.reference_no} cannot be rejected from status ${p.status}.`);
          await conn.query("UPDATE import_permits SET status = 'REJECTED', reviewed_by = ?, decision_reason = ?, decided_at = UTC_TIMESTAMP(), updated_at = UTC_TIMESTAMP() WHERE id = ?", [user.id, cleanReason, id]);
          await writeAudit(ctx, conn, { action: "PERMIT_REJECTED", entityType: "IMPORT_PERMIT", entityId: id, description: `Rejected permit ${p.reference_no} for ${p.org_name}: ${cleanReason}` });
          await notifyOrg(conn, p.org_id, { title: "Import permit rejected", message: `${p.reference_no} was rejected. Reason: ${cleanReason}`, category: "IMPORTS", severity: "CRITICAL", link: "/app/imports" });
          return id;
        }
        if (!["SUBMITTED", "UNDER_REVIEW"].includes(p.status)) fail(`Permit ${p.reference_no} cannot be approved from status ${p.status}.`);
        const [[fee]] = await conn.query("SELECT COUNT(*) AS n FROM payments WHERE permit_id = ? AND status = 'VERIFIED'", [id]);
        if (!fee.n) fail("Cannot approve: the permit fee has not been verified. Verify the payment in Finance first.", "PRECONDITION_FAILED");
        if (!p.license_id || p.license_status !== "ACTIVE" || String(p.license_expiry).slice(0, 10) < today()) fail("Cannot approve: the linked importer registration is not active or has expired.");
        const expected = p.permit_type === "VEHICLE_IMPORT" ? "MIR" : "PIP";
        if (p.license_type_code !== expected) fail(`The linked licence must be ${expected} for this permit type.`);
        const t = today();
        let expiry;
        if (validUntil) {
          if (!isValidDate(validUntil)) fail("Enter a valid permit expiry date (YYYY-MM-DD).");
          if (validUntil < t) fail("Permit expiry date cannot be in the past.");
          if (validUntil > addDays(t, 365)) fail("Permit validity cannot exceed 365 days.");
          expiry = validUntil;
        } else {
          expiry = addDays(t, p.permit_type === "VEHICLE_IMPORT" ? 180 : 90);
        }
        const year = new Date().getUTCFullYear();
        const permitNo = await nextReference(conn, "import_permits", "permit_no", `TTRA-IMP-${year}-`);
        await conn.query(
          `UPDATE import_permits SET status = 'APPROVED', permit_no = ?, valid_from = ?, valid_until = ?, reviewed_by = ?, decision_reason = ?, decided_at = UTC_TIMESTAMP(), updated_at = UTC_TIMESTAMP() WHERE id = ?`,
          [permitNo, t, expiry, user.id, cleanReason, id]
        );
        const [[existingShipment]] = await conn.query("SELECT id FROM shipments WHERE permit_id = ? LIMIT 1", [id]);
        if (!existingShipment) {
          const shipmentNo = await nextReference(conn, "shipments", "shipment_no", `SHP-${year}-`);
          await conn.query(
            "INSERT INTO shipments (shipment_no, permit_id, org_id, port, customs_status, created_at, updated_at) VALUES (?, ?, ?, ?, 'PENDING', UTC_TIMESTAMP(), UTC_TIMESTAMP())",
            [shipmentNo, id, p.org_id, p.port_of_entry]
          );
        }
        await writeAudit(ctx, conn, { action: "PERMIT_APPROVED", entityType: "IMPORT_PERMIT", entityId: id, description: `Approved import permit ${permitNo} for ${p.org_name}; valid until ${expiry}.` });
        await writeAudit(ctx, conn, { action: "APPLICATION_APPROVED", entityType: "IMPORT_PERMIT", entityId: id, description: `Permit application ${p.reference_no} approved (${p.permit_type}, ${p.quantity} unit(s)).` });
        await notifyOrg(conn, p.org_id, {
          title: "Import permit approved",
          message: `${permitNo} is valid from ${t} to ${expiry}. Lodge the customs declaration when the consignment arrives.`,
          category: "IMPORTS", severity: "INFO", link: "/app/imports",
        });
        return id;
      });
      return fetchPermit(ctx.pool, result);
    },

    updateShipment: async (_p, { permitId, status, assessedValue, dutyAmount, clearanceDate, notes }, ctx) => {
      const user = requireRegulator(ctx, PERM.licensing);
      const target = String(status || "").toUpperCase();
      const flow = ["PENDING", "DECLARED", "ASSESSED", "DUTY_PAID", "INSPECTED", "RELEASED"];
      const result = await tx(ctx.pool, async (conn) => {
        const [[s]] = await conn.query(
          `SELECT s.*, ip.permit_no, ip.reference_no AS permit_reference, ip.org_id AS permit_org, ip.expected_arrival, o.legal_name AS org_name
           FROM shipments s JOIN import_permits ip ON ip.id = s.permit_id JOIN organizations o ON o.id = ip.org_id
           WHERE s.permit_id = ? FOR UPDATE`,
          [permitId]
        );
        if (!s) fail("Shipment not found.", "NOT_FOUND");
        const currentIdx = flow.indexOf(s.customs_status);
        const targetIdx = flow.indexOf(target);
        if (targetIdx === -1) fail("Invalid customs status.");
        if (targetIdx !== currentIdx + 1) fail(`Shipment must move one step at a time. Current status is ${s.customs_status}; the next valid status is ${flow[currentIdx + 1] || "none"}.`);
        if (target === "DECLARED" && !s.declaration_no) fail("The licensee must lodge a declaration number before customs can declare the consignment.");
        const cleanNotes = notes !== undefined && notes !== null ? str(notes, 2000, "Notes") : s.notes;
        let newAssessed = s.assessed_value;
        let newDuty = s.duty_amount;
        let newClearance = s.clearance_date;
        if (target === "ASSESSED") {
          newAssessed = num(assessedValue, "Assessed value", { min: 1, max: 1e15 });
        }
        if (target === "DUTY_PAID") {
          newDuty = num(dutyAmount ?? s.duty_amount, "Duty amount", { min: 0, max: 1e15 });
          if (s.duty_amount === null && dutyAmount === null) fail("Enter the assessed duty amount.");
        }
        if (target === "RELEASED") {
          if (clearanceDate) {
            if (!isValidDate(clearanceDate)) fail("Enter a valid clearance date.");
            newClearance = clearanceDate;
          } else {
            newClearance = s.clearance_date || today();
          }
        }
        await conn.query(
          `UPDATE shipments SET customs_status = ?, assessed_value = ?, duty_amount = ?, clearance_date = ?, notes = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?`,
          [target, newAssessed, newDuty, newClearance, cleanNotes, s.id]
        );
        const label = target.replace("_", " ").toLowerCase();
        await writeAudit(ctx, conn, { action: `SHIPMENT_${target}`, entityType: "SHIPMENT", entityId: s.id, description: `Customs status for ${s.shipment_no} (permit ${s.permit_no || s.permit_reference}) moved to ${target}.` });
        await notifyOrg(conn, s.permit_org, {
          title: target === "RELEASED" ? "Consignment released by customs" : `Shipment status: ${target.replace("_", " ")}`,
          message: target === "RELEASED"
            ? `${s.shipment_no} has been released. Add each released vehicle to inventory against this permit; the permit is marked used when its full quantity is received.`
            : `${s.shipment_no} for permit ${s.permit_no || s.permit_reference} is now ${label}.${target === "ASSESSED" ? ` Assessed value NPR ${Number(newAssessed).toLocaleString("en-IN")}.` : ""}`,
          category: "IMPORTS", severity: target === "ASSESSED" ? "WARNING" : "INFO", link: "/app/imports",
        });
        return permitId;
      });
      return fetchShipmentByPermit(ctx.pool, result);
    },
  },
};
