import { useState } from "react";
import { useQuery, useMutation, gql } from "@apollo/client";
import { useAuth } from "../../context/AuthContext";
import {
  Badge, Banner, Button, Card, DataTable, DetailList, EmptyState, ErrorBanner, Input, Loading, Modal, PageHeader,
  Select, StatCard, StatusBadge, Tabs, Textarea, useToast,
} from "../../components/ui";
import { Icon } from "../../components/Icons";
import DocumentPanel from "../../components/DocumentPanel";
import { downloadCsv } from "../../lib/download";
import { fmtDate, fmtDateTime, fmtMoney, titleCase } from "../../lib/format";
import { can } from "../../lib/perms";

const DATA = gql`
  query EnforcementData {
    complaints { id referenceNo complainantName complainantEmail complainantPhone orgId orgName subject category description status priority assignedTo assigneeName resolutionNotes createdAt updatedAt }
    cases {
      id caseNo orgId orgName complaintId complaintRef inspectionId inspectionNo title caseType status priority assignedOfficerId assigneeName allegation findings decision decisionDate appealDeadline appealStatus appealFiledAt appealOutcome penaltyAmount createdAt updatedAt canAppeal
      actions { id actionType description actorName createdAt }
      penaltyPayments { id referenceNo amount status receiptNo notes createdAt }
    }
    organizations { id legalName status }
    users { id fullName role status }
  }
`;
const TRIAGE = gql`mutation TriageComplaint($id: ID!, $status: String!, $priority: String, $note: String) { triageComplaint(id: $id, status: $status, priority: $priority, note: $note) { id status priority resolutionNotes } }`;
const OPEN_CASE = gql`mutation OpenCase($input: CaseInput!) { openCase(input: $input) { id caseNo status } }`;
const ADD_ACTION = gql`mutation AddCaseAction($caseId: ID!, $actionType: String!, $description: String!) { addCaseAction(caseId: $caseId, actionType: $actionType, description: $description) { id caseNo } }`;
const DECIDE_CASE = gql`mutation DecideCase($caseId: ID!, $decision: String!, $findings: String!, $penaltyAmount: Float, $sanction: String) { decideCase(caseId: $caseId, decision: $decision, findings: $findings, penaltyAmount: $penaltyAmount, sanction: $sanction) { id caseNo status decision penaltyAmount appealDeadline } }`;
const RESOLVE_APPEAL = gql`mutation ResolveAppeal($caseId: ID!, $outcome: String!, $note: String!) { resolveAppeal(caseId: $caseId, outcome: $outcome, note: $note) { id caseNo status appealStatus appealOutcome } }`;

const COMPLAINT_FLOW = { NEW: ["TRIAGED", "INVESTIGATING", "DISMISSED"], TRIAGED: ["INVESTIGATING", "DISMISSED", "RESOLVED"], INVESTIGATING: ["RESOLVED"], RESOLVED: ["CLOSED"], DISMISSED: ["CLOSED"], CLOSED: [] };
const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"];

