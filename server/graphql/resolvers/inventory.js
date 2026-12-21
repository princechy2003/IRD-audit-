import {
  fail, requireLicensee, requireUser, str, num, isValidDate, writeAudit, tx, today,
  nextReference, sanitizeLike, PERM,
} from "../../lib/helpers.js";
import { camelize, camelizeAll } from "../mappers.js";

const VEHICLE_SELECT = `
  SELECT v.*, o.legal_name AS org_name, ip.permit_no, u.full_name AS created_by_name
  FROM vehicles v
  JOIN organizations o ON o.id = v.org_id
  LEFT JOIN import_permits ip ON ip.id = v.permit_id
  LEFT JOIN users u ON u.id = v.created_by`;

const SALE_SELECT = `
  SELECT s.*, CONCAT(v.make, ' ', v.model, COALESCE(CONCAT(' ', v.variant), '')) AS vehicle_label, v.vin,
         c.full_name AS customer_name, c.phone AS customer_phone, u.full_name AS salesperson_name, o.legal_name AS org_name
  FROM sales s
  JOIN vehicles v ON v.id = s.vehicle_id
  JOIN customers c ON c.id = s.customer_id
  JOIN organizations o ON o.id = s.org_id
  LEFT JOIN users u ON u.id = s.salesperson_id`;

const VIN_RE = /^[A-HJ-NPR-Z0-9]{17}$/;
const FUEL_TYPES = ["ELECTRIC", "PETROL", "DIESEL", "HYBRID", "OTHER"];
const VEHICLE_TYPES = ["NEW", "USED", "DEMO"];
const VEHICLE_STATUSES = ["IN_TRANSIT", "CUSTOMS", "AVAILABLE", "RESERVED"];

async function fetchVehicle(db, id) {
  const [[row]] = await db.query(`${VEHICLE_SELECT} WHERE v.id = ? LIMIT 1`, [id]);
  return row ? camelize(row) : null;
}

async function fetchSale(db, id) {
  const [[row]] = await db.query(`${SALE_SELECT} WHERE s.id = ? LIMIT 1`, [id]);
  return row ? camelize(row) : null;
}

async function recountPermit(conn, permitId) {
  if (!permitId) return;
  const [[p]] = await conn.query("SELECT id, quantity, status, expires_at FROM import_permits WHERE id = ? FOR UPDATE", [permitId]);
  if (!p) return;
  const [[c]] = await conn.query("SELECT COUNT(*) AS n FROM vehicles WHERE permit_id = ?", [permitId]);
  if (c.n >= p.quantity) {
    if (p.status !== "USED") await conn.query("UPDATE import_permits SET status = 'USED', updated_at = UTC_TIMESTAMP() WHERE id = ?", [permitId]);
  } else if (p.status === "USED") {
    const next = String(p.expires_at).slice(0, 10) < today() ? "EXPIRED" : "APPROVED";
    await conn.query("UPDATE import_permits SET status = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?", [next, permitId]);
  }
}

