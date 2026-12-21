export async function seedActivity(ctx) {
  const { ins, uid, org, ts, app } = ctx;

  // ---------------- Notifications ----------------
  const notify = async (o) => {
    await ins("notifications", {
      org_id: o.orgKey ? org[o.orgKey] : null,
      user_id: o.userEmail ? uid[o.userEmail] : null,
      title: o.title, message: o.message, category: o.category || "GENERAL",
      severity: o.severity || "INFO", link: o.link || null,
      is_read: o.read ? 1 : 0, created_at: ts(o.days, o.hour ?? 9),
    });
  };

  // Alfa Green EV
  await notify({ orgKey: "AG", title: "Used vehicle authorisation renewal is due in 70 days", message: "A draft renewal application is ready. Submit it with the updated ownership verification procedure.", category: "LICENSING", severity: "INFO", link: "/app/licensing", days: -1 });
  await notify({ orgKey: "AG", title: "Routine compliance inspection scheduled", message: "TTRA will inspect your Naxal showroom in 8 days. Keep the sales register, price list and pending registration files available.", category: "INSPECTION", severity: "INFO", link: "/app/compliance", days: -2 });
  await notify({ orgKey: "AG", title: "Consumer complaint under initial review", message: "A complaint about undelivered accessories was received. It is being triaged. No response is required yet.", category: "ENFORCEMENT", severity: "WARNING", link: "/app/compliance", days: -3 });

  // Himalayan Motors
  await notify({ orgKey: "HM", title: "Dealer licence expires in 18 days", message: "Your Motor Vehicle Dealer Licence expires soon. Submit a renewal application to avoid a late surcharge and suspension.", category: "LICENSING", severity: "CRITICAL", link: "/app/licensing", days: -1 });
  await notify({ orgKey: "HM", title: "Import permit approved", message: `Permit for 4 × Hyundai Ioniq 5 units was approved. Submit the customs declaration when the consignment arrives.`, category: "IMPORTS", severity: "INFO", link: "/app/imports", days: -8, read: true });
  await notify({ orgKey: "HM", title: "Renewal application received", message: "Your importer registration renewal application has been submitted. A fee invoice is available in Finance.", category: "LICENSING", severity: "INFO", link: "/app/licensing", days: -1, read: true });
  await notify({ orgKey: "HM", title: "Warranty complaint resolved", message: "Complaint about a workshop repair delay was resolved after the workshop completed the repair free of charge.", category: "ENFORCEMENT", severity: "INFO", link: "/app/compliance", days: -22, read: true });

  // Everest Auto Imports
  await notify({ orgKey: "EA", title: "Shipment assessed — duty payment awaited", message: "Customs assessment for the battery pack consignment is complete. Pay duty to proceed to inspection and release.", category: "IMPORTS", severity: "WARNING", link: "/app/imports", days: -1 });
  await notify({ orgKey: "EA", title: "Import permit approved for 2 × Deepal S07", message: "Your vehicle import permit is approved. You may now arrange shipment and lodge the customs declaration on arrival.", category: "IMPORTS", severity: "INFO", link: "/app/imports", days: -2 });
  await notify({ orgKey: "EA", title: "Parts importer permit expires in 45 days", message: "Start the renewal application before the expiry date to keep importing spare parts.", category: "LICENSING", severity: "WARNING", link: "/app/licensing", days: -4, read: true });
  await notify({ orgKey: "EA", title: "Import valuation complaint dismissed", message: "TTRA found no discrepancy between the declared CIF value and supporting documents. The complaint is closed.", category: "ENFORCEMENT", severity: "INFO", link: "/app/compliance", days: -7, read: true });

  // Kathmandu Auto Gallery
  await notify({ orgKey: "KAG", title: "Application submitted", message: "Your Motor Vehicle Dealer Licence application was submitted. Pay the application fee to complete the intake.", category: "LICENSING", severity: "INFO", link: "/app/finance", days: -2 });
  await notify({ orgKey: "KAG", title: "Premises inspection scheduled", message: "An inspector will visit your Teku showroom in 3 days. Keep the premises, lease deed and signboard ready.", category: "INSPECTION", severity: "WARNING", link: "/app/compliance", days: -1 });

  // Lumbini Motors
  await notify({ orgKey: "LM", title: "Dealer licence suspended", message: "Your licence has been suspended for 60 days and a penalty of NPR 75,000 was imposed. You may file an appeal before the deadline.", category: "ENFORCEMENT", severity: "CRITICAL", link: "/app/compliance", days: -15, read: true });
  await notify({ orgKey: "LM", title: "Appeal filed", message: "Your appeal has been registered. Enforcement will review the grounds and notify you of the hearing date.", category: "ENFORCEMENT", severity: "INFO", link: "/app/compliance", days: -10, read: true });

  // Nepal Prestige Motors
  await notify({ orgKey: "NPM", title: "Additional information requested", message: "Your dealer licence application needs a corrected lease deed and a signed site map. Upload them within 7 working days.", category: "LICENSING", severity: "WARNING", link: "/app/licensing", days: -8 });
  await notify({ orgKey: "NPM", title: "Used vehicle authorisation expires in 70 days", message: "Submit your renewal application before expiry to continue trading in used vehicles.", category: "LICENSING", severity: "INFO", link: "/app/licensing", days: -3, read: true });

  // Sunrise EV Imports
  await notify({ orgKey: "SEI", title: "Premises inspection passed", message: "Your warehouse inspection passed. Your importer registration application is now under final review.", category: "INSPECTION", severity: "INFO", link: "/app/licensing", days: -2 });

  // Gorkha Auto Traders
  await notify({ orgKey: "GAT", title: "Dealer licence revoked", message: "The Authority revoked your dealer licence and imposed an administrative penalty of NPR 250,000. Trading without a licence is an offence.", category: "ENFORCEMENT", severity: "CRITICAL", link: "/app/compliance", days: -12, read: true });

  // Regulator notifications
  await notify({ userEmail: "admin@ttra.gov.np", title: "Daily operations digest", message: "4 applications are in the pipeline, 2 public complaints need triage, and 3 inspections are scheduled this period.", category: "DIGEST", severity: "INFO", link: "/regulator", days: -1 });
  await notify({ userEmail: "licensing@ttra.gov.np", title: "Applications awaiting action", message: "Sunrise EV Imports is ready for a final decision. Kathmandu Auto Gallery awaits fee verification and inspection.", category: "LICENSING", severity: "WARNING", link: "/regulator/applications", days: -1 });
  await notify({ userEmail: "inspector@ttra.gov.np", title: "Inspection scheduled in 3 days", message: "Licensing inspection for Kathmandu Auto Gallery at Teku, Kathmandu. Review the checklist before the visit.", category: "INSPECTION", severity: "INFO", link: "/regulator/inspections", days: -1 });
  await notify({ userEmail: "enforcement@ttra.gov.np", title: "New public complaint needs triage", message: `A new complaint alleges that Kathmandu Auto Gallery collected booking deposits before holding a licence.`, category: "ENFORCEMENT", severity: "WARNING", link: "/regulator/enforcement", days: -1 });
  await notify({ userEmail: "finance@ttra.gov.np", title: "Payments awaiting verification", message: "2 application or permit fees are pending verification. Verify them so licensing officers can decide the linked applications.", category: "FINANCE", severity: "WARNING", link: "/regulator/finance", days: -1 });

  // ---------------- Audit trail ----------------
  const audit = async (o) => {
    await ins("audit_logs", {
      actor_id: o.actorEmail ? uid[o.actorEmail] : null,
      actor_name: o.actorName || (o.actorEmail ? o.actorEmail.split("@")[0] : "System"),
      actor_role: o.actorRole || "SYSTEM",
      action: o.action, entity_type: o.entityType, entity_id: o.entityId || null,
      description: o.description, ip_address: o.ip || "127.0.0.1",
      user_agent: o.ua || "Mozilla/5.0 (Seed Console)", metadata: o.meta || {},
      created_at: ts(o.days, o.hour ?? 10),
    });
  };

  await audit({ actorEmail: "admin@ttra.gov.np", actorRole: "SUPER_ADMIN", action: "USER_CREATED", entityType: "USER", entityId: String(uid["inspector@ttra.gov.np"]), description: "Created regulator account for Sujan Thapa (INSPECTOR).", days: -360, hour: 9 });
  await audit({ actorEmail: "licensing@ttra.gov.np", actorRole: "LICENSING_OFFICER", action: "LICENSE_ISSUED", entityType: "LICENSE", entityId: "TTRA-MDL", description: "Issued Motor Vehicle Dealer Licence to Alfa Green EV Pvt. Ltd.", days: -264, hour: 12 });
  await audit({ actorEmail: "finance@ttra.gov.np", actorRole: "FINANCE_OFFICER", action: "PAYMENT_VERIFIED", entityType: "PAYMENT", entityId: "AG_MDL", description: "Verified application fee and issued receipt.", days: -266, hour: 15 });
  await audit({ actorEmail: "licensing@ttra.gov.np", actorRole: "LICENSING_OFFICER", action: "PERMIT_APPROVED", entityType: "IMPORT_PERMIT", entityId: String(ctx.permit.EA_VEH_1.id), description: "Approved vehicle import permit for 2 × BYD Atto 3 for Everest Auto Imports.", days: -16, hour: 14 });
  await audit({ actorEmail: "licensing@ttra.gov.np", actorRole: "LICENSING_OFFICER", action: "SHIPMENT_RELEASED", entityType: "SHIPMENT", entityId: String(ctx.shipment.EA_VEH_1.id), description: "Recorded customs release for CUS-BIR-2026-11842. Permit quota fully consumed.", days: -8, hour: 16 });
  await audit({ actorEmail: "licensing@ttra.gov.np", actorRole: "LICENSING_OFFICER", action: "PERMIT_APPROVED", entityType: "IMPORT_PERMIT", entityId: String(ctx.permit.HM_VEH_1.id), description: "Approved vehicle import permit for 4 × Hyundai Ioniq 5 for Himalayan Motors & Imports.", days: -8, hour: 14 });
  await audit({ actorEmail: "inspector@ttra.gov.np", actorRole: "INSPECTOR", action: "INSPECTION_COMPLETED", entityType: "INSPECTION", entityId: String(ctx.inspectionId.SEI_APP.id), description: "Completed licensing inspection of Sunrise EV Imports warehouse. Outcome: PASSED.", days: -2, hour: 16 });
  await audit({ actorEmail: "inspector@ttra.gov.np", actorRole: "INSPECTOR", action: "INSPECTION_COMPLETED", entityType: "INSPECTION", entityId: String(ctx.inspectionId.LM_FAIL.id), description: "Completed compliance inspection of Lumbini Motors. Outcome: FAILED. Records and refunds overdue.", days: -22, hour: 16 });
  await audit({ actorEmail: "enforcement@ttra.gov.np", actorRole: "ENFORCEMENT_OFFICER", action: "CASE_OPENED", entityType: "CASE", entityId: String(ctx.caseId.LM_RECORDS.id), description: "Opened enforcement case from failed inspection and consumer complaint.", days: -24, hour: 11 });
  await audit({ actorEmail: "enforcement@ttra.gov.np", actorRole: "ENFORCEMENT_OFFICER", action: "CASE_DECIDED", entityType: "CASE", entityId: String(ctx.caseId.LM_RECORDS.id), description: "Suspended Lumbini Motors licence for 60 days and imposed a penalty of NPR 75,000.", days: -15, hour: 15 });
  await audit({ actorEmail: "enforcement@ttra.gov.np", actorRole: "ENFORCEMENT_OFFICER", action: "CASE_DECIDED", entityType: "CASE", entityId: String(ctx.caseId.GAT_FRAUD.id), description: "Revoked Gorkha Auto Traders licence, imposed NPR 250,000 penalty and referred file to Nepal Police.", days: -12, hour: 15 });
  await audit({ actorEmail: "admin@lumbinimotors.com.np", actorRole: "LICENSEE_ADMIN", action: "APPEAL_FILED", entityType: "CASE", entityId: String(ctx.caseId.LM_RECORDS.id), description: "Filed appeal against suspension and penalty order with supporting bank letter.", days: -10, hour: 11 });
  await audit({ actorEmail: "finance@ttra.gov.np", actorRole: "FINANCE_OFFICER", action: "PAYMENT_VERIFIED", entityType: "PAYMENT", entityId: String(ctx.appPay.SEI_MIR), description: "Verified bank transfer for Sunrise EV Imports importer registration fee.", days: -5, hour: 15 });
  await audit({ actorEmail: "admin@sunriseev.com.np", actorRole: "LICENSEE_ADMIN", action: "APPLICATION_SUBMITTED", entityType: "APPLICATION", entityId: String(app.SEI_MIR.id), description: "Submitted new Motor Vehicle Importer Registration application.", days: -6, hour: 11 });
  await audit({ actorEmail: "licensing@ttra.gov.np", actorRole: "LICENSING_OFFICER", action: "APPLICATION_INFO_REQUESTED", entityType: "APPLICATION", entityId: String(app.NPM_MDL.id), description: "Requested corrected lease deed and signed site map from Nepal Prestige Motors.", days: -8, hour: 13 });
  await audit({ actorEmail: "admin@prestigemotors.com.np", actorRole: "LICENSEE_ADMIN", action: "LOGIN_SUCCESS", entityType: "SESSION", description: "Signed in from Kathmandu (web).", days: -1, hour: 9 });
  await audit({ actorName: "Public portal", actorRole: "PUBLIC", action: "COMPLAINT_FILED", entityType: "COMPLAINT", entityId: String(ctx.complaintId.KAG_DEPOSIT.id), description: `Public complaint ${ctx.complaintId.KAG_DEPOSIT.ref} filed against Kathmandu Auto Gallery.`, days: -1, hour: 10, ip: "203.0.113.24" });
  await audit({ actorEmail: "admin@kathmanduautogallery.com.np", actorRole: "LICENSEE_ADMIN", action: "APPLICATION_SUBMITTED", entityType: "APPLICATION", entityId: String(app.KAG_MDL.id), description: "Submitted new Motor Vehicle Dealer Licence application.", days: -2, hour: 11 });
  await audit({ actorEmail: "admin@himalayanmotors.com.np", actorRole: "LICENSEE_ADMIN", action: "APPLICATION_SUBMITTED", entityType: "APPLICATION", entityId: String(app.HM_MIR_REN.id), description: "Submitted renewal application for Motor Vehicle Importer Registration.", days: -1, hour: 10 });
  await audit({ actorEmail: "licensing@ttra.gov.np", actorRole: "LICENSING_OFFICER", action: "PERMIT_APPROVED", entityType: "IMPORT_PERMIT", entityId: String(ctx.permit.EA_PARTS_1.id), description: "Approved automotive parts import permit for Everest Auto Imports (24 units).", days: -12, hour: 14 });
  await audit({ actorEmail: "admin@alfagreen.com.np", actorRole: "LICENSEE_ADMIN", action: "LOGIN_SUCCESS", entityType: "SESSION", description: "Signed in from Kathmandu (web).", days: 0, hour: 8 });
  await audit({ actorEmail: "admin@ttra.gov.np", actorRole: "SUPER_ADMIN", action: "LOGIN_FAILED", entityType: "SESSION", description: "Failed sign-in attempt: invalid password.", days: -1, hour: 8, ip: "203.0.113.77" });
  await audit({ actorEmail: "admin@ttra.gov.np", actorRole: "SUPER_ADMIN", action: "LOGIN_SUCCESS", entityType: "SESSION", description: "Signed in from Kathmandu (web).", days: -1, hour: 9 });
  await audit({ actorEmail: "finance@ttra.gov.np", actorRole: "FINANCE_OFFICER", action: "PAYMENT_VERIFIED", entityType: "PAYMENT", entityId: String(ctx.appPay.NPM_MDL), description: "Verified bank transfer for Nepal Prestige Motors dealer licence fee.", days: -8, hour: 15 });
  await audit({ actorEmail: "enforcement@ttra.gov.np", actorRole: "ENFORCEMENT_OFFICER", action: "CASE_DECIDED", entityType: "CASE", entityId: String(ctx.caseId.EA_VALUATION.id), description: "Dismissed import valuation complaint after document reconciliation.", days: -7, hour: 14 });
}
