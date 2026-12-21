import { useState } from "react";
import { useQuery, useMutation, gql } from "@apollo/client";
import { useAuth } from "../../context/AuthContext";
import {
  Badge, Banner, Button, Card, DataTable, DetailList, EmptyState, ErrorBanner, Input, Loading, Modal, PageHeader,
  Select, StatCard, StatusBadge, Textarea, useToast,
} from "../../components/ui";
import { Icon } from "../../components/Icons";
import { downloadCsv } from "../../lib/download";
import { fmtDate, fmtDateTime, titleCase } from "../../lib/format";
import { can } from "../../lib/perms";

const DATA = gql`
  query RegulatorInspections {
    inspections { id inspectionNo orgId orgName licenseId licenseNo permitId permitNo applicationId applicationReference inspectionType scheduledDate conductedDate inspectorId inspectorName status outcome findings checklist correctiveActionDue completedAt createdAt }
    organizations { id legalName orgType status }
    licenses { id licenseNo orgId orgName status }
    permits { id referenceNo permitNo orgId orgName status permitType }
    applications { id referenceNo orgId orgName status licenseTypeName }
    users { id fullName role status }
  }
`;
const SCHEDULE = gql`mutation ScheduleInspection($input: InspectionInput!) { scheduleInspection(input: $input) { id inspectionNo scheduledDate status } }`;
const COMPLETE = gql`mutation CompleteInspection($id: ID!, $outcome: String!, $findings: String!, $checklist: JSON, $correctiveActionDue: String) { completeInspection(id: $id, outcome: $outcome, findings: $findings, checklist: $checklist, correctiveActionDue: $correctiveActionDue) { id inspectionNo outcome status } }`;

const today = () => new Date().toISOString().slice(0, 10);
const TYPES = [
  { value: "COMPLIANCE", label: "Compliance inspection (licence holder)" },
  { value: "LICENSING", label: "Licensing inspection (new application)" },
  { value: "RENEWAL", label: "Renewal inspection (existing application)" },
  { value: "IMPORT_GOODS", label: "Import goods inspection (approved permit)" },
  { value: "FOLLOW_UP", label: "Follow-up inspection (corrective action)" },
];

const STANDARD_CHECKS = [
  "Licence or authorisation displayed at the approved premises",
  "Statutory stock and sales registers are complete and current",
  "Customer and registration files are complete for recent sales",
  "Tax invoices issued for all vehicle sales",
  "Premises, signage and records match the approved licence",
];

