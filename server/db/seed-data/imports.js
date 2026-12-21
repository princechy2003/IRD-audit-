export async function seedImports(ctx) {
  const { ins, uid, org, lic, seq, iso, ts } = ctx;
  ctx.permit = {};
  ctx.shipment = {};
  ctx.vehicle = {};

  const addPermit = async (key, o) => {
    const ref = seq.permit();
    const approved = ["APPROVED", "USED", "EXPIRED"].includes(o.status);
    const cif = o.cif_value ?? (Number(o.invoice_value || 0) + Number(o.freight_cost || 0) + Number(o.insurance_cost || 0));
    const id = await ins("import_permits", {
      reference_no: ref,
      permit_no: approved ? seq.permitNo() : null,
      org_id: org[o.orgKey],
      license_id: lic[o.licenseKey].id,
      permit_type: o.permitType,
      status: o.status,
      supplier_name: o.supplier_name,
      supplier_country: o.supplier_country,
      manufacturer: o.manufacturer || null,
      invoice_no: o.invoice_no,
      invoice_date: iso(o.invoiceDays),
      currency: o.currency || "USD",
      invoice_value: o.invoice_value,
      freight_cost: o.freight_cost,
      insurance_cost: o.insurance_cost,
      cif_value: cif,
      hs_code: o.hs_code,
      goods_description: o.goods_description,
      make: o.make || null,
      model: o.model || null,
      variant: o.variant || null,
      model_year: o.model_year || null,
      color: o.color || null,
      quantity: o.quantity,
      vin: o.vin || null,
      origin_country: o.origin_country,
      port_of_entry: o.port_of_entry,
      expected_arrival: o.expectedDays != null ? iso(o.expectedDays) : null,
      valid_from: approved ? iso(o.validFromDays ?? o.decidedDays) : null,
      valid_until: approved ? iso(o.validUntilDays) : null,
      reviewed_by: o.decidedDays != null ? uid["licensing@ttra.gov.np"] : null,
      review_notes: o.reviewNotes || null,
      decision_reason: o.decisionReason || null,
      submitted_at: o.submittedDays != null ? ts(o.submittedDays, 10) : null,
      decided_at: o.decidedDays != null ? ts(o.decidedDays, 14) : null,
      created_by: uid[o.creator],
      created_at: ts(o.submittedDays ?? -1, 9),
      updated_at: ts(o.decidedDays ?? o.submittedDays ?? -1, 15),
    });
    ctx.permit[key] = { id, ref, orgKey: o.orgKey, status: o.status };

    if (o.feeStatus) {
      const verified = o.feeStatus === "VERIFIED";
      const feeCode = o.permitType === "VEHICLE_IMPORT" ? "PERMIT-VEH" : "PERMIT-PARTS";
      await ins("payments", {
        org_id: org[o.orgKey],
        reference_no: seq.pay(),
        payable_type: "PERMIT_FEE",
        permit_id: id,
        amount: ctx.fee[feeCode],
        method: verified ? (o.feeMethod || "ONLINE_GATEWAY") : null,
        status: o.feeStatus,
        transaction_ref: verified ? `NCHL-${String(810000 + id * 173).padStart(8, "0")}` : null,
        paid_at: verified ? ts(o.feeDays, 12) : null,
        verified_by: verified ? uid["finance@ttra.gov.np"] : null,
        verified_at: verified ? ts(o.feeDays, 14) : null,
        receipt_no: verified ? seq.receipt() : null,
        notes: `Import permit fee for ${ref}`,
        created_by: uid[o.creator],
        created_at: ts(o.feeDays, 10),
        updated_at: ts(o.feeDays, 14),
      });
    }
    return id;
  };

  const addShipment = async (key, o) => {
    const no = seq.shipment();
    const id = await ins("shipments", {
      shipment_no: no,
      permit_id: ctx.permit[o.permitKey].id,
      org_id: org[o.orgKey],
      declaration_no: o.declaration_no,
      bl_awb_no: o.bl_awb_no,
      vessel_flight: o.vessel_flight,
      arrival_date: o.arrivalDays != null ? iso(o.arrivalDays) : null,
      port: o.port,
      customs_status: o.customs_status,
      assessed_value: o.assessed_value ?? null,
      duty_amount: o.duty_amount ?? null,
      clearance_date: o.clearanceDays != null ? iso(o.clearanceDays) : null,
      notes: o.notes || null,
      created_at: ts(o.createdDays ?? -10, 11),
      updated_at: ts(o.updatedDays ?? -2, 16),
    });
    ctx.shipment[key] = { id, no, permitKey: o.permitKey };
    return id;
  };

  // ---------------- Import permits ----------------
  await addPermit("EA_VEH_1", {
    orgKey: "EA", licenseKey: "EA_MIR", permitType: "VEHICLE_IMPORT", status: "USED",
    supplier_name: "BYD Auto Co., Ltd.", supplier_country: "China", manufacturer: "BYD",
    invoice_no: "BYD-EXP-2026-0914", invoiceDays: -32, currency: "USD",
    invoice_value: 51800, freight_cost: 3200, insurance_cost: 480,
    hs_code: "87038010", goods_description: "BYD Atto 3 Dynamic electric passenger vehicle, 2026 model, complete CBU units.",
    make: "BYD", model: "Atto 3", variant: "Dynamic", model_year: 2026, color: "Surf Blue",
    quantity: 2, origin_country: "China", port_of_entry: "Birgunj Dry Port", expectedDays: -12,
    submittedDays: -21, decidedDays: -16, validFromDays: -16, validUntilDays: 164,
    feeStatus: "VERIFIED", feeDays: -19, creator: "imports@everestimports.com.np",
    reviewNotes: "Type approval TA-2026-EV-0142 attached. Invoice and freight values verified against the proforma.",
    decisionReason: "Permit granted for two CBU units. Consignment must be cleared within the validity period.",
  });
  await addPermit("EA_PARTS_1", {
    orgKey: "EA", licenseKey: "EA_PIP", permitType: "PARTS_IMPORT", status: "APPROVED",
    supplier_name: "Gotion High-Tech Co., Ltd.", supplier_country: "China", manufacturer: "Gotion",
    invoice_no: "GOT-EX-26-5520", invoiceDays: -18, currency: "USD",
    invoice_value: 38400, freight_cost: 2900, insurance_cost: 410,
    hs_code: "85076000", goods_description: "Lithium-ion battery packs, BMS control modules and service connectors for electric passenger vehicles.",
    quantity: 24, origin_country: "China", port_of_entry: "Birgunj Dry Port", expectedDays: -3,
    submittedDays: -15, decidedDays: -12, validFromDays: -12, validUntilDays: 78,
    feeStatus: "VERIFIED", feeDays: -13, creator: "imports@everestimports.com.np",
    reviewNotes: "Supplier authorisation and UN38.3 transport certificates verified.",
    decisionReason: "Parts permit approved for 24 units. Dangerous goods handling declaration is mandatory at entry.",
  });
  await addPermit("HM_VEH_1", {
    orgKey: "HM", licenseKey: "HM_MIR", permitType: "VEHICLE_IMPORT", status: "APPROVED",
    supplier_name: "Hyundai Motor Company", supplier_country: "South Korea", manufacturer: "Hyundai",
    invoice_no: "HMC-EXP-26-77410", invoiceDays: -14, currency: "USD",
    invoice_value: 154000, freight_cost: 8600, insurance_cost: 1200,
    hs_code: "87038020", goods_description: "Hyundai Ioniq 5 Signature Long Range electric passenger vehicle, 2026 model, complete CBU units.",
    make: "Hyundai", model: "Ioniq 5", variant: "Signature Long Range", model_year: 2026, color: "Atlas White",
    quantity: 4, origin_country: "South Korea", port_of_entry: "Birgunj Dry Port", expectedDays: -1,
    submittedDays: -11, decidedDays: -8, validFromDays: -8, validUntilDays: 112,
    feeStatus: "VERIFIED", feeDays: -9, feeMethod: "BANK_TRANSFER", creator: "admin@himalayanmotors.com.np",
    reviewNotes: "Distributorship agreement and type approval certificate verified. Quota available for four units.",
    decisionReason: "Approved subject to successful customs assessment and pre-clearance inspection.",
  });
  await addPermit("EA_VEH_2", {
    orgKey: "EA", licenseKey: "EA_MIR", permitType: "VEHICLE_IMPORT", status: "SUBMITTED",
    supplier_name: "Changan International Corporation", supplier_country: "China", manufacturer: "Deepal",
    invoice_no: "CHN-PI-26-3389", invoiceDays: -3, currency: "USD",
    invoice_value: 55000, freight_cost: 3400, insurance_cost: 510,
    hs_code: "87038010", goods_description: "Deepal S07 fully electric SUV, 2026 model, complete CBU units.",
    make: "Deepal", model: "S07", variant: "Max", model_year: 2026, color: "Nebula Green",
    quantity: 2, origin_country: "China", port_of_entry: "Birgunj Dry Port", expectedDays: 24,
    submittedDays: -1, feeStatus: "PENDING", feeDays: -1, creator: "imports@everestimports.com.np",
  });

  // ---------------- Shipments ----------------
  await addShipment("EA_VEH_1", {
    permitKey: "EA_VEH_1", orgKey: "EA", declaration_no: "CUS-BIR-2026-11842", bl_awb_no: "COSU6391742890",
    vessel_flight: "MSC Positano / 648W", arrivalDays: -12, port: "Birgunj Dry Port", customs_status: "RELEASED",
    assessed_value: 7520000, duty_amount: 1880000, clearanceDays: -8, createdDays: -16, updatedDays: -8,
    notes: "Released after green-lane clearance. Two VINs verified against the permit before gate-out.",
  });
  await addShipment("EA_PARTS_1", {
    permitKey: "EA_PARTS_1", orgKey: "EA", declaration_no: "CUS-BIR-2026-12017", bl_awb_no: "ONEY1234567800",
    vessel_flight: "Northern Jaguar / 012E", arrivalDays: -3, port: "Birgunj Dry Port", customs_status: "ASSESSED",
    assessed_value: 5680000, duty_amount: 1420000, createdDays: -12, updatedDays: -1,
    notes: "Assessment complete. Duty payment awaited; hazardous goods declaration reviewed.",
  });
  await addShipment("HM_VEH_1", {
    permitKey: "HM_VEH_1", orgKey: "HM", declaration_no: "CUS-BIR-2026-12130", bl_awb_no: "HMMU2026190451",
    vessel_flight: "Hyundai Pioneer / 093E", arrivalDays: -1, port: "Birgunj Dry Port", customs_status: "DECLARED",
    assessed_value: null, duty_amount: null, createdDays: -8, updatedDays: -1,
    notes: "Declaration lodged at entry. Awaiting valuation and inspection lane assignment.",
  });

  // ---------------- Vehicles ----------------
  const adminByOrg = {
    AG: "admin@alfagreen.com.np", HM: "admin@himalayanmotors.com.np",
    EA: "admin@everestimports.com.np", NPM: "admin@prestigemotors.com.np",
  };
  const addVehicle = async (key, o) => {
    const id = await ins("vehicles", {
      org_id: org[o.orgKey], stock_code: o.stock_code, make: o.make, model: o.model, variant: o.variant,
      year: o.year, vin: o.vin, engine_no: o.engine_no, color: o.color,
      fuel_type: o.fuel_type || "ELECTRIC", vehicle_type: o.vehicleType || "NEW",
      hs_code: o.hs_code || "87038010", cost_price: o.cost_price, selling_price: o.selling_price,
      status: o.status || "AVAILABLE", permit_id: o.permitKey ? ctx.permit[o.permitKey].id : null,
      branch: o.branch, received_at: iso(o.receivedDays ?? -30),
      created_by: uid[adminByOrg[o.orgKey]],
      created_at: ts(o.receivedDays ?? -30, 10), updated_at: ts(o.updatedDays ?? o.receivedDays ?? -30, 12),
    });
    ctx.vehicle[key] = { id, ...o, orgKey: o.orgKey, permitKey: o.permitKey };
    return id;
  };

  const agVehicles = [
    ["AG_1001", "AG-1001", "BYD", "Atto 3", "Dynamic", 2026, "RTVN20260AG000001", "BYD-ER-261101", "Surf Blue", 3580000, 4299000, "AVAILABLE", -35],
    ["AG_1002", "AG-1002", "BYD", "Dolphin", "Dynamic", 2026, "RTVN20260AG000002", "BYD-ER-261102", "Urban Grey", 2890000, 3490000, "AVAILABLE", -33],
    ["AG_1003", "AG-1003", "Hyundai", "Kona Electric", "Preferred", 2026, "RTVN20260AG000003", "HY-ER-261103", "Abyss Black", 4550000, 5499000, "AVAILABLE", -28],
    ["AG_1004", "AG-1004", "MG", "ZS EV", "Excite", 2026, "RTVN20260AG000004", "MG-ER-261104", "Currant Red", 3480000, 4199000, "AVAILABLE", -24],
    ["AG_1005", "AG-1005", "Tata", "Nexon EV", "Empowered+", 2026, "RTVN20260AG000005", "TA-ER-261105", "Empowered Oxide", 3950000, 4699000, "RESERVED", -21],
    ["AG_1006", "AG-1006", "Citroen", "eC3", "Shine", 2026, "RTVN20260AG000006", "CI-ER-261106", "Polar White", 2990000, 3699000, "SOLD", -60],
    ["AG_1007", "AG-1007", "Mahindra", "XUV400", "EL Pro", 2026, "RTVN20260AG000007", "MH-ER-261107", "Infinity Blue", 3650000, 4349000, "SOLD", -50],
    ["AG_1008", "AG-1008", "Kia", "EV6", "GT-Line", 2026, "RTVN20260AG000008", "KI-ER-261108", "Runway Red", 7100000, 8299000, "IN_TRANSIT", -3],
  ];
  for (const [key, stock, make, model, variant, year, vin, engine, color, cost, price, status, received] of agVehicles) {
    await addVehicle(key, { orgKey: "AG", stock_code: stock, make, model, variant, year, vin, engine_no: engine, color, cost_price: cost, selling_price: price, status, receivedDays: received, branch: "Kathmandu Flagship" });
  }

  const hmVehicles = [
    ["HM_2001", "HM-2001", "Hyundai", "Ioniq 5", "Signature", 2026, "RTVN20260HM000001", "HY-ER-262101", "Atlas White", 5400000, 6499000, "AVAILABLE", -40],
    ["HM_2002", "HM-2002", "Kia", "EV9", "GT-Line", 2026, "RTVN20260HM000002", "KI-ER-262102", "Pebble Grey", 11200000, 12990000, "AVAILABLE", -37],
    ["HM_2003", "HM-2003", "BYD", "Seal", "Dynamic", 2026, "RTVN20260HM000003", "BYD-ER-262103", "Atlantis Grey", 4700000, 5599000, "AVAILABLE", -31],
    ["HM_2004", "HM-2004", "Hyundai", "Creta Electric", "Excellence", 2026, "RTVN20260HM000004", "HY-ER-262104", "Ocean Blue", 3700000, 4499000, "SOLD", -45],
    ["HM_2005", "HM-2005", "MG", "Windsor EV", "Exclusive", 2026, "RTVN20260HM000005", "MG-ER-262105", "Everest Silver", 3650000, 4499000, "CUSTOMS", -5],
  ];
  for (const [key, stock, make, model, variant, year, vin, engine, color, cost, price, status, received] of hmVehicles) {
    await addVehicle(key, { orgKey: "HM", stock_code: stock, make, model, variant, year, vin, engine_no: engine, color, cost_price: cost, selling_price: price, status, receivedDays: received, branch: "Pokhara Lakeside", permitKey: key === "HM_2005" ? "HM_VEH_1" : null });
  }

  const eaVehicles = [
    ["EA_3001", "EA-3001", "BYD", "Atto 3", "Dynamic", 2026, "RTVN20260EA000001", "BYD-ER-263101", "Surf Blue", 3740000, 4299000, "AVAILABLE", -7, "EA_VEH_1"],
    ["EA_3002", "EA-3002", "BYD", "Atto 3", "Dynamic", 2026, "RTVN20260EA000002", "BYD-ER-263102", "Harbour Grey", 3740000, 4299000, "AVAILABLE", -7, "EA_VEH_1"],
    ["EA_3003", "EA-3003", "BYD", "Atto 3", "Premium", 2026, "RTVN20260EA000003", "BYD-ER-263103", "Forest Green", 4100000, 4799000, "SOLD", -80, null],
    ["EA_3004", "EA-3004", "BYD", "Dolphin", "Dynamic", 2026, "RTVN20260EA000004", "BYD-ER-263104", "Sand White", 2950000, 3699000, "AVAILABLE", -76, null],
  ];
  for (const [key, stock, make, model, variant, year, vin, engine, color, cost, price, status, received, permitKey] of eaVehicles) {
    await addVehicle(key, { orgKey: "EA", stock_code: stock, make, model, variant, year, vin, engine_no: engine, color, cost_price: cost, selling_price: price, status, receivedDays: received, branch: "Bhaktapur Warehouse", permitKey });
  }

  await addVehicle("NPM_8001", { orgKey: "NPM", stock_code: "NP-8001", make: "Toyota", model: "Corolla Altis", variant: "1.8 VVT-i", year: 2022, vin: "RTVN20260NP000001", engine_no: "2ZR-8821401", color: "Attitude Black", fuel_type: "PETROL", vehicleType: "USED", hs_code: "87032390", cost_price: 3650000, selling_price: 4450000, status: "AVAILABLE", receivedDays: -25, branch: "Baluwatar Showroom" });
  await addVehicle("NPM_8002", { orgKey: "NPM", stock_code: "NP-8002", make: "Honda", model: "CR-V", variant: "1.6 Diesel", year: 2021, vin: "RTVN20260NP000002", engine_no: "N16A-7719022", color: "Lunar Silver", fuel_type: "DIESEL", vehicleType: "USED", hs_code: "87033390", cost_price: 4850000, selling_price: 5950000, status: "SOLD", receivedDays: -40, branch: "Baluwatar Showroom" });
}
