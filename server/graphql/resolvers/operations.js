import { fail, requireLicensee, str, num, isValidDate, writeAudit, today, nextReference } from "../../lib/helpers.js";
import { camelize, camelizeAll } from "../mappers.js";

const INQUIRY_SELECT = `SELECT i.*, u.full_name AS assignee_name FROM inquiries i LEFT JOIN users u ON u.id = i.assigned_to`;
const PO_SELECT = `SELECT po.*, s.name AS supplier_name FROM purchase_orders po LEFT JOIN suppliers s ON s.id = po.supplier_id`;
const JOB_SELECT = `SELECT j.*, c.full_name AS customer_name FROM service_jobs j LEFT JOIN customers c ON c.id = j.customer_id`;
const EXPENSE_SELECT = `SELECT e.*, u.full_name AS created_by_name FROM expenses e LEFT JOIN users u ON u.id = e.created_by`;

async function one(db, sql, id, col = "id") {
  const [[row]] = await db.query(`${sql} WHERE ${col} = ? LIMIT 1`, [id]);
  return row ? camelize(row) : null;
}

export const operationsResolvers = {
  Query: {
    inquiries: async (_p, _a, ctx) => {
      const user = requireLicensee(ctx);
      const [rows] = await ctx.pool.query(`${INQUIRY_SELECT} WHERE i.org_id = ? ORDER BY FIELD(i.status,'NEW','CONTACTED','QUALIFIED','NEGOTIATION','WON','LOST'), i.created_at DESC`, [user.org_id]);
      return camelizeAll(rows);
    },
    suppliers: async (_p, _a, ctx) => {
      const user = requireLicensee(ctx);
      const [rows] = await ctx.pool.query("SELECT * FROM suppliers WHERE org_id = ? ORDER BY name", [user.org_id]);
      return camelizeAll(rows);
    },
    purchaseOrders: async (_p, _a, ctx) => {
      const user = requireLicensee(ctx);
      const [rows] = await ctx.pool.query(`${PO_SELECT} WHERE po.org_id = ? ORDER BY po.order_date DESC, po.id DESC`, [user.org_id]);
      return camelizeAll(rows);
    },
    serviceJobs: async (_p, _a, ctx) => {
      const user = requireLicensee(ctx);
      const [rows] = await ctx.pool.query(`${JOB_SELECT} WHERE j.org_id = ? ORDER BY FIELD(j.status,'OPEN','IN_PROGRESS','COMPLETED','CANCELLED'), j.opened_at DESC`, [user.org_id]);
      return camelizeAll(rows);
    },
    spareParts: async (_p, _a, ctx) => {
      const user = requireLicensee(ctx);
      const [rows] = await ctx.pool.query("SELECT * FROM spare_parts WHERE org_id = ? ORDER BY name", [user.org_id]);
      return camelizeAll(rows);
    },
    expenses: async (_p, _a, ctx) => {
      const user = requireLicensee(ctx);
      const [rows] = await ctx.pool.query(`${EXPENSE_SELECT} WHERE e.org_id = ? ORDER BY e.expense_date DESC, e.id DESC`, [user.org_id]);
      return camelizeAll(rows);
    },
  },

  Mutation: {
    saveInquiry: async (_p, { input }, ctx) => {
      const user = requireLicensee(ctx);
      const name = str(input.customerName, 160, "Customer name");
      if (name.length < 2) fail("Enter the customer's name.");
      const source = String(input.source || "WALK_IN").toUpperCase();
      if (!["WALK_IN", "PHONE", "WEBSITE", "REFERRAL", "SOCIAL_MEDIA", "CAMPAIGN"].includes(source)) fail("Select a valid lead source.");
      const status = String(input.status || "NEW").toUpperCase();
      if (!["NEW", "CONTACTED", "QUALIFIED", "NEGOTIATION", "WON", "LOST"].includes(status)) fail("Select a valid lead status.");
      const budget = input.budget !== undefined && input.budget !== null && input.budget !== "" ? num(input.budget, "Budget", { min: 0, max: 1e15 }) : null;
      const follow = input.followUpDate ? str(input.followUpDate, 10) : null;
      if (follow && !isValidDate(follow)) fail("Enter a valid follow-up date.");
      let assigned = null;
      if (input.assignedTo) {
        const [[u]] = await ctx.pool.query("SELECT id FROM users WHERE id = ? AND org_id = ?", [input.assignedTo, user.org_id]);
        if (!u) fail("The assigned staff member does not belong to your organisation.");
        assigned = u.id;
      }
      const vals = [name, str(input.phone, 40) || null, str(input.email, 180) || null, source, str(input.interestedModel, 160) || null, budget, status, follow, str(input.notes, 2000) || null, assigned];
      let id = input.id;
      if (id) {
        const [[existing]] = await ctx.pool.query("SELECT id FROM inquiries WHERE id = ? AND org_id = ?", [id, user.org_id]);
        if (!existing) fail("Lead not found.", "NOT_FOUND");
        await ctx.pool.query(
          "UPDATE inquiries SET customer_name = ?, phone = ?, email = ?, source = ?, interested_model = ?, budget = ?, status = ?, follow_up_date = ?, notes = ?, assigned_to = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?",
          [...vals, id]
        );
      } else {
        const [res] = await ctx.pool.query(
          "INSERT INTO inquiries (org_id, customer_name, phone, email, source, interested_model, budget, status, follow_up_date, notes, assigned_to, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())",
          [user.org_id, ...vals]
        );
        id = res.insertId;
      }
      return one(ctx.pool, INQUIRY_SELECT, id, "i.id");
    },

    saveSupplier: async (_p, { input }, ctx) => {
      const user = requireLicensee(ctx);
      const name = str(input.name, 220, "Supplier name");
      if (name.length < 2) fail("Enter the supplier name.");
      const vals = [name, str(input.country, 100) || null, str(input.contactName, 160) || null, str(input.email, 180) || null, str(input.phone, 40) || null, str(input.address, 255) || null, input.manufacturer ? 1 : 0];
      let id = input.id;
      if (id) {
        const [[existing]] = await ctx.pool.query("SELECT id FROM suppliers WHERE id = ? AND org_id = ?", [id, user.org_id]);
        if (!existing) fail("Supplier not found.", "NOT_FOUND");
        await ctx.pool.query("UPDATE suppliers SET name = ?, country = ?, contact_name = ?, email = ?, phone = ?, address = ?, manufacturer = ? WHERE id = ?", [...vals, id]);
      } else {
        const [res] = await ctx.pool.query(
          "INSERT INTO suppliers (org_id, name, country, contact_name, email, phone, address, manufacturer, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())",
          [user.org_id, ...vals]
        );
        id = res.insertId;
        await writeAudit(ctx, ctx.pool, { action: "SUPPLIER_CREATED", entityType: "SUPPLIER", entityId: id, description: `Added supplier ${name}.` });
      }
      const [[row]] = await ctx.pool.query("SELECT * FROM suppliers WHERE id = ?", [id]);
      return camelize(row);
    },

    savePurchaseOrder: async (_p, { input }, ctx) => {
      const user = requireLicensee(ctx);
      const status = String(input.status || "DRAFT").toUpperCase();
      if (!["DRAFT", "ORDERED", "RECEIVED", "CANCELLED"].includes(status)) fail("Select a valid purchase order status.");
      const total = num(input.totalAmount, "Order value", { min: 0, max: 1e15 });
      const orderDate = input.orderDate || today();
      if (!isValidDate(orderDate)) fail("Enter a valid order date.");
      const expected = input.expectedDate ? str(input.expectedDate, 10) : null;
      if (expected && !isValidDate(expected)) fail("Enter a valid expected date.");
      const currency = (str(input.currency, 8) || "NPR").toUpperCase();
      if (!/^[A-Z]{3}$/.test(currency)) fail("Currency must be a 3-letter code.");
      let supplierId = null;
      if (input.supplierId) {
        const [[s]] = await ctx.pool.query("SELECT id FROM suppliers WHERE id = ? AND org_id = ?", [input.supplierId, user.org_id]);
        if (!s) fail("Select a supplier that belongs to your organisation.");
        supplierId = s.id;
      }
      const vals = [supplierId, orderDate, expected, currency, total, status, str(input.notes, 500) || null];
      let id = input.id;
      if (id) {
        const [[existing]] = await ctx.pool.query("SELECT po_no FROM purchase_orders WHERE id = ? AND org_id = ?", [id, user.org_id]);
        if (!existing) fail("Purchase order not found.", "NOT_FOUND");
        await ctx.pool.query("UPDATE purchase_orders SET supplier_id = ?, order_date = ?, expected_date = ?, currency = ?, total_amount = ?, status = ?, notes = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?", [...vals, id]);
        await writeAudit(ctx, ctx.pool, { action: "PURCHASE_ORDER_UPDATED", entityType: "PURCHASE_ORDER", entityId: id, description: `Updated ${existing.po_no}; status ${status}.` });
      } else {
        const poNo = await nextReference(ctx.pool, "purchase_orders", "po_no", `PO-${new Date().getUTCFullYear()}-`);
        const [res] = await ctx.pool.query(
          "INSERT INTO purchase_orders (org_id, po_no, supplier_id, order_date, expected_date, currency, total_amount, status, notes, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())",
          [user.org_id, poNo, ...vals, user.id]
        );
        id = res.insertId;
        await writeAudit(ctx, ctx.pool, { action: "PURCHASE_ORDER_CREATED", entityType: "PURCHASE_ORDER", entityId: id, description: `Created purchase order ${poNo} for ${currency} ${total.toLocaleString("en-IN")}.` });
      }
      return one(ctx.pool, PO_SELECT, id, "po.id");
    },

    saveServiceJob: async (_p, { input }, ctx) => {
      const user = requireLicensee(ctx);
      const label = str(input.vehicleLabel, 160, "Vehicle");
      if (label.length < 2) fail("Enter the vehicle or registration label.");
      const serviceType = String(input.serviceType || "PERIODIC_SERVICE").toUpperCase();
      if (!["PERIODIC_SERVICE", "REPAIR", "WARRANTY", "BATTERY_CHECK", "INSPECTION", "OTHER"].includes(serviceType)) fail("Select a valid service type.");
      const status = String(input.status || "OPEN").toUpperCase();
      if (!["OPEN", "IN_PROGRESS", "COMPLETED", "CANCELLED"].includes(status)) fail("Select a valid job status.");
      const labor = num(input.laborCost ?? 0, "Labour cost", { min: 0, max: 1e12 });
      const parts = num(input.partsCost ?? 0, "Parts cost", { min: 0, max: 1e12 });
      let customerId = null;
      if (input.customerId) {
        const [[c]] = await ctx.pool.query("SELECT id FROM customers WHERE id = ? AND org_id = ?", [input.customerId, user.org_id]);
        if (!c) fail("Select a customer that belongs to your organisation.");
        customerId = c.id;
      }
      let vehicleId = null;
      if (input.vehicleId) {
        const [[v]] = await ctx.pool.query("SELECT id FROM vehicles WHERE id = ? AND org_id = ?", [input.vehicleId, user.org_id]);
        if (!v) fail("Select a vehicle that belongs to your organisation.");
        vehicleId = v.id;
      }
      const vals = [customerId, vehicleId, label, serviceType, str(input.complaint, 500) || null, status, str(input.technician, 160) || null, labor, parts, str(input.notes, 3000) || null];
      let id = input.id;
      if (id) {
        const [[existing]] = await ctx.pool.query("SELECT job_no FROM service_jobs WHERE id = ? AND org_id = ?", [id, user.org_id]);
        if (!existing) fail("Service job not found.", "NOT_FOUND");
        await ctx.pool.query(
          `UPDATE service_jobs SET customer_id = ?, vehicle_id = ?, vehicle_label = ?, service_type = ?, complaint = ?, status = ?, technician = ?,
             labor_cost = ?, parts_cost = ?, notes = ?, closed_at = CASE WHEN ? = 'COMPLETED' THEN COALESCE(closed_at, UTC_TIMESTAMP()) ELSE NULL END, updated_at = UTC_TIMESTAMP()
           WHERE id = ?`,
          [...vals, status, id]
        );
        await writeAudit(ctx, ctx.pool, { action: "SERVICE_JOB_UPDATED", entityType: "SERVICE_JOB", entityId: id, description: `Updated service job ${existing.job_no}; status ${status}.` });
      } else {
        const jobNo = await nextReference(ctx.pool, "service_jobs", "job_no", `JOB-${new Date().getUTCFullYear()}-`);
        const [res] = await ctx.pool.query(
          `INSERT INTO service_jobs (org_id, job_no, customer_id, vehicle_id, vehicle_label, service_type, complaint, status, technician, labor_cost, parts_cost, notes, opened_at, closed_at, created_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(), CASE WHEN ? = 'COMPLETED' THEN UTC_TIMESTAMP() ELSE NULL END, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())`,
          [user.org_id, jobNo, ...vals, status, user.id]
        );
        id = res.insertId;
        await writeAudit(ctx, ctx.pool, { action: "SERVICE_JOB_CREATED", entityType: "SERVICE_JOB", entityId: id, description: `Opened service job ${jobNo} for ${label}.` });
      }
      return one(ctx.pool, JOB_SELECT, id, "j.id");
    },

    saveSparePart: async (_p, { input }, ctx) => {
      const user = requireLicensee(ctx);
      const partNo = str(input.partNo, 80, "Part number");
      const name = str(input.name, 180, "Part name");
      if (!partNo || !name) fail("Part number and name are required.");
      const qty = Math.trunc(num(input.stockQty, "Stock quantity", { min: 0, max: 1000000 }));
      const reorder = Math.trunc(num(input.reorderLevel ?? 5, "Reorder level", { min: 0, max: 1000000 }));
      const cost = num(input.unitCost ?? 0, "Unit cost", { min: 0, max: 1e12 });
      const price = num(input.unitPrice ?? 0, "Unit price", { min: 0, max: 1e12 });
      const [[dupe]] = await ctx.pool.query("SELECT id FROM spare_parts WHERE org_id = ? AND part_no = ? AND id <> ?", [user.org_id, partNo, input.id || 0]);
      if (dupe) fail("A part with this part number already exists.");
      const vals = [partNo, name, str(input.category, 100) || null, str(input.brand, 100) || null, qty, reorder, cost, price, str(input.location, 120) || null];
      let id = input.id;
      if (id) {
        const [[existing]] = await ctx.pool.query("SELECT id FROM spare_parts WHERE id = ? AND org_id = ?", [id, user.org_id]);
        if (!existing) fail("Spare part not found.", "NOT_FOUND");
        await ctx.pool.query(
          "UPDATE spare_parts SET part_no = ?, name = ?, category = ?, brand = ?, stock_qty = ?, reorder_level = ?, unit_cost = ?, unit_price = ?, location = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?",
          [...vals, id]
        );
      } else {
        const [res] = await ctx.pool.query(
          "INSERT INTO spare_parts (org_id, part_no, name, category, brand, stock_qty, reorder_level, unit_cost, unit_price, location, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())",
          [user.org_id, ...vals]
        );
        id = res.insertId;
      }
      const [[row]] = await ctx.pool.query("SELECT * FROM spare_parts WHERE id = ?", [id]);
      return camelize(row);
    },

    deleteSparePart: async (_p, { id }, ctx) => {
      const user = requireLicensee(ctx);
      const [[row]] = await ctx.pool.query("SELECT * FROM spare_parts WHERE id = ? AND org_id = ?", [id, user.org_id]);
      if (!row) fail("Spare part not found.", "NOT_FOUND");
      await ctx.pool.query("DELETE FROM spare_parts WHERE id = ?", [id]);
      await writeAudit(ctx, ctx.pool, { action: "SPARE_PART_DELETED", entityType: "SPARE_PART", entityId: id, description: `Deleted spare part ${row.part_no} — ${row.name}.` });
      return true;
    },

    saveExpense: async (_p, { input }, ctx) => {
      const user = requireLicensee(ctx);
      const category = str(input.category, 100, "Category");
      const description = str(input.description, 400, "Description");
      if (!category || !description) fail("Category and description are required.");
      const amount = num(input.amount, "Amount", { min: 0.01, max: 1e15 });
      if (!isValidDate(input.expenseDate)) fail("Enter a valid expense date.");
      const method = String(input.paymentMethod || "CASH").toUpperCase();
      if (!["CASH", "BANK_TRANSFER", "CARD", "CHEQUE"].includes(method)) fail("Select a valid payment method.");
      let id = input.id;
      if (id) {
        const [[existing]] = await ctx.pool.query("SELECT id FROM expenses WHERE id = ? AND org_id = ?", [id, user.org_id]);
        if (!existing) fail("Expense not found.", "NOT_FOUND");
        await ctx.pool.query("UPDATE expenses SET category = ?, description = ?, amount = ?, expense_date = ?, payment_method = ? WHERE id = ?", [category, description, amount, input.expenseDate, method, id]);
      } else {
        const [res] = await ctx.pool.query(
          "INSERT INTO expenses (org_id, category, description, amount, expense_date, payment_method, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())",
          [user.org_id, category, description, amount, input.expenseDate, method, user.id]
        );
        id = res.insertId;
      }
      return one(ctx.pool, EXPENSE_SELECT, id, "e.id");
    },

    deleteExpense: async (_p, { id }, ctx) => {
      const user = requireLicensee(ctx);
      const [[row]] = await ctx.pool.query("SELECT * FROM expenses WHERE id = ? AND org_id = ?", [id, user.org_id]);
      if (!row) fail("Expense not found.", "NOT_FOUND");
      await ctx.pool.query("DELETE FROM expenses WHERE id = ?", [id]);
      await writeAudit(ctx, ctx.pool, { action: "EXPENSE_DELETED", entityType: "EXPENSE", entityId: id, description: `Deleted expense: ${row.description} (NPR ${Number(row.amount).toLocaleString("en-IN")}).` });
      return true;
    },
  },
};
