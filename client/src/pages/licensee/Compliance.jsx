import { useState } from "react";
import { useQuery, useMutation, gql } from "@apollo/client";
import { useAuth } from "../../context/AuthContext";
import {
  Badge, Banner, Button, Card, DataTable, DetailList, EmptyState, ErrorBanner, Loading, Modal, PageHeader,
  StatCard, StatusBadge, Tabs, Textarea, useToast,
} from "../../components/ui";
import { Icon } from "../../components/Icons";
import DocumentPanel from "../../components/DocumentPanel";
import { downloadCsv } from "../../lib/download";
import { fmtDate, fmtDateTime, fmtMoney, titleCase } from "../../lib/format";

const DATA = gql`
  query ComplianceData {
    inspections { id inspectionNo inspectionType scheduledDate conductedDate status outcome findings checklist correctiveActionDue completedAt createdAt }
    complaints { id referenceNo subject category description status priority resolutionNotes createdAt updatedAt }
    cases {
      id caseNo title caseType status priority allegation findings decision decisionDate appealDeadline appealStatus appealFiledAt appealOutcome penaltyAmount createdAt canAppeal
      actions { id actionType description actorName createdAt }
      penaltyPayments { id referenceNo amount status receiptNo notes createdAt }
    }
    myLicenses { id licenseNo licenseTypeName status expiresAt conditions statusReason }
  }
`;
const FILE_APPEAL = gql`mutation FileAppeal($caseId: ID!, $grounds: String!) { fileAppeal(caseId: $caseId, grounds: $grounds) { id status appealStatus } }`;
const PAY_FEE = gql`mutation PayFee($paymentId: ID!) { payFee(paymentId: $paymentId) { id status receiptNo amount } }`;

function AppealModal({ caseRow, onClose, onDone }) {
  const toast = useToast();
  const [grounds, setGrounds] = useState("");
  const [error, setError] = useState("");
  const [file, { loading }] = useMutation(FILE_APPEAL);
  const submit = async () => {
    setError("");
    if (grounds.trim().length < 20) { setError("State the grounds of appeal in at least 20 characters."); return; }
    try {
      await file({ variables: { caseId: caseRow.id, grounds: grounds.trim() } });
      toast.success("Appeal filed. An enforcement officer will review it.");
      onDone();
    } catch (err) { setError((err.message || "Appeal could not be filed.").replace(/^GraphQL error:\s*/i, "")); }
  };
  return (
    <Modal open onClose={loading ? undefined : onClose} title={`Appeal ${caseRow.caseNo}`} subtitle={`Decision date ${fmtDate(caseRow.decisionDate)} · appeal deadline ${fmtDate(caseRow.appealDeadline)}`}
      footer={<><Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button><Button variant="primary" icon="send" loading={loading} onClick={submit}>File appeal</Button></>}>
      {error && <ErrorBanner error={error} />}
      <div className="inline-note warn mb-2"><strong>Decision under appeal:</strong> {caseRow.decision}</div>
      <Textarea label="Grounds of appeal" required rows={5} value={grounds} onChange={(e) => { setGrounds(e.target.value); setError(""); }} placeholder="Explain why the decision is wrong in fact or law. Refer to evidence, inspection findings and any mitigating steps taken." maxLength={5000} hint="At least 20 characters. An appeal is decided by the enforcement team. A licence sanction is not lifted automatically." />
    </Modal>
  );
}

