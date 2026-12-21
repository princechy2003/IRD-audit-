# RegTrade 360 — Dealer & Importer Management System
## Complete Feature Report, Research Base and Certification Gap Assessment

| Field | Value |
|---|---|
| Document version | 1.0 |
| Date | 21 December 2026 |
| System | RegTrade 360 (RegTrade 360 — Dealer & Importer Management System) |
| Regulator (fictional) | Trade & Transport Regulatory Authority (TTRA), Nepal |
| Stack | MARN — MariaDB (MySQL), Apollo GraphQL, React 18, Node.js |
| Status | **Demonstration build. Not certified. Not a live government service.** |

> **Important notice.** RegTrade 360 is a demonstration system built to show how a modern dealer and importer management system (DMS/IMS) for a vehicle-trade regulator can work. The regulator, licence numbers, organisations, people, vehicles and payments in this build are fictional. Nothing in this document is a claim of accreditation, certification, empanelment or production approval by any government body. Section 10 lists what a real certification or audit would still require.

---

## 1. Executive summary

RegTrade 360 is a single web platform that connects three groups:

1. **The public** — verify a licence, search the public register, read enforcement notices and file a complaint.
2. **Licensees** — vehicle dealers, importers, and workshop/service licence holders — who apply for and renew licences, request import permits, manage shipments, record vehicle stock and sales, raise VAT invoices, track vehicle registration, manage customers, service jobs, spare parts, suppliers, purchase orders, expenses, staff and compliance obligations.
3. **The regulator (TTRA)** — a role-based workspace for licensing officers, inspectors, enforcement officers, finance officers and super administrators to review applications, decide licences, verify fees, approve import permits, control the customs shipment pipeline, schedule and complete inspections, triage complaints, open and decide enforcement cases, record penalties and appeals, export registers, review the audit trail, manage organisations, users and portal settings.

The build covers the full regulatory lifecycle end to end:

- **Entry control** — organisation registration, due-diligence profile, premises, directors, bank guarantee, documentary evidence.
- **Licensing** — dealer, importer, used-vehicle dealer and workshop licence types with fee payment, inspection precondition, decisions with reasons, conditions, issue, renewal, amendment, suspension, revocation, reinstatement, expiry monitoring and public verification.
- **Import control** — import permits tied to an active importer licence, verified permit fee, HS codes, CIF value, quantity, validity, then a controlled customs shipment workflow (declared → assessed → duty paid → inspected → released) with vehicle intake on release.
- **Market supervision** — risk-ranked inspections, failed-inspection automatic case opening, public complaints, enforcement cases, sanctions that propagate to licences, appeals within 30 days, penalties.
- **Licensee operations** — vehicle inventory and VIN/engine records, sales with VAT and discount maths, registration tracking, customers and leads, service jobs, spare parts, suppliers, purchase orders, expenses, receipts, document vault.
- **Accountability** — append-only audit log for security, regulatory, finance and document events, immutable-style CSV exports with spreadsheet formula neutralisation, notifications, role checks and organisation scoping on the server.

The system implements a strong baseline of security and privacy controls (hashed passwords with bcrypt cost 12, server-side sessions with hashed tokens and `HttpOnly; SameSite=Strict` cookies, lockout after five failed attempts, password policy, Helmet CSP, rate limits, magic-byte upload validation, client-header requirement, role gates, audit trail). It is **not yet a certified government system**: real multi-factor authentication, external identity federation, digital signatures, live payment gateway, external customs and registration integrations, independent penetration testing, formal ISO/IEC 27001 audit, high-availability hosting and backup operations are outside this build. Section 10 gives the gap register and Section 12 gives a realistic certification roadmap.

---

## 2. Research base

The design was informed by a comparative review of regulator portals, dealer/vehicle licensing systems, import-control platforms and recognised security and accessibility standards. The table below records what each source contributed. Where a source is a standard, the issuing body is named; no private or unpublished material is cited.

| Source reviewed | Type | What it informed |
|---|---|---|
| Australian state motor-dealer licensing and public licence registers (e.g. NSW Fair Trading dealer licensing; public register and licence-verification pages) | Regulator benchmark | Public licence verification without sign-in; status wording (active, suspended, cancelled); licence number format; premises and licence-type display. |
| Ghana vehicle-dealer registration system | Regulator benchmark | Dealer and importer registration with company documents, premises and renewal cycles; register of licensed dealers. |
| Jamaica Transport Authority dealer and transporter licensing; public verification of licences | Regulator benchmark | Public verification of licence status; dealer identification and complaint intake. |
| Punjab dealer verification systems (India) | Regulator benchmark | Verification of dealer authorisation and public-facing lookup; dealer code and validity. |
| Oregon DMV and Texas DMV dealer licensing (United States) | Regulator benchmark | Dealer licence types, premises inspection, surety bond / bank guarantee, dealer plates, renewal and enforcement actions, licence search. |
| Ethiopian Food and Drug Authority (EFDA) i-Import system | Import-control benchmark | Import permit request, attached pro-forma/documents, review and approval, permit validity, linkage of permit to import declaration. |
| World Customs Organization — Revised Kyoto Convention; WTO Trade Facilitation Agreement | International trade instruments | Single-window logic, pre-arrival declaration, risk-based inspection, release after duty payment, separation of assessment and release. |
| OWASP Application Security Verification Standard (ASVS) 5.0 | Security standard | Authentication, session management, access control, input validation, file upload, logging and data protection verification categories. |
| NIST SP 800-63B — Digital Identity Guidelines (authenticator assurance) | Security standard | Password length over composition, breached/common-password screening, throttling and lockout, neutral password guidance, re-authentication. |
| ISO/IEC 27001:2022 and ISO/IEC 27002:2022 | Management-system standard | Information security management system (ISMS) structure, Annex A control themes (organisational, people, physical, technological), risk treatment and audit evidence. |
| WCAG 2.2 (W3C) | Accessibility standard | Landmarks, skip link, focus states, form labels, error identification, contrast, keyboard operation, touch targets, responsive layout and reduced-motion handling. |
| Nepal Electronic Transactions Act, 2063 (2008) and Electronic Transactions Rules | National law (reference) | Recognition of electronic records and signatures; why a real production system needs lawful electronic signature and record-retention controls. |
| Nepal Privacy Act, 2075 (2018) and Right to Information Act, 2064 (2007) | National law (reference) | Purpose limitation, data minimisation, public register transparency, retention and disclosure policy. |

### 2.1 Research findings that shaped the design

1. **Public verification is a first-class feature, not a page.** Mature jurisdictions let anyone confirm a licence in seconds using a licence number, with no account. RegTrade 360 therefore exposes `verifyLicense(licenseNo)` publicly (through a filtered database view that never exposes internal columns) and a searchable public register. Verification returns status, holder, licence type, issue and expiry dates, conditions, and a status reason for suspended or revoked licences.
2. **Licence status has consequences that must propagate.** When a licence is suspended or revoked, the licensee must be unable to trade or obtain new import permits. In this build, sanctions update the licence and organisation status, block new permit approval, and surface warnings across the licensee workspace.
3. **Import control is a chain, not a single approval.** Permit approval is only meaningful when followed by declaration, customs assessment, duty payment, inspection and release. The build models each step with its own state, evidence and audit entry, and creates vehicle stock only after release.
4. **Fees must never be marked paid by the browser.** Mature systems separate the payer's declaration from the regulator's verification. The build has `PENDING → VERIFIED` (or `REJECTED`) payment states; only finance staff verify payments, and a permit or licence decision that requires a verified fee is blocked until it is verified. The demonstration `payFee` mutation simulates the gateway and is clearly labelled as demo mode.
5. **Enforcement needs due process.** Warning, suspension and revocation must carry reasons, appeal rights and time limits. The build records reasons on every decision, opens cases automatically after a failed inspection, merges complaints into cases, records case actions, allows an appeal within 30 days of a decision, and keeps a full audit trail.
6. **Security failures in similar systems are rarely exotic.** Broken access control (horizontal and vertical), weak session handling, unrestricted uploads and missing audit trails dominate real incident reports. The build therefore scopes every licensee query to the session's organisation, checks role on every regulator mutation, keeps sessions server-side, validates uploads by magic bytes, and logs regulated events.
7. **Accessibility and plain language are legal requirements in many jurisdictions.** The interface uses semantic landmarks, labelled fields, visible focus rings, a skip link, adequate contrast, large touch targets, plain-English status labels, and responsive layouts down to mobile widths.

