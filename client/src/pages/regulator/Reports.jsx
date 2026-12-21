import { useQuery, gql } from "@apollo/client";
import { useAuth } from "../../context/AuthContext";
import { Banner, Button, Card, DataTable, EmptyState, ErrorBanner, Loading, PageHeader, StatCard, StatusBadge } from "../../components/ui";
import { Icon } from "../../components/Icons";
import { AreaChart, DonutChart, HBars } from "../../components/Charts";
import { downloadCsv } from "../../lib/download";
import { fmtDate, fmtMoney, titleCase } from "../../lib/format";

const DATA = gql`
  query RegulatorReports {
    regulatorDashboard {
      pendingApplications underReviewApplications activeLicenses expiringSoon permitsUnderReview scheduledInspections openCases newComplaints pendingPayments revenueCollected
      licensedOrganizations activeDealers activeImporters vehiclesRegistered
      applicationsByStatus { label value }
      licensesByType { label value }
      permitsByStatus { label value }
      revenueByMonth { label value }
    }
    licenses { id licenseNo status licenseTypeName appliesTo daysToExpiry expiresAt }
    applications { id status licenseTypeName applicationType }
    permits { id status permitType }
    inspections { id status outcome inspectionType }
    complaints { id status category priority }
    cases { id status caseType appealStatus penaltyAmount }
    payments { id status payableType amount }
    vehicles { id status make model }
    sales { id totalAmount registrationStatus saleDate }
    organizations { id status orgType city }
  }
`;

const EXPORTS = [
  { type: "licenses", label: "Licences register", desc: "All licences with holder, type, status, dates, conditions and status reason." },
  { type: "applications", label: "Applications register", desc: "Every application with type, status, submission, decision date and reason." },
  { type: "permits", label: "Import permits register", desc: "Permits with CIF value, quantity, HS code, validity and decision reason." },
  { type: "payments", label: "Payments & receipts", desc: "Invoices, payable type, amount, method, reference, receipt and verifier." },
  { type: "inspections", label: "Inspections register", desc: "Scheduled and completed inspections with outcome, inspector and findings." },
  { type: "complaints", label: "Complaints register", desc: "Public complaints with category, priority, status, assignee and resolution." },
  { type: "cases", label: "Enforcement cases", desc: "Cases with type, status, decision, appeal status and penalties." },
  { type: "vehicles", label: "Vehicle register", desc: "All vehicles with VIN, engine number, status, prices, permit and branch." },
  { type: "sales", label: "Vehicle sales", desc: "Invoices with vehicle, customer, VAT, registration status and salesperson." },
  { type: "organizations", label: "Licensed organisations", desc: "Organisation identity, type, contact, location, status and risk rating." },
  { type: "audit", label: "Audit trail (latest 5,000)", desc: "Timestamp, actor, role, action, entity, description and IP address." },
];

function countBy(rows, key) {
  const m = {};
  for (const r of rows || []) { const k = r[key] || "UNKNOWN"; m[k] = (m[k] || 0) + 1; }
  return Object.entries(m).map(([label, value]) => ({ label: titleCase(label), value })).sort((a, b) => b.value - a.value);
}