function CaseModal({ caseRow, orgId, isAdmin, onClose, onChanged }) {
  const toast = useToast();
  const [appealOpen, setAppealOpen] = useState(false);
  const [toPay, setToPay] = useState(null);
  const [payFee, { loading: paying }] = useMutation(PAY_FEE);
  const c = caseRow;

  const pay = async () => {
    try {
      await payFee({ variables: { paymentId: toPay.id } });
      toast.success("Penalty paid. Receipt issued.");
      setToPay(null); onChanged();
    } catch (err) { toast.error((err.message || "Payment failed.").replace(/^GraphQL error:\s*/i, "")); setToPay(null); }
  };

  return (
    <>
      <Modal open onClose={onClose} size="lg" title={`${c.caseNo} — ${c.title}`} subtitle={`${titleCase(c.caseType)} case · opened ${fmtDate(c.createdAt)}`}
        footer={<>
          {c.canAppeal && isAdmin && <Button variant="accent" icon="flag" onClick={() => setAppealOpen(true)}>File appeal</Button>}
          {c.canAppeal && !isAdmin && <span className="small muted">Only a licensee administrator can file an appeal.</span>}
          <span className="grow" /><Button variant="ghost" onClick={onClose}>Close</Button>
        </>}>
        <div className="row mb-3"><StatusBadge value={c.status} /><Badge tone={c.priority === "URGENT" || c.priority === "HIGH" ? "red" : "amber"}>{titleCase(c.priority)} priority</Badge>{c.appealStatus !== "NONE" && <Badge tone="violet">Appeal {titleCase(c.appealStatus)}</Badge>}</div>

        {c.appealStatus === "FILED" && <div className="banner banner-info mb-3"><Icon name="clock" /><div><strong>Appeal is pending.</strong> Filed {fmtDateTime(c.appealFiledAt)}. The enforcement team will record a decision. {c.appealDeadline ? `The appeal was filed against the decision dated ${fmtDate(c.decisionDate)}.` : ""}</div></div>}
        {c.appealOutcome && <div className={`banner ${c.appealStatus === "OVERTURNED" ? "banner-success" : "banner-danger"} mb-3`}><Icon name={c.appealStatus === "OVERTURNED" ? "checkCircle" : "alertCircle"} /><div><strong>Appeal {c.appealStatus.toLowerCase()}.</strong> {c.appealOutcome}{c.appealStatus === "OVERTURNED" ? " Any licence reinstatement is recorded separately by the licensing team." : ""}</div></div>}

        <div className="section-label">Allegation & findings</div>
        <DetailList cols={2} items={[
          { label: "Case type", value: titleCase(c.caseType) },
          { label: "Priority", value: titleCase(c.priority) },
          { label: "Allegation", value: <span className="pre-line">{c.allegation || "—"}</span> },
          { label: "Findings", value: <span className="pre-line">{c.findings || "Not recorded yet."}</span> },
        ]} />

        {(c.decision || c.penaltyAmount > 0) && (
          <>
            <div className="section-label">Decision</div>
            <div className="inline-note danger mb-2">
              <div className="row-between mb-2"><strong>Decision dated {fmtDate(c.decisionDate)}</strong>{c.penaltyAmount > 0 && <strong>Penalty {fmtMoney(c.penaltyAmount)}</strong>}</div>
              <div className="pre-line">{c.decision || "—"}</div>
              {c.appealDeadline && c.appealStatus === "NONE" && <div className="small mt-2">Appeal deadline: <strong>{fmtDate(c.appealDeadline)}</strong> (30 days from the decision date).</div>}
            </div>
          </>
        )}

        {(c.penaltyPayments || []).length > 0 && (
          <>
            <div className="section-label">Penalty invoices</div>
            <div className="stack-sm">
              {c.penaltyPayments.map((p) => (
                <div className="doc-row" key={p.id}>
                  <span className="doc-icon"><Icon name="receipt" /></span>
                  <div className="doc-meta"><div className="doc-name mono">{p.referenceNo} · {fmtMoney(p.amount)}</div><div className="doc-sub">{p.status === "VERIFIED" ? `Receipt ${p.receiptNo || "—"}` : "Awaiting payment"}</div></div>
                  {p.status === "PENDING" && isAdmin ? <Button size="sm" variant="accent" icon="creditCard" onClick={() => setToPay(p)}>Pay demo</Button> : <StatusBadge value={p.status} />}
                </div>
              ))}
            </div>
          </>
        )}

        <div className="section-label">Case timeline</div>
        <div className="timeline">
          {(c.actions || []).map((a) => (
            <div className="timeline-item" key={a.id}>
              <span className="timeline-dot" />
              <div className="timeline-title">{titleCase(a.actionType)} <span className="muted" style={{ fontWeight: 400 }}>· {a.actorName || "TTRA"}</span></div>
              <div className="timeline-meta">{fmtDateTime(a.createdAt)}</div>
              <div className="timeline-text">{a.description}</div>
            </div>
          ))}
          {(c.actions || []).length === 0 && <p className="small muted">No timeline entries yet.</p>}
        </div>

        <div className="mt-3"><DocumentPanel entityType="CASE" entityId={c.id} title="Case documents" readOnly /></div>
      </Modal>

      {appealOpen && <AppealModal caseRow={c} onClose={() => setAppealOpen(false)} onDone={() => { setAppealOpen(false); onChanged(); onClose(); }} />}
      <Modal open={Boolean(toPay)} onClose={() => setToPay(null)} title={`Pay penalty ${fmtMoney(toPay?.amount || 0)}?`} size="sm"
        footer={<><Button variant="outline" onClick={() => setToPay(null)} disabled={paying}>Cancel</Button><Button variant="primary" loading={paying} onClick={pay}>Pay now (demo)</Button></>}>
        <p className="small" style={{ color: "var(--ink-2)", lineHeight: 1.65 }}>Pay invoice <strong className="mono">{toPay?.referenceNo}</strong> through the demonstration payment gateway. A receipt number is issued and the case record is updated. No real money moves.</p>
      </Modal>
    </>
  );
}

