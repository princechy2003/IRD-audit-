import { Link } from "react-router-dom";
import { useQuery, gql } from "@apollo/client";
import { useAuth } from "../../context/AuthContext";
import { Banner, Card, DataTable, EmptyState, ErrorBanner, Loading, PageHeader, StatCard, StatusBadge } from "../../components/ui";
import { Icon } from "../../components/Icons";
import { AreaChart, DonutChart, HBars } from "../../components/Charts";
import { fmtDate, fmtMoney, titleCase } from "../../lib/format";
import { can } from "../../lib/perms";

const DATA = gql`
  query RegulatorDashboardData {
    regulatorDashboard {
      pendingApplications underReviewApplications activeLicenses expiringSoon permitsUnderReview scheduledInspections openCases newComplaints pendingPayments revenueCollected
      licensedOrganizations activeDealers activeImporters vehiclesRegistered
      applicationsByStatus { label value }
      licensesByType { label value }
      permitsByStatus { label value }
      revenueByMonth { label value }
    }
    applications { id referenceNo orgName licenseTypeName applicationType status submittedAt createdAt }
    inspections { id inspectionNo orgName inspectionType scheduledDate status }
    cases { id caseNo orgName title status priority createdAt }
    complaints { id referenceNo subject orgName status priority createdAt }
    payments(status: "PENDING") { id referenceNo orgName payableType amount relatedReference createdAt }
  }
`;