---

## 3. Solution architecture

### 3.1 Stack (MARN)

| Layer | Technology | Notes |
|---|---|---|
| Database | MariaDB 11.4 (MySQL-compatible, InnoDB, `utf8mb4`) | 27 relational tables, 1 public view, foreign keys, indexes, `JSON` columns for flexible profile/document metadata. |
| Data access | `mysql2/promise` connection pool | Parameterised SQL throughout; transactions for multi-step mutations (licence issue, payment verification, case decisions). |
| API | Node.js 20+, Express 4, Apollo Server 4 | Single `/graphql` endpoint; REST only for uploads, document download and CSV export. |
| Client | React 18, Vite 6, Apollo Client 3, React Router 6 | Single-page app served from `client/dist` by the Express server, with SPA history fallback. |
| Charts / UI | Hand-built SVG charts and design system | No heavy UI framework; forest green / cream / gold visual identity; inline SVG icon set (~70 icons). |
| Security middleware | Helmet (CSP, frame, referrer, HSTS), `express-rate-limit`, `cookie-parser`, `multer`, `bcryptjs` | CSP allows self-hosted assets only; rate limits on GraphQL, login/GraphQL abuse, export and upload routes. |

### 3.2 Runtime topology

```
                         ┌──────────────────────────────────────────────┐
                         │            Browser (public / licensee /       │
                         │            regulator React SPA)               │
                         │  Apollo Client · x-rt-client: web header      │
                         │  HttpOnly rt_session cookie                   │
                         └──────────────────────┬───────────────────────┘
                                                │ HTTPS (TLS terminates at proxy in production)
                         ┌──────────────────────▼───────────────────────┐
                         │        Node.js + Express + Apollo Server      │
                         │  Helmet CSP · rate limits · CORS same-origin  │
                         │  /graphql · /api/upload · /api/documents/:id  │
                         │  /api/export/:type · static SPA (client/dist) │
                         └──────────┬───────────────────┬───────────────┘
                                    │                   │
                     ┌──────────────▼──────┐   ┌────────▼─────────────────┐
                     │  MariaDB 11.4        │   │  Local file storage       │
                     │  regtrade360         │   │  .data/uploads (private)  │
                     │  27 tables + 1 view  │   │  random stored names      │
                     └──────────────────────┘   └──────────────────────────┘
```

### 3.3 Three surfaces, one codebase

| Surface | URL prefix | Layout | Access |
|---|---|---|---|
| Public portal | `/`, `/verify`, `/register`, `/complaints`, `/apply` | `PublicLayout` (marketing header, public nav, footer with agency settings) | Anonymous |
| Authentication | `/login` | Split hero + sign-in card + demo account quick-fill | Anonymous; signed-in users are redirected to their workspace |
| Licensee workspace | `/app/*` | `AppLayout` (role sidebar, notifications, top bar, account menu) | Any active licensee user (`LICENSEE_ADMIN`, `LICENSEE_STAFF`) |
| Regulator workspace | `/regulator/*` | `AppLayout` (regulator navigation) | Regulator roles only; licensee users are redirected to `/app` |

Route guards (`RequireWorkspace` in `client/src/App.jsx`) redirect unauthenticated users to `/login` with the intended path, and cross-redirect regulator and licensee users to the correct workspace.

### 3.4 Repository layout (application)

```
server/
  index.js                 Express app, Helmet CSP, rate limits, upload/download/export routes, SPA fallback
  export.js                CSV builders (per role scope, formula-injection neutralisation)
  pool.js                  MariaDB pool
  db/schema.sql            DDL: 27 tables + v_public_licenses view
  db/setup.js, seed.js     Database creation and deterministic seed
  db/seed-data/            Demo organisations, vehicles, permits, cases, users
  graphql/typeDefs/        common, licensee, regulator, root
  graphql/resolvers/       public, licensing, imports, inventory, operations, compliance, admin, types
  lib/helpers.js           Validation, fail codes, audit writer, notifications, transactions
client/
  src/App.jsx              Router and guards
  src/apollo.js            Apollo Client (same-origin credentials, x-rt-client header)
  src/styles.css           Design system, responsive and print styles
  src/context/AuthContext.jsx   Session bootstrap, login state, role helpers
  src/components/          ui.jsx, Icons.jsx, Charts.jsx, DocumentPanel.jsx, VerifyPanel.jsx, PublicLayout.jsx, AppLayout.jsx
  src/pages/               Public pages, Licensee pages (12), Regulator pages (11)
  src/lib/                 format.js, perms.js, download.js
docs/
  RegTrade360-Feature-Report.md   This report
```

### 3.5 Data model

The schema (`server/db/schema.sql`) contains these tables and one view:

| Group | Tables |
|---|---|
| Registry & access | `settings`, `organizations`, `premises`, `users`, `sessions`, `notifications`, `audit_logs` |
| Licensing | `license_types`, `applications`, `licenses`, `fee_schedule`, `payments`, `inspections` |
| Import control | `import_permits`, `shipments` |
| Dealer operations | `vehicles`, `customers`, `sales`, `inquiries`, `suppliers`, `purchase_orders`, `service_jobs`, `spare_parts`, `expenses` |
| Enforcement | `complaints`, `cases`, `case_actions` |
| Documents | `documents` (polymorphic: entity type + entity ID, organisation scoped) |
| Public projection | `v_public_licenses` (whitelisted columns for public register and verification) |

Design choices:

- **Organisation scoping everywhere.** Every operational row carries `org_id`; licensee resolvers derive the organisation from the session, never from client input.
- **Race-safe numbering.** Human-readable references (`APP-2026-0011`, `TTMP-...`, `TTRA-MDL-2026-0001`, `INV-...`, `TTRA/CMP/...`) use a transactional sequence helper to avoid duplicates under concurrency.
- **Money as `DECIMAL`.** Amounts are stored as decimal and returned as numbers; the client formats them in NPR (`Rs.`) with Indian-style grouping.
- **Flexible profile data.** `organizations.profile` and a few other columns are JSON for directors, bank guarantee, business scope and audit metadata that vary by licence type.
- **Foreign keys** protect referential integrity (e.g. deleting a vehicle is blocked when sold; spare parts can be soft-deleted).
- **Audit log** stores actor, role, action, entity, description, IP, user agent and JSON metadata with an index on `(created_at)` and `(entity_type, entity_id)`.

---

## 4. Roles and access control

### 4.1 Roles

| Role | Workspace | Main capabilities |
|---|---|---|
| `SUPER_ADMIN` | Regulator | Everything a regulator officer can do, plus: create regulator accounts, reset passwords, suspend/reactivate users, edit agency settings, delete documents. |
| `LICENSING_OFFICER` | Regulator | Review applications, request information, approve/reject, issue and renew licences, suspend/revoke/reinstate with reasons, review and decide permit applications, record shipment customs steps, view reports and audit. |
| `INSPECTOR` | Regulator | Schedule inspections, record outcomes and findings; failed inspections automatically open an enforcement case; view premises, licences, reports. |
| `ENFORCEMENT_OFFICER` | Regulator | Triage complaints, open cases, add case actions, decide cases (warning, penalty, suspension, revocation), resolve appeals. |
| `FINANCE_OFFICER` | Regulator | Verify or reject payments, view receipts and revenue, maintain the fee schedule, view financial reports and exports. |
| `LICENSEE_ADMIN` | Licensee | Full licensee workspace: applications, permits, shipments, inventory, sales, registration, customers, service, supply, finance, compliance, staff accounts, organisation profile. |
| `LICENSEE_STAFF` | Licensee | Operational licensee workspace without staff administration. |

