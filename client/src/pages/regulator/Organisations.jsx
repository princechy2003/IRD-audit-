import { useState } from "react";
import { useQuery, gql } from "@apollo/client";
import { Badge, Button, Card, DataTable, DetailList, EmptyState, ErrorBanner, Loading, Modal, PageHeader, SearchInput, StatCard, StatusBadge } from "../../components/ui";
import { Icon } from "../../components/Icons";
import { downloadCsv } from "../../lib/download";
import { fmtDate, fmtMoney, titleCase } from "../../lib/format";

const ORGS = gql`
  query RegulatorOrganisations($search: String, $status: String) {
    organizations(search: $search, status: $status) {
      id orgCode legalName tradeName orgType registrationNo panVatNo incorporatedDate email phone website address city province country status riskRating
      profile createdAt updatedAt activeLicenses
      premises { id name premiseType address city province areaSqm ownership status }
      licenses { id licenseNo status licenseTypeName appliesTo issuedAt expiresAt daysToExpiry conditions statusReason }
    }
  }
`;

const STATUSES = ["", "ACTIVE", "PENDING", "SUSPENDED", "REVOKED"];

export default function Organisations() {
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [view, setView] = useState(null);
  const { data, loading, error, refetch } = useQuery(ORGS, { variables: { search: term || null, status: status || null }, fetchPolicy: "cache-and-network", notifyOnNetworkStatusChange: true, errorPolicy: "all" });
  const orgs = data?.organizations || [];
  const apply = (e) => { e.preventDefault(); setTerm(search.trim()); };
  const org = view ? orgs.find((o) => String(o.id) === String(view)) : null;
  const counts = orgs.reduce((acc, o) => { acc[o.status] = (acc[o.status] || 0) + 1; return acc; }, {});
  const profile = org?.profile || {};
  const directors = Array.isArray(profile.directors) ? profile.directors : [];

  return (
    <>
      <PageHeader eyebrow="Registry" title="Organisations" subtitle="Every registered dealer and importer, including applicants, active licensees, suspended and revoked organisations, with their premises and licence history."
        actions={<Button variant="outline" icon="download" onClick={() => downloadCsv("organizations")}>Export organisations</Button>} />

      <div className="stats-grid mb-3">
        <StatCard label="Active organisations" value={counts.ACTIVE || 0} hint="Hold at least one active licence" icon="building" tone="teal" />
        <StatCard label="Pending applicants" value={counts.PENDING || 0} hint="No active licence yet" icon="clock" tone="gold" />
        <StatCard label="Suspended" value={counts.SUSPENDED || 0} hint="May not trade" icon="ban" tone={counts.SUSPENDED ? "red" : ""} />
        <StatCard label="Revoked" value={counts.REVOKED || 0} hint="Licences permanently ended" icon="x" tone={counts.REVOKED ? "red" : ""} />
      </div>

      <form className="toolbar" onSubmit={apply}>
        <SearchInput value={search} onChange={setSearch} placeholder="Search name, org code or registration number" />
        <button type="submit" className="btn btn-outline">Search</button>
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by organisation status">{STATUSES.map((s) => <option key={s} value={s}>{s ? titleCase(s) : "All statuses"}</option>)}</select>
        {(term || status) && <button type="button" className="btn btn-ghost" onClick={() => { setSearch(""); setTerm(""); setStatus(""); }}>Clear</button>}
        <span className="small muted" style={{ marginLeft: "auto" }}>{orgs.length} organisation{orgs.length === 1 ? "" : "s"}</span>
      </form>

      {error && <ErrorBanner error={error} onRetry={() => refetch()} />}
      {loading && !data ? <Loading /> : orgs.length === 0 ? <Card><EmptyState icon="building" title="No organisations match" text="Change the filters." /></Card> : (
        <Card flush>
          <DataTable rows={orgs} onRowClick={(o) => setView(o.id)} columns={[
            { key: "legalName", label: "Organisation", render: (o) => <><div className="cell-main">{o.legalName}</div><div className="cell-sub">{o.tradeName ? `Trading as ${o.tradeName} · ` : ""}{o.orgCode}</div></> },
            { key: "orgType", label: "Type", render: (o) => <Badge tone="teal">{titleCase(o.orgType)}</Badge> },
            { key: "location", label: "Location", render: (o) => <>{o.city || "—"}<div className="cell-sub">{o.province || "—"}</div></> },
            { key: "contact", label: "Contact", render: (o) => <>{o.email || "—"}<div className="cell-sub">{o.phone || "—"}</div></> },
            { key: "activeLicenses", label: "Active licences", align: "right", render: (o) => <strong>{o.activeLicenses || 0}</strong> },
            { key: "riskRating", label: "Risk", render: (o) => <Badge tone={o.riskRating === "HIGH" ? "red" : o.riskRating === "MEDIUM" ? "amber" : "green"}>{titleCase(o.riskRating || "LOW")}</Badge> },
            { key: "status", label: "Status", render: (o) => <StatusBadge value={o.status} /> },
          ]} />
        </Card>
      )}

      {org && (
        <Modal open onClose={() => setView(null)} size="lg" title={org.legalName} subtitle={`${org.orgCode} · ${titleCase(org.orgType)} · registered ${fmtDate(org.createdAt)}`} footer={<Button variant="ghost" onClick={() => setView(null)}>Close</Button>}>
          <div className="row mb-3"><StatusBadge value={org.status} /><Badge tone={org.riskRating === "HIGH" ? "red" : org.riskRating === "MEDIUM" ? "amber" : "green"}>{titleCase(org.riskRating || "LOW")} risk</Badge><Badge tone="teal">{org.activeLicenses || 0} active licence(s)</Badge></div>
          <div className="section-label">Identity & contact</div>
          <DetailList cols={3} items={[
            { label: "Legal name", value: org.legalName }, { label: "Trading name", value: org.tradeName || "—" }, { label: "Organisation code", value: <span className="mono">{org.orgCode}</span> },
            { label: "Type", value: titleCase(org.orgType) }, { label: "Registration no.", value: org.registrationNo || "—" }, { label: "PAN / VAT", value: org.panVatNo || "—" },
            { label: "Email", value: org.email || "—" }, { label: "Phone", value: org.phone || "—" }, { label: "Website", value: org.website || "—" },
            { label: "Address", value: [org.address, org.city, org.province, org.country].filter(Boolean).join(", ") || "—" },
            { label: "Incorporated", value: org.incorporatedDate ? fmtDate(org.incorporatedDate) : "—" },
            { label: "Last updated", value: fmtDate(org.updatedAt) },
          ]} />

          <div className="section-label">Directors / proprietors</div>
          {directors.length === 0 ? <p className="small muted">No directors recorded in the profile. Check the application payload.</p> : (
            <div className="grid grid-2" style={{ gap: 8 }}>
              {directors.map((d, i) => (
                <div className="doc-row" key={i}><span className="doc-icon"><Icon name="user" /></span><div className="doc-meta"><div className="doc-name">{d.name}</div><div className="doc-sub">{d.designation || "Director"} · {d.share_percent ?? 0}%{d.citizenship ? ` · ID ${d.citizenship}` : ""}</div></div><Badge tone="green">{d.share_percent ?? 0}%</Badge></div>
              ))}
            </div>
          )}
          {profile.bank_guarantee?.amount ? <div className="inline-note mt-2"><strong>Bank guarantee:</strong> {fmtMoney(profile.bank_guarantee.amount)} · {profile.bank_guarantee.bank || "Bank"} {profile.bank_guarantee.reference ? `· Ref ${profile.bank_guarantee.reference}` : ""}</div> : null}

          <div className="section-label">Premises ({org.premises?.length || 0})</div>
          {(org.premises || []).length === 0 ? <p className="small muted">No registered premises on file.</p> : (
            <div className="stack-sm">
              {(org.premises || []).map((p) => (
                <div className="doc-row" key={p.id}><span className="doc-icon"><Icon name="mapPin" /></span><div className="doc-meta"><div className="doc-name">{p.name || p.premiseType}</div><div className="doc-sub">{p.address}, {[p.city, p.province].filter(Boolean).join(", ")} · {titleCase(p.ownership)}{p.areaSqm ? ` · ${Number(p.areaSqm).toLocaleString("en-IN")} m²` : ""}</div></div><StatusBadge value={p.status} /></div>
              ))}
            </div>
          )}

          <div className="section-label">Licences ({org.licenses?.length || 0})</div>
          {(org.licenses || []).length === 0 ? <p className="small muted">No licences issued yet.</p> : (
            <div className="stack-sm">
              {(org.licenses || []).map((l) => (
                <div className="doc-row" key={l.id}><span className="doc-icon"><Icon name="badge" /></span><div className="doc-meta"><div className="doc-name">{l.licenseTypeName} · <span className="mono">{l.licenseNo}</span></div><div className="doc-sub">Issued {fmtDate(l.issuedAt)} · expires {fmtDate(l.expiresAt)}{l.statusReason ? ` · ${l.statusReason}` : ""}</div></div><StatusBadge value={l.status} /></div>
              ))}
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