function InspectionModal({ ins, onClose }) {
  const checklist = Array.isArray(ins.checklist) ? ins.checklist : [];
  return (
    <Modal open onClose={onClose} title={`${ins.inspectionNo} — ${titleCase(ins.inspectionType)} inspection`} subtitle={`Scheduled ${fmtDate(ins.scheduledDate)} · status ${titleCase(ins.status)}`}
      footer={<Button variant="ghost" onClick={onClose}>Close</Button>}>
      <DetailList cols={2} items={[
        { label: "Inspection type", value: titleCase(ins.inspectionType) },
        { label: "Status", value: <StatusBadge value={ins.status} /> },
        { label: "Outcome", value: <StatusBadge value={ins.outcome} /> },
        { label: "Scheduled date", value: fmtDate(ins.scheduledDate) },
        { label: "Conducted date", value: ins.conductedDate ? fmtDate(ins.conductedDate) : "—" },
        { label: "Corrective action due", value: ins.correctiveActionDue ? fmtDate(ins.correctiveActionDue) : "—" },
        { label: "Findings", value: <span className="pre-line">{ins.findings || "Not recorded yet."}</span> },
      ]} />
      {checklist.length > 0 && (
        <>
          <div className="section-label">Checklist</div>
          <div className="stack-sm">
            {checklist.map((item, i) => (
              <div className="doc-row" key={i}>
                <span className="doc-icon" style={{ color: item.result === "PASS" ? "var(--forest-600)" : item.result === "FAIL" ? "var(--red)" : "var(--muted)" }}><Icon name={item.result === "PASS" ? "checkCircle" : item.result === "FAIL" ? "alertCircle" : "info"} /></span>
                <div className="doc-meta"><div className="doc-name">{item.item}</div>{item.note && <div className="doc-sub">{item.note}</div>}</div>
                <StatusBadge value={item.result} />
              </div>
            ))}
          </div>
        </>
      )}
      <div className="inline-note mt-3">Keep the inspection report, corrected records and any photographs ready. If the outcome is FAILED, an enforcement case opens automatically and a corrective action due date applies.</div>
    </Modal>
  );
}