### 4.2 Access-control design

- **Authentication** — server-side sessions. A random 32-byte token is stored in `sessions` as a SHA-256 hash; the raw token is sent only in the `rt_session` cookie with `HttpOnly`, `SameSite=Strict`, `Path=/`, and `Secure` when running behind HTTPS. Sessions expire after inactivity and are revoked on logout, password reset, password change (other sessions) and account suspension.
- **Client header** — `/graphql` and `/api/upload` require `x-rt-client: web`. This is a CSRF-resilience and scraping-friction measure, not a substitute for authentication. The SPA sends it on every Apollo request and upload.
- **Authorisation** — every resolver calls `requireUser`, `requireRole` or an organisation-scope helper. Licensee resolvers never accept `orgId` from the caller; they read `ctx.user.orgId`. Regulator resolvers check the specific role needed for the action (e.g. only finance or super admin can verify payments).
- **UI gating** — `client/src/lib/perms.js` exposes `can(user, key)` for licence-related actions so buttons hide when the role lacks the right. Hidden buttons are convenience only; the server is the authority.
- **Public projections** — the public register reads `v_public_licenses`, which excludes internal notes, user IDs and documents. Public mutations (complaint submission, registration) are rate-limited and validated.
- **Reviewer note** — the super admin can reset or suspend every non-super-admin account. Super-admin accounts are protected from management by other super admins through the UI; in production this should be tightened with dual control and separation of duties (see Gap G-07).

---

## 5. Functional feature catalogue

### 5.1 Public portal

| Feature | What it does |
|---|---|
| Home page | Plain-language explanation of the regulator's role, live public statistics (active licences, licensed dealers/importers, vehicles, enforcement actions) from `publicStats`, quick verification box, service cards, latest notices, demo disclaimer. |
| Verify a licence (`/verify`) | Enter a licence number (or pick a sample in demo mode) and get an instant result: **Valid licence**, **Suspended**, **Revoked**, **Expired** or **Not found**, with holder name, organisation type, licence type, issue/expiry dates, conditions, status reason and public register notice. |
| Public register (`/register`) | Searchable, filterable list of licences from `publicLicenses(search, type, status)` with type and status filters; shows status, holder, location, validity and links to verification. |
| Complaints (`/complaints`) | File a complaint without an account (name, contact, subject, category, description, optional evidence reference); receive a reference number; track status with reference + email via `trackComplaint`. Clear guidance on emergencies and privacy. |
| Apply for a licence (`/apply`) | Public registration/application entry that creates an applicant organisation and an administrator account (name, email, phone, password with strength rules, organisation type, legal name, registration/PAN, address), then lands the user in their workspace to complete the application. |
| Public settings | Agency name, short name, tagline, support email/phone, address, register notice, environment label, currency, retention years — maintained in regulator settings and rendered across the public site and footer. |

### 5.2 Account and security (all users)

| Feature | What it does |
|---|---|
| Sign-in | Email + password, generic error messages (no account enumeration), visible lockout state, demo quick-fill accounts on the login card. |
| Lockout | Five failed attempts lock the account for 15 minutes; failed and blocked attempts are written to the audit log with IP and user agent. |
| Password policy | Minimum 12 characters using at least three character types; rejects name, email local part, common words and sequences (`password`, `123456`, `qwerty`, `letmein`, `welcome`); rejects reuse of the current password. Enforced server-side and guided in the UI. |
| Change password | Account menu (avatar) → Change password, available to every role; verifies current password and signs out other sessions. |
| Profile | Licensee users update their own name and phone in Team & access; the name appears on audit entries and documents. |
| Notifications | In-app bell with unread count, severity colours and mark-one / mark-all read; links jump to the related record (application, permit, payment, inspection, case, complaint). Polls every 60 seconds. |
| Session handling | Server-side session lookup on every request; expired or revoked sessions fail closed with `UNAUTHENTICATED`; logout deletes the session row and clears the cookie. |

### 5.3 Licensee workspace (`/app`)

| Page | Features |
|---|---|
| **Dashboard** | Organisation summary, licence health, expiring-soon warnings, action tiles (draft applications, pending fees, open permits, inspections, cases), recent notifications and quick links. Suspended/revoked organisations see a prominent banner explaining that trading must stop and pointing to compliance and appeal rights. |
| **Licensing** | List of applications and licences with status. Create a draft application (licence type, change type — new/renewal/amendment, premises, director and business-scope data), edit and save drafts, attach documents, pay the application fee (demo gateway), submit when the fee is verified, respond to information requests, resubmit, withdraw drafts, view decision reasons and conditions, request renewal or amendment. Application detail shows fee status, inspection status, decision history and document panel. |
| **Import permits** | List of import permits with status, validity, importer licence link, CIF value and quantity. Create a draft permit for an active importer licence (HS code, description, make/model, quantity, unit CIF value, currency, origin country, pro-forma reference, expected shipment), pay permit fee, submit, respond to info requests, resubmit; open a permit to view its linked shipment and documents. |
| **Shipments (within permits)** | View shipment state and details created by the licensing officer; attach shipment documents (invoice, packing list, bill of lading, certificate of origin). Vehicles received after customs release appear in inventory. |
| **Inventory** | Vehicle stock list with stock code, make, model, variant, year, VIN, engine number, colour, source (local/imported), cost and selling price, status (available/reserved/sold) and permit link. Add, edit and delete unsold vehicles with VIN validation; filter by status and search. |
| **Sales & registration** | Create a sale from an available vehicle and a customer: sale price, discount, tax computed at 13% VAT, payment mode, notes. On creation the vehicle is marked sold and an invoice number is issued. Update vehicle registration (status, registration number, registration date). Filter and search invoices. |
| **Customers & leads** | Customer directory (individual/company, phone, email, address, PAN/VAT, ID reference, notes) and sales enquiries/leads with source, vehicle interest, status and follow-up. |
| **Service & spare parts** | Workshop job cards (customer, vehicle, complaint, job type, status, labour and parts, cost, technician, dates) and spare parts stock (part number, name, category, make/model fitment, quantity, reorder level, prices) with add/edit/delete. |
| **Supply & purchasing** | Suppliers directory (name, contact, address, PAN/VAT, category) and purchase orders (supplier, items, quantity, unit cost, expected date, status) to support imported/local sourcing. |
| **Finance** | Payments list with status (pending, verified, rejected), payable type, amount, method, receipt and verifier. Pay pending fees via the demo gateway. Record expenses (category, description, amount, date, mode, reference) and delete where allowed. Cookie-sale VAT summary. |
| **Compliance** | Read-only view of the organisation's inspections (outcome, findings, corrective actions), complaints made against it, enforcement cases (type, status, decision, penalty, appeal status) and licence conditions. Shows due-process status for appeals. |
| **Team & access** | Licensee administrators invite staff (name, email, phone, role `LICENSEE_STAFF` or `LICENSEE_ADMIN`, temporary password), suspend/reactivate staff, reset staff passwords, and view the team list. Every user can edit own profile and change password. Staff see a read-only note. |
| **Organisation profile** | Legal name, trade name, organisation code, type, registration number, PAN/VAT, incorporation date, contact, address, directors with share percentages, bank guarantee, business scope, registered premises, licences and supporting documents. |

### 5.4 Regulator workspace (`/regulator`)