function ScheduleModal({ data, onClose, onDone }) {
  const toast = useToast();
  const inspectors = (data?.users || []).filter((u) => u.status === "ACTIVE" && ["INSPECTOR", "SUPER_ADMIN"].includes(u.role));
  const [form, setForm] = useState({ inspectionType: "COMPLIANCE", orgId: "", licenceId: "", permitId: "", applicationId: "", scheduledDate: today(), inspectorId: inspectors[0]?.id ? String(inspectors[0].id) : "" });
  const [error, setError] = useState("");
  const [schedule, { loading }] = useMutation(SCHEDULE);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value, ...(k === "inspectionType" ? { licenceId: "", permitId: "", applicationId: "" } : {}) }));
  const orgs = (data?.organizations || []).filter((o) => o.status !== "REVOKED" || true);
  const orgLicences = (data?.licenses || []).filter((l) => String(l.orgId) === String(form.orgId));
  const orgPermits = (data?.permits || []).filter((p) => String(p.orgId) === String(form.orgId) && ["APPROVED", "USED"].includes(p.status));
  const orgApps = (data?.applications || []).filter((a) => String(a.orgId) === String(form.orgId) && !["DRAFT", "WITHDRAWN"].includes(a.status));
  const needsLicence = ["COMPLIANCE", "FOLLOW_UP"].includes(form.inspectionType);
  const needsPermit = form.inspectionType === "IMPORT_GOODS";
  const needsApp = ["LICENSING", "RENEWAL"].includes(form.inspectionType);

  const submit = async () => {
    setError("");
    if (!form.orgId) { setError("Select the organisation to inspect."); return; }
    if (needsLicence && !form.licenceId) { setError("Select the licence to inspect."); return; }
    if (needsPermit && !form.permitId) { setError("Select the approved import permit."); return; }
    if (needsApp && !form.applicationId) { setError("Select the licence application."); return; }
    if (!form.scheduledDate || form.scheduledDate < today()) { setError("Inspection date must be today or later."); return; }
    if (!form.inspectorId) { setError("Select an inspector."); return; }
    try {
      const res = await schedule({ variables: { input: { inspectionType: form.inspectionType, orgId: form.orgId, licenseId: needsLicence || form.inspectionType === "IMPORT_GOODS" ? form.licenceId || null : null, permitId: needsPermit ? form.permitId : null, applicationId: needsApp ? form.applicationId : null, scheduledDate: form.scheduledDate, inspectorId: form.inspectorId } } });
      toast.success(`Inspection ${res.data.scheduleInspection.inspectionNo} scheduled for ${fmtDate(form.scheduledDate)}.`);
      onDone();
    } catch (err) { setError((err.message || "Could not schedule the inspection.").replace(/^GraphQL error:\s*/i, "")); }
  };
  return (
    <Modal open onClose={loading ? undefined : onClose} size="lg" title="Schedule an inspection" subtitle="Link the visit to the right record so the inspection result feeds the licence or permit decision."
      footer={<><Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button><Button variant="primary" icon="calendar" loading={loading} onClick={submit}>Schedule inspection</Button></>}>
      {error && <ErrorBanner error={error} />}
      <div className="field-row">
        <Select label="Inspection type" required value={form.inspectionType} onChange={set("inspectionType")} options={TYPES} />
        <Select label="Organisation" required value={form.orgId} onChange={set("orgId")} placeholder="Select organisation" options={orgs.map((o) => ({ value: String(o.id), label: `${o.legalName} · ${titleCase(o.orgType)} · ${titleCase(o.status)}` }))} />
      </div>
      {needsLicence && (
        <Select label="Licence" required value={form.licenceId} onChange={set("licenceId")} placeholder={form.orgId ? (orgLicences.length ? "Select licence" : "This organisation has no licences") : "Select an organisation first"} options={orgLicences.map((l) => ({ value: String(l.id), label: `${l.licenseNo} · ${titleCase(l.status)}` }))} />
      )}
      {needsPermit && (
        <Select label="Import permit" required value={form.permitId} onChange={set("permitId")} placeholder={form.orgId ? (orgPermits.length ? "Select approved permit" : "No approved permits for this organisation") : "Select an organisation first"} options={orgPermits.map((p) => ({ value: String(p.id), label: `${p.permitNo || p.referenceNo} · ${p.permitType === "VEHICLE_IMPORT" ? "Vehicles" : "Parts"} · ${titleCase(p.status)}` }))} hint="The permit licence is linked automatically." />
      )}
      {needsApp && (
        <Select label="Licence application" required value={form.applicationId} onChange={set("applicationId")} placeholder={form.orgId ? (orgApps.length ? "Select application" : "No applications for this organisation") : "Select an organisation first"} options={orgApps.map((a) => ({ value: String(a.id), label: `${a.referenceNo} · ${a.licenseTypeName} · ${titleCase(a.status)}` }))} hint="Licensing inspections must be linked to an application. A passed inspection is required to approve licence types that need one." />
      )}
      <div className="field-row">
        <Input label="Scheduled date" type="date" required min={today()} value={form.scheduledDate} onChange={set("scheduledDate")} />
        <Select label="Inspector" required value={form.inspectorId} onChange={set("inspectorId")} placeholder="Select inspector" options={inspectors.map((u) => ({ value: String(u.id), label: `${u.fullName} · ${titleCase(u.role)}` }))} />
      </div>
      <p className="footnote">The organisation receives a notification. The assigned inspector (or a super administrator) completes the inspection and records findings, checklist results and any corrective action due date.</p>
    </Modal>
  );
}

