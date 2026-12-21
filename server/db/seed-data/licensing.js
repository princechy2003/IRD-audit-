export async function seedLicensing(ctx) {
  const { ins, uid, org, lt, app, lic, seq, iso, ts } = ctx;

  const basePayload = (orgKey, extra = {}) => {
    const o = ctx.orgData[orgKey];
    const docs = {
      MDL: ["Company registration certificate", "PAN / VAT certificate", "Registered lease deed", "Board resolution", "Bank guarantee", "Tax clearance certificate", "Site layout plan"],
      UDL: ["Company registration certificate", "PAN / VAT certificate", "Registered lease deed", "Ownership verification procedure", "Bank guarantee"],
      MIR: ["Company registration certificate and MOA/AOA", "PAN / VAT and EXIM code", "Manufacturer distribution agreement", "Warehouse lease deed", "Bank guarantee", "Product type approval"],
      PIP: ["Company registration certificate", "PAN / VAT and EXIM code", "Supplier authorisation letter", "Warehouse details"],
    };
    return {
      premises: {
        address: o.address,
        city: o.city,
        province: o.province,
        area_sqm: orgKey === "EA" ? 1200 : orgKey === "HM" ? 850 : 320,
        ownership: orgKey === "HM" ? "OWNED" : "RENTED",
      },
      directors: o.profile.directors,
      business_scope: o.profile.business_scope,
      experience_years: o.profile.experience_years,
      authorised_capital: o.profile.authorised_capital,
      paid_up_capital: o.profile.paid_up_capital,
      bank_guarantee_no: o.profile.bank_guarantee_no,
      documents_declared: docs[extra.typeCode || "MDL"],
      declaration: true,
      ...extra,
    };
  };

  const addApp = async (key, o) => {
    const ref = seq.app();
    const reviewer = o.reviewer ? uid[o.reviewer] : null;
    const decided = ["APPROVED", "REJECTED"].includes(o.status);
    const submitted = o.status !== "DRAFT";
    const id = await ins("applications", {
      reference_no: ref,
      org_id: org[o.orgKey],
      license_type_id: lt[o.typeCode],
      application_type: o.applicationType || "NEW",
      parent_license_id: o.parentKey ? lic[o.parentKey].id : null,
      status: o.status,
      payload: basePayload(o.orgKey, { typeCode: o.typeCode, ...(o.payload || {}) }),
      reviewer_id: reviewer,
      review_notes: o.reviewNotes || null,
      decision_reason: o.decisionReason || null,
      submitted_at: submitted ? ts(o.submittedDays, 11) : null,
      decided_at: decided ? ts(o.decidedDays, 15) : null,
      created_by: uid[o.creator] || uid[`admin@${o.orgKey === "AG" ? "alfagreen" : o.orgKey === "HM" ? "himalayanmotors" : o.orgKey === "EA" ? "everestimports" : o.orgKey === "KAG" ? "kathmanduautogallery" : o.orgKey === "LM" ? "lumbinimotors" : o.orgKey === "NPM" ? "prestigemotors" : o.orgKey === "SEI" ? "sunriseev" : "gorkhaauto"}.com.np`],
      created_at: ts(o.createdDays ?? (submitted ? o.submittedDays - 2 : -1), 9),
      updated_at: ts(o.decidedDays ?? (submitted ? o.submittedDays : -1), 16),
    });
    app[key] = { id, ref, orgKey: o.orgKey, typeCode: o.typeCode, submittedDays: o.submittedDays, applicationType: o.applicationType || "NEW", status: o.status };
    return id;
  };

  // Existing licences must be created first because renewal applications reference parent licences.
  // Applications are inserted first, then licences, then parent links are updated where needed.
  const addLic = async (key, o) => {
    const no = ctx.licenseSeq[o.typeCode]();
    const id = await ins("licenses", {
      license_no: no,
      org_id: org[o.orgKey],
      license_type_id: lt[o.typeCode],
      application_id: o.appKey ? app[o.appKey].id : null,
      status: o.status || "ACTIVE",
      issued_at: iso(o.issuedDays),
      expires_at: iso(o.expiresDays),
      conditions: o.conditions || null,
      issued_by: uid["licensing@ttra.gov.np"],
      status_reason: o.statusReason || null,
      created_at: ts(o.issuedDays, 12),
      updated_at: ts(o.updatedDays ?? o.issuedDays, 12),
    });
    lic[key] = { id, no, orgKey: o.orgKey };
    return id;
  };

  // ---- Seeded application history ----
  await addApp("AG_MDL", { orgKey: "AG", typeCode: "MDL", status: "APPROVED", submittedDays: -267, decidedDays: -264, reviewer: "licensing@ttra.gov.np", decisionReason: "All statutory requirements verified. Premises inspection passed." });
  await addApp("AG_UDL", { orgKey: "AG", typeCode: "UDL", status: "APPROVED", submittedDays: -191, decidedDays: -188, reviewer: "licensing@ttra.gov.np", decisionReason: "Ownership verification procedure accepted." });
  await addApp("HM_MDL", { orgKey: "HM", typeCode: "MDL", status: "APPROVED", submittedDays: -350, decidedDays: -348, reviewer: "licensing@ttra.gov.np", decisionReason: "Application approved after satisfactory premises inspection." });
  await addApp("HM_MIR", { orgKey: "HM", typeCode: "MIR", status: "APPROVED", submittedDays: -494, decidedDays: -490, reviewer: "licensing@ttra.gov.np", decisionReason: "Manufacturer agreement verified. Importer registration granted." });
  await addApp("EA_MIR", { orgKey: "EA", typeCode: "MIR", status: "APPROVED", submittedDays: -400, decidedDays: -396, reviewer: "licensing@ttra.gov.np", decisionReason: "Warehouse and EXIM credentials verified." });
  await addApp("EA_PIP", { orgKey: "EA", typeCode: "PIP", status: "APPROVED", submittedDays: -324, decidedDays: -320, reviewer: "licensing@ttra.gov.np", decisionReason: "Parts supply chain and storage controls verified." });
  await addApp("NPM_UDL", { orgKey: "NPM", typeCode: "UDL", status: "APPROVED", submittedDays: -300, decidedDays: -298, reviewer: "licensing@ttra.gov.np", decisionReason: "Authorisation granted for certified pre-owned vehicle sales." });
  await addApp("LM_MDL", { orgKey: "LM", typeCode: "MDL", status: "APPROVED", submittedDays: -404, decidedDays: -400, reviewer: "licensing@ttra.gov.np", decisionReason: "Initial licence granted." });
  await addApp("GAT_MDL", { orgKey: "GAT", typeCode: "MDL", status: "APPROVED", submittedDays: -704, decidedDays: -700, reviewer: "licensing@ttra.gov.np", decisionReason: "Initial licence granted." });

  // ---- Licences ----
  const dealerConditions = "Maintain approved premises and display the licence at the main entrance. Submit the monthly vehicle sales and stock register by the 7th of the following month. Honour the published price list and applicable consumer protection rules.";
  await addLic("AG_MDL", { orgKey: "AG", typeCode: "MDL", appKey: "AG_MDL", issuedDays: -264, expiresDays: 99, conditions: dealerConditions });
  await addLic("AG_UDL", { orgKey: "AG", typeCode: "UDL", appKey: "AG_UDL", issuedDays: -188, expiresDays: 70, conditions: "Record verified ownership and odometer declarations for every used vehicle. Keep a separate used-vehicle purchase and sale register for inspection." });
  await addLic("HM_MDL", { orgKey: "HM", typeCode: "MDL", appKey: "HM_MDL", issuedDays: -348, expiresDays: 18, conditions: dealerConditions });
  await addLic("HM_MIR", { orgKey: "HM", typeCode: "MIR", appKey: "HM_MIR", issuedDays: -490, expiresDays: 240, conditions: "Import only vehicle models covered by a valid type approval or conformity certificate. Obtain a permit for each consignment before shipment." });
  await addLic("EA_MIR", { orgKey: "EA", typeCode: "MIR", appKey: "EA_MIR", issuedDays: -396, expiresDays: 330, conditions: "Maintain warehouse stock records and file customs declarations within statutory timelines." });
  await addLic("EA_PIP", { orgKey: "EA", typeCode: "PIP", appKey: "EA_PIP", issuedDays: -320, expiresDays: 45, conditions: "Imported parts must carry traceable batch or serial references. No counterfeit or safety-critical parts may be imported." });
  await addLic("NPM_UDL", { orgKey: "NPM", typeCode: "UDL", appKey: "NPM_UDL", issuedDays: -295, expiresDays: 70, conditions: "Record verified ownership and odometer declarations for every used vehicle." });
  await addLic("LM_MDL", { orgKey: "LM", typeCode: "MDL", appKey: "LM_MDL", issuedDays: -400, expiresDays: 30, status: "SUSPENDED", statusReason: "Suspended pending enforcement case for failure to maintain statutory records and an unresolved consumer refund.", updatedDays: -15, conditions: dealerConditions });
  await addLic("GAT_MDL", { orgKey: "GAT", typeCode: "MDL", appKey: "GAT_MDL", issuedDays: -700, expiresDays: -335, status: "REVOKED", statusReason: "Licence revoked following an enforcement order for document fraud and unlicensed trading.", updatedDays: -12, conditions: dealerConditions });

  // ---- Live applications ----
  await addApp("KAG_MDL", { orgKey: "KAG", typeCode: "MDL", status: "SUBMITTED", submittedDays: -2, creator: "admin@kathmanduautogallery.com.np", reviewNotes: null, payload: { bank_guarantee_no: "SCB/BG/2082/0108", new_premises: true } });
  await addApp("SEI_MIR", { orgKey: "SEI", typeCode: "MIR", status: "UNDER_REVIEW", submittedDays: -6, reviewer: "licensing@ttra.gov.np", creator: "admin@sunriseev.com.np", reviewNotes: "Documents complete. Premises inspection passed. Awaiting final decision." });
  await addApp("NPM_MDL", { orgKey: "NPM", typeCode: "MDL", status: "INFO_REQUESTED", submittedDays: -9, reviewer: "licensing@ttra.gov.np", creator: "admin@prestigemotors.com.np", reviewNotes: "Lease deed is missing the landlord's citizenship number and the site map is unsigned. Upload corrected documents within 7 working days." });

  // Renewal for Himalayan Motors importer registration (submitted)
  await addApp("HM_MIR_REN", { orgKey: "HM", typeCode: "MIR", applicationType: "RENEWAL", status: "SUBMITTED", submittedDays: -1, creator: "admin@himalayanmotors.com.np", parentKey: "HM_MIR", payload: { renewal_of: ctx.lic.HM_MIR?.no, changes: "No change in directors, warehouse or distribution agreement." } });
  // Link renewal to its parent now that the licence exists
  await ctx.conn.query("UPDATE applications SET parent_license_id = ? WHERE id = ?", [lic.HM_MIR.id, app.HM_MIR_REN.id]);

  // Draft renewal for Alfa Green's used-vehicle authorisation (the demo user can submit it)
  await addApp("AG_UDL_REN", { orgKey: "AG", typeCode: "UDL", applicationType: "RENEWAL", status: "DRAFT", submittedDays: 0, creator: "admin@alfagreen.com.np", payload: { renewal_of: lic.AG_UDL.no, changes: "No change in premises or directors." } });
  await ctx.conn.query("UPDATE applications SET parent_license_id = ? WHERE id = ?", [lic.AG_UDL.id, app.AG_UDL_REN.id]);

  // ---- Application fees ----
  ctx.appPay = {};
  const addAppPayment = async (appKey, status, paidDays, method) => {
    const a = app[appKey];
    if (!a) return;
    const renewal = a.applicationType === "RENEWAL";
    const amount = renewal ? ctx.fee[`REN-${a.typeCode}`] : ctx.fee[`FEE-${a.typeCode}`];
    const verified = status === "VERIFIED";
    const id = await ins("payments", {
      org_id: org[a.orgKey],
      reference_no: seq.pay(),
      payable_type: renewal ? "RENEWAL_FEE" : "LICENSE_FEE",
      application_id: a.id,
      amount,
      method: verified ? method : null,
      status,
      transaction_ref: verified ? `NCHL-${String(780000 + a.id * 137).padStart(8, "0")}` : null,
      paid_at: verified ? ts(paidDays, 13) : null,
      verified_by: verified ? uid["finance@ttra.gov.np"] : null,
      verified_at: verified ? ts(paidDays, 15) : null,
      receipt_no: verified ? seq.receipt() : null,
      notes: `${renewal ? "Renewal" : "Application"} fee for ${a.ref}`,
      created_by: uid["admin@ttra.gov.np"],
      created_at: ts(paidDays, 11),
      updated_at: ts(paidDays, 15),
    });
    ctx.appPay[appKey] = id;
  };

  for (const key of ["AG_MDL", "AG_UDL", "HM_MDL", "HM_MIR", "EA_MIR", "EA_PIP", "NPM_UDL", "LM_MDL", "GAT_MDL"]) {
    await addAppPayment(key, "VERIFIED", app[key].submittedDays + 1, "ONLINE_GATEWAY");
  }
  await addAppPayment("SEI_MIR", "VERIFIED", -5, "BANK_TRANSFER");
  await addAppPayment("NPM_MDL", "VERIFIED", -8, "BANK_TRANSFER");
  await addAppPayment("KAG_MDL", "PENDING", -2, null);
  await addAppPayment("HM_MIR_REN", "PENDING", -1, null);
}