| Page | Features |
|---|---|
| **Dashboard** | Live oversight counts (pending and under-review applications, active licences, expiring soon, permits under review, scheduled inspections, open cases, new complaints, pending payments, revenue collected, licensed organisations, dealers, importers, vehicles), status charts, revenue trend, queues and shortcuts into work items. |
| **Applications & licences** | Two tabs. **Applications:** filter by status/type/search, open an application detail with applicant profile, fee status, inspection status, documents, decision panel. Actions: start review, request information (reason needed), approve (issues licence and creates the licence record + conditions), reject (reason needed), withdraw. **Licences:** filter by status/type/search; view holder, scope, dates, conditions and status reason; suspend, revoke, or reinstate with a mandatory reason. Every action writes audit and notifies the organisation. |
| **Import permits & customs** | Permit queue with filters; open a permit to see importer licence, goods, HS code, values, quantities, validity, fee and documents. Actions: start review, request information, approve (requires verified permit fee and an active importer licence), reject. Once approved, customs steps can be recorded on the shipment: **Declared → Assessed → Duty paid → Inspected → Released** (and held/rejected where needed); release records vehicles received against the permit and makes them available for intake. |
| **Inspections** | Schedule an inspection (type, organisation/licence, date/time, inspector, notes), list with status and outcome, open an inspection to record outcome (passed, passed with conditions, failed), score and findings; a failed outcome opens an enforcement case automatically and notifies the licensee. |
| **Enforcement** | Three areas: complaints inbox (triage, assign, resolve/dismiss/close with resolution text, open a case from a complaint), cases list/detail (case type, subject, linked organisation/licence/complaint, status, actions log, decision with sanction, penalty amount and appeal status), and sanctions/appeals (decide, resolve appeal, reinstate licence). Case decisions update licence status where the sanction requires it. |
| **Finance** | Payments list with filters and detail: verify a pending payment (issues receipt number, marks verified, notifies payer) or reject with reason. Fee schedule maintenance (licence type / permit / inspection / renewal fees, unit, amount, active flag). Revenue summary. |
| **Reports & exports** | Analytics dashboard (licences, applications by status, permits by status, inspections by outcome, vehicle stock, registration status, complaints, cases and appeals, payments by status/type, organisations by type, revenue trend) plus 11 CSV register extracts (licences, applications, permits, payments, inspections, complaints, cases, vehicles, sales, organisations, audit). |
| **Audit trail** | Search and filter the audit log by action (100+ action codes), free-text search, limit (100/200/500); row detail shows actor, role, entity, IP address, user agent and structured JSON metadata with copy-to-clipboard; CSV export. |
| **Organisations** | Directory of every organisation (active, pending, suspended, revoked) with type, location, contact, active licence count, risk rating and status; detail modal shows identity, directors with shareholding, bank guarantee, premises and full licence history. |
| **Users & access** | Tabs for regulator and licensee accounts with role/status filters. Super admin can create regulator accounts (role-specific), reset passwords (with audit and session revocation) and suspend/reactivate. Other roles see a read-only view. |
| **Settings** | Edit agency name, public register notice, tagline, support email/phone, office address and records retention years. Read-only deployment profile (environment label, payment mode, currency, country) and a checklist of active security controls. Super admin only; other roles read-only. |

### 5.5 Cross-cutting features

| Feature | Details |
|---|---|
| Document vault | `DocumentPanel` embeds on organisations, applications, permits, inspections, cases, vehicles and sales. Uploads go to `POST /api/upload` with `file`, `entityType`, `entityId`, `documentType`; the server checks the magic bytes for PDF/PNG/JPEG/WebP, enforces a 10 MB limit, stores the file under a random name outside the web root, records org ownership, and writes an audit entry. Downloads are streamed through `GET /api/documents/:id` after an access check; super admins can delete. |
| CSV export | `GET /api/export/:type` with 11 types. Regulator roles receive jurisdiction-wide data; licensee organisations receive only their own rows. UTF-8 with BOM for Excel, CRLF line endings, and any text cell beginning with `=`, `+`, `-` or `@` is prefixed to neutralise spreadsheet formula injection. Exports are rate-limited and audited. |
| Audit trail | Server-written entries for sign-in success/failure/block, lockout, logout, registration, application lifecycle, licence lifecycle, payment made/verified/rejected/invoiced, permit lifecycle, shipment steps, vehicle/sale/registration changes, inspection scheduling/completion, complaint and case actions, appeals, document upload/download/delete, exports, settings, user management and fee changes. |
| Notifications | Targeted in-app notices to organisations, role groups or individual users on decisions, info requests, payments, inspections, case actions, account changes. |
| Transactional integrity | Multi-step mutations (approve application → issue licence → payment/receipt linkage; case decision → licence status change) run in SQL transactions so a partial write cannot occur. |
| Formatting and time | Dates displayed in a consistent day-month-year format; money in NPR; timestamps stored in UTC. Status labels are plain-English title case via `titleCase`. |
| Demo mode | Environment label, amber "DEMO" chips and banners mark the build as a demonstration. `PAYMENT_MODE=demo` means `payFee` simulates a successful gateway response; no real money moves. |

---

## 6. Core regulatory workflows

### 6.1 Licence application lifecycle

```
DRAFT ──submit──▶ SUBMITTED ──start review──▶ UNDER_REVIEW
  ▲                  │                          │
  │                  │ (officer requests info)  ├──▶ INFO_REQUESTED ──resubmit──▶ SUBMITTED
  │                  ▼                          ├──▶ APPROVED  (licence issued, licence no. TTRA-XXX-YYYY-NNNN)
  └──withdraw── WITHDRAWN                       └──▶ REJECTED  (reason recorded, notified)
```

Preconditions enforced by the server:

- An application can be submitted only when the application fee payment is **verified**.
- For licence types that require an inspection, approval requires a **passed** inspection linked to the application (or an existing valid premises inspection where the rules allow), in addition to the verified fee.
- An organisation that is suspended or revoked cannot obtain a new licence until the status is remedied.
- Every transition writes a timestamped audit entry, sets a reason where required, notifies the organisation, and records the officer.

### 6.2 Licence lifecycle and sanctions

```
ACTIVE ──suspend (reason)──▶ SUSPENDED ──reinstate (reason)──▶ ACTIVE
   │                              │
   └──revoke (reason)──▶ REVOKED ◀┘          ACTIVE ──expiry──▶ EXPIRED (computed)
```

- Renewal creates a new application of type `RENEWAL` linked to the existing licence; on approval the licence validity is extended/replaced and the old record reflects history.
- Amendments are recorded against the licence with their own application type.
- Suspension or revocation updates the licence and the organisation status; new permit approvals for the organisation are blocked; the licensee sees a banner explaining that trading must stop and how to appeal.
- Expiry is computed from `expires_at` and surfaced as `daysToExpiry`; licences within 45 days of expiry appear in "expiring soon" counts and reports.
- Public verification returns the current status, conditions and the public status reason for suspended/revoked licences.

### 6.3 Import permit and customs shipment chain

```
Permit:   DRAFT ──relation to ACTIVE importer licence + verified fee──▶ SUBMITTED
          SUBMITTED ──▶ UNDER_REVIEW ──▶ APPROVED / REJECTED / INFO_REQUESTED ──▶ SUBMITTED

Shipment: PENDING ──DECLARED──▶ DECLARED ──ASSESSED──▶ ASSESSED ──DUTY_PAID──▶ DUTY_PAID
          ──INSPECTED──▶ INSPECTED ──RELEASED──▶ RELEASED
```

Rules enforced by the server:

- A permit can be created only by an organisation holding an **active importer licence**; the permit stores the licence reference, importer details, HS code, goods description, make/model, quantity, unit CIF value, total CIF value, currency, origin country, pro-forma reference and expected shipment date.
- Permit submission requires a **verified** permit fee. Approval is blocked if the importer licence is suspended, revoked or expired at the time of the decision.
- A shipment is created against an approved permit. Customs steps must occur in order; the server rejects out-of-sequence jumps (for example releasing before duty is paid).
- Release records the quantity received and creates/activates vehicle intake records linked to the permit so the importer can complete VIN, engine number and pricing, and then sell or register them.
- Hold/reject branches are available to the licensing officer with a reason, and activity is written to the audit trail.

### 6.4 Inspection workflow

```
SCHEDULED ──complete (outcome)──▶ COMPLETED (PASSED | PASSED_WITH_CONDITIONS | FAILED)
```

