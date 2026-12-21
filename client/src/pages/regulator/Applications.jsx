import { useState } from "react";
import { useQuery, useMutation, gql } from "@apollo/client";
import { useAuth } from "../../context/AuthContext";
import {
  Badge, Banner, Button, Card, DataTable, DetailList, EmptyState, ErrorBanner, Input, Loading,
  Modal, PageHeader, ReasonModal, SearchInput, Select, StatusBadge, Tabs, Textarea, useToast,
} from "../../components/ui";
import { Icon } from "../../components/Icons";
import DocumentPanel from "../../components/DocumentPanel";
import { downloadCsv } from "../../lib/download";
import { fmtDate, fmtDateTime, fmtMoney, titleCase } from "../../lib/format";
import { can } from "../../lib/perms";

const DATA = gql`
  query RegulatorApplications($appStatus: String, $appSearch: String, $licSearch: String, $licStatus: String, $typeCode: String) {
    applications(status: $appStatus, search: $appSearch) {
      id referenceNo orgId orgName orgType orgCity licenseTypeName licenseTypeCode appliesTo applicationType status submittedAt decidedAt createdAt reviewerName decisionReason
    }
    licenses(search: $licSearch, status: $licStatus, typeCode: $typeCode) {
      id licenseNo orgId orgName orgType orgCity licenseTypeName licenseTypeCode appliesTo status issuedAt expiresAt daysToExpiry conditions statusReason issuedByName
    }
    licenseTypes { id code name }
    users { id fullName role status }
  }
`;

const APP_DETAIL = gql`
  query RegulatorAppDetail($id: ID!) {
    application(id: $id) {
      id referenceNo orgId orgName orgType orgCity licenseTypeName licenseTypeCode appliesTo applicationType status parentLicenseId parentLicenseNo
      payload submittedAt createdAt decidedAt decisionReason reviewNotes feeVerified inspectionPassed reviewerName
      payment { id referenceNo payableType amount status receiptNo transactionRef method notes createdAt }
      inspections { id inspectionNo inspectionType scheduledDate conductedDate status outcome findings correctiveActionDue inspectorName }
    }
  }
`;

const START_REVIEW = gql`mutation StartReview($id: ID!, $note: String) { startApplicationReview(id: $id, note: $note) { id status } }`;
const REQUEST_INFO = gql`mutation RequestInfo($id: ID!, $note: String!) { requestApplicationInfo(id: $id, note: $note) { id status } }`;
const DECIDE = gql`mutation DecideApplication($id: ID!, $decision: String!, $reason: String!, $conditions: String) { decideApplication(id: $id, decision: $decision, reason: $reason, conditions: $conditions) { id status decisionReason } }`;
const SCHEDULE = gql`mutation ScheduleInspection($input: InspectionInput!) { scheduleInspection(input: $input) { id inspectionNo scheduledDate status } }`;
const SET_LIC_STATUS = gql`mutation SetLicenseStatus($id: ID!, $status: String!, $reason: String!) { setLicenseStatus(id: $id, status: $status, reason: $reason) { id licenseNo status statusReason } }`;

const today = () => new Date().toISOString().slice(0, 10);
const APP_STATUSES = ["", "SUBMITTED", "UNDER_REVIEW", "INFO_REQUESTED", "APPROVED", "REJECTED", "DRAFT", "WITHDRAWN"];

