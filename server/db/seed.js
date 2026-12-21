import { getPool, closePool } from "./pool.js";
import { Y, iso, ts, sequence, createInserter, truncateAll } from "./seed-helpers.js";
import { seedCore } from "./seed-data/core.js";
import { seedLicensing } from "./seed-data/licensing.js";
import { seedImports } from "./seed-data/imports.js";
import { seedTrade } from "./seed-data/trade.js";
import { seedCompliance } from "./seed-data/compliance.js";
import { seedActivity } from "./seed-data/activity.js";

export async function seedDatabase(pool) {
  const conn = await pool.getConnection();
  try {
    await truncateAll(conn);
    await conn.beginTransaction();

    const ctx = {
      conn,
      ins: createInserter(conn),
      Y,
      iso,
      ts,
      seq: {
        app: sequence(`APP-${Y}-`),
        pay: sequence(`PAY-${Y}-`),
        receipt: sequence(`RCPT-${Y}-`),
        permit: sequence(`IP-${Y}-`),
        permitNo: sequence(`TTRA-IMP-${Y}-`),
        shipment: sequence(`SHP-${Y}-`),
        inspection: sequence(`INS-${Y}-`),
        complaint: sequence(`CMP-${Y}-`),
        case: sequence(`CASE-${Y}-`),
        po: sequence(`PO-${Y}-`),
        job: sequence(`JOB-${Y}-`),
      },
      licenseSeq: {
        MDL: sequence(`TTRA-MDL-${Y}-`),
        UDL: sequence(`TTRA-UDL-${Y}-`),
        MIR: sequence(`TTRA-MIR-${Y}-`),
        PIP: sequence(`TTRA-PIP-${Y}-`),
      },
      org: {},
      uid: {},
      lt: {},
      app: {},
      lic: {},
      permit: {},
      vehicle: {},
      customer: {},
      supplier: {},
      caseId: {},
      inspectionId: {},
    };

    await seedCore(ctx);
    await seedLicensing(ctx);
    await seedImports(ctx);
    await seedTrade(ctx);
    await seedCompliance(ctx);
    await seedActivity(ctx);

    await conn.commit();
    console.log("Seed complete.");
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const pool = getPool();
  seedDatabase(pool)
    .then(() => closePool())
    .catch(async (err) => {
      console.error("Seed failed:", err);
      await closePool().catch(() => {});
      process.exit(1);
    });
}
