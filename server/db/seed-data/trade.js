export async function seedTrade(ctx) {
  const { ins, uid, org, seq, iso, ts, Y } = ctx;
  ctx.customer = {};
  ctx.supplier = {};
  ctx.sale = {};

  // ---------------- Customers ----------------
  const customers = [
    ["C1", "AG", "Sita Sharma", "INDIVIDUAL", "sita.sharma@example.com", "+977-9841-220011", "Baluwatar, Kathmandu", "27-01-88-14220"],
    ["C2", "AG", "Nabin Shrestha", "INDIVIDUAL", "nabin.shrestha@example.com", "+977-9851-330022", "Patan Dhoka, Lalitpur", "27-01-86-09817"],
    ["C3", "HM", "Pasang Sherpa", "INDIVIDUAL", "pasang.sherpa@example.com", "+977-9846-440033", "Lakeside, Pokhara", "34-01-84-12201"],
    ["C4", "EA", "Goma Rai", "INDIVIDUAL", "goma.rai@example.com", "+977-9852-550044", "Bhanu Chowk, Dharan", "17-01-87-06540"],
    ["C5", "NPM", "Bibek Karki", "INDIVIDUAL", "bibek.karki@example.com", "+977-9803-660055", "Chabahil, Kathmandu", "27-01-90-18770"],
    ["C6", "AG", "Summit Cabs Pvt. Ltd.", "BUSINESS", "fleet@summitcabs.com.np", "+977-1-4789900", "Thapathali, Kathmandu", "PAN 610998721"],
  ];
  for (const [key, orgKey, full_name, customer_type, email, phone, address, national_id] of customers) {
    ctx.customer[key] = await ins("customers", { org_id: org[orgKey], full_name, customer_type, email, phone, address, national_id, created_at: ts(-45) });
  }

  // ---------------- Sales ----------------
  const addSale = async (key, o) => {
    const total = Number(o.salePrice) - Number(o.discount || 0);
    const taxable = Math.round((total / 1.13) * 100) / 100;
    const tax = Math.round((total - taxable) * 100) / 100;
    const id = await ins("sales", {
      org_id: org[o.orgKey], invoice_no: o.invoice_no, vehicle_id: ctx.vehicle[o.vehicleKey].id,
      customer_id: ctx.customer[o.customerKey], sale_date: iso(o.saleDays), sale_price: o.salePrice,
      discount: o.discount || 0, taxable_amount: taxable, tax_amount: tax, total_amount: total,
      payment_mode: o.mode, status: "COMPLETED", registration_status: o.regStatus,
      registration_no: o.regNo || null, registration_date: o.regDays != null ? iso(o.regDays) : null,
      salesperson_id: uid[o.salesperson], notes: o.notes || null, created_by: uid[o.salesperson],
      created_at: ts(o.saleDays, 14), updated_at: ts(o.updatedDays ?? o.saleDays, 15),
    });
    ctx.sale[key] = { id, invoice_no: o.invoice_no, orgKey: o.orgKey, total, vehicleKey: o.vehicleKey };
    await ctx.conn.query("UPDATE vehicles SET status = 'SOLD', updated_at = ? WHERE id = ?", [ts(o.saleDays, 14), ctx.vehicle[o.vehicleKey].id]);
  };

  await addSale("AG_1006", { orgKey: "AG", vehicleKey: "AG_1006", customerKey: "C1", invoice_no: `INV-AG-${Y}-0101`, saleDays: -38, salePrice: 3699000, discount: 50000, mode: "BANK_TRANSFER", regStatus: "REGISTERED", regNo: "BA 2 Cha 4821", regDays: -29, salesperson: "ops@alfagreen.com.np", updatedDays: -29, notes: "Registration completed by the dealer on behalf of the buyer." });
  await addSale("AG_1007", { orgKey: "AG", vehicleKey: "AG_1007", customerKey: "C2", invoice_no: `INV-AG-${Y}-0102`, saleDays: -8, salePrice: 4349000, discount: 20000, mode: "FINANCE", regStatus: "SUBMITTED", salesperson: "ops@alfagreen.com.np", updatedDays: -4, notes: "Registration file submitted to the Transport Management Office." });
  await addSale("HM_2004", { orgKey: "HM", vehicleKey: "HM_2004", customerKey: "C3", invoice_no: `INV-HM-${Y}-0044`, saleDays: -20, salePrice: 4499000, discount: 25000, mode: "BANK_TRANSFER", regStatus: "PENDING", salesperson: "admin@himalayanmotors.com.np", notes: "Customer to submit citizenship copy for registration." });
  await addSale("EA_3003", { orgKey: "EA", vehicleKey: "EA_3003", customerKey: "C4", invoice_no: `INV-EA-${Y}-0021`, saleDays: -55, salePrice: 4799000, discount: 0, mode: "BANK_TRANSFER", regStatus: "REGISTERED", regNo: "KO 2 Pa 1140", regDays: -45, salesperson: "admin@everestimports.com.np", updatedDays: -45 });
  await addSale("NPM_8002", { orgKey: "NPM", vehicleKey: "NPM_8002", customerKey: "C5", invoice_no: `INV-NPM-${Y}-0017`, saleDays: -15, salePrice: 5950000, discount: 50000, mode: "CASH", regStatus: "PENDING", salesperson: "admin@prestigemotors.com.np" });

  // ---------------- Inquiries / leads ----------------
  const inquiries = [
    ["AG", "Anish Karki", "+977-9841-770101", "anish.karki@example.com", "WEBSITE", "BYD Seal", 5600000, "NEW", 2, "Requested a test drive and finance options.", "ops@alfagreen.com.np", -1],
    ["AG", "Summit Cabs Pvt. Ltd.", "+977-1-4789900", "fleet@summitcabs.com.np", "REFERRAL", "Fleet: 5 × BYD Dolphin", 17000000, "NEGOTIATION", 1, "Fleet proposal sent. Awaiting board approval and charging plan.", "admin@alfagreen.com.np", -6],
    ["AG", "Rita Gurung", "+977-9808-770102", "rita.gurung@example.com", "WALK_IN", "Hyundai Kona Electric", 5500000, "QUALIFIED", 4, "Home charger survey scheduled.", "ops@alfagreen.com.np", -3],
    ["AG", "Bimal Rai", "+977-9851-770103", "bimal.rai@example.com", "PHONE", "MG ZS EV", 4300000, "WON", -5, "Converted to showroom sale. Vehicle selection in progress.", "ops@alfagreen.com.np", -12],
    ["HM", "Dawa Sherpa", "+977-9846-770201", "dawa.sherpa@example.com", "WALK_IN", "Hyundai Ioniq 5", 6500000, "CONTACTED", 3, "Called for a showroom visit this weekend.", "admin@himalayanmotors.com.np", -2],
    ["HM", "Maya Pun", "+977-9846-770202", "maya.pun@example.com", "SOCIAL_MEDIA", "Kia EV9", 13000000, "NEW", 5, "Instagram enquiry about delivery timeline.", "admin@himalayanmotors.com.np", -1],
    ["HM", "Hotel Fishtail Pvt. Ltd.", "+977-61-770203", "ops@hotelfishtail.com.np", "REFERRAL", "Fleet: 2 × Hyundai Ioniq 5", 13000000, "QUALIFIED", 2, "Requires two vehicles for airport transfers.", "admin@himalayanmotors.com.np", -4],
  ];
  for (const [orgKey, customer_name, phone, email, source, interested_model, budget, status, followDays, notes, assigned_to, createdDays] of inquiries) {
    await ins("inquiries", { org_id: org[orgKey], customer_name, phone, email, source, interested_model, budget, status, follow_up_date: iso(followDays), notes, assigned_to: uid[assigned_to], created_at: ts(createdDays, 10), updated_at: ts(createdDays, 10) });
  }

  // ---------------- Suppliers ----------------
  const suppliers = [
    ["BYD", "EA", "BYD Auto Co., Ltd.", "China", "Liu Wei", "export@byd-auto.example", "+86-755-8988-0001", "Pingshan District, Shenzhen", 1],
    ["CHANGAN", "EA", "Changan International Corporation", "China", "Chen Hao", "trade@changan.example", "+86-23-6789-2200", "Jiangbei District, Chongqing", 1],
    ["GOTION", "EA", "Gotion High-Tech Co., Ltd.", "China", "Wang Lin", "sales@gotion.example", "+86-551-6210-3300", "Hefei, Anhui", 1],
    ["AUTOLINK", "AG", "AutoLink Nepal Pvt. Ltd.", "Nepal", "Suresh Pradhan", "sales@autolink.com.np", "+977-1-4112200", "Sinamangal, Kathmandu", 0],
    ["HYUNDAI", "HM", "Hyundai Motor Company", "South Korea", "Min-jun Park", "export@hyundai.example", "+82-2-3464-0001", "Seoul", 1],
    ["KIA", "HM", "Kia Corporation", "South Korea", "Ji-hoon Lee", "global@kia.example", "+82-2-3464-0002", "Seoul", 1],
  ];
  for (const [key, orgKey, name, country, contact_name, email, phone, address, manufacturer] of suppliers) {
    ctx.supplier[key] = await ins("suppliers", { org_id: org[orgKey], name, country, contact_name, email, phone, address, manufacturer, created_at: ts(-100) });
  }

  // ---------------- Purchase orders ----------------
  const poRows = [
    ["PO_EA_1", "EA", "BYD", -25, 6, "USD", 310800, "ORDERED", "Proforma for 12 units of Atto 3 Dynamic; shipment split into three lots.", "imports@everestimports.com.np"],
    ["PO_AG_1", "AG", "AUTOLINK", -30, -10, "NPR", 1850000, "RECEIVED", "AC wallboxes, portable chargers and installation accessories.", "admin@alfagreen.com.np"],
    ["PO_HM_1", "HM", "KIA", -18, 12, "USD", 168000, "ORDERED", "Two Kia EV9 GT-Line units for the Pokhara showroom.", "admin@himalayanmotors.com.np"],
  ];
  for (const [key, orgKey, supKey, orderDays, expectedDays, currency, total_amount, status, notes, creator] of poRows) {
    await ins("purchase_orders", { org_id: org[orgKey], po_no: seq.po(), supplier_id: ctx.supplier[supKey], order_date: iso(orderDays), expected_date: iso(expectedDays), currency, total_amount, status, notes, created_by: uid[creator], created_at: ts(orderDays, 11), updated_at: ts(orderDays, 11) });
  }

  // ---------------- Service jobs ----------------
  const jobs = [
    ["AG", "C1", "AG_1006", "BA 2 Cha 4821 — Citroen eC3", "PERIODIC_SERVICE", "First free service at 5,000 km. Check tyre rotation and software version.", "COMPLETED", "Suman Lama", 2500, 1800, -20, -19, "ops@alfagreen.com.np"],
    ["AG", null, "AG_1001", "AG-1001 — BYD Atto 3", "BATTERY_CHECK", "Pre-delivery battery health check, high-voltage safety inspection and software update.", "IN_PROGRESS", "Suman Lama", 1500, 0, -1, null, "admin@alfagreen.com.np"],
    ["AG", "C1", null, "BA 2 Cha 4821 — Citroen eC3", "WARRANTY", "Infotainment display flickers at start-up. Diagnose under warranty.", "IN_PROGRESS", "Anil Maharjan", 0, 0, -3, null, "ops@alfagreen.com.np"],
    ["HM", "C3", "HM_2004", "GA 2 Cha 7744 — Hyundai Creta Electric", "PERIODIC_SERVICE", "10,000 km periodic service and brake inspection.", "COMPLETED", "Pemba Sherpa", 4500, 6200, -12, -10, "admin@himalayanmotors.com.np"],
    ["HM", null, null, "Customer Kia EV9 — GA 3 Pa 1180", "REPAIR", "Rear parking sensor reports false obstacle at low speed.", "OPEN", "Pemba Sherpa", 0, 0, -2, null, "admin@himalayanmotors.com.np"],
  ];
  for (const [orgKey, custKey, vehKey, label, service_type, complaint, status, technician, labor_cost, parts_cost, openedDays, closedDays, creator] of jobs) {
    await ins("service_jobs", {
      org_id: org[orgKey], job_no: seq.job(), customer_id: custKey ? ctx.customer[custKey] : null,
      vehicle_id: vehKey ? ctx.vehicle[vehKey].id : null, vehicle_label: label, service_type, complaint, status,
      technician, labor_cost, parts_cost, opened_at: ts(openedDays, 9),
      closed_at: closedDays != null ? ts(closedDays, 16) : null,
      notes: status === "COMPLETED" ? "Work completed and road tested. Customer informed." : null,
      created_by: uid[creator], created_at: ts(openedDays, 9), updated_at: ts(closedDays ?? openedDays, 16),
    });
  }

  // ---------------- Spare parts ----------------
  const parts = [
    ["AG", "AG-ACF-001", "Cabin air filter — EV platform", "Filters", "Valeo", 12, 5, 950, 1800, "Bin A-03"],
    ["AG", "AG-CHG-007", "Portable 7kW AC charger", "Charging", "Alfa Green", 4, 2, 38000, 52000, "Bin C-01"],
    ["AG", "AG-BRF-004", "Brake fluid DOT 4 (1L)", "Fluids", "Bosch", 8, 10, 650, 1200, "Bin B-06"],
    ["AG", "AG-TYR-215", "Tyre 215/60 R17 EV", "Tyres", "MRF", 6, 4, 11500, 16500, "Rack T-02"],
    ["AG", "AG-BAT-12V", "12V auxiliary battery 45Ah", "Electrical", "Amaron", 3, 4, 9800, 14500, "Bin B-01"],
    ["HM", "HM-ACF-101", "Ioniq 5 cabin air filter", "Filters", "Mann", 9, 5, 1650, 2900, "Bin H-02"],
    ["HM", "HM-COOL-05", "EV coolant (5L)", "Fluids", "Shell", 4, 5, 4200, 6800, "Bin H-05"],
    ["HM", "HM-WPR-002", "Wiper blade set", "Accessories", "Bosch", 14, 6, 1900, 3200, "Bin H-01"],
    ["EA", "EA-BMS-220", "BMS control module — Atto 3", "Electrical", "BYD", 6, 2, 42000, 58500, "Bin W-11"],
    ["EA", "EA-CBL-CCS2", "CCS2 charging cable (5m)", "Charging", "BYD", 5, 3, 18500, 26500, "Bin W-04"],
  ];
  for (const [orgKey, part_no, name, category, brand, stock_qty, reorder_level, unit_cost, unit_price, location] of parts) {
    await ins("spare_parts", { org_id: org[orgKey], part_no, name, category, brand, stock_qty, reorder_level, unit_cost, unit_price, location, created_at: ts(-90) });
  }

  // ---------------- Operating expenses ----------------
  const expenses = [
    ["AG", "Rent", "Flagship showroom monthly rent — Naxal", 180000, -5, "BANK_TRANSFER", "admin@alfagreen.com.np"],
    ["AG", "Salaries", "Staff payroll — current month", 620000, -6, "BANK_TRANSFER", "admin@alfagreen.com.np"],
    ["AG", "Utilities", "Electricity, water and internet", 48200, -7, "BANK_TRANSFER", "admin@alfagreen.com.np"],
    ["AG", "Marketing", "Digital campaign — BYD Seal pre-launch", 150000, -10, "CARD", "admin@alfagreen.com.np"],
    ["AG", "Software", "DMS subscription and hosting", 14999, -4, "CARD", "admin@alfagreen.com.np"],
    ["HM", "Rent", "Import warehouse rent", 95000, -5, "BANK_TRANSFER", "admin@himalayanmotors.com.np"],
    ["HM", "Salaries", "Showroom and workshop payroll", 410000, -6, "BANK_TRANSFER", "admin@himalayanmotors.com.np"],
    ["HM", "Utilities", "Showroom utilities", 27400, -7, "CASH", "admin@himalayanmotors.com.np"],
    ["EA", "Rent", "Import warehouse and office rent", 220000, -5, "BANK_TRANSFER", "admin@everestimports.com.np"],
    ["EA", "Logistics", "Customs clearing and inland transport — CUS-BIR-2026-11842", 185000, -8, "BANK_TRANSFER", "admin@everestimports.com.np"],
    ["EA", "Salaries", "Warehouse and trade compliance payroll", 310000, -6, "BANK_TRANSFER", "admin@everestimports.com.np"],
  ];
  for (const [orgKey, category, description, amount, expenseDays, payment_method, creator] of expenses) {
    await ins("expenses", { org_id: org[orgKey], category, description, amount, expense_date: iso(expenseDays), payment_method, created_by: uid[creator], created_at: ts(expenseDays, 12) });
  }
}
