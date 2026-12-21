import { useMemo, useState } from "react";
import { useQuery, gql } from "@apollo/client";
import { Badge, Banner, Button, Card, EmptyState, ErrorBanner, Loading, Modal, PageHeader, SearchInput, StatCard } from "../../components/ui";
import { downloadCsv } from "../../lib/download";
import { fmtDateTime, titleCase } from "../../lib/format";

const LOGS = gql`
  query AuditLogs($action: String, $search: String, $limit: Int) {
    auditLogs(action: $action, search: $search, limit: $limit) {
      id actorId actorName actorRole action entityType entityId description ipAddress userAgent metadata createdAt
    }
  }
`;

const ACTION_TONE = (a) => {
  if (/LOGIN_FAILED|LOGIN_BLOCKED|REJECT|REVOKE|SUSPEND|DELETE|DISABLED|PENALTY/.test(a)) return "red";
  if (/APPROVED|ISSUED|VERIFIED|PAID|PASSED|RELEASED|REINSTATED|COMPLETED|RESOLVED/.test(a)) return "green";
  if (/SUBMITTED|SCHEDULED|UNDER_REVIEW|INFO_REQUESTED|DECLARED|CREATED|UPDATED|SAVED|FILED/.test(a)) return "amber";
  if (/EXPORT|DOWNLOAD|LOGIN_SUCCESS|LOGOUT/.test(a)) return "blue";
  return "gray";
};

export default function Audit() {
  const [action, setAction] = useState("");
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [limit, setLimit] = useState(200);
  const [view, setView] = useState(null);
  const { data, loading, error, refetch } = useQuery(LOGS, { variables: { action: action || null, search: term || null, limit }, fetchPolicy: "cache-and-network", notifyOnNetworkStatusChange: true, errorPolicy: "all" });
  const logs = data?.auditLogs || [];
  const apply = (e) => { e.preventDefault(); setTerm(search.trim()); };

  const actionOptions = useMemo(() => {
    const set = new Set(logs.map((l) => l.action));
    if (action) set.add(action);
    return [...set].sort();
  }, [logs, action]);

  const totals = useMemo(() => {
    const failed = logs.filter((l) => /LOGIN_FAILED|LOGIN_BLOCKED/.test(l.action)).length;
    const actors = new Set(logs.map((l) => l.actorName)).size;
    return { failed, actors };
  }, [logs]);
  const [copied, setCopied] = useState(false);

  return (
    <>
      <PageHeader eyebrow="Accountability" title="Audit trail" subtitle="Append-only record of security and regulatory events: sign-ins, application and permit decisions, licence status changes, payments, inspections, enforcement actions, document access and exports."
        actions={<Button variant="outline" icon="download" onClick={() => downloadCsv("audit")}>Export audit CSV</Button>} />

      <div className="alert-stack">
        <Banner tone="info" icon="shield"><strong>How to use the trail.</strong> Filter by action or search actor, entity and description. Click a row to see the full entry, IP address, user agent and structured metadata. Entries are created by the server on every regulated action; application users cannot edit or delete them. Retention is configured in Settings.</Banner>
      </div>

      <div className="stats-grid mb-3">
        <StatCard label="Entries shown" value={logs.length} hint={`Limit ${limit} · newest first`} icon="history" />
        <StatCard label="Distinct actors" value={totals.actors} hint="Users and public/system actors" icon="users" tone="teal" />
        <StatCard label="Failed / blocked sign-ins" value={totals.failed} hint="In the entries shown" icon="lock" tone={totals.failed ? "red" : ""} />
        <StatCard label="Evidence export" value="CSV" hint="Latest 5,000 entries · logged on download" icon="download" tone="gold" />
      </div>

      <form className="toolbar" onSubmit={apply}>
        <SearchInput value={search} onChange={setSearch} placeholder="Search description, actor, entity type or entity ID" />
        <button type="submit" className="btn btn-outline">Search</button>
        <select value={action} onChange={(e) => setAction(e.target.value)} aria-label="Filter by action">
          <option value="">All actions ({actionOptions.length})</option>
          {actionOptions.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <select value={limit} onChange={(e) => setLimit(Number(e.target.value))} aria-label="Maximum entries">
          <option value={100}>Last 100 entries</option><option value={200}>Last 200 entries</option><option value={500}>Last 500 entries</option>
        </select>
        {(term || action) && <button type="button" className="btn btn-ghost" onClick={() => { setSearch(""); setTerm(""); setAction(""); }}>Clear</button>}
      </form>

      {error && <ErrorBanner error={error} onRetry={() => refetch()} />}
      {loading && !data ? <Loading label="Loading audit trail…" /> : logs.length === 0 ? (
        <Card><EmptyState icon="history" title="No audit entries match" text="Change the filter or clear the search." /></Card>
      ) : (
        <Card flush>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Timestamp (UTC)</th><th>Actor</th><th>Action</th><th>Entity</th><th>Description</th><th>IP address</th></tr></thead>
              <tbody>
                {logs.map((l) => (
                  <tr key={l.id} onClick={() => setView(l)} style={{ cursor: "pointer" }}>
                    <td className="nowrap small">{fmtDateTime(l.createdAt)}</td>
                    <td><div className="cell-main">{l.actorName || "System"}</div><div className="cell-sub">{titleCase(l.actorRole || "—")}</div></td>
                    <td><Badge tone={ACTION_TONE(l.action)}>{l.action}</Badge></td>
                    <td><div className="small">{titleCase(l.entityType || "—")}</div><div className="cell-sub mono">{l.entityId || "—"}</div></td>
                    <td><div className="small" style={{ maxWidth: 470 }}>{l.description}</div></td>
                    <td className="small mono">{l.ipAddress || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {view && (
        <Modal open onClose={() => { setView(null); setCopied(false); }} size="md" title={view.action} subtitle={`${fmtDateTime(view.createdAt)} · entry #${view.id}`}
          footer={<><Button variant="outline" icon="copy" onClick={async () => { try { await navigator.clipboard.writeText(JSON.stringify(view, null, 2)); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* clipboard may be blocked */ } }}>{copied ? "Copied" : "Copy JSON"}</Button><Button variant="ghost" onClick={() => setView(null)}>Close</Button></>}>
          <div className="row mb-3"><Badge tone={ACTION_TONE(view.action)}>{view.action}</Badge><span className="small muted">Actor: <strong style={{ color: "var(--ink)" }}>{view.actorName || "System"}</strong> ({titleCase(view.actorRole || "—")})</span></div>
          <p className="small mb-3" style={{ color: "var(--ink-2)", lineHeight: 1.65 }}>{view.description}</p>
          <dl className="detail-grid">
            <div className="detail-item"><dt>Entity type</dt><dd>{titleCase(view.entityType || "—")}</dd></div>
            <div className="detail-item"><dt>Entity ID</dt><dd className="mono">{view.entityId || "—"}</dd></div>
            <div className="detail-item"><dt>Actor ID</dt><dd className="mono">{view.actorId || "—"}</dd></div>
            <div className="detail-item"><dt>IP address</dt><dd className="mono">{view.ipAddress || "—"}</dd></div>
            <div className="detail-item" style={{ gridColumn: "1 / -1" }}><dt>User agent</dt><dd className="small break">{view.userAgent || "—"}</dd></div>
          </dl>
          <div className="section-label">Structured metadata</div>
          <pre className="json-block">{JSON.stringify(view.metadata && Object.keys(view.metadata).length ? view.metadata : {}, null, 2)}</pre>
        </Modal>
      )}
    </>
  );
}