function ComplaintModal({ complaint, canAct, onClose, onOpenCase, onChanged }) {
  const toast = useToast();
  const c = complaint;
  const next = COMPLAINT_FLOW[c.status] || [];
  const [target, setTarget] = useState(next[0] || "");
  const [priority, setPriority] = useState(c.priority || "MEDIUM");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [triage, { loading }] = useMutation(TRIAGE);

  const submit = async () => {
    setError("");
    if (!target) { setError("No further status change is available for this complaint."); return; }
    if (["DISMISSED", "RESOLVED"].includes(target) && note.trim().length < 5) { setError("Record the reason or resolution note."); return; }
    try {
      await triage({ variables: { id: c.id, status: target, priority, note: note.trim() || null } });
      toast.success(`Complaint ${c.referenceNo} moved to ${titleCase(target)}.`);
      onChanged();
      onClose();
    } catch (err) { setError((err.message || "Could not update the complaint.").replace(/^GraphQL error:\s*/i, "")); }
  };
  const canOpenCase = canAct && c.orgId && !["CLOSED", "DISMISSED"].includes(c.status) && !["INVESTIGATING"].includes(c.status);
  return (
    <Modal open onClose={onClose} size="lg" title={`${c.referenceNo} — ${c.subject}`} subtitle={`${titleCase(c.category)} · received ${fmtDate(c.createdAt)}`}
      footer={<>
        {canOpenCase && <Button variant="outline" icon="gavel" onClick={() => onOpenCase(c)}>Open enforcement case</Button>}
        <span className="grow" />
        {canAct && next.length > 0 && <Button variant="primary" icon="arrowRight" loading={loading} onClick={submit}>Update status</Button>}
        <Button variant="ghost" onClick={onClose}>Close</Button>
      </>}>
      <div className="row mb-3"><StatusBadge value={c.status} /><Badge tone={["HIGH", "URGENT"].includes(c.priority) ? "red" : "amber"}>{titleCase(c.priority)} priority</Badge>{c.orgName && <Badge tone="gray">{c.orgName}</Badge>}</div>
      {error && <ErrorBanner error={error} />}
      <DetailList cols={2} items={[
        { label: "Complainant", value: c.complainantName || "Anonymous" },
        { label: "Contact", value: [c.complainantEmail, c.complainantPhone].filter(Boolean).join(" · ") || "—" },
        { label: "Licensed business", value: c.orgName || "Not linked to a licensed business" },
        { label: "Assigned officer", value: c.assigneeName || "Unassigned" },
        { label: "Description", value: <span className="pre-line">{c.description}</span> },
        { label: "Resolution / notes", value: c.resolutionNotes || "—" },
      ]} />
      {canAct && next.length > 0 && (
        <div className="form-section">
          <div className="form-section-title">Triage / status decision</div>
          <p className="field-hint mb-2">The complainant does not receive an automatic email in this demonstration build. The licensee is notified of status changes when the complaint is linked to their organisation.</p>
          <div className="field-row">
            <Select label="Move complaint to" required value={target} onChange={(e) => setTarget(e.target.value)} options={next.map((s) => ({ value: s, label: titleCase(s) }))} />
            <Select label="Priority" value={priority} onChange={(e) => setPriority(e.target.value)} options={PRIORITIES} />
          </div>
          <Textarea label={["DISMISSED", "RESOLVED"].includes(target) ? "Resolution / dismissal reason (required)" : "Note (optional)"} rows={3} value={note} onChange={(e) => { setNote(e.target.value); setError(""); }} placeholder="Summarise the assessment, evidence reviewed, outcome and any action taken." maxLength={3000} />
        </div>
      )}
      {canAct && next.length === 0 && <div className="inline-note mt-2">This complaint is closed. No further action is possible.</div>}
    </Modal>
  );
}