function CompleteModal({ ins, user, onClose, onDone }) {
  const toast = useToast();
  const [outcome, setOutcome] = useState("PASSED");
  const [findings, setFindings] = useState("");
  const [due, setDue] = useState("");
  const [checks, setChecks] = useState(() => STANDARD_CHECKS.map((item) => ({ item, result: "PASS", note: "" })));
  const [error, setError] = useState("");
  const [complete, { loading }] = useMutation(COMPLETE);
  const setCheck = (i, k, v) => setChecks((list) => list.map((c, idx) => (idx === i ? { ...c, [k]: v } : c)));

  const submit = async () => {
    setError("");
    if (findings.trim().length < 10) { setError("Record inspection findings in at least 10 characters."); return; }
    if (outcome === "FAILED" && !due) { setError("Set a corrective action due date for a failed inspection."); return; }
    try {
      await complete({ variables: { id: ins.id, outcome, findings: findings.trim(), checklist: checks, correctiveActionDue: due || null } });
      toast.success(outcome === "FAILED" ? "Inspection completed as FAILED. An enforcement case was opened automatically." : `Inspection completed: ${titleCase(outcome)}.`);
      onDone();
    } catch (err) { setError((err.message || "Could not complete the inspection.").replace(/^GraphQL error:\s*/i, "")); }
  };
  return (
    <Modal open onClose={loading ? undefined : onClose} size="lg" title={`Complete inspection ${ins.inspectionNo}`} subtitle={`${ins.orgName} · ${titleCase(ins.inspectionType)} inspection · scheduled ${fmtDate(ins.scheduledDate)} · inspector ${ins.inspectorName || "—"}`}
      footer={<><Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button><Button variant={outcome === "FAILED" ? "danger" : "primary"} icon="checkCircle" loading={loading} onClick={submit}>Submit inspection report</Button></>}>
      {error && <ErrorBanner error={error} />}
      {outcome === "FAILED" && <div className="inline-note danger mb-2"><strong>Failed inspections open an enforcement case automatically</strong> and notify the enforcement team. Set a realistic corrective action due date.</div>}
      {outcome === "CONDITIONAL" && <div className="inline-note warn mb-2">A conditional pass still satisfies the licensing inspection requirement. Record the conditions the licensee must meet.</div>}
      <div className="field-row">
        <Select label="Outcome" required value={outcome} onChange={(e) => setOutcome(e.target.value)} options={[{ value: "PASSED", label: "Passed — compliant" }, { value: "CONDITIONAL", label: "Conditional — minor issues to correct" }, { value: "FAILED", label: "Failed — enforcement case opens" }]} />
        <Input label={outcome === "FAILED" ? "Corrective action due date (required)" : "Corrective action due date (optional)"} type="date" min={today()} value={due} onChange={(e) => setDue(e.target.value)} />
      </div>
      <div className="section-label">Checklist</div>
      <div className="stack-sm mb-3">
        {checks.map((c, i) => (
          <div key={i} style={{ display: "grid", gridTemplateColumns: "1.4fr 0.6fr 1fr", gap: 8, alignItems: "center" }}>
            <span className="small">{c.item}</span>
            <select value={c.result} onChange={(e) => setCheck(i, "result", e.target.value)} aria-label={`Result for ${c.item}`} className="input" style={{ minHeight: 36, padding: "6px 8px", fontSize: "0.8rem" }}>
              <option value="PASS">Pass</option><option value="FAIL">Fail</option><option value="NOT_APPLICABLE">N/A</option>
            </select>
            <input className="input" value={c.note} onChange={(e) => setCheck(i, "note", e.target.value)} placeholder="Note (optional)" aria-label={`Note for ${c.item}`} style={{ minHeight: 36, padding: "6px 9px", fontSize: "0.8rem" }} />
          </div>
        ))}
      </div>
      <Textarea label="Findings and observations" required rows={4} value={findings} onChange={(e) => { setFindings(e.target.value); setError(""); }} placeholder="Describe what was verified on site, records reviewed, non-compliances found and instructions given to the licensee." maxLength={5000} hint="At least 10 characters. The licensee sees these findings." />
    </Modal>
  );
}