- Inspections can be scheduled against an application (pre-licensing), a licence (routine/risk-based) or a complaint/case.
- The inspector records an outcome, score and findings. `FAILED` automatically opens an enforcement case linked to the organisation and licence, notifies the licensee, and is visible on the regulator dashboard.
- Inspection history is visible to the licensee in Compliance and to officers on the application/licence/org record.

### 6.5 Complaints, cases, sanctions and appeals

```
Complaint: NEW ──triage──▶ UNDER_REVIEW / ASSIGNED ──▶ RESOLVED | DISMISSED | CLOSED
                                 └──open case──▶ Case

Case: OPEN ──investigate──▶ INVESTIGATING ──decision──▶ DECIDED ──appeal within 30 days──▶ APPEALED ──▶ CLOSED/REINSTATEMENT
```

- Anyone can file a complaint publicly and track it with a reference number and email; complainants are notified at key steps.
- Enforcement officers triage and resolve complaints, and can open a case from a complaint (or directly from a failed inspection).
- A case records case type, subject, linked organisation and licence, priority, actions (dated notes with actor), decision (warning, fine/penalty, suspension, revocation), penalty amount, and appeal status.
- Sanction decisions that suspend or revoke a licence update the licence and organisation immediately through the transactional decision handler.
- Licensees may file an appeal within 30 days of a decision. Appeals are resolved by the enforcement officer or super admin with an outcome note, which can reinstate a licence.
- All complaint/case/appeal events are audited and visible to the subject organisation in Compliance (read-only).

### 6.6 Payment and revenue workflow

```
FEE INVOICED (PENDING) ──payer pays (demo gateway)──▶ PENDING with transaction reference
PENDING ──finance verifies──▶ VERIFIED (receipt number issued, payer notified)
PENDING ──finance rejects (reason)──▶ REJECTED (payer notified, fee remains due)
```

- Payable types include application fee, renewal fee, permit fee, inspection fee, penalty and others defined in the fee schedule.
- Fees are raised by the licensing workflow (not typed by the payer). The payer can only pay an invoice that belongs to their organisation.
- Only `FINANCE_OFFICER` or `SUPER_ADMIN` can verify or reject; verification and rejection require reasons where applicable and are audited.
- Revenue dashboards count verified payments only; pending amounts are shown separately.

---

## 7. Security, privacy and compliance controls

### 7.1 Implemented controls

| Area | Control in RegTrade 360 | Evidence / location |
|---|---|---|
| Authentication | Server-side sessions; bcrypt cost 12; generic login errors; lockout after 5 failed attempts for 15 minutes; password policy (12+ chars, 3 character types, blocklist, name/email checks); forced change guidance for admin-created accounts. | `server/graphql/resolvers/public.js`, `admin.js`, `server/lib/helpers.js` |
| Session security | 256-bit random session token, only SHA-256 hash stored in DB; `HttpOnly`, `SameSite=Strict`, `Secure` under HTTPS; idle expiry; revocation on logout, reset, suspension, password change. | `server/lib/helpers.js`, `server/index.js` |
| Access control | Role checks on every resolver; organisation scope derived from session; regulator/licensee route separation; UI hides unavailable actions; public data only via whitelisted view. | `server/graphql/resolvers/*.js`, `client/src/App.jsx`, `client/src/lib/perms.js` |
| Input validation | Server-side validators for strings, emails, dates, enums, numbers, IDs; GraphQL type validation; parameterised SQL everywhere (no string-concatenated SQL); explicit limits on text lengths. | `server/lib/helpers.js`, resolvers |
| Transport and headers | Helmet: Content-Security-Policy allowing self only (scripts, styles, images, connect), `X-Frame-Options`/`frame-ancestors 'none'`, `X-Content-Type-Options`, Referrer-Policy, HSTS behind HTTPS, `X-Powered-By` removed. Same-origin CORS; `x-rt-client: web` required on `/graphql` and `/api/upload`. | `server/index.js` |
| Abuse resistance | Rate limits on `/graphql` (per IP), login attempts, public complaint submissions, CSV exports and uploads; request body size limits; multer file size limit 10 MB. | `server/index.js`, `public.js` |
| File upload security | Magic-byte check for PDF/PNG/JPEG/WebP (not just MIME/extension); random stored filenames; private upload directory outside static root; access-checked download route; org ownership check; audit on upload/download/delete. | `server/index.js` |
| Audit logging | Append-only `audit_logs` written by the server; includes actor, role, action, entity, description, IP, user agent, JSON metadata; regulator-only query and export; no update/delete mutation exists. | `server/lib/helpers.js`, `server/export.js`, `regulator/Audit.jsx` |
| Export safety | Role-scoped data; spreadsheet formula-injection neutralisation for cells starting with `= + - @`; BOM + CRLF; rate-limited; logged. | `server/export.js` |
| Privacy by design | Public register projection excludes personal contact details of directors and internal notes; verification returns only licence-level information; documents are never public; complainants' contact details are visible only to regulator officers. | schema, `public.js`, `export.js` |
| Error handling | Generic errors to clients; no stack traces; validation failures carry clear, non-sensitive messages; server logs kept operational. | `helpers.js`, `index.js` |
| Accessibility | Semantic landmarks (`header`, `nav`, `main`, `footer`), skip link, labelled inputs, `aria-label` on icon buttons, visible focus styles, keyboard-operable modals, colour contrast, responsive breakpoints, print styles. | `client/src/styles.css`, components |
| Demonstration labelling | Persistent demonstration-environment banner on the public site and login, DEMO chip in workspaces, environment label in settings, disclaimers in footer and report. | `PublicLayout.jsx`, `AppLayout.jsx` |

### 7.2 Standards mapping (summary)

| Standard / framework | Relevant areas | Status in this build |
|---|---|---|
| **OWASP ASVS 5.0** | V2 Authentication, V3 Session management, V4 Access control, V5 Validation, V6 Cryptography, V7 Error handling, V8 Data protection, V9 Communications, V10 Malicious code, V12 Files/resources, V16 Logging | Substantially met for a single-server demo: strong password rules, server-side hashed sessions, lockout, role/scoping checks, parameterised queries, CSP, magic-byte uploads, audit trail. **Not met:** MFA, breached-password service check, HSTS at the app edge (depends on TLS terminator), fine-grained rate limiting per account, log tamper-evidence, secrets management, security regression tests. |
| **NIST SP 800-63B** (IAL/AAL) | Password length and screening, throttling, look-up secrecy, re-authentication, session secrets | Meets Level AAL1-style single-factor practices (length over composition, blocklist, lockout, generic errors, session revocation). **Not met:** AAL2 MFA, phishing-resistant authenticators, risk-based re-authentication, verified identity proofing (IAL2). |
| **ISO/IEC 27001:2022** | Organisational, people, physical and technological controls; ISMS governance | Technical controls partially align (access control, logging, cryptography, secure development basics). **Not met:** formal ISMS scope, risk assessment and treatment, asset inventory, supplier security, incident management process, business continuity, internal audit, management review, documented policies, background-checked staff, physical security. Certification requires an accredited external audit of the whole management system — not a software property. |
| **WCAG 2.2 AA** | Perceivable, operable, understandable, robust | Designed to follow AA: landmarks, labels, focus visible, skip link, contrast, target sizes, status text not by colour alone, responsive layout. **Not verified:** no formal accessibility audit with assistive technology; some complex tables/charts may need screen-reader review; no dedicated high-contrast/zoom testing record. |
| **Nepal Electronic Transactions Act 2063 / Rules** | Legal recognition of electronic records and signatures; retention | Electronic records, audit trails and role attribution are implemented. **Not met:** lawful digital signature (e.g. issuer-signed licence certificates), trusted timestamping, certificate authority integration. |
| **Nepal Privacy Act 2075 / RTI Act 2064** | Purpose limitation, consent, minimisation, retention, public disclosure | Data minimisation in public projections, retention setting (default 7 years), role-based access, no third-party trackers or analytics. **Not met:** formal privacy impact assessment, published privacy policy and data subject request workflow, documented retention/erasure jobs. |
| **WCO Revised Kyoto Convention / WTO TFA** (trade facilitation) | Advance declaration, risk management, single window, release separation | Shipment chain models declaration, assessment, duty, inspection and release with sequencing and audit. **Not met:** external customs/ASYCUDA integration, electronic single window, duty calculation engine, trader/agent credentials. |