function ScheduleModal({ context, inspectors, onClose, onDone }) {
  const toast = useToast();
  const [form, setForm] = useState({ inspectionType: context.defaultType || "LICENSING", scheduledDate: today(), inspectorId: inspectors[0]?.id ? String(inspectors[0].id) : "" });
  const [error, setError] = useState("");
  const [schedule, { loading }] = useMutation(SCHEDULE);
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setError(""); };
  const submit = async () => {
    setError("");
    if (!form.scheduledDate) { setError("Choose an inspection date."); return; }
    if (!form.inspectorId) { setError("Select an inspector."); return; }
    try {
      const res = await schedule({ variables: { input: { ...context, inspectionType: form.inspectionType, scheduledDate: form.scheduledDate, inspectorId: form.inspectorId } } });
      toast.success(`Inspection ${res.data.scheduleInspection.inspectionNo} scheduled for ${fmtDate(form.scheduledDate)}.`);
      onDone();
    } catch (err) { setError((err.message || "Could not schedule the inspection.").replace(/^GraphQL error:\s*/i, "")); }
  };
  return (
    <Modal open onClose={loading ? undefined : onClose} title="Schedule inspection" subtitle={context.label}
      footer={<><Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button><Button variant="primary" icon="calendar" loading={loading} onClick={submit}>Schedule inspection</Button></>}>
      {error && <ErrorBanner error={error} />}
      <Select label="Inspection type" value={form.inspectionType} onChange={set("inspectionType")} options={context.types.map((t) => ({ value: t, label: titleCase(t) }))} />
      <Input label="Scheduled date" type="date" required value={form.scheduledDate} min={today()} onChange={set("scheduledDate")} hint="The licensee receives a notification with the date. The inspector is assigned automatically." />
      <Select label="Inspector" required value={form.inspectorId} onChange={set("inspectorId")} placeholder="Select inspector" options={inspectors.map((u) => ({ value: String(u.id), label: `${u.fullName} · ${titleCase(u.role)}` }))} hint="Only active inspectors or super administrators can be assigned." />
    </Modal>
  );
}

function DecisionModal({ app, decision, onClose, onDone }) {
  const toast = useToast();
  const [reason, setReason] = useState("");
  const [conditions, setConditions] = useState("");
  const [error, setError] = useState("");
  const [decide, { loading }] = useMutation(DECIDE);
  const approve = decision === "APPROVE";
  const submit = async () => {
    setError("");
    if (reason.trim().length < 5) { setError("Provide a decision reason (at least 5 characters)."); return; }
    try {
      await decide({ variables: { id: app.id, decision, reason: reason.trim(), conditions: approve && conditions.trim() ? conditions.trim() : null } });
      toast.success(approve ? "Application approved. Licence issued or updated." : "Application rejected with reasons.");
      onDone();
    } catch (err) { setError((err.message || "Decision failed.").replace(/^GraphQL error:\s*/i, "")); }
  };
  return (
    <Modal open onClose={loading ? undefined : onClose} title={`${approve ? "Approve" : "Reject"} ${app.referenceNo}`} subtitle={`${app.orgName} · ${app.licenseTypeName} · ${titleCase(app.applicationType)}`}
      footer={<><Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button><Button variant={approve ? "primary" : "danger"} icon={approve ? "checkCircle" : "x"} loading={loading} onClick={submit}>{approve ? "Approve & issue" : "Reject application"}</Button></>}>
      {error && <ErrorBanner error={error} />}
      <div className={`inline-note mb-2 ${approve ? "" : "danger"}`}>
        {approve ? (app.applicationType === "NEW" ? "Approval issues a new licence number and expiry date and sets the organisation to Active." : app.applicationType === "RENEWAL" ? "Approval extends the expiry date of the linked licence." : "Approval applies the requested organisation changes.") : "Rejection closes the application and notifies the applicant with your reasons. The applicant can submit a new application."}
      </div>
      <div className="row mb-2">
        <Badge tone={app.feeVerified ? "green" : "red"}>Fee {app.feeVerified ? "verified" : "not verified"}</Badge>
        <Badge tone={app.inspectionPassed ? "green" : "red"}>Inspection {app.inspectionPassed ? "passed / not required" : "not passed"}</Badge>
      </div>
      {approve && (!app.feeVerified || !app.inspectionPassed) && <div className="inline-note warn mb-2">Preconditions are not met. The server will refuse approval until the fee is verified{!app.inspectionPassed ? " and a licensing inspection is completed with outcome PASSED or CONDITIONAL" : ""}.</div>}
      <Textarea label={approve ? "Reasons for approval" : "Reasons for rejection"} required rows={3} value={reason} onChange={(e) => { setReason(e.target.value); setError(""); }} placeholder={approve ? "Summarise the assessment: eligibility, premises, fee and inspection outcome." : "State clearly what is missing or non-compliant and what the applicant must correct."} maxLength={3000} />
      {approve && <Textarea label="Licence conditions (optional)" rows={3} value={conditions} onChange={(e) => setConditions(e.target.value)} placeholder="Leave blank to use the standard conditions. Add specific conditions such as record-keeping, signage or reporting requirements." maxLength={4000} />}
    </Modal>
  );
}