function CaseFormModal({ organizations, users, preset, onClose, onDone }) {
  const toast = useToast();
  const officers = (users || []).filter((u) => u.status === "ACTIVE" && ["ENFORCEMENT_OFFICER", "SUPER_ADMIN"].includes(u.role));
  const [form, setForm] = useState({ orgId: preset?.orgId ? String(preset.orgId) : "", title: preset ? `Complaint ${preset.referenceNo}: ${preset.subject}`.slice(0, 220) : "", caseType: preset ? "COMPLAINT" : "ENFORCEMENT", priority: preset?.priority && PRIORITIES.includes(preset.priority) ? preset.priority : "MEDIUM", assigneeId: "", allegation: preset ? `${preset.description}\n\nComplaint category: ${titleCase(preset.category)}. Complainant: ${preset.complainantName || "Anonymous"}.` : "" });
  const [error, setError] = useState("");
  const [open, { loading }] = useMutation(OPEN_CASE);
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setError(""); };
  const submit = async () => {
    setError("");
    if (!form.orgId) { setError("Select the organisation the case is against."); return; }
    if (form.title.trim().length < 5) { setError("Enter a case title."); return; }
    if (form.allegation.trim().length < 10) { setError("Describe the allegation in at least 10 characters."); return; }
    try {
      const res = await open({ variables: { input: { orgId: form.orgId, complaintId: preset?.id || null, title: form.title.trim(), caseType: form.caseType, priority: form.priority, assigneeId: form.assigneeId || null, allegation: form.allegation.trim() } } });
      toast.success(`Case ${res.data.openCase.caseNo} opened.`);
      onDone(res.data.openCase.id);
    } catch (err) { setError((err.message || "Could not open the case.").replace(/^GraphQL error:\s*/i, "")); }
  };
  return (
    <Modal open onClose={loading ? undefined : onClose} size="lg" title="Open enforcement case" subtitle={preset ? `From complaint ${preset.referenceNo}. The complaint moves to Investigating and is linked to the case.` : "Open a case from an inspection failure, complaint or proactive investigation."}
      footer={<><Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button><Button variant="primary" icon="gavel" loading={loading} onClick={submit}>Open case</Button></>}>
      {error && <ErrorBanner error={error} />}
      <div className="field-row">
        <Select label="Organisation under investigation" required value={form.orgId} onChange={set("orgId")} placeholder="Select organisation" options={(organizations || []).map((o) => ({ value: String(o.id), label: `${o.legalName} · ${titleCase(o.status)}` }))} />
        <Select label="Case type" value={form.caseType} onChange={set("caseType")} options={[{ value: "ENFORCEMENT", label: "Enforcement" }, { value: "COMPLAINT", label: "Complaint" }, { value: "INSPECTION_FAILURE", label: "Inspection failure" }]} />
      </div>
      <Input label="Case title" required value={form.title} onChange={set("title")} placeholder="Short title, e.g. Sale of vehicle without valid dealer licence" maxLength={220} />
      <div className="field-row">
        <Select label="Priority" value={form.priority} onChange={set("priority")} options={PRIORITIES} />
        <Select label="Assign to" value={form.assigneeId} onChange={set("assigneeId")} placeholder="Auto-assign to an enforcement officer" options={officers.map((u) => ({ value: String(u.id), label: `${u.fullName} · ${titleCase(u.role)}` }))} />
      </div>
      <Textarea label="Allegation" required rows={4} value={form.allegation} onChange={set("allegation")} placeholder="State the alleged contravention, the facts, dates and evidence relied on." maxLength={5000} />
    </Modal>
  );
}

function AddActionModal({ caseRow, onClose, onDone }) {
  const toast = useToast();
  const [type, setType] = useState("NOTE");
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [add, { loading }] = useMutation(ADD_ACTION);
  const submit = async () => {
    setError("");
    if (text.trim().length < 3) { setError("Enter a description."); return; }
    try { await add({ variables: { caseId: caseRow.id, actionType: type, description: text.trim() } }); toast.success("Case action recorded."); onDone(); }
    catch (err) { setError((err.message || "Could not add the action.").replace(/^GraphQL error:\s*/i, "")); }
  };
  return (
    <Modal open onClose={loading ? undefined : onClose} title={`Add case action — ${caseRow.caseNo}`} footer={<><Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button><Button variant="primary" icon="save" loading={loading} onClick={submit}>Record action</Button></>}>
      {error && <ErrorBanner error={error} />}
      <Select label="Action type" value={type} onChange={(e) => setType(e.target.value)} options={[{ value: "NOTE", label: "Internal note (not notified)" }, { value: "NOTICE", label: "Enforcement notice (notifies licensee)" }, { value: "SHOW_CAUSE", label: "Show-cause notice (notifies licensee)" }]} />
      {type !== "NOTE" && <div className="inline-note warn mb-2">The licensee is notified immediately with this text.</div>}
      <Textarea label="Description" required rows={4} value={text} onChange={(e) => { setText(e.target.value); setError(""); }} placeholder="Record the action, directions given, deadline and any response required." maxLength={3000} />
    </Modal>
  );
}