---

## 8. Certification and compliance gap register

This section lists what a real government certification, accreditation or security audit would still require. Each gap has an ID, risk level (High / Medium / Low) and a recommended remediation. The status column reflects this demonstration build only.

### 8.1 Identity, authentication and access

| ID | Gap | Risk | Remediation required |
|---|---|---|---|
| G-01 | No multi-factor authentication. Sign-in is password-only. | High | Add TOTP/WebAuthn second factor for all regulator roles and licensee admins; require MFA for finance verification and sanction decisions; follow NIST 800-63B AAL2. |
| G-02 | No national identity or government SSO federation. | Medium | Integrate with the government identity provider / civil servant directory (SAML 2.0 or OIDC), with role provisioning from HR or the authority's IdP. |
| G-03 | No identity proofing for licensee sign-up. | Medium | Verify PAN/VAT and company registration against the company registry; verify director citizenship/ID documents manually or through an integration; record verification evidence on the organisation profile. |
| G-04 | Password reset is admin-driven with a temporary password shared out of band. | Medium | Add self-service reset via verified email/SMS one-time link, or force a password change at first sign-in; expire temporary passwords. |
| G-05 | No breached-password screening. | Medium | Integrate a k-anonymity breach check (e.g. Have I Been Pwned Passwords range API) at registration and change, with a documented decision on offline lists. |
| G-06 | Lockout is account-based only; distributed attempts could lock users out deliberately or evade per-account limits. | Medium | Add per-IP and per-account progressive throttling, CAPTCHA on public forms, monitoring and alerting. |
| G-07 | Super-admin actions lack dual control and there is only one admin tier for sensitive operations. | High | Enforce maker–checker for sanctions, licence revocations, payment verification above a threshold and fee changes; log privileged actions in a separate protected channel; review admin accounts periodically. |
| G-08 | No account lifecycle automation (joiner–mover–leaver). | Medium | Connect to HR roster, auto-disable on transfer/exit, periodic access recertification, segregation-of-duties matrix. |

### 8.2 Data protection, records and legal validity

| ID | Gap | Risk | Remediation required |
|---|---|---|---|
| G-09 | No digital signature or sealed certificate for licences, permits and receipts. | High | Generate PDF licence/permit/receipt artefacts signed with an authority certificate (e.g. national PKI / CA), include a QR code pointing to public verification, and store the signed artefact and hash. |
| G-10 | No trusted timestamping or tamper-evident audit storage. | High | Write audit entries to append-only storage or a hash chain/WORM store; periodically anchor hashes; restrict DB roles so the application cannot alter audit history. |
| G-11 | No formal records retention and disposal jobs. | Medium | Implement scheduled retention rules per record class (aligning with the Nepal National Archives and the configured retention years), legal hold for cases/appeals, and evidence of disposal. |
| G-12 | No privacy impact assessment or data subject request workflow. | Medium | Complete a DPIA for the production deployment; publish privacy policy; add access/correction request handling; document lawful basis for public register publication. |
| G-13 | No encryption at rest at the application layer. | Medium | Use full-disk/volume encryption and encrypted MariaDB tablespaces for personal data; manage keys in an HSM/KMS; document key rotation. |
| G-14 | TLS configuration is deployment-dependent. | Medium | Terminate TLS 1.2+ only with modern cipher suites and HSTS at the reverse proxy; verify with an external TLS scan; set `Secure` cookies in production. |
| G-15 | Backups and restore drills are not implemented in this build. | High | Automated encrypted backups of MariaDB and the document store, off-site copies, documented RPO/RTO, quarterly restore tests, backup access logging. |

### 8.3 Payments and financial control

| ID | Gap | Risk | Remediation required |
|---|---|---|---|
| G-16 | Demo payment gateway. No real money moves. | High (for production) | Integrate an approved payment service provider (e.g. national payment switch, connectIPS, eSewa/Khalti for retail, or bank transfer reconciliation), with signed webhooks, idempotency, refunds and daily reconciliation reports. |
| G-17 | Receipts are numbers in the database, not signed official receipts. | Medium | Issue signed PDF receipts with authority letterhead; integrate with the government accounting/revenue system; produce a daily collection report. |
| G-18 | No revenue reconciliation or audit interface for the national audit office. | Medium | Read-only external auditor role scoped to finance data and audit logs; exportable reconciliation reports; retention per financial regulations. |
| G-19 | Penalty and fee amounts are set in the admin UI without legal versioning. | Medium | Version the fee schedule and penalty schedule with effective dates and gazette references; require approval before activation; keep historical rates on issued invoices. |

### 8.4 External integrations and interoperability

| ID | Gap | Risk | Remediation required |
|---|---|---|---|
| G-20 | No customs / single-window integration. | High | Integrate with Nepal Customs (ASYCUDA World or national single window) to exchange permits, declarations, assessments, duty status and release; use signed messages and idempotent retries. |
| G-21 | No vehicle registration integration (Department of Transport / provincial transport offices). | High | Push sale and owner details for registration; receive registration numbers and status; verify VIN/chassis against import and registration records to detect duplicate or stolen vehicles. |
| G-22 | No company registry / PAN/VAT verification integration. | Medium | Integrate with the Office of the Company Registrar and Inland Revenue Department for automated due diligence. |
| G-23 | No SMS/email delivery provider; notifications are in-app only. | Medium | Integrate a government SMTP relay or SMS gateway for decision notices, fee reminders, inspection appointments and public complaint updates; retain delivery logs. |
| G-24 | No e-invoicing / VAT return integration for dealership sales. | Low | Export sales and VAT summaries in the format required by the Inland Revenue Department; optional e-invoice integration. |
| G-25 | No open data or API programme for other agencies. | Low | Publish a documented, rate-limited, revocable API for the public register (with an MoU and audit) and machine-readable open data feeds. |

### 8.5 Operations, assurance and delivery

| ID | Gap | Risk | Remediation required |
|---|---|---|---|
| G-26 | Single-server architecture; no high availability or horizontal scaling. | High | Stateless API behind a load balancer, MariaDB primary/replica or managed HA, shared document storage (object store), session store externalised if needed, blue/green deployments. |
| G-27 | No independent penetration test and no security regression suite. | High | Commission an external penetration test (web, API, infrastructure) before go-live and annually; fix findings; add automated dependency, SAST/DAST and authorisation tests in CI. |
| G-28 | No formal ISMS, risk register or policies. | High | Establish ISMS scope, risk assessment and treatment, policies (access, acceptable use, incident response, change management, backup, cryptography, supplier security), internal audit and management review toward ISO/IEC 27001 certification. |
| G-29 | No incident response and breach notification procedure. | High | Define a CSIRT, severity matrix, 24/7 contact, containment and notification timelines, forensics readiness, and post-incident reviews. |
| G-30 | No change management, environment separation or CI/CD controls. | Medium | Separate development, staging and production environments; peer-reviewed pull requests; signed builds; migration tooling; release notes and rollback plan. |
| G-31 | No observability, alerting or centralised logging. | Medium | Structured logs to a central SIEM, uptime and error monitoring, security alerts (failed logins, privilege changes, export volume), performance metrics, on-call rota. |
| G-32 | No disaster recovery plan or tested RTO/RPO. | High | Documented DR plan, warm standby or provider DR region, annual full failover exercise with sign-off. |
| G-33 | No formal vulnerability and patch management. | Medium | Monthly patch cadence, dependency scanning, CVE response SLA, supported runtime versions and capacity planning. |
| G-34 | Accessibility not verified by assistive-technology testing. | Medium | Independent WCAG 2.2 AA audit (screen readers, keyboard only, zoom 200%, mobile) and remediation; publish accessibility statement. |
| G-35 | Localisation and language. | Medium | Provide Nepali language interface (and English) with full translation of labels, notices and generated documents; language switcher with persisted preference. |
| G-36 | Data migration and legacy records. | Medium | Migration plan from existing paper/legacy registers, validation, reconciliation counts, cut-over rehearsal and parallel-run period. |
| G-37 | Capacity, load and availability requirements. | Medium | Define service levels (availability, response times, concurrent users, peak filing periods), load test and size infrastructure; monitor against SLAs. |
| G-38 | No fraud analytics or risk scoring. | Low | Add rules/alerts for unusual patterns (rapid licence transfers, repeated failed payments, duplicate VINs, permit/brand mismatches) and periodic data matching. |
| G-39 | No formal user training and operations manual. | Low | Role-based training for licensing, inspection, enforcement and finance staff; admin runbooks; helpdesk procedures. |