export default function Reports() {
  const { user } = useAuth();
  const { data, loading, error, refetch } = useQuery(DATA, { fetchPolicy: "cache-and-network", errorPolicy: "all" });
  const d = data?.regulatorDashboard;

  if (loading && !data) return <><PageHeader eyebrow="Reports" title="Reports & exports" /><Loading /></>;
  if (error && !d) return <><PageHeader eyebrow="Reports" title="Reports & exports" /><ErrorBanner error={error} onRetry={() => refetch()} /></>;

  const licences = data?.licenses || [], apps = data?.applications || [], permits = data?.permits || [], inspections = data?.inspections || [];
  const complaints = data?.complaints || [], cases = data?.cases || [], payments = data?.payments || [], vehicles = data?.vehicles || [], sales = data?.sales || [], orgs = data?.organizations || [];
  const salesTotal = sales.reduce((s, x) => s + Number(x.totalAmount || 0), 0);
  const penalties = cases.reduce((s, c) => s + Number(c.penaltyAmount || 0), 0);
  const stockByStatus = countBy(vehicles, "status");
  const regByStatus = countBy(sales.map((s) => ({ status: s.registrationStatus })), "status");

  return (
    <>
      <PageHeader eyebrow="Business intelligence" title="Reports & exports" subtitle="Operational analytics and CSV extracts across licensing, import control, inspections, enforcement, revenue and the vehicle register." />

      <div className="alert-stack">
        <Banner tone="info" icon="download"><strong>CSV exports are logged.</strong> Every export is written to the audit trail with your name and the report type. Spreadsheet formula prefixes (=, +, −, @) are neutralised in text fields. In this demonstration build, the audit export is available to regulator roles only.</Banner>
      </div>

      <div className="stats-grid mb-3">
        <StatCard label="Active licences" value={d?.activeLicenses ?? "—"} hint={`${d?.expiringSoon ?? 0} expiring within 45 days`} icon="badge" />
        <StatCard label="Licensed organisations" value={d?.licensedOrganizations ?? "—"} hint={`${d?.activeDealers ?? 0} dealers · ${d?.activeImporters ?? 0} importers`} icon="building" tone="teal" />
        <StatCard label="Revenue collected" value={fmtMoney(d?.revenueCollected)} hint={`${fmtMoney((payments || []).filter((p) => p.status === "PENDING").reduce((s, p) => s + Number(p.amount || 0), 0))} pending`} icon="coins" tone="gold" />
        <StatCard label="Penalties ordered" value={fmtMoney(penalties)} hint={`${cases.filter((c) => Number(c.penaltyAmount) > 0).length} cases with a penalty`} icon="gavel" tone="violet" />
      </div>

      <div className="grid grid-2-1">
        <Card title="Revenue trend" subtitle="Verified payments, last six months (NPR)" icon="barChart">
          <AreaChart data={(d?.revenueByMonth || []).map((p) => ({ label: p.label, value: p.value }))} valueFormatter={(v) => fmtMoney(v)} color="#9a6b26" />
        </Card>
        <Card title="Licences by type" subtitle="Active licences" icon="badge">
          {(d?.licensesByType || []).length ? <DonutChart data={(d.licensesByType || []).map((x) => ({ label: x.label, value: x.value }))} centerValue={d?.activeLicenses ?? 0} centerLabel="Active" /> : <EmptyState icon="badge" title="No data" />}
        </Card>
      </div>

      <div className="grid grid-3 mt-3">
        <Card title="Applications by status" icon="fileText"><HBars data={countBy(apps, "status")} /></Card>
        <Card title="Permits by status" icon="ship"><HBars data={countBy(permits, "status")} /></Card>
        <Card title="Inspections by outcome" icon="clipboard"><HBars data={countBy(inspections, "outcome")} /></Card>
      </div>

      <div className="grid grid-3 mt-3">
        <Card title="Vehicle stock by status" subtitle={`${vehicles.length} vehicles in the register`} icon="car"><HBars data={stockByStatus} /></Card>
        <Card title="Vehicle registration status" subtitle={`${sales.length} sales · ${fmtMoney(salesTotal)} total`} icon="receipt"><HBars data={regByStatus} /></Card>
        <Card title="Complaints by status" subtitle={`${complaints.length} complaints received`} icon="message"><HBars data={countBy(complaints, "status")} /></Card>
      </div>

      <div className="grid grid-2 mt-3">
        <Card title="Cases by status & appeals" subtitle={`${cases.length} enforcement cases`} icon="gavel">
          <div className="grid grid-2" style={{ gap: 18 }}>
            <HBars data={countBy(cases, "status")} />
            <div>
              <div className="field-label mb-2">Appeals</div>
              <HBars data={countBy(cases, "appealStatus")} />
              <div className="field-label mb-2 mt-3">Case types</div>
              <HBars data={countBy(cases, "caseType")} />
            </div>
          </div>
        </Card>
        <Card title="Payments by status & type" subtitle={`${payments.length} payment records`} icon="coins">
          <div className="grid grid-2" style={{ gap: 18 }}>
            <HBars data={countBy(payments, "status")} />
            <HBars data={countBy(payments, "payableType")} />
          </div>
        </Card>
      </div>

      <div className="grid grid-2 mt-3">
        <Card title="Organisations by status & type" subtitle={`${orgs.length} organisations registered`} icon="building">
          <div className="grid grid-2" style={{ gap: 18 }}>
            <HBars data={countBy(orgs, "status")} />
            <HBars data={countBy(orgs, "orgType")} />
          </div>
        </Card>
        <Card title="Inspection activity by type" subtitle="Scheduled, completed and failed" icon="activity">
          <div className="grid grid-2" style={{ gap: 18 }}>
            <HBars data={countBy(inspections, "inspectionType")} />
            <HBars data={countBy(inspections, "status")} />
          </div>
        </Card>
      </div>

      <div className="mt-3">
        <Card title="Register extracts (CSV)" subtitle="Download a UTF-8 CSV file. Regulator extracts cover the whole jurisdiction; the same endpoint is scoped to one organisation for licensee accounts." icon="download">
          <div className="grid grid-2" style={{ gap: 10 }}>
            {EXPORTS.map((e) => (
              <div className="doc-row" key={e.type} style={{ alignItems: "center" }}>
                <span className="doc-icon"><Icon name="fileText" /></span>
                <div className="doc-meta"><div className="doc-name">{e.label}</div><div className="doc-sub" style={{ whiteSpace: "normal" }}>{e.desc}</div></div>
                <Button size="sm" variant="outline" icon="download" onClick={() => downloadCsv(e.type)}>CSV</Button>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="mt-3">
        <Card title="Business register summary" subtitle="Latest records from the licence register" icon="list" flush>
          {licences.length === 0 ? <EmptyState icon="badge" title="No licences to summarise" /> : (
            <DataTable rows={[...licences].sort((a, b) => String(a.expiresAt).localeCompare(String(b.expiresAt))).slice(0, 12)} columns={[
              { key: "licenseNo", label: "Licence", render: (l) => <><div className="cell-main mono">{l.licenseNo}</div><div className="cell-sub">{l.licenseTypeName}</div></> },
              { key: "appliesTo", label: "Scope", render: (l) => titleCase(l.appliesTo || "—") },
              { key: "expiresAt", label: "Expires", render: (l) => <>{fmtDate(l.expiresAt)}{l.status === "ACTIVE" && l.daysToExpiry <= 45 ? <div className="cell-sub" style={{ color: "var(--amber)", fontWeight: 700 }}>{l.daysToExpiry} days left</div> : null}</> },
              { key: "status", label: "Status", render: (l) => <StatusBadge value={l.status} /> },
            ]} />
          )}
        </Card>
      </div>
    </>
  );
}
