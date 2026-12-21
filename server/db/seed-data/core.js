import bcrypt from "bcryptjs";

export async function seedCore(ctx) {
  const { ins, Y } = ctx;

  // ---------- Agency settings ----------
  const settings = {
    agency_name: "Trade & Transport Regulatory Authority",
    agency_short: "TTRA",
    agency_tagline: "Licensing, import control and market supervision for motor vehicles and automotive goods.",
    country: "Nepal",
    currency: "NPR",
    currency_symbol: "Rs.",
    support_email: "support@ttra.gov.np",
    support_phone: "+977-1-4200000",
    address: "Tripureshwor, Kathmandu, Nepal",
    public_register_notice: "This register is the authoritative public record of dealer and importer authorisations issued by TTRA. Always verify a licence before you pay a deposit.",
    data_retention_years: "7",
    payment_mode: "demo",
    environment_label: "Demonstration environment",
  };
  for (const [sk, value] of Object.entries(settings)) await ins("settings", { sk, value });

  // ---------- Fee schedule ----------
  const fees = [
    ["FEE-MDL", "Motor Vehicle Dealer Licence — application", "APPLICATION", 25000, "Initial dealer licence assessment fee."],
    ["FEE-UDL", "Used Vehicle Dealer Authorisation — application", "APPLICATION", 18000, "Initial used-vehicle dealer assessment fee."],
    ["FEE-MIR", "Motor Vehicle Importer Registration — application", "APPLICATION", 50000, "Initial importer registration and premises assessment fee."],
    ["FEE-PIP", "Automotive Parts Importer Permit — application", "APPLICATION", 30000, "Initial parts importer permit assessment fee."],
    ["REN-MDL", "Dealer licence renewal", "RENEWAL", 20000, "Annual renewal of a motor vehicle dealer licence."],
    ["REN-UDL", "Used vehicle authorisation renewal", "RENEWAL", 15000, "Annual renewal of a used vehicle dealer authorisation."],
    ["REN-MIR", "Importer registration renewal", "RENEWAL", 40000, "Two-year renewal of an importer registration."],
    ["REN-PIP", "Parts importer permit renewal", "RENEWAL", 25000, "Annual renewal of an automotive parts importer permit."],
    ["PERMIT-VEH", "Vehicle import permit", "PERMIT", 7500, "Fee per consignment of motor vehicles."],
    ["PERMIT-PARTS", "Automotive parts import permit", "PERMIT", 5000, "Fee per consignment of automotive parts."],
    ["INSP-PREM", "Premises inspection fee", "INSPECTION", 8000, "Statutory inspection of licensed premises."],
  ];
  ctx.fee = {};
  for (const [code, name, applies_to, amount, description] of fees) {
    await ins("fee_schedule", { code, name, applies_to, amount, description });
    ctx.fee[code] = amount;
  }

  // ---------- Licence types ----------
  const licenseTypes = [
    {
      code: "MDL",
      name: "Motor Vehicle Dealer Licence",
      applies_to: "DEALER",
      description: "Authorises a business to display, offer for sale and sell new motor vehicles from approved premises.",
      validity_months: 12,
      base_fee: 25000,
      requires_inspection: 1,
      required_documents: [
        "Company registration certificate",
        "PAN / VAT registration certificate",
        "Premises ownership deed or registered lease agreement",
        "Board resolution and authorised signatory list",
        "Bank guarantee or solvency certificate",
        "Tax clearance certificate and audited financial statements",
        "Site layout plan and photographs of premises",
      ],
    },
    {
      code: "UDL",
      name: "Used Vehicle Dealer Authorisation",
      applies_to: "DEALER",
      description: "Authorises a business to buy, display and resell used motor vehicles with verified ownership records.",
      validity_months: 12,
      base_fee: 18000,
      requires_inspection: 1,
      required_documents: [
        "Company registration certificate",
        "PAN / VAT registration certificate",
        "Registered premises lease or ownership deed",
        "Ownership verification and odometer declaration procedure",
        "Bank guarantee or solvency certificate",
      ],
    },
    {
      code: "MIR",
      name: "Motor Vehicle Importer Registration",
      applies_to: "IMPORTER",
      description: "Authorises the holder to apply for vehicle import permits, clear consignments and hold imported stock.",
      validity_months: 24,
      base_fee: 50000,
      requires_inspection: 1,
      required_documents: [
        "Company registration certificate and MOA/AOA",
        "PAN / VAT registration certificate",
        "EXIM code registration certificate",
        "Agency or distribution agreement with the manufacturer",
        "Warehouse ownership deed or registered lease agreement",
        "Bank guarantee and import financing evidence",
        "Product type approval and conformity documents",
      ],
    },
    {
      code: "PIP",
      name: "Automotive Parts Importer Permit",
      applies_to: "IMPORTER",
      description: "Authorises the holder to import automotive spare parts and accessories for commercial supply.",
      validity_months: 12,
      base_fee: 30000,
      requires_inspection: 1,
      required_documents: [
        "Company registration certificate",
        "PAN / VAT registration certificate",
        "EXIM code registration certificate",
        "Supplier authorisation letter",
        "Warehouse details and inventory control procedure",
      ],
    },
  ];
  ctx.lt = {};
  for (const lt of licenseTypes) {
    ctx.lt[lt.code] = await ins("license_types", lt);
  }

  // ---------- Organisations, premises, user accounts ----------
  const hashRegulator = await bcrypt.hash("Officer@12345678", 10);
  const hashAdmin = await bcrypt.hash("Admin@12345678", 10);
  const hashDealer = await bcrypt.hash("Dealer@12345678", 10);
  ctx.hashDealer = hashDealer;

  const orgSeed = [
    {
      key: "AG", code: "ORG-0001", legal_name: "Alfa Green EV Pvt. Ltd.", trade_name: "Alfa Green EV",
      org_type: "DEALER", registration_no: "128844/075/076", pan_vat_no: "609812345",
      incorporated_date: "2019-03-14", email: "info@alfagreen.com.np", phone: "+977-1-4521100",
      website: "https://alfagreen.com.np", address: "Naxal, Ward 1", city: "Kathmandu", province: "Bagmati",
      country: "Nepal", status: "ACTIVE", risk_rating: "LOW",
      profile: {
        business_scope: "Retail sale, distribution and after-sales service of electric passenger vehicles.",
        experience_years: 7, employees: 34, authorised_capital: 80000000, paid_up_capital: 50000000,
        bank_guarantee_no: "NMB/BG/2081/0912", bank_guarantee_amount: 2500000,
        directors: [
          { name: "Rajan Shrestha", designation: "Managing Director", citizenship_no: "12-01-68-04221", share_percent: 55 },
          { name: "Maya Shrestha", designation: "Director", citizenship_no: "12-01-70-11890", share_percent: 45 },
        ],
        compliance_officer: "Nisha Tamang",
      },
    },
    {
      key: "HM", code: "ORG-0002", legal_name: "Himalayan Motors & Imports Pvt. Ltd.", trade_name: "Himalayan Motors",
      org_type: "BOTH", registration_no: "201155/077/078", pan_vat_no: "612447890",
      incorporated_date: "2021-07-08", email: "hello@himalayanmotors.com.np", phone: "+977-61-532200",
      website: "https://himalayanmotors.com.np", address: "Lakeside Road, Ward 6", city: "Pokhara", province: "Gandaki",
      country: "Nepal", status: "ACTIVE", risk_rating: "MEDIUM",
      profile: {
        business_scope: "Import and retail of electric and hybrid passenger vehicles, parts and workshop services.",
        experience_years: 5, employees: 48, authorised_capital: 150000000, paid_up_capital: 90000000,
        bank_guarantee_no: "RBB/BG/2081/0177", bank_guarantee_amount: 5000000,
        directors: [
          { name: "Kiran Gurung", designation: "Managing Director", citizenship_no: "34-01-70-08842", share_percent: 60 },
          { name: "Laxmi Gurung", designation: "Director", citizenship_no: "34-01-72-11005", share_percent: 40 },
        ],
        compliance_officer: "Kiran Gurung",
      },
    },
    {
      key: "EA", code: "ORG-0003", legal_name: "Everest Auto Imports Pvt. Ltd.", trade_name: "Everest Auto Imports",
      org_type: "IMPORTER", registration_no: "229014/078/079", pan_vat_no: "615778234",
      incorporated_date: "2022-02-21", email: "trade@everestimports.com.np", phone: "+977-1-5533120",
      website: "https://everestimports.com.np", address: "Tikathali Industrial Area", city: "Lalitpur", province: "Bagmati",
      country: "Nepal", status: "ACTIVE", risk_rating: "LOW",
      profile: {
        business_scope: "Bulk import and wholesale distribution of electric vehicles and genuine automotive parts.",
        experience_years: 4, employees: 26, authorised_capital: 200000000, paid_up_capital: 120000000,
        bank_guarantee_no: "NIC/BG/2081/0455", bank_guarantee_amount: 8000000,
        directors: [
          { name: "Sabina Maharjan", designation: "Managing Director", citizenship_no: "27-01-72-04412", share_percent: 70 },
          { name: "Prakash Basnet", designation: "Director", citizenship_no: "27-01-74-09931", share_percent: 30 },
        ],
        compliance_officer: "Prakash Basnet",
      },
    },
    {
      key: "KAG", code: "ORG-0004", legal_name: "Kathmandu Auto Gallery Pvt. Ltd.", trade_name: "Kathmandu Auto Gallery",
      org_type: "DEALER", registration_no: "318552/081/082", pan_vat_no: "621004511",
      incorporated_date: "2025-01-16", email: "sales@kathmanduautogallery.com.np", phone: "+977-1-4255770",
      website: "", address: "Teku, Ward 12", city: "Kathmandu", province: "Bagmati",
      country: "Nepal", status: "PENDING", risk_rating: "LOW",
      profile: {
        business_scope: "Retail sale of electric and hybrid passenger vehicles.",
        experience_years: 2, employees: 9, authorised_capital: 30000000, paid_up_capital: 20000000,
        bank_guarantee_no: "SCB/BG/2082/0108", bank_guarantee_amount: 1500000,
        directors: [{ name: "Deepak Bhandari", designation: "Managing Director", citizenship_no: "12-01-78-14002", share_percent: 100 }],
        compliance_officer: "Deepak Bhandari",
      },
    },
    {
      key: "LM", code: "ORG-0005", legal_name: "Lumbini Motors Pvt. Ltd.", trade_name: "Lumbini Motors",
      org_type: "DEALER", registration_no: "155902/076/077", pan_vat_no: "608441229",
      incorporated_date: "2020-05-03", email: "contact@lumbinimotors.com.np", phone: "+977-71-544118",
      website: "", address: "Traffic Chowk, Ward 8", city: "Butwal", province: "Lumbini",
      country: "Nepal", status: "SUSPENDED", risk_rating: "HIGH",
      profile: {
        business_scope: "Sale of new and used passenger vehicles and basic after-sales support.",
        experience_years: 6, employees: 15, authorised_capital: 40000000, paid_up_capital: 25000000,
        bank_guarantee_no: "EBL/BG/2081/0221", bank_guarantee_amount: 2000000,
        directors: [{ name: "Ramesh Yadav", designation: "Managing Director", citizenship_no: "45-01-71-07612", share_percent: 100 }],
        compliance_officer: "Ramesh Yadav",
      },
    },
    {
      key: "SEI", code: "ORG-0006", legal_name: "Sunrise EV Imports Pvt. Ltd.", trade_name: "Sunrise EV Imports",
      org_type: "IMPORTER", registration_no: "294418/082/083", pan_vat_no: "623118907",
      incorporated_date: "2025-06-11", email: "office@sunriseev.com.np", phone: "+977-21-477220",
      website: "", address: "Biratnagar Industrial Estate, Ward 7", city: "Biratnagar", province: "Koshi",
      country: "Nepal", status: "PENDING", risk_rating: "LOW",
      profile: {
        business_scope: "Import of compact electric passenger vehicles and charging accessories.",
        experience_years: 2, employees: 7, authorised_capital: 50000000, paid_up_capital: 30000000,
        bank_guarantee_no: "ADBL/BG/2082/0054", bank_guarantee_amount: 3000000,
        directors: [{ name: "Anita Limbu", designation: "Managing Director", citizenship_no: "18-01-76-08440", share_percent: 100 }],
        compliance_officer: "Anita Limbu",
      },
    },
    {
      key: "GAT", code: "ORG-0007", legal_name: "Gorkha Auto Traders Pvt. Ltd.", trade_name: "Gorkha Auto Traders",
      org_type: "DEALER", registration_no: "092211/068/069", pan_vat_no: "301229844",
      incorporated_date: "2012-09-09", email: "info@gorkhaauto.com.np", phone: "+977-56-522901",
      website: "", address: "Bharatpur Heights, Ward 4", city: "Bharatpur", province: "Bagmati",
      country: "Nepal", status: "REVOKED", risk_rating: "HIGH",
      profile: {
        business_scope: "Sale of new and used vehicles.",
        experience_years: 14, employees: 6, authorised_capital: 20000000, paid_up_capital: 10000000,
        bank_guarantee_no: "Expired", bank_guarantee_amount: 0,
        directors: [{ name: "Dinesh Chettri", designation: "Managing Director", citizenship_no: "33-01-64-02117", share_percent: 100 }],
        compliance_officer: "Dinesh Chettri",
      },
    },
    {
      key: "NPM", code: "ORG-0008", legal_name: "Nepal Prestige Motors Pvt. Ltd.", trade_name: "Nepal Prestige Motors",
      org_type: "DEALER", registration_no: "211870/078/079", pan_vat_no: "614002875",
      incorporated_date: "2022-08-30", email: "sales@prestigemotors.com.np", phone: "+977-1-4412870",
      website: "", address: "Baluwatar, Ward 4", city: "Kathmandu", province: "Bagmati",
      country: "Nepal", status: "ACTIVE", risk_rating: "LOW",
      profile: {
        business_scope: "Certified pre-owned vehicle sales with ownership verification.",
        experience_years: 4, employees: 11, authorised_capital: 60000000, paid_up_capital: 35000000,
        bank_guarantee_no: "NMB/BG/2081/1033", bank_guarantee_amount: 2000000,
        directors: [{ name: "Pooja Shrestha", designation: "Managing Director", citizenship_no: "12-01-75-05210", share_percent: 100 }],
        compliance_officer: "Pooja Shrestha",
      },
    },
  ];

  ctx.org = {};
  ctx.orgData = {};
  for (const o of orgSeed) {
    const { key, code, ...row } = o;
    const id = await ins("organizations", { ...row, org_code: code, created_at: ctx.ts(-430), updated_at: ctx.ts(-5) });
    ctx.org[key] = id;
    ctx.orgData[key] = { ...row, id };
  }

  const premiseSeed = [
    ["AG", "Alfa Green Flagship Showroom", "SHOWROOM", "Naxal, Ward 1", "Kathmandu", "Bagmati", 620, "RENTED"],
    ["AG", "Alfa Green Service & PDI Centre", "SERVICE_CENTER", "Gwarko, Ward 5", "Lalitpur", "Bagmati", 410, "RENTED"],
    ["HM", "Himalayan Motors Lakeside Showroom", "SHOWROOM", "Lakeside Road, Ward 6", "Pokhara", "Gandaki", 850, "OWNED"],
    ["HM", "Himalayan Motors Import Warehouse", "WAREHOUSE", "Pokhara Industrial Corridor, Ward 14", "Pokhara", "Gandaki", 600, "RENTED"],
    ["EA", "Everest Auto Import Warehouse", "WAREHOUSE", "Tikathali Industrial Area", "Lalitpur", "Bagmati", 1200, "RENTED"],
    ["EA", "Everest Auto Corporate Office", "OFFICE", "Pulchowk, Ward 3", "Lalitpur", "Bagmati", 180, "RENTED"],
    ["KAG", "Kathmandu Auto Gallery", "SHOWROOM", "Teku, Ward 12", "Kathmandu", "Bagmati", 300, "RENTED"],
    ["LM", "Lumbini Motors Showroom", "SHOWROOM", "Traffic Chowk, Ward 8", "Butwal", "Lumbini", 450, "RENTED"],
    ["SEI", "Sunrise EV Import Warehouse", "WAREHOUSE", "Biratnagar Industrial Estate, Ward 7", "Biratnagar", "Koshi", 700, "RENTED"],
    ["GAT", "Gorkha Auto Traders Showroom", "SHOWROOM", "Bharatpur Heights, Ward 4", "Bharatpur", "Bagmati", 200, "OWNED"],
    ["NPM", "Nepal Prestige Motors Showroom", "SHOWROOM", "Baluwatar, Ward 4", "Kathmandu", "Bagmati", 350, "RENTED"],
  ];
  for (const [orgKey, name, type, address, city, province, area, ownership] of premiseSeed) {
    await ins("premises", { org_id: ctx.org[orgKey], name, premise_type: type, address, city, province, area_sqm: area, ownership });
  }

  // Regulator users (no organisation)
  const regulators = [
    ["admin@ttra.gov.np", "Aarati Sharma", "SUPER_ADMIN", "+977-1-4200001", hashAdmin],
    ["licensing@ttra.gov.np", "Bikash Adhikari", "LICENSING_OFFICER", "+977-1-4200002", hashRegulator],
    ["inspector@ttra.gov.np", "Sujan Thapa", "INSPECTOR", "+977-1-4200003", hashRegulator],
    ["enforcement@ttra.gov.np", "Rekha Gurung", "ENFORCEMENT_OFFICER", "+977-1-4200004", hashRegulator],
    ["finance@ttra.gov.np", "Dipak Karki", "FINANCE_OFFICER", "+977-1-4200005", hashRegulator],
  ];
  for (const [email, name, role, phone, hash] of regulators) {
    ctx.uid[email] = await ins("users", {
      email, full_name: name, role, phone, password_hash: hash, status: "ACTIVE", org_id: null, created_at: ctx.ts(-720),
    });
  }
  const licenseeUsers = [
    ["admin@alfagreen.com.np", "Rajan Shrestha", "LICENSEE_ADMIN", "AG"],
    ["ops@alfagreen.com.np", "Nisha Tamang", "LICENSEE_STAFF", "AG"],
    ["admin@himalayanmotors.com.np", "Kiran Gurung", "LICENSEE_ADMIN", "HM"],
    ["admin@everestimports.com.np", "Sabina Maharjan", "LICENSEE_ADMIN", "EA"],
    ["imports@everestimports.com.np", "Prakash Basnet", "LICENSEE_STAFF", "EA"],
    ["admin@kathmanduautogallery.com.np", "Deepak Bhandari", "LICENSEE_ADMIN", "KAG"],
    ["admin@lumbinimotors.com.np", "Ramesh Yadav", "LICENSEE_ADMIN", "LM"],
    ["admin@sunriseev.com.np", "Anita Limbu", "LICENSEE_ADMIN", "SEI"],
    ["admin@gorkhaauto.com.np", "Dinesh Chettri", "LICENSEE_ADMIN", "GAT"],
    ["admin@prestigemotors.com.np", "Pooja Shrestha", "LICENSEE_ADMIN", "NPM"],
  ];
  for (const [email, name, role, orgKey] of licenseeUsers) {
    ctx.uid[email] = await ins("users", {
      email, full_name: name, role, org_id: ctx.org[orgKey], password_hash: hashDealer, status: "ACTIVE", created_at: ctx.ts(-420),
    });
  }

  // Sequence counters that should continue after seeded numbers
  ctx.year = Y;
}