### 8.6 Summary of implementation status

| Dimension | Demonstration build status |
|---|---|
| Functional workflow coverage | High — licensing, import control, inspections, enforcement, licensee operations, finance, public verification and audit are end to end. |
| Security engineering baseline | Medium–High for single-instance demo (authentication, sessions, authorisation, validation, headers, uploads, audit). |
| Government production readiness | Low–Medium until MFA/SSO, PKI signatures, payment gateway, external integrations, HA/DR, penetration testing, ISMS and language/localisation are delivered. |
| Certification status | **None.** No ISO certification, no government empanelment, no security accreditation, no accessibility conformance claim. |

---

## 9. Deployment, operations and backup (recommended production design)

### 9.1 Environments

| Environment | Purpose | Data |
|---|---|---|
| Development | Feature work, automated tests | Synthetic data only (as in this build) |
| Staging | UAT with TTRA staff, penetration test, migration rehearsal | Anonymised or synthetic data; production-like configuration and TLS |
| Production | Live regulatory service | Real data; restricted access, monitoring, backups, change control |

### 9.2 Configuration and secrets

- Database credentials, session secret, payment provider keys, SMTP/SMS credentials and PKI keys are supplied through a secrets manager or protected environment file — never committed to the repository or placed in the browser.
- `PAYMENT_MODE` must remain `demo` here. Switching to a live gateway requires server-side adapter work, webhook signature verification, reconciliation and finance sign-off.
- The `x-rt-client` header becomes an additional check layered under real CSRF protections (SameSite cookies plus origin checks).

### 9.3 Reference production topology

```
Internet ──▶ WAF / DDoS protection ──▶ Reverse proxy (TLS 1.2+, HSTS, OWASP CRS)
                                        │
                                        ▼
                           Load balancer ──▶ 2+ stateless Node API instances
                                        │
                     ┌──────────────────┼──────────────────┐
                     ▼                  ▼                  ▼
             MariaDB primary     Read replica(s)     Object storage (documents)
             (encrypted, HA)     (reports/read)      (versioned, encrypted, lifecycle rules)
                     │
                     ▼
             Encrypted backups (off-site, immutable retention)

Identity: gov IdP/SSO + MFA · Payments: approved PSP/switch · Notifications: gov SMTP/SMS
Integrations: Customs single window · Transport registration · Company registry · PAN/VAT
Monitoring/SIEM: central logs, alerts, uptime, audit review dashboard
```

### 9.4 Operational controls to establish

- **Backup and restore:** nightly full database dump plus continuous binary logs; document store replication/versioning; restore test every quarter with recorded RPO (e.g. ≤ 15 minutes) and RTO (e.g. ≤ 4 hours).
- **Monitoring:** synthetic health checks on public verification and login, error-rate alerts, database replication lag and disk alerts, failed-login and privilege-change alerts, weekly audit-log review by a security officer.
- **Patch management:** monthly OS/runtime/dependency updates; critical CVEs within 72 hours; encrypted and signed artefacts.
- **Incident response:** on-call rota, severity definitions, isolation playbooks, regulator/ CERT-Nepal notification path, post-incident report within 5 working days.
- **Capacity:** load test at 3× expected peak (e.g. licence renewal deadlines), tune DB indexes, autoscale API instances, plan storage growth from uploads.
- **Change management:** issue tracking, code review, automated build and tests, staging UAT sign-off, database migrations, rollback plan.

---

## 10. Certification roadmap

This is an indicative sequence for turning the demonstration build into a certifiable government service. Durations are planning estimates and depend on procurement, hosting and institutional decisions.

| Phase | Focus | Key deliverables | Indicative duration |
|---|---|---|---|
| **0. Discovery and governance** | Confirm legal basis, institutional ownership, scope and requirements | Requirements catalogue signed off by TTRA; data protection/DPIA; ISMS scope; risk register; RACI; procurement and hosting decisions | 4–6 weeks |
| **1. Hardening** | Close high-risk technical gaps from Section 8 | MFA (TOTP/WebAuthn), SSO integration, dual control for sanctions/payments, breached-password check, self-service reset, signed PDF licences/permits/receipts, hash-chained audit, encrypted backups, HA topology, SIEM and alerting | 8–12 weeks |
| **2. Integrations** | Connect external systems | Payment gateway/switch with reconciliation; customs/single-window; transport registration; company registry and PAN/VAT; SMS/email gateway | 10–16 weeks (depends on partner readiness) |
| **3. Assurance** | Independent verification | External penetration test and remediation; WCAG 2.2 AA accessibility audit; load/performance test; backup/DR failover test; secure code review; vulnerability management in CI | 6–8 weeks |
| **4. Public-sector onboarding** | Institutional and legal readiness | ISMS policies, internal audit and management review; staff training; records retention schedule; Nepali localisation; public accessibility statement and privacy policy; data migration and parallel run | 8–12 weeks |
| **5. Certification / audit** | External certification and approval | ISO/IEC 27001 certification audit (optional but recommended); government security accreditation / empanelment assessment; go-live approval and launch | 6–10 weeks |
| **6. Post-launch** | Operate and improve | Continuous monitoring, annual penetration test and DR exercise, surveillance audits, quarterly access reviews, user feedback and roadmap | Ongoing |

**Minimum bar before any live pilot with real data:** MFA for privileged roles, TLS and secure cookies, encrypted off-site backups with a restore test, signed licences/receipts or a documented legal equivalence, penetration test with high findings closed, incident response plan, privacy notice, retention rules, and an operational owner with monitoring.

---

## 11. Verification performed on this build

This section records what was actually run and observed on 21 December 2026. It does not claim production testing.