function AppDetail({ appId, user, inspectors, onClose, onChanged }) {
  const toast = useToast();
  const { data, loading, error, refetch } = useQuery(APP_DETAIL, { variables: { id: appId }, fetchPolicy: "network-only", errorPolicy: "all" });
  const [startReview, { loading: starting }] = useMutation(START_REVIEW);
  const [infoOpen, setInfoOpen] = useState(false);
  const [decision, setDecision] = useState(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const a = data?.application;
  const canLicense = can(user, "licensing");
  const payload = a?.payload || {};
  const refreshAll = async () => { await refetch(); onChanged && onChanged(); };

  const run = async (fn, msg) => {
    try { await fn(); toast.success(msg); await refreshAll(); }
    catch (err) { toast.error((err.message || "Action failed.").replace(/^GraphQL error:\s*/i, "")); }
  };

  const canApprove = a && ["SUBMITTED", "UNDER_REVIEW"].includes(a.status);
  const canReview = a?.status === "SUBMITTED";
  const canAsk = a && ["SUBMITTED", "UNDER_REVIEW"].includes(a.status);
  const canReject = a && ["SUBMITTED", "UNDER_REVIEW", "INFO_REQUESTED"].includes(a.status);
  const needsInspection = a && !a.inspectionPassed;

  return (
    <Modal open onClose={onClose} size="lg" title={a ? `${a.referenceNo} — ${a.orgName}` : "Application"} subtitle={a ? `${a.licenseTypeName} · ${titleCase(a.applicationType)}${a.parentLicenseNo ? ` · parent ${a.parentLicenseNo}` : ""} · ${a.orgType} · ${a.orgCity || "—"}` : undefined}
      footer={a && <>
        {canLicense && canReject && <Button variant="danger-soft" onClick={() => setDecision("REJECT")}>Reject</Button>}
        {canLicense && needsInspection && ["SUBMITTED", "UNDER_REVIEW"].includes(a.status) && <Button variant="outline" icon="calendar" onClick={() => setScheduleOpen(true)}>Schedule inspection</Button>}
        {canLicense && canAsk && <Button variant="outline" icon="message" onClick={() => setInfoOpen(true)}>Request information</Button>}
        {canLicense && canReview && <Button variant="outline" icon="search" loading={starting} onClick={() => run(() => startReview({ variables: { id: a.id } }), "Application moved to Under review.")}>Start review</Button>}
        <span className="grow" />
        {canLicense && canApprove && <Button variant="primary" icon="checkCircle" onClick={() => setDecision("APPROVE")}>Approve</Button>}
        <Button variant="ghost" onClick={onClose}>Close</Button>
      </>}>
      {loading && !a ? <Loading label="Loading application…" /> : error && !a ? <ErrorBanner error={error} onRetry={() => refetch()} /> : a && (
        <>
          <div className="row-between mb-3">
            <div className="row"><StatusBadge value={a.status} /><span className="small muted">Submitted {a.submittedAt ? fmtDateTime(a.submittedAt) : "—"} · created {fmtDate(a.createdAt)}</span></div>
            <div className="row"><Badge tone={a.feeVerified ? "green" : "red"}>Fee {a.feeVerified ? "verified" : "not verified"}</Badge><Badge tone={a.inspectionPassed ? "green" : "amber"}>{a.inspectionPassed ? "Inspection satisfied" : "Inspection pending"}</Badge></div>
          </div>

          {a.status === "INFO_REQUESTED" && <div className="banner banner-warn mb-3"><Icon name="message" /><div><strong>Information requested from applicant.</strong> {a.reviewNotes} <div className="small mt-1">Waiting for the applicant to update and resubmit. You can still reject the application.</div></div></div>}
          {a.status === "APPROVED" && <div className="banner banner-success mb-3"><Icon name="checkCircle" /><div><strong>Approved.</strong> {a.decisionReason}</div></div>}
          {a.status === "REJECTED" && <div className="banner banner-danger mb-3"><Icon name="alertCircle" /><div><strong>Rejected.</strong> {a.decisionReason}</div></div>}

          <div className="section-label">Application summary</div>
          <DetailList cols={3} items={[
            { label: "Reference", value: <span className="mono">{a.referenceNo}</span> },
            { label: "Applicant", value: `${a.orgName} (${titleCase(a.orgType)})` },
            { label: "Location", value: a.orgCity || "—" },
            { label: "Licence type", value: `${a.licenseTypeName} (${a.licenseTypeCode})` },
            { label: "Application type", value: titleCase(a.applicationType) },
            { label: "Parent licence", value: a.parentLicenseNo || "—" },
            { label: "Reviewer", value: a.reviewerName || "Unassigned" },
            { label: "Decided", value: a.decidedAt ? fmtDateTime(a.decidedAt) : "Pending" },
            { label: "Business scope", value: payload.business_scope || "—" },
          ]} />

          <div className="section-label">Fee payment</div>
          {a.payment ? (
            <div className={`inline-note ${a.payment.status === "VERIFIED" ? "success" : a.payment.status === "PENDING" ? "warn" : "danger"}`}>
              <div className="row-between"><div><strong className="mono">{a.payment.referenceNo}</strong> · {titleCase(a.payment.payableType)} · <strong>{fmtMoney(a.payment.amount)}</strong><div className="small mt-1">{a.payment.status === "VERIFIED" ? `Receipt ${a.payment.receiptNo || "—"} · ref ${a.payment.transactionRef || "—"}` : a.payment.status === "PENDING" ? (can(user, "finance") ? "Awaiting verification. Verify it on the Payments & fees page." : "Awaiting payment or finance verification. A finance officer must verify it before approval.") : (a.payment.notes || "Payment not completed.")}</div></div><StatusBadge value={a.payment.status} /></div>
            </div>
          ) : <p className="small muted">No invoice exists yet. An invoice is created when the applicant submits.</p>}

          <div className="section-label">Directors, premises & declared documents</div>
          <div className="grid grid-2">
            <div>
              <div className="field-label mb-2">Directors / proprietors</div>
              {(payload.directors || []).length === 0 ? <p className="small muted">None recorded.</p> : (payload.directors || []).map((d, i) => (
                <div className="person-row" key={i}><span className="avatar">{String(d.name || "?").slice(0, 1).toUpperCase()}</span><div><div className="person-name">{d.name}</div><div className="person-sub">{d.designation || "Director"} · {d.share_percent ?? 0}% share{d.citizenship ? ` · ID ${d.citizenship}` : ""}</div></div></div>
              ))}
            </div>
            <div>
              <div className="field-label mb-2">Proposed premises</div>
              <p className="small" style={{ color: "var(--ink-2)", lineHeight: 1.65 }}>
                {payload.premises?.name && <><strong>{payload.premises.name}</strong><br /></>}
                {payload.premises?.address || "—"}<br />
                {[payload.premises?.city, payload.premises?.province].filter(Boolean).join(", ") || "—"}
                {payload.premises?.area_sqm ? ` · ${payload.premises.area_sqm} sq m` : ""}{payload.premises?.ownership ? ` · ${titleCase(payload.premises.ownership)}` : ""}
              </p>
              {payload.bank_guarantee?.amount ? <p className="small muted mt-1">Bank guarantee: {fmtMoney(payload.bank_guarantee.amount)} · {payload.bank_guarantee.bank || "bank"} {payload.bank_guarantee.reference ? `· ${payload.bank_guarantee.reference}` : ""}</p> : null}
              {payload.technical_staff?.lead_name ? <p className="small muted mt-1">Technical staff: {payload.technical_staff.count ?? "—"} · lead {payload.technical_staff.lead_name}{payload.technical_staff.qualification ? ` (${payload.technical_staff.qualification})` : ""}</p> : null}
            </div>
          </div>
          {(payload.documents_declared || []).length > 0 && <div className="row mt-2">{payload.documents_declared.map((d) => <span className="chip" key={d}><Icon name="check" size={12} /> {d}</span>)}</div>}
          {payload.organization_updates && Object.keys(payload.organization_updates).length > 0 && (
            <div className="inline-note mt-2"><strong>Requested organisation changes:</strong> {Object.entries(payload.organization_updates).filter(([, v]) => v).map(([k, v]) => `${titleCase(k)}: ${v}`).join(" · ") || "None"}</div>
          )}

          <div className="section-label">Inspections ({a.inspections?.length || 0})</div>
          {(a.inspections || []).length === 0 ? <p className="small muted">No inspection linked. {a.inspectionPassed ? "This licence type does not require an inspection." : "Schedule a licensing inspection before approval."}</p> : (
            <div className="stack-sm">
              {a.inspections.map((i) => (
                <div className="doc-row" key={i.id}>
                  <span className="doc-icon"><Icon name="clipboard" /></span>
                  <div className="doc-meta"><div className="doc-name">{i.inspectionNo} · {titleCase(i.inspectionType)} inspection · {i.inspectorName || "Unassigned"}</div><div className="doc-sub">Scheduled {fmtDate(i.scheduledDate)}{i.conductedDate ? ` · conducted ${fmtDate(i.conductedDate)}` : ""}{i.findings ? ` · ${i.findings}` : ""}</div></div>
                  <StatusBadge value={i.outcome !== "PENDING" ? i.outcome : i.status} />
                </div>
              ))}
            </div>
          )}

          <div className="mt-3"><DocumentPanel entityType="APPLICATION" entityId={a.id} title="Supporting documents uploaded by the applicant" readOnly /></div>

          {infoOpen && <InfoRequestModal app={a} onClose={() => setInfoOpen(false)} onDone={() => { setInfoOpen(false); refreshAll(); }} />}
          {decision && <DecisionModal app={a} decision={decision} onClose={() => setDecision(null)} onDone={() => { setDecision(null); refreshAll(); onClose(); }} />}
          {scheduleOpen && (
            <ScheduleModal
              context={{ orgId: String(a.orgId), applicationId: String(a.id), label: `${a.referenceNo} — ${a.orgName}`, defaultType: a.applicationType === "RENEWAL" ? "RENEWAL" : "LICENSING", types: ["LICENSING", "RENEWAL"] }}
              inspectors={inspectors}
              onClose={() => setScheduleOpen(false)}
              onDone={() => { setScheduleOpen(false); refreshAll(); }}
            />
          )}
        </>
      )}
    </Modal>
  );
}

function InfoRequestModal({ app, onClose, onDone }) {
  const toast = useToast();
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [send, { loading }] = useMutation(REQUEST_INFO);
  return (
    <Modal open onClose={loading ? undefined : onClose} title={`Request information — ${app.referenceNo}`} subtitle="The applicant receives a notification and can edit and resubmit. The status changes to Information requested."
      footer={<><Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button><Button variant="primary" icon="send" loading={loading} onClick={async () => {
        setError("");
        if (note.trim().length < 10) { setError("Describe the information or correction required (at least 10 characters)."); return; }
        try { await send({ variables: { id: app.id, note: note.trim() } }); toast.success("Information request sent to the applicant."); onDone(); }
        catch (err) { setError((err.message || "Could not send the request.").replace(/^GraphQL error:\s*/i, "")); }
      }}>Send request</Button></>}>
      {error && <ErrorBanner error={error} />}
      <Textarea label="Information or correction required" required rows={4} value={note} onChange={(e) => { setNote(e.target.value); setError(""); }} placeholder="Be specific: which document is missing, what needs correction, and the deadline to respond." maxLength={2000} />
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
export default function Applications() {
  const { user } = useAuth();
  const toast = useToast();
  const canLicense = can(user, "licensing");
  const [tab, setTab] = useState("applications");
  const [appStatus, setAppStatus] = useState("");
  const [appSearch, setAppSearch] = useState("");
  const [appTerm, setAppTerm] = useState("");
  const [licSearch, setLicSearch] = useState("");
  const [licTerm, setLicTerm] = useState("");
  const [licStatus, setLicFilter] = useState("");
  const [typeCode, setTypeCode] = useState("");
  const [detailId, setDetailId] = useState(null);
  const [licAction, setLicAction] = useState(null);

  const { data, loading, error, refetch } = useQuery(DATA, {
    variables: { appStatus: appStatus || null, appSearch: appTerm || null, licSearch: licTerm || null, licStatus: licStatus || null, typeCode: typeCode || null },
    fetchPolicy: "cache-and-network", notifyOnNetworkStatusChange: true, errorPolicy: "all",
  });
  const [changeLicStatus, { loading: changingLic }] = useMutation(SET_LIC_STATUS);
  const apps = data?.applications || [];
  const licences = data?.licenses || [];
  const types = data?.licenseTypes || [];
  const inspectors = (data?.users || []).filter((u) => u.status === "ACTIVE" && ["INSPECTOR", "SUPER_ADMIN"].includes(u.role));

  const applyApps = (e) => { e.preventDefault(); setAppTerm(appSearch.trim()); };
  const applyLics = (e) => { e.preventDefault(); setLicTerm(licSearch.trim()); };

  const doLicAction = async (reason) => {
    try {
      await changeLicStatus({ variables: { id: licAction.licence.id, status: licAction.target, reason } });
      toast.success(`Licence ${licAction.licence.licenseNo} is now ${titleCase(licAction.target)}.`);
      setLicAction(null); refetch();
    } catch (err) { toast.error((err.message || "Action failed.").replace(/^GraphQL error:\s*/i, "")); }
  };

  return (
    <>
      <PageHeader eyebrow="Licensing" title="Applications & licences" subtitle="Review licence applications, verify preconditions, issue decisions, schedule inspections and manage licence status."
        actions={<><Button variant="outline" icon="download" onClick={() => downloadCsv("applications")}>Export applications</Button><Button variant="outline" icon="download" onClick={() => downloadCsv("licenses")}>Export licences</Button></>} />

      {!canLicense && <div className="alert-stack"><Banner tone="info" icon="lock"><strong>Read-only view for your role.</strong> Only licensing officers and super administrators can move applications, decide them or change licence status. {can(user, "finance") ? "As finance officer, verify fees on the Payments & fees page." : can(user, "enforcement") ? "As enforcement officer, use Enforcement for complaints and cases." : "As inspector, complete assigned inspections on the Inspections page."}</Banner></div>}

      <Tabs active={tab} onChange={setTab} tabs={[{ value: "applications", label: "Applications", count: apps.length }, { value: "licences", label: "Licences", count: licences.length }]} />

      {error && <ErrorBanner error={error} onRetry={() => refetch()} />}

      {tab === "applications" ? (
        <>
          <form className="toolbar" onSubmit={applyApps} style={{ marginTop: -4 }}>
            <SearchInput value={appSearch} onChange={setAppSearch} placeholder="Search reference, organisation or org code" />
            <button type="submit" className="btn btn-outline">Search</button>
            <select value={appStatus} onChange={(e) => setAppStatus(e.target.value)} aria-label="Filter by status">{APP_STATUSES.map((s) => <option key={s} value={s}>{s ? titleCase(s) : "All statuses"}</option>)}</select>
            {(appTerm || appStatus) && <button type="button" className="btn btn-ghost" onClick={() => { setAppSearch(""); setAppTerm(""); setAppStatus(""); }}>Clear</button>}
            <span className="small muted" style={{ marginLeft: "auto" }}>{apps.length} application{apps.length === 1 ? "" : "s"}</span>
          </form>
          {loading && !data ? <Loading /> : apps.length === 0 ? <Card><EmptyState icon="fileCheck" title="No applications match" text="Change the filters or wait for applicants to submit." /></Card> : (
            <Card flush>
              <DataTable rows={apps} onRowClick={(a) => setDetailId(a.id)} columns={[
                { key: "referenceNo", label: "Reference", render: (a) => <><div className="cell-main mono">{a.referenceNo}</div><div className="cell-sub">{titleCase(a.applicationType)} · {fmtDate(a.submittedAt || a.createdAt)}</div></> },
                { key: "orgName", label: "Applicant", render: (a) => <><strong>{a.orgName}</strong><div className="cell-sub">{titleCase(a.orgType)} · {a.orgCity || "—"}</div></> },
                { key: "licenseTypeName", label: "Licence type", render: (a) => <>{a.licenseTypeName}<div className="cell-sub">{a.licenseTypeCode}</div></> },
                { key: "status", label: "Status", render: (a) => <StatusBadge value={a.status} /> },
                { key: "reviewerName", label: "Reviewer", render: (a) => a.reviewerName || <span className="muted">Unassigned</span> },
                { key: "action", label: "", align: "right", render: () => <span className="btn-link">Open <Icon name="arrowRight" /></span> },
              ]} />
            </Card>
          )}
        </>
      ) : (
        <>
          <form className="toolbar" onSubmit={applyLics} style={{ marginTop: -4 }}>
            <SearchInput value={licSearch} onChange={setLicSearch} placeholder="Search licence number, legal name or trading name" />
            <button type="submit" className="btn btn-outline">Search</button>
            <select value={typeCode} onChange={(e) => setTypeCode(e.target.value)} aria-label="Filter by licence type"><option value="">All licence types</option>{types.map((t) => <option key={t.id} value={t.code}>{t.name}</option>)}</select>
            <select value={licStatus} onChange={(e) => setLicFilter(e.target.value)} aria-label="Filter by licence status"><option value="">All statuses</option>{["ACTIVE", "SUSPENDED", "REVOKED", "EXPIRED"].map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}</select>
            {(licTerm || licStatus || typeCode) && <button type="button" className="btn btn-ghost" onClick={() => { setLicSearch(""); setLicTerm(""); setLicFilter(""); setTypeCode(""); }}>Clear</button>}
            <span className="small muted" style={{ marginLeft: "auto" }}>{licences.length} licence{licences.length === 1 ? "" : "s"}</span>
          </form>
          {loading && !data ? <Loading /> : licences.length === 0 ? <Card><EmptyState icon="badge" title="No licences match" text="Change the filters." /></Card> : (
            <Card flush>
              <DataTable rows={licences} columns={[
                { key: "licenseNo", label: "Licence", render: (l) => <><div className="cell-main mono">{l.licenseNo}</div><div className="cell-sub">{l.licenseTypeName}</div></> },
                { key: "orgName", label: "Licensee", render: (l) => <><strong>{l.orgName}</strong><div className="cell-sub">{titleCase(l.orgType)} · {l.orgCity || "—"}</div></> },
                { key: "appliesTo", label: "Scope", render: (l) => titleCase(l.appliesTo || "—") },
                { key: "expiresAt", label: "Issued / expires", render: (l) => <>{fmtDate(l.issuedAt)} → <strong>{fmtDate(l.expiresAt)}</strong>{l.status === "ACTIVE" && l.daysToExpiry <= 45 ? <div className="cell-sub" style={{ color: "var(--amber)", fontWeight: 700 }}>{l.daysToExpiry} days left</div> : null}</> },
                { key: "status", label: "Status", render: (l) => <><StatusBadge value={l.status} />{l.statusReason && <div className="cell-sub" style={{ maxWidth: 220 }}>{l.statusReason}</div>}</> },
                { key: "actions", label: "", align: "right", render: (l) => canLicense ? (
                  <div className="table-actions" style={{ justifyContent: "flex-end" }}>
                    {l.status === "ACTIVE" && <Button size="sm" variant="danger-soft" icon="ban" onClick={() => setLicAction({ licence: l, target: "SUSPENDED", title: `Suspend ${l.licenseNo}` })}>Suspend</Button>}
                    {l.status === "SUSPENDED" && <Button size="sm" variant="soft" icon="checkCircle" onClick={() => setLicAction({ licence: l, target: "ACTIVE", title: `Reinstate ${l.licenseNo}` })}>Reinstate</Button>}
                    {l.status === "ACTIVE" && <Button size="sm" variant="ghost" icon="x" onClick={() => setLicAction({ licence: l, target: "REVOKED", title: `Revoke ${l.licenseNo}` })}>Revoke</Button>}
                  </div>
                ) : <span className="small muted">View only</span> },
              ]} />
            </Card>
          )}
          <p className="footnote mt-2">Suspending or revoking a licence changes the organisation status when no other active licence remains. A revoked licence cannot be reinstated; the holder must apply for a new licence. Enforcement cases can also suspend or revoke licences as a sanction.</p>
        </>
      )}

      {detailId && <AppDetail appId={detailId} user={user} inspectors={inspectors} onClose={() => { setDetailId(null); refetch(); }} onChanged={() => refetch()} />}

      {licAction && (
        <ReasonModal
          open onClose={() => setLicAction(null)} title={licAction.title}
          subtitle={licAction.target === "SUSPENDED" ? "The licensee is notified and may not trade while suspended. Suspension can be lifted by reinstatement." : licAction.target === "REVOKED" ? "Revocation ends the licence permanently. The holder must submit a new application to trade again." : "Reinstatement restores an active suspended licence. An expired licence cannot be reinstated; the holder must apply for renewal."}
          label="Reason for the status change" placeholder="Cite the finding, inspection or enforcement case that supports this decision." confirmLabel={licAction.target === "ACTIVE" ? "Reinstate licence" : `Mark ${titleCase(licAction.target).toLowerCase()}`}
          variant={licAction.target === "ACTIVE" ? "primary" : "danger"} loading={changingLic} onConfirm={doLicAction}
        />
      )}
    </>
  );
}