function DecideCaseModal({ caseRow, onClose, onDone }) {
  const toast = useToast();
  const [form, setForm] = useState({ findings: "", decision: "", penaltyAmount: "", sanction: "NONE" });
  const [error, setError] = useState("");
  const [decide, { loading }] = useMutation(DECIDE_CASE);
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setError(""); };
  const submit = async () => {
    setError("");
    if (form.findings.trim().length < 10) { setError("Record the case findings in at least 10 characters."); return; }
    if (form.decision.trim().length < 5) { setError("Enter the decision and orders made."); return; }
    if (form.penaltyAmount !== "" && !(Number(form.penaltyAmount) >= 0)) { setError("Penalty amount must be zero or more."); return; }
    try {
      const res = await decide({ variables: { caseId: caseRow.id, decision: form.decision.trim(), findings: form.findings.trim(), penaltyAmount: form.penaltyAmount === "" ? 0 : Number(form.penaltyAmount), sanction: form.sanction } });
      toast.success(`Decision recorded for ${caseRow.caseNo}. Appeal deadline ${fmtDate(res.data.decideCase.appealDeadline)}.`);
      onDone();
    } catch (err) { setError((err.message || "Could not record the decision.").replace(/^GraphQL error:\s*/i, "")); }
  };
  return (
    <Modal open onClose={loading ? undefined : onClose} size="lg" title={`Decide case ${caseRow.caseNo}`} subtitle={`${caseRow.orgName} · ${caseRow.title}`}
      footer={<><Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button><Button variant="primary" icon="gavel" loading={loading} onClick={submit}>Issue decision</Button></>}>
      {error && <ErrorBanner error={error} />}
      {["SUSPEND_LICENSE", "REVOKE_LICENSE"].includes(form.sanction) && <div className="inline-note danger mb-2"><strong>{form.sanction === "SUSPEND_LICENSE" ? "Suspension" : "Revocation"} sanction.</strong> All active{form.sanction === "REVOKE_LICENSE" ? " (and suspended)" : ""} licences of this organisation will be {form.sanction === "SUSPEND_LICENSE" ? "suspended" : "revoked"} immediately. A licence sanction is not lifted automatically if an appeal later succeeds. {form.sanction === "REVOKE_LICENSE" ? "A revoked licence cannot be reinstated." : ""}</div>}
      <Textarea label="Case findings" required rows={3} value={form.findings} onChange={set("findings")} placeholder="Facts established on the balance of evidence: what was verified, admitted or documented." maxLength={5000} />
      <Textarea label="Decision and orders" required rows={3} value={form.decision} onChange={set("decision")} placeholder="The order made, directions to the licensee, and any compliance deadline." maxLength={5000} />
      <div className="field-row-3">
        <Input label="Administrative penalty (NPR)" type="number" min="0" step="0.01" value={form.penaltyAmount} onChange={set("penaltyAmount")} placeholder="0" hint="A penalty invoice is generated if above zero." />
        <Select label="Licence sanction" value={form.sanction} onChange={set("sanction")} options={[{ value: "NONE", label: "No licence sanction" }, { value: "WARNING", label: "Warning (recorded)" }, { value: "SUSPEND_LICENSE", label: "Suspend all active licences" }, { value: "REVOKE_LICENSE", label: "Revoke licences" }]} />
        <div className="field"><label>Appeal window</label><div className="inline-note"><strong>30 days</strong></div><span className="field-hint">The licensee may file one appeal.</span></div>
      </div>
    </Modal>
  );
}

function ResolveAppealModal({ caseRow, onClose, onDone }) {
  const toast = useToast();
  const [outcome, setOutcome] = useState("UPHELD");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [resolve, { loading }] = useMutation(RESOLVE_APPEAL);
  const submit = async () => {
    setError("");
    if (note.trim().length < 10) { setError("Record the reasons for the appeal decision (at least 10 characters)."); return; }
    try { await resolve({ variables: { caseId: caseRow.id, outcome, note: note.trim() } }); toast.success(`Appeal ${outcome.toLowerCase()} recorded.`); onDone(); }
    catch (err) { setError((err.message || "Could not record the appeal outcome.").replace(/^GraphQL error:\s*/i, "")); }
  };
  return (
    <Modal open onClose={loading ? undefined : onClose} title={`Decide appeal — ${caseRow.caseNo}`} subtitle="Review the grounds filed by the licensee and issue the appeal decision."
      footer={<><Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button><Button variant="primary" icon="gavel" loading={loading} onClick={submit}>Record appeal decision</Button></>}>
      {error && <ErrorBanner error={error} />}
      <Select label="Appeal outcome" required value={outcome} onChange={(e) => setOutcome(e.target.value)} options={[{ value: "UPHELD", label: "Upheld — the original decision stands" }, { value: "OVERTURNED", label: "Overturned — the decision is set aside" }]} />
      {outcome === "OVERTURNED" && <div className="inline-note warn mb-2">Overturning closes the appeal. Any licence reinstatement or refund is handled separately by the responsible team; the system does not do it automatically.</div>}
      <Textarea label="Reasons for the appeal decision" required rows={4} value={note} onChange={(e) => { setNote(e.target.value); setError(""); }} placeholder="Address each ground of appeal and explain why it succeeds or fails." maxLength={3000} />
    </Modal>
  );
}

