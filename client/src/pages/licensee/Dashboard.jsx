import { Link, useNavigate } from "react-router-dom";
import { useQuery, gql } from "@apollo/client";
import { useAuth } from "../../context/AuthContext";
import { Banner, Button, Card, EmptyState, ErrorBanner, Loading, PageHeader, StatCard, StatusBadge, DataTable } from "../../components/ui";
import { Icon } from "../../components/Icons";
import { AreaChart, DonutChart, HBars } from "../../components/Charts";
import { fmtDate, fmtMoney, titleCase } from "../../lib/format";

const MY_DASHBOARD = gql`
  query MyDashboard {
    myDashboard {
      activeLicenses expiringSoon availableStock vehiclesInTransit totalSales salesThisMonth revenueThisMonth revenueTotal
      pendingPermits openComplaints openCases pendingFees unreadNotifications complianceScore
      salesTrend { label value count }
      stockByStatus { label value count }
    }
    myLicenses { id licenseNo status licenseTypeName appliesTo issuedAt expiresAt daysToExpiry conditions statusReason }
    myApplications { id referenceNo status applicationType licenseTypeName submittedAt createdAt decidedAt decisionReason }
    permits { id referenceNo permitNo status permitType quantity make model supplierName expectedArrival createdAt }
    payments(status: "PENDING") { id referenceNo payableType amount relatedReference status createdAt }
    inspections { id inspectionNo inspectionType scheduledDate status outcome }
    cases { id caseNo title status caseType priority createdAt }
  }
`;