export default function Compliance() {
  const { isLicenseeAdmin } = useAuth();
  const [tab, setTab] = useState("inspections");
  const [insView, setInsView] = useState(null);
  const [caseView, setCaseView] = useState(null);
  const { data, loading, error, refetch } = useQuery(DATA, { fetchPolicy: "cache-and-network", errorPolicy: "all" });
  const inspections = data?.inspections || [];
  const complaints = data?.complaints || [];
  const cases = data?.cases || [];
  const licences = data?.myLicenses || [];
  const selectedCase = caseView ? cases.find((c) => String(c.id) === String(caseView)) : null;

  const openComplaints = complaints.filter((c) => !["CLOSED", "RESOLVED", "DISMISSED"].includes(c.status));
  const openCases = cases.filter((c) => !["CLOSED", "DECIDED"].includes(c.status));
  const upcoming = inspections.filter((i) => ["SCHEDULED", "IN_PROGRESS"].includes(i.status));
  const appealable = cases.filter((c) => c.canAppeal);
  const failed = inspections.filter((i) => i.outcome === "FAILED");

  return (
    <>
      <PageHeader eyebrow="Compliance" title="Inspections, complaints, cases & appeals" subtitle="See every TTRA compliance action that affects your organisation and exercise your right to respond or appeal."
        actions={<Button variant="outline" icon="download" onClick={() => downloadCsv("cases")}>Export cases</Button>} />

      {appealable.length > 0 && (
        <div className="alert-stack"><Banner tone="warn" icon="flag" actions={<Button size="sm" variant="primary" onClick={() => { setTab("cases"); setCaseView(appealable[0].id); }}>Open case</Button>}>
          <strong>{appealable.length} decision{appealable.length > 1 ? "s are" : " is"} open for appeal.</strong> {appealable[0].caseNo} — appeal deadline {fmtDate(appealable[0].appealDeadline)}. Only a licensee administrator can file an appeal.
        </Banner></div>
      )}
      {openCases.some((c) => c.status === "APPEALED") && (
        <div className="alert-stack"><Banner tone="info" icon="clock"><strong>An appeal is pending with the Authority.</strong> The enforcement team will record the outcome in the case timeline.</Banner></div>
      )}
      {error && <ErrorBanner error={error} onRetry={() => refetch()} />}

      <div className="stats-grid mb-3">
        <StatCard label="Upcoming inspections" value={upcoming.length} hint={upcoming[0] ? `Next: ${fmtDate(upcoming[0].scheduledDate)}` : "None scheduled"} icon="clipboard" tone="blue" />
        <StatCard label="Open complaints" value={openComplaints.length} hint={`${complaints.length} total received`} icon="message" tone={openComplaints.length ? "gold" : ""} />
        <StatCard label="Open cases" value={openCases.length} hint={`${cases.filter((c) => c.status === "APPEALED").length} under appeal`} icon="gavel" tone={openCases.length ? "red" : "teal"} />
        <StatCard label="Failed inspections" value={failed.length} hint="Each failed inspection opens a case" icon="alertTriangle" tone={failed.length ? "red" : ""} />
      </div>

      <Tabs active={tab} onChange={setTab} tabs={[{ value: "inspections", label: "Inspections", count: inspections.length }, { value: "complaints", label: "Complaints", count: complaints.length }, { value: "cases", label: "Cases & appeals", count: cases.length }]} />

      {loading && !data ? <Loading /> : tab === "inspections" ? (
        inspections.length === 0 ? <Card><EmptyState icon="clipboard" title="No inspections on record" text="TTRA schedules inspections here for licensing, renewals, imports and compliance checks." /></Card> : (
          <Card flush>
            <DataTable rows={inspections} onRowClick={setInsView} columns={[
              { key: "inspectionNo", label: "Inspection", render: (i) => <><div className="cell-main mono">{i.inspectionNo}</div><div className="cell-sub">{titleCase(i.inspectionType)} inspection</div></> },
              { key: "scheduledDate", label: "Scheduled", render: (i) => <>{fmtDate(i.scheduledDate)}{i.conductedDate ? <div className="cell-sub">Conducted {fmtDate(i.conductedDate)}</div> : null}</> },
              { key: "status", label: "Status", render: (i) => <StatusBadge value={i.status} /> },
              { key: "outcome", label: "Outcome", render: (i) => <StatusBadge value={i.outcome} /> },
              { key: "correctiveActionDue", label: "Corrective action", render: (i) => i.correctiveActionDue ? <span style={{ color: "var(--red)", fontWeight: 600 }}>Due {fmtDate(i.correctiveActionDue)}</span> : "—" },
              { key: "action", label: "", align: "right", render: () => <span className="btn-link">Open <Icon name="arrowRight" /></span> },
            ]} />
          </Card>
        )
      ) : tab === "complaints" ? (
        complaints.length === 0 ? <Card><EmptyState icon="message" title="No complaints on record" text="Complaints against your organisation from the public or other agencies appear here with their status." /></Card> : (
          <Card flush>
            <DataTable rows={complaints} columns={[
              { key: "referenceNo", label: "Complaint", render: (c) => <><div className="cell-main mono">{c.referenceNo}</div><div className="cell-sub">{fmtDate(c.createdAt)} · {titleCase(c.category)}</div></> },
              { key: "subject", label: "Subject", render: (c) => <><strong>{c.subject}</strong><div className="cell-sub" style={{ maxWidth: 420 }}>{c.description}</div></> },
              { key: "priority", label: "Priority", render: (c) => <Badge tone={["HIGH", "URGENT"].includes(c.priority) ? "red" : "amber"}>{titleCase(c.priority)}</Badge> },
              { key: "status", label: "Status", render: (c) => <><StatusBadge value={c.status} />{c.resolutionNotes && <div className="cell-sub" style={{ maxWidth: 260 }}>{c.resolutionNotes}</div>}</> },
              { key: "updatedAt", label: "Updated", render: (c) => fmtDate(c.updatedAt) },
            ]} />
          </Card>
        )
      ) : (
        cases.length === 0 ? <Card><EmptyState icon="gavel" title="No enforcement cases" text="Cases arise from failed inspections, complaints or investigations. Keep it that way." /></Card> : (
          <div className="grid grid-2">
            {cases.map((c) => (
              <article className={`licence-card ${["OPEN", "INVESTIGATING", "APPEALED"].includes(c.status) ? "suspended" : ""}`} key={c.id}>
                <div className="lic-top">
                  <div><h3>{c.title}</h3><span className="lic-no">{c.caseNo} · {titleCase(c.caseType)}</span></div>
                  <StatusBadge value={c.status} />
                </div>
                <p className="pre-line">{(c.allegation || "").slice(0, 180)}{(c.allegation || "").length > 180 ? "…" : ""}</p>
                <div className="row">
                  <Badge tone={["HIGH", "URGENT"].includes(c.priority) ? "red" : "amber"}>{titleCase(c.priority)} priority</Badge>
                  {c.penaltyAmount > 0 && <Badge tone="red">Penalty {fmtMoney(c.penaltyAmount)}</Badge>}
                  {c.appealStatus !== "NONE" && <Badge tone="violet">Appeal {titleCase(c.appealStatus)}</Badge>}
                  {c.canAppeal && <Badge tone="amber">Appeal by {fmtDate(c.appealDeadline)}</Badge>}
                </div>
                <div className="lic-expiry"><span>Decision <strong>{c.decisionDate ? fmtDate(c.decisionDate) : "Pending"}</strong></span><span>Opened <strong>{fmtDate(c.createdAt)}</strong></span></div>
                <div className="row-between">
                  <span className="small muted">{c.actions?.length || 0} timeline entr{c.actions?.length === 1 ? "y" : "ies"}</span>
                  <Button size="sm" variant={c.canAppeal ? "accent" : "outline"} icon={c.canAppeal ? "flag" : "eye"} onClick={() => setCaseView(c.id)}>{c.canAppeal ? "View & appeal" : "Open case"}</Button>
                </div>
              </article>
            ))}
          </div>
        )
      )}

      {tab === "cases" && licences.some((l) => l.status === "SUSPENDED" || l.status === "REVOKED") && (
        <div className="mt-3">
          <Card title="Licence sanctions" subtitle="A suspension or revocation under an enforcement order stays in force unless it is lifted by the Authority." icon="ban">
            <div className="stack-sm">
              {licences.filter((l) => ["SUSPENDED", "REVOKED"].includes(l.status)).map((l) => (
                <div className="doc-row" key={l.id}>
                  <span className="doc-icon" style={{ color: "var(--red)" }}><Icon name="ban" /></span>
                  <div className="doc-meta"><div className="doc-name">{l.licenseTypeName} · <span className="mono">{l.licenseNo}</span></div><div className="doc-sub">{l.statusReason || "No reason recorded."}</div></div>
                  <StatusBadge value={l.status} />
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {insView && <InspectionModal ins={insView} onClose={() => setInsView(null)} />}
      {selectedCase && <CaseModal caseRow={selectedCase} isAdmin={isLicenseeAdmin} onClose={() => setCaseView(null)} onChanged={() => refetch()} />}
    </>
  );
}