function CaseModal({ caseRow, canAct, onClose, onChanged }) {
  const c = caseRow;
  const [addOpen, setAddOpen] = useState(false);
  const [decideOpen, setDecideOpen] = useState(false);
  const [appealOpen, setAppealOpen] = useState(false);
  const decided = ["DECIDED", "APPEALED", "CLOSED"].includes(c.status);
  const appealPending = c.status === "APPEALED" && c.appealStatus === "FILED";
  const appealText = (c.actions || []).find((a) => a.actionType === "APPEAL");
  return (
    <>
      <Modal open onClose={onClose} size="lg" title={`${c.caseNo} — ${c.title}`} subtitle={`${c.orgName} · ${titleCase(c.caseType)} case · opened ${fmtDate(c.createdAt)}`}
        footer={<>
          {canAct && !decided && <Button variant="outline" icon="plus" onClick={() => setAddOpen(true)}>Add action</Button>}
          {canAct && !decided && <Button variant="primary" icon="gavel" onClick={() => setDecideOpen(true)}>Decide case</Button>}
          {canAct && appealPending && <Button variant="accent" icon="scale" onClick={() => setAppealOpen(true)}>Decide appeal</Button>}
          <span className="grow" /><Button variant="ghost" onClick={onClose}>Close</Button>
        </>}>
        <div className="row mb-3"><StatusBadge value={c.status} /><Badge tone={["HIGH", "URGENT"].includes(c.priority) ? "red" : "amber"}>{titleCase(c.priority)} priority</Badge>{c.appealStatus !== "NONE" && <Badge tone="violet">Appeal {titleCase(c.appealStatus)}</Badge>}{c.penaltyAmount > 0 && <Badge tone="red">Penalty {fmtMoney(c.penaltyAmount)}</Badge>}</div>
        {appealPending && <div className="banner banner-info mb-3"><Icon name="flag" /><div><strong>Appeal pending.</strong> Filed {fmtDateTime(c.appealFiledAt)}. {appealText ? `Grounds: ${appealText.description.replace(/^Appeal filed:\s*/i, "")}` : ""}</div></div>}
        {c.appealOutcome && <div className={`banner ${c.appealStatus === "OVERTURNED" ? "banner-success" : "banner-danger"} mb-3`}><Icon name={c.appealStatus === "OVERTURNED" ? "checkCircle" : "alertCircle"} /><div><strong>Appeal {c.appealStatus.toLowerCase()}.</strong> {c.appealOutcome}</div></div>}

        <div className="section-label">Case details</div>
        <DetailList cols={2} items={[
          { label: "Organisation", value: c.orgName },
          { label: "Assigned officer", value: c.assigneeName || "Unassigned" },
          { label: "Linked complaint", value: c.complaintRef || "—" },
          { label: "Linked inspection", value: c.inspectionNo || "—" },
          { label: "Allegation", value: <span className="pre-line">{c.allegation}</span> },
          { label: "Findings", value: <span className="pre-line">{c.findings || "Not recorded yet."}</span> },
        ]} />

        {(c.decision || c.decisionDate) && (
          <>
            <div className="section-label">Decision</div>
            <div className="inline-note danger">
              <div className="row-between mb-2"><strong>Decided {fmtDate(c.decisionDate)}</strong><span className="small">Appeal deadline {fmtDate(c.appealDeadline)}</span></div>
              <div className="pre-line">{c.decision}</div>
              {c.penaltyAmount > 0 && <div className="mt-2"><strong>Penalty: {fmtMoney(c.penaltyAmount)}</strong>{(c.penaltyPayments || []).map((p) => <div key={p.id} className="small">Invoice <span className="mono">{p.referenceNo}</span> — <StatusBadge value={p.status} /> {p.receiptNo ? `· receipt ${p.receiptNo}` : ""}</div>)}</div>}
            </div>
          </>
        )}

        <div className="section-label">Case timeline</div>
        <div className="timeline">
          {(c.actions || []).map((a) => (
            <div className="timeline-item" key={a.id}>
              <span className="timeline-dot" style={{ background: a.actionType === "DECISION" ? "var(--gold)" : a.actionType === "APPEAL" ? "var(--violet)" : a.actionType === "NOTICE" || a.actionType === "SHOW_CAUSE" ? "var(--red)" : undefined }} />
              <div className="timeline-title">{titleCase(a.actionType)} <span className="muted" style={{ fontWeight: 400 }}>· {a.actorName || "TTRA"}</span></div>
              <div className="timeline-meta">{fmtDateTime(a.createdAt)}</div>
              <div className="timeline-text">{a.description}</div>
            </div>
          ))}
          {(c.actions || []).length === 0 && <p className="small muted">No timeline entries yet.</p>}
        </div>

        <div className="mt-3"><DocumentPanel entityType="CASE" entityId={c.id} title="Case documents" readOnly /></div>
      </Modal>
      {addOpen && <AddActionModal caseRow={c} onClose={() => setAddOpen(false)} onDone={() => { setAddOpen(false); onChanged(); }} />}
      {decideOpen && <DecideCaseModal caseRow={c} onClose={() => setDecideOpen(false)} onDone={() => { setDecideOpen(false); onChanged(); onClose(); }} />}
      {appealOpen && <ResolveAppealModal caseRow={c} onClose={() => setAppealOpen(false)} onDone={() => { setAppealOpen(false); onChanged(); onClose(); }} />}
    </>
  );
}

