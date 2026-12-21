export async function seedCompliance(ctx) {
  const { ins, uid, org, lic, app, permit, seq, iso, ts } = ctx;
  ctx.caseId = {};
  ctx.inspectionId = {};
  ctx.complaintId = {};

  const checklist = (results) =>
    results.map(([item, result, note]) => ({ item, result, note: note || "" }));

  // ---------------- Inspections ----------------
  const addInspection = async (key, o) => {
    const no = seq.inspection();
    const id = await ins("inspections", {
      inspection_no: no,
      org_id: org[o.orgKey],
      license_id: o.licenseKey ? lic[o.licenseKey].id : null,
      permit_id: o.permitKey ? permit[o.permitKey].id : null,
      application_id: o.appKey ? app[o.appKey].id : null,
      inspection_type: o.inspection_type,
      scheduled_date: iso(o.scheduledDays),
      conducted_date: o.conductedDays != null ? iso(o.conductedDays) : null,
      inspector_id: uid[o.inspectorEmail || "inspector@ttra.gov.np"],
      status: o.status,
      outcome: o.outcome || "PENDING",
      findings: o.findings || null,
      checklist: o.checklist || null,
      corrective_action_due: o.correctiveDays != null ? iso(o.correctiveDays) : null,
      completed_at: o.conductedDays != null ? ts(o.conductedDays, 16) : null,
      created_by: uid["licensing@ttra.gov.np"],
      created_at: ts(o.createdDays ?? o.scheduledDays - 4, 10),
      updated_at: ts(o.conductedDays ?? o.createdDays ?? o.scheduledDays - 4, 16),
    });
    ctx.inspectionId[key] = { id, no };
    return id;
  };

  await addInspection("KAG_APP", {
    orgKey: "KAG", appKey: "KAG_MDL", inspection_type: "LICENSING", scheduledDays: 3, status: "SCHEDULED",
    checklist: checklist([["Permanent premises and signage", "PENDING"], ["Display of price list and complaint notice", "PENDING"], ["Registered office and record storage", "PENDING"], ["Fire safety and customer area", "PENDING"]]),
  });
  await addInspection("SEI_APP", {
    orgKey: "SEI", appKey: "SEI_MIR", inspection_type: "LICENSING", scheduledDays: -5, conductedDays: -2, status: "COMPLETED", outcome: "PASSED",
    findings: "Warehouse is suitable for vehicle storage. Boundary, fire extinguishers, stock register and authorised signatory records verified.",
    checklist: checklist([["Warehouse ownership or registered lease", "PASS"], ["Physical security and fire safety", "PASS"], ["Stock recording system", "PASS"], ["Authorised signatory and board resolution", "PASS"], ["EXIM code and PAN/VAT certificates", "PASS"]]),
    createdDays: -8,
  });
  await addInspection("NPM_APP", {
    orgKey: "NPM", appKey: "NPM_MDL", inspection_type: "LICENSING", scheduledDays: -6, conductedDays: -3, status: "COMPLETED", outcome: "CONDITIONAL",
    findings: "Showroom and records are satisfactory. The site map attached to the application is unsigned; a corrected copy is required before approval.",
    checklist: checklist([["Permanent premises and signage", "PASS"], ["Display of price list", "PASS"], ["Record keeping system", "PASS"], ["Site map and lease schedule", "FAIL", "Site map unsigned"]]),
    createdDays: -9,
  });
  await addInspection("AG_ROUTINE", {
    orgKey: "AG", licenseKey: "AG_MDL", inspection_type: "COMPLIANCE", scheduledDays: 8, status: "SCHEDULED",
    checklist: checklist([["Licence displayed at main entrance", "PENDING"], ["Sales and stock register up to date", "PENDING"], ["Published price list matches invoices", "PENDING"], ["Pending registration files tracked", "PENDING"]]),
  });
  await addInspection("LM_FAIL", {
    orgKey: "LM", licenseKey: "LM_MDL", inspection_type: "COMPLIANCE", scheduledDays: -24, conductedDays: -22, status: "COMPLETED", outcome: "FAILED",
    findings: "Statutory purchase and sale register was not maintained for three months. Two customer refund requests were overdue. Registration files for four sold vehicles were incomplete.",
    checklist: checklist([["Sales and stock register up to date", "FAIL", "Missing entries for three months"], ["Consumer refund requests resolved", "FAIL", "Two refunds overdue"], ["Registration files complete", "FAIL", "Four files missing customer documents"], ["Licence displayed at entrance", "PASS"]]),
    correctiveDays: -8, createdDays: -25,
  });
  await addInspection("EA_IMPORT", {
    orgKey: "EA", licenseKey: "EA_MIR", permitKey: "EA_VEH_1", inspection_type: "IMPORT_GOODS", scheduledDays: -10, conductedDays: -9, status: "COMPLETED", outcome: "PASSED",
    findings: "Two CBU units inspected at the dry port. VINs, motor numbers and specifications match the import permit, commercial invoice and type approval.",
    checklist: checklist([["VIN and motor number match permit", "PASS"], ["Model and variant match type approval", "PASS"], ["Vehicle condition and odometer", "PASS"], ["Commercial invoice and packing list", "PASS"]]),
    createdDays: -12,
  });
  await addInspection("HM_ROUTINE", {
    orgKey: "HM", licenseKey: "HM_MDL", inspection_type: "COMPLIANCE", scheduledDays: 14, status: "SCHEDULED",
    checklist: checklist([["Licence displayed at main entrance", "PENDING"], ["Sales register updated", "PENDING"], ["Registration handover log", "PENDING"], ["Customer complaint register", "PENDING"]]),
  });

  // ---------------- Complaints ----------------
  const addComplaint = async (key, o) => {
    const ref = seq.complaint();
    const id = await ins("complaints", {
      reference_no: ref,
      complainant_name: o.name,
      complainant_email: o.email || null,
      complainant_phone: o.phone || null,
      org_id: o.orgKey ? org[o.orgKey] : null,
      subject: o.subject,
      category: o.category,
      description: o.description,
      status: o.status,
      priority: o.priority,
      assigned_to: o.assignee ? uid[o.assignee] : null,
      resolution_notes: o.resolution || null,
      created_at: ts(o.days, 10),
      updated_at: ts(o.updatedDays ?? o.days, 15),
    });
    ctx.complaintId[key] = { id, ref };
    return id;
  };

  await addComplaint("LM_OWNERSHIP", {
    orgKey: "LM", name: "Sunita Chaudhary", email: "sunita.chaudhary@example.com", phone: "+977-9847-880101",
    subject: "Dealer withheld vehicle ownership transfer after full payment",
    category: "SALES_PRACTICE", priority: "HIGH", status: "INVESTIGATING", assignee: "enforcement@ttra.gov.np", days: -26,
    description: "I paid the full price for a used SUV in September. The dealer has not handed over the bluebook or completed ownership transfer despite repeated requests.",
    updatedDays: -20,
  });
  await addComplaint("GAT_UNLICENSED", {
    orgKey: "GAT", name: "Prakash Neupane", email: "prakash.neupane@example.com", phone: "+977-9855-880102",
    subject: "Sale of vehicle without a valid dealer licence",
    category: "UNLICENSED_ACTIVITY", priority: "HIGH", status: "CLOSED", assignee: "enforcement@ttra.gov.np", days: -48,
    description: "A vehicle was sold from the Bharatpur showroom using a dealer licence number that does not appear in the public register. The ownership papers appear altered.",
    resolution: "Investigation confirmed unlicensed trading and forged ownership documents. Licence revoked and administrative penalty imposed; file referred to Nepal Police.",
    updatedDays: -12,
  });
  await addComplaint("AG_ACCESSORIES", {
    orgKey: "AG", name: "Bibek Adhikari", email: "bibek.adhikari@example.com", phone: "+977-9808-880103",
    subject: "Promised accessories not supplied after delivery",
    category: "AFTER_SALES", priority: "MEDIUM", status: "TRIAGED", assignee: "enforcement@ttra.gov.np", days: -4,
    description: "The invoice mentioned a home charger and floor mats, but neither was delivered. The showroom says the accessories are out of stock.",
    updatedDays: -2,
  });
  await addComplaint("EA_UNDERINVOICE", {
    orgKey: "EA", name: "Anonymous trade source", email: "", phone: "",
    subject: "Suspected under-invoicing of imported electric vehicles",
    category: "IMPORT_VIOLATION", priority: "HIGH", status: "DISMISSED", assignee: "enforcement@ttra.gov.np", days: -16,
    description: "The declared invoice value for a recent consignment appears lower than the manufacturer's export price list.",
    resolution: "Reconciliation of the letter of credit, commercial invoice, freight certificate and customs valuation found the declared CIF value consistent. No evidence of under-invoicing.",
    updatedDays: -7,
  });
  await addComplaint("KAG_DEPOSIT", {
    orgKey: "KAG", name: "Roshni Thapa", email: "roshni.thapa@example.com", phone: "+977-9841-880105",
    subject: "Showroom collected booking deposit before licence was issued",
    category: "SALES_PRACTICE", priority: "HIGH", status: "NEW", days: -1,
    description: "The showroom has been accepting NPR 100,000 booking deposits and advertising vehicles although it is not yet listed in the public dealer register.",
  });
  await addComplaint("HM_WARRANTY", {
    orgKey: "HM", name: "Deepak Lama", email: "deepak.lama@example.com", phone: "+977-9846-880106",
    subject: "Delay in warranty repair at Pokhara workshop",
    category: "AFTER_SALES", priority: "LOW", status: "RESOLVED", assignee: "enforcement@ttra.gov.np", days: -35,
    description: "My vehicle was held at the workshop for twelve days for a warranty repair and I was not given a clear completion date.",
    resolution: "Workshop completed the repair free of charge and provided a loan vehicle during the delay. Complainant confirmed satisfaction.",
    updatedDays: -22,
  });

  // ---------------- Cases ----------------
  const addCase = async (key, o) => {
    const no = seq.case();
    const id = await ins("cases", {
      case_no: no,
      org_id: org[o.orgKey],
      complaint_id: o.complaintKey ? ctx.complaintId[o.complaintKey].id : null,
      inspection_id: o.inspectionKey ? ctx.inspectionId[o.inspectionKey].id : null,
      title: o.title,
      case_type: o.case_type,
      status: o.status,
      priority: o.priority,
      assigned_officer_id: uid[o.assignee || "enforcement@ttra.gov.np"],
      allegation: o.allegation,
      findings: o.findings || null,
      decision: o.decision || null,
      decision_date: o.decisionDays != null ? iso(o.decisionDays) : null,
      appeal_deadline: o.appealDeadlineDays != null ? iso(o.appealDeadlineDays) : null,
      appeal_status: o.appealStatus || "NONE",
      appeal_filed_at: o.appealFiledDays != null ? ts(o.appealFiledDays, 11) : null,
      appeal_outcome: o.appealOutcome || null,
      penalty_amount: o.penalty || 0,
      created_by: uid["enforcement@ttra.gov.np"],
      created_at: ts(o.createdDays, 11),
      updated_at: ts(o.updatedDays ?? o.decisionDays ?? o.createdDays, 15),
    });
    ctx.caseId[key] = { id, no };
    return id;
  };

  await addCase("GAT_FRAUD", {
    orgKey: "GAT", complaintKey: "GAT_UNLICENSED", title: "Unlicensed trading and forged ownership documents",
    case_type: "ENFORCEMENT", status: "DECIDED", priority: "HIGH", createdDays: -46,
    allegation: "Sale of motor vehicles using an invalid licence number and alteration of ownership transfer documents.",
    findings: "Two sale files contained altered ownership transfer forms and the showroom continued trading after licence expiry. Bank records confirmed deposits for three unregistered sales.",
    decision: "Dealer licence revoked with immediate effect. Administrative penalty of NPR 250,000 imposed. Matter referred to Nepal Police for suspected document forgery.",
    decisionDays: -12, appealDeadlineDays: 18, penalty: 250000, updatedDays: -12,
  });
  await addCase("LM_RECORDS", {
    orgKey: "LM", complaintKey: "LM_OWNERSHIP", inspectionKey: "LM_FAIL", title: "Failure to maintain statutory records and unresolved consumer refund",
    case_type: "ENFORCEMENT", status: "APPEALED", priority: "HIGH", createdDays: -24,
    allegation: "Failure to maintain the statutory purchase and sale register, incomplete registration files and failure to refund two customers within the prescribed period.",
    findings: "Inspection confirmed missing register entries for three months and two overdue refunds. Dealer admitted record-keeping failures but disputed the refund timeline.",
    decision: "Dealer licence suspended for 60 days. Administrative penalty of NPR 75,000 imposed. Refund of NPR 420,000 to two consumers ordered within 15 days.",
    decisionDays: -15, appealDeadlineDays: 0, appealStatus: "FILED", appealFiledDays: -10, penalty: 75000, updatedDays: -10,
  });
  await addCase("AG_ACCESSORIES_CASE", {
    orgKey: "AG", complaintKey: "AG_ACCESSORIES", title: "Alleged non-delivery of promised accessories",
    case_type: "COMPLAINT", status: "INVESTIGATING", priority: "MEDIUM", createdDays: -3,
    allegation: "Failure to supply a home charger and floor mats that were listed on the sales invoice and promised at delivery.",
    findings: "Dealer submitted the delivery checklist and accessory order. Customer statement and stock records requested.",
    updatedDays: -1,
  });
  await addCase("EA_VALUATION", {
    orgKey: "EA", complaintKey: "EA_UNDERINVOICE", title: "Alleged under-invoicing of vehicle consignment",
    case_type: "COMPLAINT", status: "CLOSED", priority: "MEDIUM", createdDays: -15,
    allegation: "Declared CIF value of a vehicle consignment lower than the manufacturer's export price.",
    findings: "Letter of credit, commercial invoice, freight certificate and type approval reconciled. Customs assessed value matched the declared transaction value.",
    decision: "Complaint dismissed. No enforcement action required. Close the case.",
    decisionDays: -7, appealDeadlineDays: 8, updatedDays: -7,
  });

  // ---------------- Case actions ----------------
  const addAction = async (caseKey, o) => {
    await ins("case_actions", {
      case_id: ctx.caseId[caseKey].id, actor_id: uid[o.actor], action_type: o.type, description: o.desc,
      created_at: ts(o.days, o.hour ?? 11),
    });
  };
  await addAction("GAT_FRAUD", { actor: "enforcement@ttra.gov.np", type: "NOTE", desc: `Complaint ${ctx.complaintId.GAT_UNLICENSED.ref} triaged and converted to an enforcement case.`, days: -46 });
  await addAction("GAT_FRAUD", { actor: "enforcement@ttra.gov.np", type: "NOTICE", desc: "Show-cause notice issued to the licensee with 7 days to respond.", days: -40 });
  await addAction("GAT_FRAUD", { actor: "enforcement@ttra.gov.np", type: "NOTE", desc: "Site visit and bank record review completed. Altered ownership forms recovered.", days: -28 });
  await addAction("GAT_FRAUD", { actor: "enforcement@ttra.gov.np", type: "DECISION", desc: "Licence revoked and NPR 250,000 administrative penalty imposed. File referred to Nepal Police.", days: -12, hour: 15 });
  await addAction("GAT_FRAUD", { actor: "enforcement@ttra.gov.np", type: "PENALTY", desc: "Penalty invoice for NPR 250,000 generated and linked to the case.", days: -12, hour: 15 });
  await addAction("GAT_FRAUD", { actor: "enforcement@ttra.gov.np", type: "LICENSE_REVOCATION", desc: "Dealer licence revoked in the licence register.", days: -12, hour: 16 });

  await addAction("LM_RECORDS", { actor: "enforcement@ttra.gov.np", type: "NOTE", desc: "Routine inspection failure escalated to enforcement. Dealer notified.", days: -24 });
  await addAction("LM_RECORDS", { actor: "enforcement@ttra.gov.np", type: "SHOW_CAUSE", desc: "Show-cause notice issued: explain missing registers and unpaid consumer refunds.", days: -22 });
  await addAction("LM_RECORDS", { actor: "enforcement@ttra.gov.np", type: "DECISION", desc: "Licence suspended for 60 days; penalty of NPR 75,000; consumer refund of NPR 420,000 ordered.", days: -15, hour: 15 });
  await addAction("LM_RECORDS", { actor: "enforcement@ttra.gov.np", type: "LICENSE_SUSPENSION", desc: "Dealer licence suspended for 60 days in the licence register.", days: -15, hour: 16 });
  await addAction("LM_RECORDS", { actor: "enforcement@ttra.gov.np", type: "PENALTY", desc: "Penalty invoice for NPR 75,000 generated.", days: -15, hour: 16 });
  await addAction("LM_RECORDS", { actor: "admin@lumbinimotors.com.np", type: "APPEAL", desc: "Notice of appeal filed. Dealer states that refunds were delayed by a bank account freeze and requests a reduced penalty.", days: -10 });

  await addAction("AG_ACCESSORIES_CASE", { actor: "enforcement@ttra.gov.np", type: "NOTE", desc: "Complaint triaged. Case opened and assigned to enforcement officer.", days: -3 });
  await addAction("AG_ACCESSORIES_CASE", { actor: "enforcement@ttra.gov.np", type: "NOTICE", desc: "Notice sent to Alfa Green EV requesting invoice, delivery checklist and accessory stock record.", days: -2 });
  await addAction("AG_ACCESSORIES_CASE", { actor: "enforcement@ttra.gov.np", type: "NOTE", desc: "Dealer response received. Awaiting customer statement before scheduling conciliation.", days: -1 });

  await addAction("EA_VALUATION", { actor: "enforcement@ttra.gov.np", type: "NOTE", desc: "Complaint received and valuation documents requested from Customs liaison.", days: -15 });
  await addAction("EA_VALUATION", { actor: "enforcement@ttra.gov.np", type: "DECISION", desc: "Reconciliation found no discrepancy. Complaint dismissed.", days: -7 });
  await addAction("EA_VALUATION", { actor: "enforcement@ttra.gov.np", type: "CLOSE", desc: "Case closed with no enforcement action.", days: -7, hour: 15 });

  // ---------------- Penalty invoices ----------------
  const addPenalty = async (caseKey, orgKey, amount, days, notes) => {
    await ins("payments", {
      org_id: org[orgKey], reference_no: seq.pay(), payable_type: "PENALTY",
      case_id: ctx.caseId[caseKey].id, amount, status: "PENDING", notes,
      created_by: uid["enforcement@ttra.gov.np"], created_at: ts(days, 16), updated_at: ts(days, 16),
    });
  };
  await addPenalty("GAT_FRAUD", "GAT", 250000, -12, `Administrative penalty under ${ctx.caseId.GAT_FRAUD.no}`);
  await addPenalty("LM_RECORDS", "LM", 75000, -15, `Administrative penalty under ${ctx.caseId.LM_RECORDS.no}`);
}