function ViewModal({ ins, onClose }) {
  const checklist = Array.isArray(ins.checklist) ? ins.checklist : [];
  return (
    <Modal open onClose={onClose} title={`${ins.inspectionNo} — ${ins.orgName}`} subtitle={`${titleCase(ins.inspectionType)} inspection · scheduled ${fmtDate(ins.scheduledDate)}`} footer={<Button variant="ghost" onClick={onClose}>Close</Button>}>
      <div className="row mb-3"><StatusBadge value={ins.status} /><StatusBadge value={ins.outcome} /><Badge tone="gray">Inspector: {ins.inspectorName || "Unassigned"}</Badge></div>
      <DetailList cols={2} items={[
        { label: "Organisation", value: ins.orgName },
        { label: "Linked record", value: ins.applicationReference || ins.permitNo || ins.licenseNo || "—" },
        { label: "Scheduled", value: fmtDate(ins.scheduledDate) },
        { label: "Conducted", value: ins.conductedDate ? fmtDate(ins.conductedDate) : "—" },
        { label: "Completed at", value: ins.completedAt ? fmtDateTime(ins.completedAt) : "—" },
        { label: "Corrective action due", value: ins.correctiveActionDue ? fmtDate(ins.correctiveActionDue) : "—" },
        { label: "Findings", value: <span className="pre-line">{ins.findings || "Not recorded yet."}</span> },
      ]} />
      {checklist.length > 0 && (
        <>
          <div className="section-label">Checklist results</div>
          <div className="stack-sm">
            {checklist.map((c, i) => (
              <div className="doc-row" key={i}>
                <span className="doc-icon" style={{ color: c.result === "PASS" ? "var(--forest-600)" : c.result === "FAIL" ? "var(--red)" : "var(--muted)" }}><Icon name={c.result === "PASS" ? "checkCircle" : c.result === "FAIL" ? "alertCircle" : "info"} /></span>
                <div className="doc-meta"><div className="doc-name">{c.item}</div>{c.note && <div className="doc-sub">{c.note}</div>}</div>
                <StatusBadge value={c.result} />
              </div>
            ))}
          </div>
        </>
      )}
    </Modal>
  );
}