export default function Enforcement() {
  const { user } = useAuth();
  const canAct = can(user, "enforcement");
  const [tab, setTab] = useState("complaints");
  const [complaintView, setComplaintView] = useState(null);
  const [caseView, setCaseView] = useState(null);
  const [caseForm, setCaseForm] = useState(null);
  const { data, loading, error, refetch } = useQuery(DATA, { fetchPolicy: "cache-and-network", errorPolicy: "all" });
  const complaints = data?.complaints || [];
  const cases = data?.cases || [];
  const organizations = data?.organizations || [];
  const users = data?.users || [];
  const selectedComplaint = complaintView ? complaints.find((c) => String(c.id) === String(complaintView)) : null;
  const selectedCase = caseView ? cases.find((c) => String(c.id) === String(caseView)) : null;

  const newComplaints = complaints.filter((c) => c.status === "NEW");
  const openCases = cases.filter((c) => ["OPEN", "INVESTIGATING", "HEARING"].includes(c.status));
  const appealed = cases.filter((c) => c.status === "APPEALED");

  return (
    <>
      <PageHeader eyebrow="Enforcement" title="Complaints, cases, sanctions & appeals" subtitle="Triage public complaints, open and investigate enforcement cases, issue notices, decide sanctions and penalties, and determine appeals."
        actions={<><Button variant="outline" icon="download" onClick={() => downloadCsv("complaints")}>Export complaints</Button><Button variant="outline" icon="download" onClick={() => downloadCsv("cases")}>Export cases</Button>{canAct && <Button variant="primary" icon="plus" onClick={() => setCaseForm({ preset: null })}>Open case</Button>}</>} />

      {!canAct && <div className="alert-stack"><Banner tone="info" icon="lock"><strong>Read-only view for your role.</strong> Only enforcement officers and super administrators can triage complaints, open or decide cases and determine appeals. Licensing officers manage licence status on the Applications &amp; licences page.</Banner></div>}
      {error && <ErrorBanner error={error} onRetry={() => refetch()} />}

      <div className="stats-grid mb-3">
        <StatCard label="New complaints" value={newComplaints.length} hint="Awaiting triage" icon="message" tone={newComplaints.length ? "gold" : ""} />
        <StatCard label="Open cases" value={openCases.length} hint="Open, investigating or hearing" icon="gavel" tone={openCases.length ? "blue" : ""} />
        <StatCard label="Appeals pending" value={appealed.length} hint="Awaiting appeal decision" icon="scale" tone={appealed.length ? "red" : "teal"} />
        <StatCard label="Penalties ordered" value={fmtMoney(cases.reduce((s, c) => s + Number(c.penaltyAmount || 0), 0))} hint="Across all decided cases" icon="coins" tone="gold" />
      </div>

      <Tabs active={tab} onChange={setTab} tabs={[{ value: "complaints", label: "Complaints", count: complaints.length }, { value: "cases", label: "Cases & appeals", count: cases.length }]} />

      {loading && !data ? <Loading /> : tab === "complaints" ? (
        complaints.length === 0 ? <Card><EmptyState icon="message" title="No complaints received" text="Complaints submitted through the public portal appear here for triage." /></Card> : (
          <Card flush>
            <DataTable rows={complaints} onRowClick={(c) => setComplaintView(c.id)} columns={[
              { key: "referenceNo", label: "Complaint", render: (c) => <><div className="cell-main mono">{c.referenceNo}</div><div className="cell-sub">{titleCase(c.category)} · {fmtDate(c.createdAt)}</div></> },
              { key: "subject", label: "Subject / complainant", render: (c) => <><strong>{c.subject}</strong><div className="cell-sub">{c.complainantName || "Anonymous"} · {c.orgName || "No licensee linked"}</div></> },
              { key: "priority", label: "Priority", render: (c) => <Badge tone={["HIGH", "URGENT"].includes(c.priority) ? "red" : "amber"}>{titleCase(c.priority)}</Badge> },
              { key: "assigneeName", label: "Assigned", render: (c) => c.assigneeName || <span className="muted">Unassigned</span> },
              { key: "status", label: "Status", render: (c) => <StatusBadge value={c.status} /> },
              { key: "action", label: "", align: "right", render: () => <span className="btn-link">Open <Icon name="arrowRight" /></span> },
            ]} />
          </Card>
        )
      ) : (
        cases.length === 0 ? <Card><EmptyState icon="gavel" title="No enforcement cases" text="Cases are opened from complaints, failed inspections or proactive investigations." action={canAct && <Button variant="primary" icon="plus" onClick={() => setCaseForm({ preset: null })}>Open case</Button>} /></Card> : (
          <Card flush>
            <DataTable rows={cases} onRowClick={(c) => setCaseView(c.id)} columns={[
              { key: "caseNo", label: "Case", render: (c) => <><div className="cell-main mono">{c.caseNo}</div><div className="cell-sub">{titleCase(c.caseType)} · opened {fmtDate(c.createdAt)}</div></> },
              { key: "title", label: "Title / organisation", render: (c) => <><strong>{c.title}</strong><div className="cell-sub">{c.orgName}{c.complaintRef ? ` · complaint ${c.complaintRef}` : ""}{c.inspectionNo ? ` · inspection ${c.inspectionNo}` : ""}</div></> },
              { key: "priority", label: "Priority", render: (c) => <Badge tone={["HIGH", "URGENT"].includes(c.priority) ? "red" : "amber"}>{titleCase(c.priority)}</Badge> },
              { key: "assigneeName", label: "Officer", render: (c) => c.assigneeName || <span className="muted">Unassigned</span> },
              { key: "penaltyAmount", label: "Penalty", align: "right", render: (c) => c.penaltyAmount > 0 ? fmtMoney(c.penaltyAmount) : "—" },
              { key: "status", label: "Status", render: (c) => <><StatusBadge value={c.status} />{c.appealStatus !== "NONE" && <div className="cell-sub">Appeal {titleCase(c.appealStatus)}</div>}</> },
            ]} />
          </Card>
        )
      )}

      {selectedComplaint && (
        <ComplaintModal complaint={selectedComplaint} canAct={canAct} onClose={() => setComplaintView(null)} onChanged={() => refetch()}
          onOpenCase={(c) => { setComplaintView(null); setCaseForm({ preset: c }); }} />
      )}
      {caseForm && <CaseFormModal organizations={organizations} users={users} preset={caseForm.preset} onClose={() => setCaseForm(null)} onDone={(id) => { setCaseForm(null); refetch().then(() => { if (id) { setTab("cases"); setCaseView(id); } }); }} />}
      {selectedCase && <CaseModal caseRow={selectedCase} canAct={canAct} onClose={() => { setCaseView(null); refetch(); }} onChanged={() => refetch()} />}
    </>
  );
}