export default function LicenseeDashboard() {
  const { user, org } = useAuth();
  const navigate = useNavigate();
  const { data, loading, error, refetch } = useQuery(MY_DASHBOARD, { fetchPolicy: "cache-and-network", errorPolicy: "all" });
  const d = data?.myDashboard;

  if (loading && !data) return <><PageHeader eyebrow="Licensee workspace" title="Dashboard" /><Loading label="Loading your workspace…" /></>;
  if (error && !d) return <><PageHeader eyebrow="Licensee workspace" title="Dashboard" /><ErrorBanner error={error} onRetry={() => refetch()} /></>;

  const licences = data?.myLicenses || [];
  const apps = data?.myApplications || [];
  const permits = data?.permits || [];
  const pending = data?.payments || [];
  const inspections = data?.inspections || [];
  const cases = data?.cases || [];

  const activeLicenceList = licences.filter((l) => l.status === "ACTIVE");
  const infoRequested = apps.filter((a) => a.status === "INFO_REQUESTED");
  const upcomingInspections = inspections.filter((i) => i.status === "SCHEDULED" || i.status === "IN_PROGRESS").slice(0, 4);
  const openPermits = permits.filter((p) => ["SUBMITTED", "UNDER_REVIEW", "INFO_REQUESTED", "APPROVED"].includes(p.status)).slice(0, 5);
  const stockData = (d?.stockByStatus || []).map((s) => ({
    label: titleCase(s.label),
    value: s.value,
    color: s.label === "AVAILABLE" ? "#2d7a58" : s.label === "SOLD" ? "#c08a3e" : s.label === "IN_TRANSIT" ? "#2f6fa8" : s.label === "CUSTOMS" ? "#63439f" : s.label === "RESERVED" ? "#0f7b71" : "#8a8f7c",
  }));
  const orgStatus = org?.status;

  return (
    <>
      <PageHeader
        eyebrow={`Licensee workspace · ${org?.orgCode || ""}`}
        title={`Welcome back, ${String(user.fullName || "").split(" ")[0]}.`}
        subtitle={`This is the operational and compliance position for ${org?.legalName || "your organisation"}.`}
        actions={
          <>
            <Button variant="outline" icon="car" onClick={() => navigate("/app/inventory")}>Add vehicle</Button>
            <Button variant="primary" icon="badge" onClick={() => navigate("/app/licensing")}>Licence applications</Button>
          </>
        }
      />

      {orgStatus === "SUSPENDED" && (
        <div className="alert-stack">
          <Banner tone="danger" icon="ban"><strong>Your organisation is suspended.</strong> The Authority has suspended your licence{org?.profile?.business_scope ? "" : ""}. You may not trade until the licence is reinstated. Check Compliance for case details and appeal rights.</Banner>
        </div>
      )}
      {orgStatus === "REVOKED" && (
        <div className="alert-stack">
          <Banner tone="danger" icon="ban"><strong>Your licence has been revoked.</strong> You may not trade. A new licence application is required before you can operate again.</Banner>
        </div>
      )}
      {orgStatus === "PENDING" && activeLicenceList.length === 0 && (
        <div className="alert-stack">
          <Banner tone="warn" icon="info"><strong>No active licence yet.</strong> Complete and submit a licence application. You can only trade after the Authority approves it and issues a licence.</Banner>
        </div>
      )}
      {infoRequested.length > 0 && (
        <div className="alert-stack">
          <Banner tone="warn" icon="alertTriangle" actions={<Link to="/app/licensing" className="btn btn-outline btn-sm">Open application</Link>}>
            <strong>{infoRequested.length} application{infoRequested.length > 1 ? "s need" : " needs"} more information.</strong> {infoRequested[0].referenceNo} — read the reviewer note, update the details and resubmit.
          </Banner>
        </div>
      )}
      {pending.length > 0 && (
        <div className="alert-stack">
          <Banner tone="info" icon="creditCard" actions={<Link to="/app/finance" className="btn btn-outline btn-sm">Pay fees</Link>}>
            <strong>{pending.length} unpaid fee invoice{pending.length > 1 ? "s" : ""} totalling {fmtMoney(d?.pendingFees)}.</strong> Unpaid fees block application and permit approvals.
          </Banner>
        </div>
      )}

      <div className="hero-panel">
        <div>
          <div className="eyebrow" style={{ color: "#e8bd7d" }}><span className="dot" /> Compliance health</div>
          <h2>{d?.complianceScore >= 85 ? "Your compliance position is strong." : d?.complianceScore >= 60 ? "Your compliance position needs attention." : "Your compliance position is at risk."}</h2>
          <p>Score {d?.complianceScore ?? "—"} / 100 — based on open enforcement cases, open complaints and failed inspections in the last 12 months. Keep licence details, stock registers and customer files current.</p>
        </div>
        <div className="button-row">
          <Link to="/app/compliance" className="btn btn-outline">Compliance centre</Link>
          <Link to="/app/licensing" className="btn btn-accent">Manage licences</Link>
        </div>
      </div>

      <div className="stats-grid">
        <StatCard label="Active licences" value={d?.activeLicenses ?? "—"} hint={`${d?.expiringSoon ?? 0} due for renewal within 45 days`} icon="badge" />
        <StatCard label="Available stock" value={d?.availableStock ?? "—"} hint={`${d?.vehiclesInTransit ?? 0} in transit or customs`} icon="car" tone="teal" />
        <StatCard label="Revenue this month" value={fmtMoney(d?.revenueThisMonth)} hint={`${d?.salesThisMonth ?? 0} vehicles sold this month`} icon="trendUp" tone="gold" />
        <StatCard label="Pending fees" value={fmtMoney(d?.pendingFees)} hint={`${pending.length} invoice${pending.length === 1 ? "" : "s"} awaiting payment`} icon="wallet" tone={pending.length ? "red" : ""} />
      </div>

      <div className="grid grid-2-1 mt-3">
        <Card title="Vehicle sales revenue" subtitle="Last six months, VAT-inclusive totals in NPR" icon="barChart">
          <AreaChart data={(d?.salesTrend || []).map((p) => ({ label: p.label, value: p.value }))} valueFormatter={(v) => fmtMoney(v)} />
          <div className="row-between mt-2 small muted">
            <span>Total recorded revenue: <strong style={{ color: "var(--ink)" }}>{fmtMoney(d?.revenueTotal)}</strong></span>
            <span>{d?.totalSales ?? 0} completed sale{d?.totalSales === 1 ? "" : "s"}</span>
          </div>
        </Card>
        <Card title="Stock by status" subtitle="All vehicles in your register" icon="car">
          {stockData.length ? <DonutChart data={stockData} centerValue={d?.availableStock ?? 0} centerLabel="Available" /> : <EmptyState icon="car" title="No vehicles yet" text="Add your first vehicle in Inventory." />}
        </Card>
      </div>

      <div className="grid grid-2 mt-3">
        <Card title="Licences" subtitle="Current authorisations held by your organisation" icon="badge" actions={<Link to="/app/licensing" className="btn-link">Manage <Icon name="arrowRight" /></Link>}>
          {activeLicenceList.length === 0 ? (
            <EmptyState icon="badge" title="No active licence" text="Apply for a licence to start trading." action={<Button size="sm" variant="primary" onClick={() => navigate("/app/licensing")}>Start application</Button>} />
          ) : (
            <div className="stack-sm">
              {activeLicenceList.map((l) => (
                <div className="doc-row" key={l.id} style={{ alignItems: "flex-start" }}>
                  <span className="doc-icon"><Icon name="badge" /></span>
                  <div className="doc-meta">
                    <div className="doc-name">{l.licenseTypeName}</div>
                    <div className="doc-sub"><span className="mono">{l.licenseNo}</span> · expires {fmtDate(l.expiresAt)}{l.daysToExpiry !== null ? ` (${l.daysToExpiry} days)` : ""}</div>
                  </div>
                  {l.daysToExpiry !== null && l.daysToExpiry <= 45 ? <span className="badge badge-amber">Renew soon</span> : <StatusBadge value={l.status} />}
                </div>
              ))}
            </div>
          )}
          {licences.some((l) => l.status !== "ACTIVE") && (
            <p className="footnote mt-2">You also have {licences.filter((l) => l.status !== "ACTIVE").length} licence record(s) that are not active. Open Licensing for details.</p>
          )}
        </Card>

        <Card title="Compliance watchlist" subtitle="Inspections, complaints and enforcement" icon="shield" actions={<Link to="/app/compliance" className="btn-link">Open <Icon name="arrowRight" /></Link>}>
          <div className="row mb-2">
            <span className="chip"><Icon name="clipboard" size={13} /> {upcomingInspections.length} upcoming inspection{upcomingInspections.length === 1 ? "" : "s"}</span>
            <span className="chip"><Icon name="message" size={13} /> {d?.openComplaints ?? 0} open complaint{d?.openComplaints === 1 ? "" : "s"}</span>
            <span className="chip"><Icon name="gavel" size={13} /> {d?.openCases ?? 0} open case{d?.openCases === 1 ? "" : "s"}</span>
          </div>
          {upcomingInspections.length === 0 && cases.length === 0 ? (
            <EmptyState icon="shield" title="No open compliance matters" text="Keep premises, registers and records ready for routine inspection." />
          ) : (
            <div className="stack-sm">
              {upcomingInspections.map((i) => (
                <div className="doc-row" key={i.id}>
                  <span className="doc-icon"><Icon name="clipboard" /></span>
                  <div className="doc-meta"><div className="doc-name">{i.inspectionType.replace(/_/g, " ")} inspection</div><div className="doc-sub">{i.inspectionNo} · scheduled {fmtDate(i.scheduledDate)}</div></div>
                  <StatusBadge value={i.status} />
                </div>
              ))}
              {cases.filter((c) => !["CLOSED", "DECIDED"].includes(c.status)).slice(0, 2).map((c) => (
                <div className="doc-row" key={`c-${c.id}`}>
                  <span className="doc-icon" style={{ color: "var(--red)" }}><Icon name="gavel" /></span>
                  <div className="doc-meta"><div className="doc-name">{c.title}</div><div className="doc-sub">{c.caseNo} · {titleCase(c.caseType)} · opened {fmtDate(c.createdAt)}</div></div>
                  <StatusBadge value={c.status} />
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <div className="grid grid-2 mt-3">
        <Card title="Recent applications" subtitle="Licence and amendment applications" icon="fileText" actions={<Link to="/app/licensing" className="btn-link">All applications <Icon name="arrowRight" /></Link>}>
          {apps.length === 0 ? <EmptyState icon="fileText" title="No applications yet" /> : (
            <DataTable
              keyField="id"
              rows={apps.slice(0, 5)}
              columns={[
                { key: "referenceNo", label: "Reference", render: (a) => <><div className="cell-main mono">{a.referenceNo}</div><div className="cell-sub">{a.applicationType} · {fmtDate(a.createdAt)}</div></> },
                { key: "licenseTypeName", label: "Licence type", render: (a) => a.licenseTypeName },
                { key: "status", label: "Status", render: (a) => <StatusBadge value={a.status} /> },
              ]}
            />
          )}
        </Card>
        <Card title="Import permits in progress" subtitle="Permits not yet fully used" icon="ship" actions={<Link to="/app/imports" className="btn-link">All permits <Icon name="arrowRight" /></Link>}>
          {openPermits.length === 0 ? <EmptyState icon="ship" title="No open import permits" text="Submitted and approved permits appear here." /> : (
            <DataTable
              keyField="id"
              rows={openPermits}
              columns={[
                { key: "referenceNo", label: "Permit", render: (p) => <><div className="cell-main mono">{p.permitNo || p.referenceNo}</div><div className="cell-sub">{p.permitType === "VEHICLE_IMPORT" ? "Vehicles" : "Parts"} · {p.quantity} unit(s){p.model ? ` · ${p.make || ""} ${p.model}` : ""}</div></> },
                { key: "status", label: "Status", render: (p) => <StatusBadge value={p.status} /> },
              ]}
            />
          )}
        </Card>
      </div>

      {pending.length > 0 && (
        <div className="mt-3">
          <Card title="Fees awaiting payment" subtitle="Pay online through the demonstration gateway to unblock approvals" icon="creditCard" actions={<Link to="/app/finance" className="btn btn-outline btn-sm">Go to finance</Link>}>
            <DataTable
              rows={pending}
              columns={[
                { key: "referenceNo", label: "Invoice", render: (p) => <><div className="cell-main mono">{p.referenceNo}</div><div className="cell-sub">{p.relatedReference || "—"} · {fmtDate(p.createdAt)}</div></> },
                { key: "payableType", label: "Payable", render: (p) => titleCase(p.payableType) },
                { key: "amount", label: "Amount", align: "right", render: (p) => <strong>{fmtMoney(p.amount)}</strong> },
                { key: "status", label: "Status", render: (p) => <StatusBadge value={p.status} /> },
              ]}
            />
          </Card>
        </div>
      )}

      {d && (d.openCases > 0 || d.openComplaints > 0) && (
        <div className="mt-3">
          <Card title="Enforcement & complaints snapshot" icon="scale">
            <HBars data={[
              { label: "Open complaints", value: d.openComplaints, color: "#c08a3e" },
              { label: "Open cases", value: d.openCases, color: "#b43a2d" },
              { label: "Upcoming inspections", value: (data?.inspections || []).filter((i) => ["SCHEDULED", "IN_PROGRESS"].includes(i.status)).length, color: "#2f6fa8" },
            ]} />
          </Card>
        </div>
      )}
    </>
  );
}