export default function Inspections() {
  const { user } = useAuth();
  const toast = useToast();
  const [filter, setFilter] = useState("");
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [completeIns, setCompleteIns] = useState(null);
  const [viewIns, setViewIns] = useState(null);
  const { data, loading, error, refetch } = useQuery(DATA, { fetchPolicy: "cache-and-network", errorPolicy: "all" });
  const inspections = data?.inspections || [];
  const filtered = filter ? inspections.filter((i) => i.status === filter) : inspections;
  const canSchedule = can(user, "scheduleInspection");
  const canComplete = can(user, "completeInspection");
  const mayComplete = (i) => canComplete && ["SCHEDULED", "IN_PROGRESS"].includes(i.status) && (user.role === "SUPER_ADMIN" || Number(i.inspectorId) === Number(user.id));
  const counts = inspections.reduce((acc, i) => { acc[i.status] = (acc[i.status] || 0) + 1; return acc; }, {});
  const failed = inspections.filter((i) => i.outcome === "FAILED").length;
  const passed = inspections.filter((i) => ["PASSED", "CONDITIONAL"].includes(i.outcome)).length;

  return (
    <>
      <PageHeader eyebrow="Inspection services" title="Inspection scheduling & reports" subtitle="Schedule licensing, renewal, import goods and compliance inspections, and record findings, checklist results and corrective action dates."
        actions={<><Button variant="outline" icon="download" onClick={() => downloadCsv("inspections")}>Export inspections</Button>{canSchedule && <Button variant="primary" icon="plus" onClick={() => setScheduleOpen(true)}>Schedule inspection</Button>}</>} />

      {!canComplete && <div className="alert-stack"><Banner tone="info" icon="lock"><strong>Your role can view and {canSchedule ? "schedule" : "read"} inspections.</strong> Only the assigned inspector or a super administrator can complete an inspection and record the outcome.</Banner></div>}
      {error && <ErrorBanner error={error} onRetry={() => refetch()} />}

      <div className="stats-grid mb-3">
        <StatCard label="Scheduled" value={counts.SCHEDULED || 0} hint="Awaiting visit" icon="calendar" tone="blue" />
        <StatCard label="Completed" value={counts.COMPLETED || 0} hint={`${passed} passed or conditional`} icon="checkCircle" tone="teal" />
        <StatCard label="Failed" value={failed} hint="Enforcement case opens automatically" icon="alertTriangle" tone={failed ? "red" : ""} />
        <StatCard label="Total inspections" value={inspections.length} hint="All time" icon="clipboard" />
      </div>

      <div className="toolbar">
        <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter by inspection status">
          <option value="">All statuses</option><option value="SCHEDULED">Scheduled</option><option value="IN_PROGRESS">In progress</option><option value="COMPLETED">Completed</option>
        </select>
        <span className="small muted" style={{ marginLeft: "auto" }}>{filtered.length} inspection{filtered.length === 1 ? "" : "s"}</span>
      </div>

      {loading && !data ? <Loading /> : filtered.length === 0 ? <Card><EmptyState icon="clipboard" title="No inspections found" text={canSchedule ? "Schedule an inspection from here, from an application, or from an import permit." : "No inspections match this filter."} action={canSchedule && <Button variant="primary" icon="plus" onClick={() => setScheduleOpen(true)}>Schedule inspection</Button>} /></Card> : (
        <Card flush>
          <DataTable rows={filtered} onRowClick={setViewIns} columns={[
            { key: "inspectionNo", label: "Inspection", render: (i) => <><div className="cell-main mono">{i.inspectionNo}</div><div className="cell-sub">{titleCase(i.inspectionType)} inspection</div></> },
            { key: "orgName", label: "Organisation", render: (i) => <><strong>{i.orgName}</strong><div className="cell-sub">{i.applicationReference ? `Application ${i.applicationReference}` : i.permitNo ? `Permit ${i.permitNo}` : i.licenseNo ? `Licence ${i.licenseNo}` : "No linked record"}</div></> },
            { key: "scheduledDate", label: "Scheduled", render: (i) => <>{fmtDate(i.scheduledDate)}{i.conductedDate ? <div className="cell-sub">Conducted {fmtDate(i.conductedDate)}</div> : null}</> },
            { key: "inspectorName", label: "Inspector", render: (i) => i.inspectorName || <span className="muted">Unassigned</span> },
            { key: "status", label: "Status", render: (i) => <StatusBadge value={i.status} /> },
            { key: "outcome", label: "Outcome", render: (i) => <><StatusBadge value={i.outcome} />{i.correctiveActionDue ? <div className="cell-sub" style={{ color: "var(--red)" }}>Correct by {fmtDate(i.correctiveActionDue)}</div> : null}</> },
            { key: "actions", label: "", align: "right", render: (i) => <div className="table-actions" style={{ justifyContent: "flex-end" }} onClick={(e) => e.stopPropagation()}>{mayComplete(i) ? <Button size="sm" variant="primary" icon="checkCircle" onClick={() => setCompleteIns(i)}>Complete</Button> : <Button size="sm" variant="outline" icon="eye" onClick={() => setViewIns(i)}>View</Button>}</div> },
          ]} />
        </Card>
      )}

      {scheduleOpen && <ScheduleModal data={data} onClose={() => setScheduleOpen(false)} onDone={() => { setScheduleOpen(false); refetch(); }} />}
      {completeIns && <CompleteModal ins={completeIns} user={user} onClose={() => setCompleteIns(null)} onDone={() => { setCompleteIns(null); refetch(); }} />}
      {viewIns && <ViewModal ins={viewIns} onClose={() => setViewIns(null)} />}
    </>
  );
}