| Check | Result |
|---|---|
| Client production build (`npm run build` in `client/`) | **Passed** — Vite 6.4.6 built 364 modules; output `dist/index.html`, CSS 54.5 kB, JS 821.5 kB (gzip 225 kB). Chunk-size warning only (no code splitting). |
| API and database health (`GET /api/health`) | **Passed** — `status: ok`, database up, engine MariaDB 11.4.5. |
| Server serves the SPA and deep links | **Passed** — `/` and `/app/licensing` return HTTP 200 from the Express server. |
| Public home and licence verification in a real browser | **Passed** — home page rendered in the Cloud browser; `/verify` accepted `TTRA-MDL-2026-0001` and displayed the valid-licence result. |
| Regulator workspace, all 11 routes, signed in as Super Administrator in a real browser | **Passed** — `/regulator`, `/applications`, `/permits`, `/inspections`, `/enforcement`, `/finance`, `/reports`, `/audit`, `/organisations`, `/users`, `/settings` each loaded with page content and no console errors or rendered GraphQL errors. |
| Licensee GraphQL queries, all 12 pages, authenticated as Alfa Green admin | **Passed** — a script extracted every `gql` query from the licensee page files and executed it against the running API with a real session cookie: 13/13 queries returned data with zero errors. (One mismatch found and fixed: `Sale.orgName` removed from the Sales query.) |
| CSV exports, all 11 types | **Passed** — every regulator export returned HTTP 200 with data (licences, applications, permits, payments, inspections, complaints, cases, vehicles, sales, organizations, audit). A licensee export returned HTTP 200 with only that organisation's licences (713 bytes vs 2,896 for the regulator), confirming organisation scoping. |
| Document upload | **Passed** — a PNG uploaded through `POST /api/upload` with a licensee session returned HTTP 201 with `id`, `fileName`, `sizeBytes` and `downloadUrl`; a request without the `x-rt-client` header returned HTTP 403 as designed. |
| Licensee workspace in a real browser | **Not completed** — the preview browser proxy began returning 403 to new tabs after cookie clearing, so the licensee pages were verified at the API level (above) and by production build, not by clicking through the UI. **Check:** sign in as `admin@alfagreen.com.np` and open each `/app/*` page. |
| Interactive mutations in the UI (approve application, verify payment, schedule/complete inspection, customs steps, case decision, appeal) | **Not exercised end to end in this session** — these flows are implemented in the resolvers and seeded with work items ready for action, but were not replayed through the UI here. **Check:** use the seeded items listed in Section 12. |
| Change-password dialog added to the account menu | **Build passed; UI interaction not viewed** — the client builds and the mutation exists on the server, but the dialog was not opened in a browser after the preview proxy blocked. **Check:** click your avatar initials, top right, in either workspace. |
| Load, penetration, accessibility and DR tests | **Not performed** — these are external assurance activities listed in Sections 8 and 10. |

---

## 12. Demonstration accounts and seeded scenarios

> All accounts are synthetic. Passwords are shown only for this demonstration environment; they must never be reused in a real deployment.

### 12.1 Regulator accounts (TTRA)

| Role | Email | Password |
|---|---|---|
| Super Administrator | `admin@ttra.gov.np` | `Admin@12345678` |
| Licensing Officer | `licensing@ttra.gov.np` | `Officer@12345678` |
| Inspector | `inspector@ttra.gov.np` | `Officer@12345678` |
| Enforcement Officer | `enforcement@ttra.gov.np` | `Officer@12345678` |
| Finance Officer | `finance@ttra.gov.np` | `Officer@12345678` |

The login page has a demo account card that signs in with one click.

### 12.2 Licensee accounts

| Organisation | Role | Email | Password | Scenario |
|---|---|---|---|---|
| Alfa Green EV | Admin | `admin@alfagreen.com.np` | `Dealer@12345678` | Rich data: active dealer + used-dealer licences, inventory, sales, customers, service, supply, payments, documents; draft UDL renewal `APP-2026-0014`. |
| Alfa Green EV | Staff | `ops@alfagreen.com.np` | `Dealer@12345678` | Limited staff access (no team administration). |
| Himalayan Motors | Admin | `admin@himalayanmotors.com.np` | `Dealer@12345678` | Dealer **and** importer; renewal `APP-2026-0012` submitted with fee pending; approved permit `HM_VEH_1` with a declared shipment. |
| Everest Imports | Admin | `admin@everestimports.com.np` | `Dealer@12345678` | Importer; permit `EA_VEH_2` (Deepal S07, 2 units) submitted with fee pending; `EA_PARTS_1` approved, shipment assessed; `EA_VEH_1` released with 2 vehicles received. |
| Everest Imports | Staff | `imports@everestimports.com.np` | `Dealer@12345678` | Staff access. |
| Sunrise EV | Admin | `admin@sunriseev.com.np` | `Dealer@12345678` | Application `APP-2026-0011` is under review with fee verified and inspection passed — ready for the Licensing Officer to approve. |
| Lumbini Motors | Admin | `admin@lumbinimotors.com.np` | `Dealer@12345678` | Licence suspended; case with an appeal filed. |
| Nepal Prestige Motors | Admin | `admin@prestigemotors.com.np` | `Dealer@12345678` | Application `APP-2026-0013` with information requested. |
| Kathmandu Auto Gallery | Admin | `admin@kathmanduautogallery.com.np` | `Dealer@12345678` | New applicant: `APP-2026-0010` submitted, fee pending, inspection scheduled; open complaint `CMP-2026-0005` against it. |
| Gorkha Auto | Admin | `admin@gorkhaauto.com.np` | `Dealer@12345678` | Revoked licence (public verification shows the revoked state). |

### 12.3 Seeded work items for a guided walkthrough

| Walkthrough | Sign in as | Steps |
|---|---|---|
| Verify a licence | Public | `/verify` → `TTRA-MDL-2026-0001` (active), `TTRA-MDL-2026-0003` (suspended), `TTRA-MDL-2026-0004` (revoked), `TTRA-MIR-2026-0001` (active importer). |
| Approve a licence | `licensing@ttra.gov.np` | Applications → `APP-2026-0011` (Sunrise EV) → Approve. |
| Payment verification | `finance@ttra.gov.np` | Payments → pending permit or application fee → Verify (receipt issued) or Reject. |
| Permits and customs | `licensing@ttra.gov.np` | Permits → `HM_VEH_1` approved with shipment `DECLARED`; `EA_PARTS_1` with shipment `ASSESSED`; `EA_VEH_2` awaiting fee verification before review. |
| Inspections | `inspector@ttra.gov.np` | Schedule an inspection; complete the scheduled one as passed or failed; a failed outcome opens a case. |
| Enforcement | `enforcement@ttra.gov.np` | Complaints → `CMP-2026-0005` (NEW) → triage or open case; Cases → `CASE-2026-0003` (INVESTIGATING) decide; `CASE-2026-0002` (APPEALED) resolve appeal. |
| Finance and fee schedule | `finance@ttra.gov.np` | Payments → verify; Fee schedule tab → edit a fee. |
| Reports and audit | `admin@ttra.gov.np` | Reports → export any CSV; Audit trail → filter by action, open a row, view metadata, export audit CSV. |
| Users and settings | `admin@ttra.gov.np` | Users & access → create a regulator account (Licensing Officer, temporary password 12+ chars), reset a password, suspend/reactivate; Settings → edit agency name or notice and save. |
| Licensee flows | `admin@alfagreen.com.np` | Licensing → continue draft `APP-2026-0014`; Inventory → add a vehicle; Sales → sell an available vehicle and update registration; Finance → add an expense; Team → invite a staff member; Organisation → upload a document. |

---

## 13. Limitations of this demonstration

- **Not certified and not approved.** No government body has accredited, certified or approved this software. The TTRA and all data are fictional.
- **Demo payment mode.** Paying a fee simulates a successful gateway response; no funds move and no receipts are legally valid.
- **Local file storage.** Documents are stored on the local disk; production requires encrypted, versioned object storage with virus scanning and lifecycle rules.
- **Single instance.** The server and database run as single processes suited to demonstration, not to production availability targets.
- **No external integrations.** No customs, transport registration, company registry, PAN/VAT, SMS, email or map integration exists in this build.
- **English only.** The interface is in English; Nepali localisation is required for public accessibility in Nepal.
- **Not a substitute for legal advice.** Sections 7–10 describe recognised good practice and a plausible certification path; they are not a legal opinion or an audit report.

---

## 14. Conclusion

RegTrade 360 demonstrates that a complete dealer and importer management system for a vehicle-trade regulator can be delivered on a mainstream, maintainable MARN stack (MariaDB, Apollo GraphQL, React, Node.js). It covers the public register and verification, the full licence lifecycle, import permits linked to a sequenced customs chain, risk-based inspections, enforcement with due process and appeals, the operational needs of dealers and importers, finance with maker–checker separation, document evidence, CSV registers and a server-written audit trail.

The build is a credible, security-minded foundation and a practical tool for stakeholder demonstrations, requirements workshops and procurement. It is **not** a certified system. Closing the gaps in Section 8 — starting with MFA and SSO, legal electronic signatures, payment and customs integrations, high availability and backup, an independent penetration test and an ISO/IEC 27001-aligned ISMS — is the work that converts this demonstration into a government-grade service fit for certification and live operation.

