import { useMemo, useState } from "react";
import { useQuery, gql } from "@apollo/client";
import { Link } from "react-router-dom";
import { Icon } from "../components/Icons";
import { Badge, EmptyState, ErrorBanner, Loading, StatusBadge } from "../components/ui";
import { fmtDate, titleCase } from "../lib/format";

const REGISTER = gql`
  query PublicRegister($search: String, $type: String, $status: String) {
    publicLicenses(search: $search, type: $type, status: $status) {
      id licenseNo status licenseTypeName licenseTypeCode appliesTo orgName orgType orgCity
      issuedAt expiresAt daysToExpiry
    }
    licenseTypes { id code name appliesTo isActive }
  }
`;

const STATUSES = [
  { value: "", label: "All statuses" },
  { value: "ACTIVE", label: "Active" },
  { value: "EXPIRED", label: "Expired" },
  { value: "SUSPENDED", label: "Suspended" },
  { value: "REVOKED", label: "Revoked" },
];

export default function Register() {
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const { data, loading, error, refetch } = useQuery(REGISTER, {
    variables: { search: term || null, type: type || null, status: status || null },
    fetchPolicy: "cache-and-network",
    notifyOnNetworkStatusChange: true,
  });
  const rows = data?.publicLicenses || [];
  const types = data?.licenseTypes || [];
  const counts = useMemo(() => rows.reduce((acc, r) => { acc[r.status] = (acc[r.status] || 0) + 1; return acc; }, {}), [rows]);

  const applySearch = (e) => { e.preventDefault(); setTerm(search.trim()); };

  return (
    <div className="public-page">
      <div className="public-page-head">
        <div className="eyebrow"><span className="dot" /> Public register</div>
        <h1>Register of licensed dealers and importers</h1>
        <p>Search the public register of licences issued by the Trade &amp; Transport Regulatory Authority. The register shows every licence, including suspended, revoked and expired licences. Always confirm the licence number before you pay a deposit or sign a contract.</p>
      </div>

      <div className="banner banner-info mb-3">
        <Icon name="info" />
        <div><strong>How to read this register.</strong> An <em>Active</em> licence means the holder may trade in the scope shown. <em>Suspended</em> and <em>Revoked</em> holders may not trade. Contact the Authority if a seller cannot show a matching licence.</div>
      </div>

      <form className="register-filters" onSubmit={applySearch}>
        <div className="input-search" style={{ maxWidth: 440 }}>
          <Icon name="search" />
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by licence number, legal name or trading name" aria-label="Search register" />
        </div>
        <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Filter by licence type">
          <option value="">All licence types</option>
          {types.filter((t) => t.isActive !== false).map((t) => <option key={t.id} value={t.code}>{t.name}</option>)}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
          {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
        <button type="submit" className="btn btn-primary">Search</button>
        {(term || type || status) && (
          <button type="button" className="btn btn-ghost" onClick={() => { setSearch(""); setTerm(""); setType(""); setStatus(""); }}>Clear filters</button>
        )}
      </form>

      <div className="row-between mb-2">
        <div className="row small muted">
          <span><strong style={{ color: "var(--ink)" }}>{rows.length}</strong> licence{rows.length === 1 ? "" : "s"} found</span>
          {Object.entries(counts).map(([k, v]) => <Badge key={k} tone={k === "ACTIVE" ? "green" : k === "SUSPENDED" || k === "REVOKED" ? "red" : "gray"}>{titleCase(k)}: {v}</Badge>)}
        </div>
        <span className="small muted">Sorted by licence number</span>
      </div>

      {error && <ErrorBanner error={error} onRetry={() => refetch()} />}
      {loading && !data ? <Loading label="Loading public register…" /> : rows.length === 0 ? (
        <div className="card"><EmptyState icon="search" title="No licences match your filters" text="Check the licence number or clear the filters. Only licences recorded in this demonstration register are shown." /></div>
      ) : (
        <div className={`register-grid ${loading ? "fade-in" : ""}`}>
          {rows.map((l) => (
            <article className="register-card" key={l.id}>
              <div className="register-card-top">
                <div>
                  <h3>{l.orgName}</h3>
                  <span className="lic-no">{l.licenseNo}</span>
                </div>
                <StatusBadge value={l.status} />
              </div>
              <div>{l.licenseTypeName} <span className="muted small">· {titleCase(l.appliesTo || l.orgType || "")}</span></div>
              <div className="register-meta">
                <div><span>Licence holder type</span><strong>{titleCase(l.orgType || "—")}</strong></div>
                <div><span>Location</span><strong>{l.orgCity || "—"}</strong></div>
                <div><span>Issued on</span><strong>{fmtDate(l.issuedAt)}</strong></div>
                <div><span>Expires on</span><strong>{fmtDate(l.expiresAt)}</strong></div>
              </div>
              <div className="row" style={{ justifyContent: "space-between" }}>
                {l.status === "ACTIVE" && l.daysToExpiry !== null && l.daysToExpiry !== undefined && (
                  <span className="tiny muted">Renewal due in {l.daysToExpiry} day{l.daysToExpiry === 1 ? "" : "s"}</span>
                )}
                <Link to={`/verify?no=${encodeURIComponent(l.licenseNo)}`} className="btn-link" style={{ marginLeft: "auto" }}>Verify this licence <Icon name="arrowRight" /></Link>
              </div>
            </article>
          ))}
        </div>
      )}

      <div className="mt-4 section-head" style={{ marginBottom: 0 }}>
        <p className="small">Do you believe a business is trading without a valid licence? <Link to="/complaints" className="btn-link">Submit a complaint to the Authority</Link>.</p>
      </div>
    </div>
  );
}