export const inventoryResolvers = {
  Query: {
    vehicles: async (_p, { status, search, orgId }, ctx) => {
      const user = requireUser(ctx);
      const params = [];
      let sql = `${VEHICLE_SELECT} WHERE 1 = 1`;
      if (PERM.regulator.includes(user.role)) {
        if (orgId) {
          sql += " AND v.org_id = ?";
          params.push(orgId);
        }
      } else {
        sql += " AND v.org_id = ?";
        params.push(user.org_id);
      }
      if (status) {
        sql += " AND v.status = ?";
        params.push(status.toUpperCase());
      }
      if (search) {
        sql += " AND (v.stock_code LIKE ? OR v.make LIKE ? OR v.model LIKE ? OR v.variant LIKE ? OR v.vin LIKE ? OR v.engine_no LIKE ?)";
        const like = sanitizeLike(search);
        params.push(like, like, like, like, like, like);
      }
      sql += " ORDER BY FIELD(v.status,'AVAILABLE','RESERVED','IN_TRANSIT','CUSTOMS','SOLD','TRANSFERRED'), v.created_at DESC";
      const [rows] = await ctx.pool.query(sql, params);
      return camelizeAll(rows);
    },

    customers: async (_p, _a, ctx) => {
      const user = requireLicensee(ctx);
      const [rows] = await ctx.pool.query("SELECT * FROM customers WHERE org_id = ? ORDER BY created_at DESC", [user.org_id]);
      return camelizeAll(rows);
    },

    sales: async (_p, { search, orgId }, ctx) => {
      const user = requireUser(ctx);
      const params = [];
      let sql = `${SALE_SELECT} WHERE 1 = 1`;
      if (PERM.regulator.includes(user.role)) {
        if (orgId) {
          sql += " AND s.org_id = ?";
          params.push(orgId);
        }
      } else {
        sql += " AND s.org_id = ?";
        params.push(user.org_id);
      }
      if (search) {
        sql += " AND (s.invoice_no LIKE ? OR s.registration_no LIKE ? OR c.full_name LIKE ? OR v.make LIKE ? OR v.model LIKE ? OR v.vin LIKE ?)";
        const like = sanitizeLike(search);
        params.push(like, like, like, like, like, like);
      }
      sql += " ORDER BY s.sale_date DESC, s.id DESC";
      const [rows] = await ctx.pool.query(sql, params);
      return camelizeAll(rows);
    },
  },

  Mutation: {
    saveVehicle: async (_p, { input }, ctx) => {
      const user = requireLicensee(ctx);
      const stockCode = str(input.stockCode, 40, "Stock code");
      const make = str(input.make, 100, "Make");
      const model = str(input.model, 120, "Model");
      const vin = str(input.vin, 17, "VIN").toUpperCase();
      if (!stockCode || !make || !model) fail("Stock code, make and model are required.");
      if (!VIN_RE.test(vin)) fail("VIN must be 17 characters and must not contain I, O or Q.");
      const year = input.year ? Math.trunc(num(input.year, "Year", { min: 1980, max: new Date().getUTCFullYear() + 2 })) : null;
      const fuelType = String(input.fuelType || "ELECTRIC").toUpperCase();
      if (!FUEL_TYPES.includes(fuelType)) fail("Select a valid fuel type.");
      const vehicleType = String(input.vehicleType || "NEW").toUpperCase();
      if (!VEHICLE_TYPES.includes(vehicleType)) fail("Select new, used or demo.");
      const status = String(input.status || "AVAILABLE").toUpperCase();
      if (!VEHICLE_STATUSES.includes(status)) fail("Stock status can be Available, Reserved, In transit or Customs. Sales set a vehicle to Sold.");
      const costPrice = num(input.costPrice, "Cost price", { min: 0, max: 1e15 });
      const sellingPrice = num(input.sellingPrice, "Selling price", { min: 1, max: 1e15 });
      if (sellingPrice <= 0) fail("Selling price must be greater than zero.");
      const hsCode = str(input.hsCode, 30, "HS code") || null;
      if (hsCode && !/^[0-9]{4}(\.[0-9]{2,4})?$/.test(hsCode)) fail("HS code must be 4 digits or a dotted 6/8-digit code.");
      const receivedAt = input.receivedAt || today();
      if (!isValidDate(receivedAt)) fail("Enter a valid received date.");

      const id = await tx(ctx.pool, async (conn) => {
        const [dupe] = await conn.query("SELECT id FROM vehicles WHERE vin = ? AND id <> ? LIMIT 1", [vin, input.id || 0]);
        if (dupe.length) fail("A vehicle with this VIN already exists in the register.");
        const [stockDupe] = await conn.query("SELECT id FROM vehicles WHERE org_id = ? AND stock_code = ? AND id <> ? LIMIT 1", [user.org_id, stockCode, input.id || 0]);
        if (stockDupe.length) fail("This stock code is already used by another vehicle in your organisation.");

        let existing = null;
        if (input.id) {
          const [[row]] = await conn.query("SELECT * FROM vehicles WHERE id = ? FOR UPDATE", [input.id]);
          if (!row) fail("Vehicle not found.", "NOT_FOUND");
          if (row.org_id !== user.org_id) fail("You can only edit vehicles that belong to your organisation.", "FORBIDDEN");
          if (["SOLD", "TRANSFERRED"].includes(row.status)) fail("Sold or transferred vehicles are locked and cannot be edited.");
          existing = row;
        }

        let permitId = null;
        if (input.permitId) {
          const [[permit]] = await conn.query("SELECT * FROM import_permits WHERE id = ? FOR UPDATE", [input.permitId]);
          if (!permit || permit.org_id !== user.org_id) fail("Select an import permit that belongs to your organisation.");
          if (!["APPROVED", "USED"].includes(permit.status)) fail("Stock can only be linked to an approved import permit.");
          if (String(permit.valid_until).slice(0, 10) < today()) fail(`Import permit ${permit.permit_no || permit.reference_no} has expired.`);
          const [[cnt]] = await conn.query("SELECT COUNT(*) AS n FROM vehicles WHERE permit_id = ? AND id <> ?", [permit.id, input.id || 0]);
          if (cnt.n >= permit.quantity) fail(`Import permit ${permit.permit_no || permit.reference_no} has no remaining quota (${permit.quantity} unit(s) already received).`);
          if (["AVAILABLE", "RESERVED"].includes(status)) {
            const [[ship]] = await conn.query("SELECT customs_status FROM shipments WHERE permit_id = ? LIMIT 1", [permit.id]);
            if (!ship || ship.customs_status !== "RELEASED") fail("Vehicles can only be marked available or reserved after customs releases the consignment.");
          }
          permitId = permit.id;
        }

        let vehicleId;
        if (existing) {
          await conn.query(
            `UPDATE vehicles SET stock_code = ?, make = ?, model = ?, variant = ?, year = ?, vin = ?, engine_no = ?, color = ?,
               fuel_type = ?, vehicle_type = ?, hs_code = ?, cost_price = ?, selling_price = ?, status = ?, permit_id = ?, branch = ?, received_at = ?, updated_at = UTC_TIMESTAMP()
             WHERE id = ?`,
            [stockCode, make, model, str(input.variant, 120) || null, year, vin, str(input.engineNo, 80) || null, str(input.color, 60) || null,
              fuelType, vehicleType, hsCode, costPrice, sellingPrice, status, permitId, str(input.branch, 120) || null, receivedAt, existing.id]
          );
          vehicleId = existing.id;
          if (existing.permit_id && existing.permit_id !== permitId) await recountPermit(conn, existing.permit_id);
          await writeAudit(ctx, conn, { action: "VEHICLE_UPDATED", entityType: "VEHICLE", entityId: existing.id, description: `Updated vehicle ${stockCode} (${vin}); status ${status}.` });
        } else {
          const [res] = await conn.query(
            `INSERT INTO vehicles (org_id, stock_code, make, model, variant, year, vin, engine_no, color, fuel_type, vehicle_type, hs_code, cost_price, selling_price, status, permit_id, branch, received_at, created_by, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())`,
            [user.org_id, stockCode, make, model, str(input.variant, 120) || null, year, vin, str(input.engineNo, 80) || null, str(input.color, 60) || null,
              fuelType, vehicleType, hsCode, costPrice, sellingPrice, status, permitId, str(input.branch, 120) || null, receivedAt, user.id]
          );
          vehicleId = res.insertId;
          await writeAudit(ctx, conn, { action: "VEHICLE_CREATED", entityType: "VEHICLE", entityId: vehicleId, description: `Added vehicle ${stockCode} (${year || ""} ${make} ${model}) to stock; VIN ${vin}.` });
        }
        if (permitId) await recountPermit(conn, permitId);
        return vehicleId;
      });
      return fetchVehicle(ctx.pool, id);
    },

    deleteVehicle: async (_p, { id }, ctx) => {
      const user = requireLicensee(ctx);
      await tx(ctx.pool, async (conn) => {
        const [[row]] = await conn.query("SELECT * FROM vehicles WHERE id = ? FOR UPDATE", [id]);
        if (!row) fail("Vehicle not found.", "NOT_FOUND");
        if (row.org_id !== user.org_id) fail("You can only delete vehicles that belong to your organisation.", "FORBIDDEN");
        const [[sale]] = await conn.query("SELECT id FROM sales WHERE vehicle_id = ? LIMIT 1", [id]);
        if (sale || ["SOLD", "TRANSFERRED"].includes(row.status)) fail("This vehicle has a sale record and cannot be deleted.");
        await conn.query("DELETE FROM vehicles WHERE id = ?", [id]);
        if (row.permit_id) await recountPermit(conn, row.permit_id);
        await writeAudit(ctx, conn, { action: "VEHICLE_DELETED", entityType: "VEHICLE", entityId: id, description: `Deleted unsold vehicle ${row.stock_code} (VIN ${row.vin}).`, metadata: { stockCode: row.stock_code, vin: row.vin } });
      });
      return true;
    },

    saveCustomer: async (_p, { input }, ctx) => {
      const user = requireLicensee(ctx);
      const fullName = str(input.fullName, 160, "Customer name");
      if (fullName.length < 2) fail("Enter the customer's name.");
      const type = String(input.customerType || "INDIVIDUAL").toUpperCase();
      if (!["INDIVIDUAL", "BUSINESS"].includes(type)) fail("Select individual or business.");
      const email = str(input.email, 180, "Email") || null;
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail("Enter a valid email address.");
      if (input.id) {
        const [[existing]] = await ctx.pool.query("SELECT id FROM customers WHERE id = ? AND org_id = ?", [input.id, user.org_id]);
        if (!existing) fail("Customer not found.", "NOT_FOUND");
        await ctx.pool.query(
          "UPDATE customers SET full_name = ?, customer_type = ?, email = ?, phone = ?, address = ?, national_id = ? WHERE id = ?",
          [fullName, type, email, str(input.phone, 40) || null, str(input.address, 255) || null, str(input.nationalId, 80) || null, input.id]
        );
        const [[row]] = await ctx.pool.query("SELECT * FROM customers WHERE id = ?", [input.id]);
        return camelize(row);
      }
      const [res] = await ctx.pool.query(
        "INSERT INTO customers (org_id, full_name, customer_type, email, phone, address, national_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())",
        [user.org_id, fullName, type, email, str(input.phone, 40) || null, str(input.address, 255) || null, str(input.nationalId, 80) || null]
      );
      await writeAudit(ctx, ctx.pool, { action: "CUSTOMER_CREATED", entityType: "CUSTOMER", entityId: res.insertId, description: `Added customer ${fullName}.` });
      const [[row]] = await ctx.pool.query("SELECT * FROM customers WHERE id = ?", [res.insertId]);
      return camelize(row);
    },

    createSale: async (_p, { input }, ctx) => {
      const user = requireLicensee(ctx);
      const paymentMode = String(input.paymentMode || "").toUpperCase();
      if (!["CASH", "BANK_TRANSFER", "FINANCE", "CHEQUE"].includes(paymentMode)) fail("Select a valid payment mode.");
      const salePrice = num(input.salePrice, "Sale price", { min: 1, max: 1e15 });
      const discount = num(input.discount ?? 0, "Discount", { min: 0, max: salePrice });
      const total = Math.round((salePrice - discount) * 100) / 100;
      if (total <= 0) fail("Total after discount must be greater than zero.");
      const taxable = Math.round((total / 1.13) * 100) / 100;
      const tax = Math.round((total - taxable) * 100) / 100;
      const saleId = await tx(ctx.pool, async (conn) => {
        const [[vehicle]] = await conn.query("SELECT * FROM vehicles WHERE id = ? FOR UPDATE", [input.vehicleId]);
        if (!vehicle) fail("Vehicle not found.", "NOT_FOUND");
        if (vehicle.org_id !== user.org_id) fail("You can only sell stock that belongs to your organisation.", "FORBIDDEN");
        if (!["AVAILABLE", "RESERVED"].includes(vehicle.status)) fail(`Vehicle ${vehicle.stock_code} is ${vehicle.status.toLowerCase().replace("_", " ")} and cannot be sold.`);
        const [[customer]] = await conn.query("SELECT * FROM customers WHERE id = ? AND org_id = ?", [input.customerId, user.org_id]);
        if (!customer) fail("Select a customer that belongs to your organisation.");
        const [[org]] = await conn.query("SELECT org_code FROM organizations WHERE id = ?", [user.org_id]);
        const year = new Date().getUTCFullYear();
        const prefix = `INV-${String(org.org_code).replace("ORG-", "")}-${year}-`;
        const invoiceNo = await nextReference(conn, "sales", "invoice_no", prefix);
        const [res] = await conn.query(
          `INSERT INTO sales (org_id, invoice_no, vehicle_id, customer_id, sale_date, sale_price, discount, taxable_amount, tax_amount, total_amount,
             payment_mode, status, registration_status, salesperson_id, notes, created_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'COMPLETED', 'PENDING', ?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())`,
          [user.org_id, invoiceNo, vehicle.id, customer.id, today(), salePrice, discount, taxable, tax, total, paymentMode, user.id, str(input.notes, 1000, "Notes") || null, user.id]
        );
        await conn.query("UPDATE vehicles SET status = 'SOLD', updated_at = UTC_TIMESTAMP() WHERE id = ?", [vehicle.id]);
        await writeAudit(ctx, conn, { action: "SALE_CREATED", entityType: "SALE", entityId: res.insertId, description: `Issued invoice ${invoiceNo} to ${customer.full_name} for ${vehicle.make} ${vehicle.model} (${vehicle.stock_code}); total NPR ${total.toLocaleString("en-IN")}.`, metadata: { invoiceNo, vehicleId: vehicle.id, customerId: customer.id, total } });
        return res.insertId;
      });
      return fetchSale(ctx.pool, saleId);
    },

    updateRegistration: async (_p, { input }, ctx) => {
      const user = requireLicensee(ctx);
      const target = String(input.registrationStatus || "").toUpperCase();
      if (!["PENDING", "SUBMITTED", "REGISTERED", "TRANSFERRED"].includes(target)) fail("Select a valid registration status.");
      const sale = await fetchSale(ctx.pool, input.saleId);
      if (!sale) fail("Sale not found.", "NOT_FOUND");
      if (sale.orgId !== user.org_id) fail("You can only update registration records for your own sales.", "FORBIDDEN");
      const order = { PENDING: 0, SUBMITTED: 1, REGISTERED: 2, TRANSFERRED: 3 };
      if (order[target] < order[sale.registrationStatus]) fail(`Registration status cannot move back from ${sale.registrationStatus} to ${target}.`);
      const regNo = str(input.registrationNo, 60, "Registration number") || null;
      if (["REGISTERED", "TRANSFERRED"].includes(target) && !regNo) fail("Registration number is required once a vehicle is registered.");
      if (target === "TRANSFERRED" && sale.registrationStatus !== "REGISTERED" && sale.registrationStatus !== "TRANSFERRED") fail("A vehicle must be registered before ownership can be transferred.");
      const regDate = input.registrationDate ? str(input.registrationDate, 10) : (target === "REGISTERED" ? sale.registrationDate || today() : sale.registrationDate);
      if (regDate && !isValidDate(regDate)) fail("Enter a valid registration date.");
      await tx(ctx.pool, async (conn) => {
        await conn.query(
          "UPDATE sales SET registration_status = ?, registration_no = ?, registration_date = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?",
          [target, regNo, regDate, sale.id]
        );
        await writeAudit(ctx, conn, { action: "REGISTRATION_UPDATED", entityType: "SALE", entityId: sale.id, description: `Registration for ${sale.invoiceNo} (${sale.vehicleLabel}) updated to ${target}${regNo ? `, registration no. ${regNo}` : ""}.` });
      });
      return fetchSale(ctx.pool, sale.id);
    },
  },
};