export default function RegulatorDashboard() {
  const { user } = useAuth();
  const { data, loading, error, refetch } = useQuery(DATA, { fetchPolicy: "cache-and-network", errorPolicy: "all" });
  const d = data?.regulatorDashboard;

  if (loading && !data) return <><PageHeader eyebrow="Regulator workspace" title="Oversight dashboard" /><Loading label="Loading regulator metrics…" /></>;
  if (error && !d) return <><PageHeader eyebrow="Regulator workspace" title="Oversight dashboard" /><ErrorBanner error={error} onRetry={() => refetch()} /></>;

  const apps = data?.applications || [];
  const inspections = data?.inspections || [];
  const cases = data?.cases || [];
  const complaints = data?.complaints || [];
  const payments = data?.payments || [];
  const queue = apps.filter((a) => ["SUBMITTED", "UNDER_REVIEW", "INFO_REQUESTED"].includes(a.status)).slice(0, 6);
  const upcoming = inspections.filter((i) => ["SCHEDULED", "IN_PROGRESS"].includes(i.status)).slice(0, 5);
  const newComplaints = complaints.filter((c) => c.status === "NEW").slice(0, 5);
  const openCases = cases.filter((c) => !["CLOSED", "DECIDED"].includes(c.status)).slice(0, 4);

  const appStatusColors = { SUBMITTED: "#c08a3e", UNDER_REVIEW: "#2f6fa8", INFO_REQUESTED: "#a76a12", APPROVED: "#2d7a58", REJECTED: "#b43a2d", DRAFT: "#8a8f7c", WITHDRAWN: "#5d665e" };

  const quick = [
    can(user, "licensing") && { to: "/regulator/applications", icon: "fileCheck", label: "Review applications", hint: `${d?.pendingApplications ?? 0} submitted · ${d?.underReviewApplications ?? 0} in review` },
    can(user, "licensing") && { to: "/regulator/permits", icon: "ship", label: "Import permits", hint: `${d?.permitsUnderReview ?? 0} awaiting review` },
    { to: "/regulator/inspections", icon: "clipboard", label: "Inspection schedule", hint: `${d?.scheduledInspections ?? 0} scheduled` },
    can(user, "enforcement") && { to: "/regulator/enforcement", icon: "gavel", label: "Enforcement queue", hint: `${d?.newComplaints ?? 0} new complaints · ${d?.openCases ?? 0} open cases` },
    can(user, "finance") && { to: "/regulator/finance", icon: "coins", label: "Verify payments", hint: `${d?.pendingPayments ?? 0} pending · ${fmtMoney(d?.revenueCollected)} collected` },
    { to: "/regulator/reports", icon: "barChart", label: "Reports & exports", hint: "CSV registers and analytics" },
  ].filter(Boolean);

  return (
    <>
      <PageHeader eyebrow="Regulator workspace · TTRA" title="Oversight dashboard" subtitle="Live position across licensing, import control, inspections, enforcement and revenue for the Trade & Transport Regulatory Authority." />

      <div className="alert-stack">
        <Banner tone="info" icon="lock"><strong>Role-based access.</strong> You are signed in as {titleCase(user.role)}. Only the actions allowed for your role are shown; the server enforces the same rules on every request. All regulated actions are written to the audit trail.</Banner>
      </div>

      <div className="hero-panel">
        <div>
          <div className="eyebrow" style={{ color: "#e8bd7d" }}><span className="dot" /> Work queues</div>
          <h2>{d?.pendingApplications + d?.underReviewApplications > 0 ? `${d.pendingApplications + d.underReviewApplications} licence application${d.pendingApplications + d.underReviewApplications === 1 ? "" : "s"} need attention.` : "Licensing queue is clear."}</h2>
          <p>{d?.pendingApplications ?? 0} submitted, {d?.underReviewApplications ?? 0} under review, {d?.permitsUnderReview ?? 0} import permits in review, {d?.pendingPayments ?? 0} payments to verify, {d?.newComplaints ?? 0} new complaints and {d?.scheduledInspections ?? 0} inspections scheduled.</p>
        </div>
        <div className="button-row">
          <Link to="/regulator/applications" className="btn btn-accent">Open applications</Link>
          <Link to="/regulator/permits" className="btn btn-outline">Import permits</Link>
        </div>
      </div>

      <div className="stats-grid">
        <StatCard label="Active licences" value={d?.activeLicenses ?? "—"} hint={`${d?.expiringSoon ?? 0} expiring within 45 days`} icon="badge" />
        <StatCard label="Applications to decide" value={(d?.pendingApplications ?? 0) + (d?.underReviewApplications ?? 0)} hint={`${d?.pendingApplications ?? 0} new · ${d?.underReviewApplications ?? 0} under review`} icon="fileCheck" tone="blue" />
        <StatCard label="Permits in review" value={d?.permitsUnderReview ?? "—"} hint={`${d?.scheduledInspections ?? 0} inspections scheduled`} icon="ship" tone="violet" />
        <StatCard label="Enforcement load" value={(d?.openCases ?? 0) + (d?.newComplaints ?? 0)} hint={`${d?.openCases ?? 0} open cases · ${d?.newComplaints ?? 0} new complaints`} icon="gavel" tone={(d?.openCases ?? 0) + (d?.newComplaints ?? 0) > 0 ? "red" : "teal"} />
      </div>
      <div className="stats-grid mt-3">
        <StatCard label="Revenue collected" value={fmtMoney(d?.revenueCollected)} hint={`${d?.pendingPayments ?? 0} payments pending verification`} icon="coins" tone="gold" />
        <StatCard label="Licensed organisations" value={d?.licensedOrganizations ?? "—"} hint={`${d?.activeDealers ?? 0} dealers · ${d?.activeImporters ?? 0} importers`} icon="building" tone="teal" />
        <StatCard label="Vehicles in register" value={d?.vehiclesRegistered ?? "—"} hint="Across all licensee inventories" icon="car" />
        <StatCard label="Scheduled inspections" value={d?.scheduledInspections ?? "—"} hint="Scheduled or in progress" icon="clipboard" tone="blue" />
      </div>

      <div className="grid grid-2-1 mt-3">
        <Card title="Revenue collected" subtitle="Verified payments, penalties and fees, last six months (NPR)" icon="barChart">
          <AreaChart data={(d?.revenueByMonth || []).map((p) => ({ label: p.label, value: p.value }))} valueFormatter={(v) => fmtMoney(v)} color="#9a6b26" />
          <div className="row-between mt-2 small muted"><span>Total verified collections: <strong style={{ color: "var(--ink)" }}>{fmtMoney(d?.revenueCollected)}</strong></span><span>{d?.pendingPayments ?? 0} pending</span></div>
        </Card>
        <Card title="Applications by status" subtitle="All licence applications" icon="fileText">
          {(d?.applicationsByStatus || []).length ? (
            <DonutChart data={(d.applicationsByStatus || []).map((x) => ({ label: titleCase(x.label), value: x.value, color: appStatusColors[x.label] }))} centerValue={apps.length} centerLabel="Applications" />
          ) : <EmptyState icon="fileText" title="No applications yet" />}
        </Card>
      </div>

      <div className="grid grid-2 mt-3">
        <Card title="Work queue — licence applications" subtitle="Oldest and highest priority first on the applications page" icon="fileCheck" actions={<Link to="/regulator/applications" className="btn-link">Open queue <Icon name="arrowRight" /></Link>}>
          {queue.length === 0 ? <EmptyState icon="checkCircle" title="No applications waiting" text="All submitted applications have a decision." /> : (
            <DataTable rows={queue} columns={[
              { key: "referenceNo", label: "Reference", render: (a) => <><div className="cell-main mono">{a.referenceNo}</div><div className="cell-sub">{titleCase(a.applicationType)} · {fmtDate(a.submittedAt || a.createdAt)}</div></> },
              { key: "orgName", label: "Applicant", render: (a) => <>{a.orgName}<div className="cell-sub">{a.licenseTypeName}</div></> },
              { key: "status", label: "Status", render: (a) => <StatusBadge value={a.status} /> },
            ]} />
          )}
        </Card>
        <Card title="Upcoming inspections" subtitle="Scheduled and in-progress visits" icon="clipboard" actions={<Link to="/regulator/inspections" className="btn-link">Schedule <Icon name="arrowRight" /></Link>}>
          {upcoming.length === 0 ? <EmptyState icon="clipboard" title="No inspections scheduled" text="Schedule a licensing, import or compliance inspection." /> : (
            <DataTable rows={upcoming} columns={[
              { key: "inspectionNo", label: "Inspection", render: (i) => <><div className="cell-main mono">{i.inspectionNo}</div><div className="cell-sub">{titleCase(i.inspectionType)} inspection</div></> },
              { key: "orgName", label: "Organisation", render: (i) => i.orgName },
              { key: "scheduledDate", label: "Date", render: (i) => <>{fmtDate(i.scheduledDate)}<div className="cell-sub"><StatusBadge value={i.status} /></div></> },
            ]} />
          )}
        </Card>
      </div>

      <div className="grid grid-2 mt-3">
        <Card title="Licences by type" subtitle="Active licences only" icon="badge">
          {(d?.licensesByType || []).length ? <HBars data={(d.licensesByType || []).map((x) => ({ label: x.label, value: x.value }))} /> : <EmptyState icon="badge" title="No active licences" />}
        </Card>
        <Card title="Import permits by status" subtitle="All permit applications" icon="ship">
          {(d?.permitsByStatus || []).length ? <HBars data={(d.permitsByStatus || []).map((x) => ({ label: titleCase(x.label), value: x.value, color: x.label === "APPROVED" ? "#2d7a58" : x.label === "REJECTED" ? "#b43a2d" : "#c08a3e" }))} /> : <EmptyState icon="ship" title="No import permits yet" />}
        </Card>
      </div>

      <div className="grid grid-2 mt-3">
        <Card title="New complaints" subtitle="Awaiting triage by enforcement" icon="message" actions={<Link to="/regulator/enforcement" className="btn-link">Open enforcement <Icon name="arrowRight" /></Link>}>
          {newComplaints.length === 0 ? <EmptyState icon="checkCircle" title="No new complaints" text="All complaints have been triaged." /> : (
            <div className="stack-sm">
              {newComplaints.map((c) => (
                <div className="doc-row" key={c.id}>
                  <span className="doc-icon"><Icon name="message" /></span>
                  <div className="doc-meta"><div className="doc-name">{c.subject}</div><div className="doc-sub mono">{c.referenceNo} · {c.orgName || "No licensee linked"} · {fmtDate(c.createdAt)}</div></div>
                  <StatusBadge value={c.priority} />
                </div>
              ))}
            </div>
          )}
        </Card>
        <Card title="Open enforcement cases" subtitle="Open, investigating, hearing or under appeal" icon="gavel" actions={<Link to="/regulator/enforcement" className="btn-link">Open cases <Icon name="arrowRight" /></Link>}>
          {openCases.length === 0 ? <EmptyState icon="checkCircle" title="No open cases" /> : (
            <div className="stack-sm">
              {openCases.map((c) => (
                <div className="doc-row" key={c.id}>
                  <span className="doc-icon" style={{ color: "var(--red)" }}><Icon name="gavel" /></span>
                  <div className="doc-meta"><div className="doc-name">{c.title}</div><div className="doc-sub mono">{c.caseNo} · {c.orgName} · {titleCase(c.priority)} priority</div></div>
                  <StatusBadge value={c.status} />
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {payments.length > 0 && can(user, "finance") && (
        <div className="mt-3">
          <Card title="Payments pending verification" subtitle="Unverified fees block licence and permit approvals" icon="coins" actions={<Link to="/regulator/finance" className="btn btn-outline btn-sm">Verify payments</Link>}>
            <DataTable rows={payments.slice(0, 6)} columns={[
              { key: "referenceNo", label: "Invoice", render: (p) => <><div className="cell-main mono">{p.referenceNo}</div><div className="cell-sub">{p.relatedReference || "—"} · {fmtDate(p.createdAt)}</div></> },
              { key: "orgName", label: "Organisation", render: (p) => p.orgName },
              { key: "payableType", label: "Payable", render: (p) => titleCase(p.payableType) },
              { key: "amount", label: "Amount", align: "right", render: (p) => <strong>{fmtMoney(p.amount)}</strong> },
            ]} />
          </Card>
        </div>
      )}

      <div className="mt-3">
        <Card title="Quick actions" subtitle="Common tasks for your role" icon="zap">
          <div className="quick-actions">
            {quick.map((q) => (
              <Link to={q.to} className="quick-link" key={q.to} style={{ flexDirection: "column", alignItems: "flex-start", gap: 2, padding: "12px 15px", minWidth: 190 }}>
                <span className="row" style={{ gap: 7 }}><Icon name={q.icon} /> {q.label}</span>
                <span className="tiny muted" style={{ paddingLeft: 22 }}>{q.hint}</span>
              </Link>
            ))}
          </div>
        </Card>
      </div>
    </>
  );
}
