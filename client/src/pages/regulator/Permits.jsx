import { useState } from "react";
import { useQuery, useMutation, gql } from "@apollo/client";
import { useAuth } from "../../context/AuthContext";
import {
  Badge, Banner, Button, Card, DataTable, DetailList, EmptyState, ErrorBanner, Input, Loading, Modal, PageHeader,
  SearchInput, Select, StatCard, StatusBadge, Tabs, Textarea, useToast,
} from "../../components/ui";
import { Icon } from "../../components/Icons";
import DocumentPanel from "../../components/DocumentPanel";
import { downloadCsv } from "../../lib/download";
import { fmtDate, fmtDateTime, fmtMoney, titleCase } from "../../lib/format";
import { can } from "../../lib/perms";

const DATA = gql`
  query RegulatorPermits($status: String, $search: String) {
    permits(status: $status, search: $search) {
      id referenceNo permitNo orgId orgName licenseId licenseNo permitType status supplierName supplierCountry manufacturer invoiceNo invoiceDate currency invoiceValue freightCost insuranceCost cifValue hsCode goodsDescription make model variant modelYear color quantity vin originCountry portOfEntry expectedArrival validFrom validUntil reviewNotes decisionReason submittedAt decidedAt createdAt feeVerified vehiclesReceived remainingQuantity
      payment { id referenceNo amount status receiptNo transactionRef }
      shipment { id shipmentNo customsStatus declarationNo blAwbNo vesselFlight arrivalDate port assessedValue dutyAmount clearanceDate notes updatedAt }
    }
    shipments { id shipmentNo permitId permitNo permitReference orgId orgName declarationNo blAwbNo vesselFlight arrivalDate port customsStatus assessedValue dutyAmount clearanceDate notes updatedAt }
    users { id fullName role status }
  }
`;
const START_REVIEW = gql`mutation StartPermitReview($id: ID!, $note: String) { startPermitReview(id: $id, note: $note) { id status } }`;
const REQUEST_INFO = gql`mutation RequestPermitInfo($id: ID!, $note: String!) { requestPermitInfo(id: $id, note: $note) { id status } }`;
const DECIDE = gql`mutation DecidePermit($id: ID!, $decision: String!, $reason: String!, $validUntil: String) { decidePermit(id: $id, decision: $decision, reason: $reason, validUntil: $validUntil) { id status permitNo validUntil } }`;
const UPDATE_SHIPMENT = gql`mutation UpdateShipment($permitId: ID!, $status: String!, $assessedValue: Float, $dutyAmount: Float, $clearanceDate: String, $notes: String) { updateShipment(permitId: $permitId, status: $status, assessedValue: $assessedValue, dutyAmount: $dutyAmount, clearanceDate: $clearanceDate, notes: $notes) { id shipmentNo customsStatus } }`;
const SCHEDULE = gql`mutation ScheduleInspection($input: InspectionInput!) { scheduleInspection(input: $input) { id inspectionNo scheduledDate status } }`;

const STATUSES = ["", "SUBMITTED", "UNDER_REVIEW", "INFO_REQUESTED", "APPROVED", "USED", "REJECTED", "EXPIRED", "DRAFT"];
const FLOW = ["PENDING", "DECLARED", "ASSESSED", "DUTY_PAID", "INSPECTED", "RELEASED"];
const today = () => new Date().toISOString().slice(0, 10);

function InfoModal({ permit, onClose, onDone }) {
  const toast = useToast();
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [send, { loading }] = useMutation(REQUEST_INFO);
  const submit = async () => {
    setError("");
    if (note.trim().length < 10) { setError("Describe the information required (at least 10 characters)."); return; }
    try { await send({ variables: { id: permit.id, note: note.trim() } }); toast.success("Information request sent to the importer."); onDone(); }
    catch (err) { setError((err.message || "Could not send the request.").replace(/^GraphQL error:\s*/i, "")); }
  };
  return (
    <Modal open onClose={loading ? undefined : onClose} title={`Request information — ${permit.referenceNo}`} subtitle="The permit moves to Information requested. The importer can edit and resubmit it."
      footer={<><Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button><Button variant="primary" icon="send" loading={loading} onClick={submit}>Send request</Button></>}>
      {error && <ErrorBanner error={error} />}
      <Textarea label="Information required" required rows={4} value={note} onChange={(e) => { setNote(e.target.value); setError(""); }} placeholder="e.g. Proforma invoice does not show freight and insurance separately. Upload the revised invoice and the freight quotation." maxLength={2000} />
    </Modal>
  );
}

function DecideModal({ permit, decision, onClose, onDone }) {
  const toast = useToast();
  const approve = decision === "APPROVE";
  const [reason, setReason] = useState("");
  const [validUntil, setValidUntil] = useState("");
  const [error, setError] = useState("");
  const [decide, { loading }] = useMutation(DECIDE);
  const submit = async () => {
    setError("");
    if (reason.trim().length < 5) { setError("Provide a decision reason (at least 5 characters)."); return; }
    try {
      const res = await decide({ variables: { id: permit.id, decision, reason: reason.trim(), validUntil: approve && validUntil ? validUntil : null } });
      toast.success(approve ? `Permit ${res.data.decidePermit.permitNo} approved, valid until ${fmtDate(res.data.decidePermit.validUntil)}.` : "Permit rejected.");
      onDone();
    } catch (err) { setError((err.message || "Decision failed.").replace(/^GraphQL error:\s*/i, "")); }
  };
  const minDate = today();
  const maxDate = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);
  const defaultExpiry = new Date(Date.now() + (permit.permitType === "VEHICLE_IMPORT" ? 180 : 90) * 86400000).toISOString().slice(0, 10);
  return (
    <Modal open onClose={loading ? undefined : onClose} title={`${approve ? "Approve" : "Reject"} import permit ${permit.referenceNo}`} subtitle={`${permit.orgName} · ${permit.permitType === "VEHICLE_IMPORT" ? "Vehicles" : "Parts"} · ${permit.quantity} unit(s)`}
      footer={<><Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button><Button variant={approve ? "primary" : "danger"} icon={approve ? "checkCircle" : "x"} loading={loading} onClick={submit}>{approve ? "Approve permit" : "Reject permit"}</Button></>}>
      {error && <ErrorBanner error={error} />}
      <div className="row mb-2"><Badge tone={permit.feeVerified ? "green" : "red"}>Fee {permit.feeVerified ? "verified" : "not verified"}</Badge><Badge tone="teal">{permit.licenseNo || "No licence"}</Badge><Badge tone="gray">{permit.currency} {Number(permit.cifValue || 0).toLocaleString("en-IN")} CIF</Badge></div>
      {approve ? (
        <>
          {!permit.feeVerified && <div className="inline-note warn mb-2">The permit fee is not verified yet. Finance must verify it before approval succeeds.</div>}
          <Input label="Permit valid until (optional)" type="date" value={validUntil} min={minDate} max={maxDate} onChange={(e) => setValidUntil(e.target.value)} hint={`Leave blank for the standard period (${permit.permitType === "VEHICLE_IMPORT" ? "180" : "90"} days → ${fmtDate(defaultExpiry)}). Maximum 365 days.`} />
          <Textarea label="Reasons for approval" required rows={3} value={reason} onChange={(e) => { setReason(e.target.value); setError(""); }} placeholder="Confirm the licence is active, CIF value is supported, goods and HS code are consistent and the fee is verified." maxLength={3000} />
        </>
      ) : (
        <Textarea label="Reasons for rejection" required rows={3} value={reason} onChange={(e) => { setReason(e.target.value); setError(""); }} placeholder="State the deficiency clearly and what the importer must correct before a new application." maxLength={3000} />
      )}
    </Modal>
  );
}

function CustomsModal({ permit, nextStatus, onClose, onDone }) {
  const toast = useToast();
  const sh = permit.shipment;
  const [assessedValue, setAssessedValue] = useState(sh?.assessedValue ? String(sh.assessedValue) : "");
  const [dutyAmount, setDutyAmount] = useState(sh?.dutyAmount !== null && sh?.dutyAmount !== undefined ? String(sh.dutyAmount) : "");
  const [clearanceDate, setClearanceDate] = useState(today());
  const [notes, setNotes] = useState(sh?.notes || "");
  const [error, setError] = useState("");
  const [update, { loading }] = useMutation(UPDATE_SHIPMENT);
  const submit = async () => {
    setError("");
    if (nextStatus === "ASSESSED" && !(Number(assessedValue) > 0)) { setError("Enter the assessed customs value in NPR."); return; }
    if (nextStatus === "DUTY_PAID" && (dutyAmount === "" || !(Number(dutyAmount) >= 0))) { setError("Enter the assessed duty amount in NPR."); return; }
    try {
      await update({ variables: { permitId: permit.id, status: nextStatus, assessedValue: nextStatus === "ASSESSED" ? Number(assessedValue) : null, dutyAmount: ["DUTY_PAID", "INSPECTED", "RELEASED"].includes(nextStatus) && dutyAmount !== "" ? Number(dutyAmount) : null, clearanceDate: nextStatus === "RELEASED" ? clearanceDate : null, notes: notes.trim() || null } });
      toast.success(`Shipment ${sh.shipmentNo} moved to ${titleCase(nextStatus)}.`);
      onDone();
    } catch (err) { setError((err.message || "Could not update the shipment.").replace(/^GraphQL error:\s*/i, "")); }
  };
  const copy = {
    DECLARED: "Confirm the lodged declaration and move the consignment to Declared. The importer must have lodged the declaration first.",
    ASSESSED: "Record the customs assessed value in NPR. Once assessed, the importer can no longer change the shipment details.",
    DUTY_PAID: "Record the customs duty and taxes paid for this consignment.",
    INSPECTED: "Confirm physical inspection of the consignment has been completed.",
    RELEASED: "Release the consignment. The importer can then receive each vehicle against the permit quota.",
  };
  return (
    <Modal open onClose={loading ? undefined : onClose} title={`Advance shipment — ${titleCase(nextStatus)}`} subtitle={`${sh?.shipmentNo} · permit ${permit.permitNo || permit.referenceNo} · ${permit.orgName}`}
      footer={<><Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button><Button variant="primary" icon="arrowRight" loading={loading} onClick={submit}>Move to {titleCase(nextStatus)}</Button></>}>
      {error && <ErrorBanner error={error} />}
      <div className="inline-note mb-2">{copy[nextStatus]}</div>
      {nextStatus === "DECLARED" && <div className="inline-note mb-2"><strong>Declaration {sh?.declarationNo}</strong> lodged for {fmtDate(sh?.arrivalDate)} at {sh?.port || "—"}.</div>}
      {nextStatus === "ASSESSED" && <Input label="Assessed value (NPR)" type="number" min="1" step="0.01" required value={assessedValue} onChange={(e) => setAssessedValue(e.target.value)} placeholder="e.g. 4500000" hint={`Declared CIF: ${permit.currency} ${Number(permit.cifValue || 0).toLocaleString("en-IN")}. Convert to NPR using the customs exchange rate.`} />}
      {["DUTY_PAID", "INSPECTED", "RELEASED"].includes(nextStatus) && <Input label="Duty and taxes assessed (NPR)" type="number" min="0" step="0.01" required={nextStatus === "DUTY_PAID"} value={dutyAmount} onChange={(e) => setDutyAmount(e.target.value)} placeholder="e.g. 900000" hint="Customs duty, VAT and other charges payable on this consignment." />}
      {nextStatus === "RELEASED" && <Input label="Clearance / release date" type="date" value={clearanceDate} onChange={(e) => setClearanceDate(e.target.value)} />}
      <Textarea label="Notes (optional)" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Assessment reference, receipt number, examination findings or release order." maxLength={2000} />
    </Modal>
  );
}

function GoodsInspectionModal({ permit, inspectors, onClose, onDone }) {
  const toast = useToast();
  const [date, setDate] = useState(today());
  const [inspectorId, setInspectorId] = useState(inspectors[0]?.id ? String(inspectors[0].id) : "");
  const [error, setError] = useState("");
  const [schedule, { loading }] = useMutation(SCHEDULE);
  const submit = async () => {
    setError("");
    if (!inspectorId) { setError("Select an inspector."); return; }
    try {
      const res = await schedule({ variables: { input: { orgId: String(permit.orgId), permitId: String(permit.id), inspectionType: "IMPORT_GOODS", scheduledDate: date, inspectorId } } });
      toast.success(`Goods inspection ${res.data.scheduleInspection.inspectionNo} scheduled.`);
      onDone();
    } catch (err) { setError((err.message || "Could not schedule the inspection.").replace(/^GraphQL error:\s*/i, "")); }
  };
  return (
    <Modal open onClose={loading ? undefined : onClose} title="Schedule import goods inspection" subtitle={`Permit ${permit.permitNo || permit.referenceNo} · ${permit.orgName}`}
      footer={<><Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button><Button variant="primary" icon="calendar" loading={loading} onClick={submit}>Schedule inspection</Button></>}>
      {error && <ErrorBanner error={error} />}
      <p className="small muted mb-2">The inspection is linked to the import permit and licence. The importer and the assigned inspector get a notification.</p>
      <Input label="Scheduled date" type="date" min={today()} value={date} onChange={(e) => setDate(e.target.value)} />
      <Select label="Inspector" value={inspectorId} onChange={(e) => setInspectorId(e.target.value)} placeholder="Select inspector" options={inspectors.map((u) => ({ value: String(u.id), label: `${u.fullName} · ${titleCase(u.role)}` }))} />
    </Modal>
  );
}

function PermitDetail({ permit, user, inspectors, onClose, onChanged }) {
  const toast = useToast();
  const p = permit;
  const canLicense = can(user, "licensing");
  const [infoOpen, setInfoOpen] = useState(false);
  const [decision, setDecision] = useState(null);
  const [customsNext, setCustomsNext] = useState(null);
  const [goodsIns, setGoodsIns] = useState(false);
  const [startReview, { loading: starting }] = useMutation(START_REVIEW);
  const flowIdx = FLOW.indexOf(p.shipment?.customsStatus || "");
  const nextStatus = flowIdx >= 0 && flowIdx < FLOW.length - 1 ? FLOW[flowIdx + 1] : null;
  const canAdvance = canLicense && p.shipment && nextStatus && (nextStatus !== "DECLARED" || p.shipment.declarationNo);

  const refreshAll = async () => { onChanged && onChanged(); };
  const act = async (fn, msg) => {
    try { await fn(); toast.success(msg); await refreshAll(); }
    catch (err) { toast.error((err.message || "Action failed.").replace(/^GraphQL error:\s*/i, "")); }
  };

  return (
    <>
      <Modal open onClose={onClose} size="lg" title={p.permitNo || p.referenceNo} subtitle={`${p.permitType === "VEHICLE_IMPORT" ? "Vehicle import" : "Automotive parts import"} · ${p.orgName}`}
        footer={<>
          {canLicense && ["SUBMITTED", "UNDER_REVIEW", "INFO_REQUESTED"].includes(p.status) && <Button variant="danger-soft" onClick={() => setDecision("REJECT")}>Reject</Button>}
          {canLicense && ["SUBMITTED", "UNDER_REVIEW"].includes(p.status) && <Button variant="outline" icon="message" onClick={() => setInfoOpen(true)}>Request info</Button>}
          {canLicense && p.status === "SUBMITTED" && <Button variant="outline" icon="search" loading={starting} onClick={() => act(() => startReview({ variables: { id: p.id } }), "Permit moved to Under review.")}>Start review</Button>}
          {canLicense && ["SUBMITTED", "UNDER_REVIEW"].includes(p.status) && <Button variant="primary" icon="checkCircle" onClick={() => setDecision("APPROVE")}>Approve</Button>}
          <span className="grow" />
          {canLicense && canAdvance && <Button variant="primary" icon="arrowRight" onClick={() => setCustomsNext(nextStatus)}>{nextStatus === "ASSESSED" ? "Assess value" : nextStatus === "DUTY_PAID" ? "Record duty paid" : nextStatus === "INSPECTED" ? "Mark inspected" : nextStatus === "RELEASED" ? "Release consignment" : `Move to ${titleCase(nextStatus)}`}</Button>}
          {canLicense && p.status === "APPROVED" && p.shipment && ["PENDING", "DECLARED", "ASSESSED", "DUTY_PAID"].includes(p.shipment.customsStatus) && <Button variant="outline" icon="clipboard" onClick={() => setGoodsIns(true)}>Schedule goods inspection</Button>}
          <Button variant="ghost" onClick={onClose}>Close</Button>
        </>}>
        <div className="row-between mb-3"><div className="row"><StatusBadge value={p.status} /><span className="mono small muted">{p.referenceNo}</span></div><Badge tone={p.feeVerified ? "green" : "amber"}>Fee {p.feeVerified ? "verified" : "not verified"}</Badge></div>
        {p.status === "SUBMITTED" && <div className="banner banner-info mb-3"><Icon name="info" /><div><strong>Submitted — waiting for review.</strong> Check the licensed importer scope, CIF value, goods details and fee before deciding. A permit can only be approved while the linked importer licence is active.</div></div>}
        {p.status === "INFO_REQUESTED" && <div className="banner banner-warn mb-3"><Icon name="message" /><div><strong>Information requested.</strong> {p.reviewNotes}</div></div>}
        {p.status === "APPROVED" && <div className="banner banner-success mb-3"><Icon name="checkCircle" /><div><strong>Permit approved.</strong> Valid {fmtDate(p.validFrom)} → {fmtDate(p.validUntil)}. {p.decisionReason}</div></div>}
        {p.status === "REJECTED" && <div className="banner banner-danger mb-3"><Icon name="alertCircle" /><div><strong>Rejected.</strong> {p.decisionReason}</div></div>}

        <div className="section-label">Permit details</div>
        <DetailList cols={3} items={[
          { label: "Importer licence", value: p.licenseNo || "—" },
          { label: "Permit type", value: p.permitType === "VEHICLE_IMPORT" ? "Motor vehicle import" : "Automotive parts import" },
          { label: "Submitted", value: p.submittedAt ? fmtDateTime(p.submittedAt) : "—" },
          { label: "Supplier", value: `${p.supplierName}${p.supplierCountry ? `, ${p.supplierCountry}` : ""}` },
          { label: "Manufacturer", value: p.manufacturer || "—" },
          { label: "Invoice", value: `${p.invoiceNo} · ${fmtDate(p.invoiceDate)}` },
          { label: "Invoice / freight / insurance", value: `${p.currency} ${Number(p.invoiceValue || 0).toLocaleString("en-IN")} + ${Number(p.freightCost || 0).toLocaleString("en-IN")} + ${Number(p.insuranceCost || 0).toLocaleString("en-IN")}` },
          { label: "CIF value", value: <strong>{p.currency} {Number(p.cifValue || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong> },
          { label: "HS code", value: p.hsCode || "—" },
          { label: "Goods", value: p.goodsDescription },
          { label: "Vehicle details", value: p.permitType === "VEHICLE_IMPORT" ? [p.make, p.model, p.variant, p.modelYear, p.color].filter(Boolean).join(" · ") || "—" : "Automotive parts" },
          { label: "Quantity / VIN", value: `${p.quantity} unit(s)${p.vin ? ` · VIN ${p.vin}` : ""}` },
          { label: "Origin → port", value: `${p.originCountry || "—"} → ${p.portOfEntry || "—"}` },
          { label: "Expected arrival", value: p.expectedArrival ? fmtDate(p.expectedArrival) : "—" },
          { label: "Vehicles received", value: `${p.vehiclesReceived || 0} of ${p.quantity} (${p.remainingQuantity ?? "—"} remaining)` },
        ]} />

        <div className="section-label">Fee</div>
        {p.payment ? (
          <div className={`inline-note ${p.payment.status === "VERIFIED" ? "success" : p.payment.status === "PENDING" ? "warn" : "danger"}`}>
            <div className="row-between"><div><strong className="mono">{p.payment.referenceNo}</strong> · {fmtMoney(p.payment.amount)} · {titleCase(p.payment.status)} {p.payment.receiptNo ? `· receipt ${p.payment.receiptNo}` : ""}</div><StatusBadge value={p.payment.status} /></div>
            {p.payment.status === "PENDING" && <div className="small mt-1">Finance must verify this payment before the permit can be approved.</div>}
          </div>
        ) : <p className="small muted">No invoice raised yet.</p>}

        <div className="section-label">Customs clearance</div>
        {!p.shipment ? <p className="small muted">A shipment record is created when the permit is approved.</p> : (
          <>
            <div className="row-between mb-2"><strong className="mono">{p.shipment.shipmentNo}</strong><StatusBadge value={p.shipment.customsStatus} /></div>
            <div className="step-track">{FLOW.map((s, i) => <div key={s} className={`step ${i < flowIdx ? "done" : i === flowIdx ? "current" : ""}`}>{s.replace("_", " ")}</div>)}</div>
            <DetailList cols={3} items={[
              { label: "Declaration no.", value: p.shipment.declarationNo || "Not lodged by importer" },
              { label: "BL / AWB", value: p.shipment.blAwbNo || "—" },
              { label: "Vessel / flight", value: p.shipment.vesselFlight || "—" },
              { label: "Arrival date", value: p.shipment.arrivalDate ? fmtDate(p.shipment.arrivalDate) : "—" },
              { label: "Port", value: p.shipment.port || "—" },
              { label: "Assessed value", value: p.shipment.assessedValue ? fmtMoney(p.shipment.assessedValue) : "Not assessed" },
              { label: "Duty and taxes", value: p.shipment.dutyAmount !== null && p.shipment.dutyAmount !== undefined ? fmtMoney(p.shipment.dutyAmount) : "—" },
              { label: "Clearance date", value: p.shipment.clearanceDate ? fmtDate(p.shipment.clearanceDate) : "—" },
              { label: "Notes", value: p.shipment.notes || "—" },
            ]} />
            {p.status === "APPROVED" && !nextStatus && <div className="inline-note success mt-2">Consignment released. {p.remainingQuantity > 0 ? `${p.remainingQuantity} unit(s) can still be received into inventory by the importer.` : "All units received; permit fully used when the importer completes receiving."}</div>}
            {canLicense && p.shipment.customsStatus === "PENDING" && !p.shipment.declarationNo && <div className="inline-note mt-2">Waiting for the importer to lodge a customs declaration. The next step (Declared) becomes available when a declaration number is on the shipment.</div>}
          </>
        )}

        <div className="mt-3"><DocumentPanel entityType="PERMIT" entityId={p.id} title="Importer documents" readOnly /></div>
      </Modal>

      {infoOpen && <InfoModal permit={p} onClose={() => setInfoOpen(false)} onDone={() => { setInfoOpen(false); refreshAll(); }} />}
      {decision && <DecideModal permit={p} decision={decision} onClose={() => setDecision(null)} onDone={() => { setDecision(null); refreshAll(); onClose(); }} />}
      {customsNext && <CustomsModal permit={p} nextStatus={customsNext} onClose={() => setCustomsNext(null)} onDone={() => { setCustomsNext(null); refreshAll(); }} />}
      {goodsIns && <GoodsInspectionModal permit={p} inspectors={inspectors} onClose={() => setGoodsIns(false)} onDone={() => setGoodsIns(false)} />}
    </>
  );
}

export default function RegulatorPermits() {
  const { user } = useAuth();
  const [tab, setTab] = useState("permits");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [detailId, setDetailId] = useState(null);
  const { data, loading, error, refetch } = useQuery(DATA, { variables: { status: status || null, search: term || null }, fetchPolicy: "cache-and-network", notifyOnNetworkStatusChange: true, errorPolicy: "all" });
  const permits = data?.permits || [];
  const shipments = data?.shipments || [];
  const inspectors = (data?.users || []).filter((u) => u.status === "ACTIVE" && ["INSPECTOR", "SUPER_ADMIN"].includes(u.role));
  const detail = permits.find((p) => String(p.id) === String(detailId));
  const apply = (e) => { e.preventDefault(); setTerm(search.trim()); };
  const canLicense = can(user, "licensing");

  const stats = {
    review: permits.filter((p) => ["SUBMITTED", "UNDER_REVIEW", "INFO_REQUESTED"].includes(p.status)).length,
    approved: permits.filter((p) => p.status === "APPROVED").length,
    pendingFee: permits.filter((p) => p.payment?.status === "PENDING" && ["SUBMITTED", "UNDER_REVIEW"].includes(p.status)).length,
    inCustoms: shipments.filter((s) => !["RELEASED", "PENDING"].includes(s.customsStatus)).length,
  };

  return (
    <>
      <PageHeader eyebrow="Import control" title="Import permits & customs shipments" subtitle="Review import permit applications for vehicles and parts, approve within the importer's licence scope, and manage customs declaration, assessment, duty, inspection and release."
        actions={<><Button variant="outline" icon="download" onClick={() => downloadCsv("permits")}>Export permits</Button></>} />

      {!canLicense && <div className="alert-stack"><Banner tone="info" icon="lock"><strong>Read-only view for your role.</strong> Only licensing officers and super administrators can review, decide or advance customs steps on import permits. {can(user, "finance") ? "Finance officers verify permit fees on the Payments & fees page." : ""}</Banner></div>}

      <div className="stats-grid mb-3">
        <StatCard label="Permits in review" value={stats.review} hint="Submitted, under review or info requested" icon="ship" tone="blue" />
        <StatCard label="Approved permits" value={stats.approved} hint="Valid authorisations in force" icon="checkCircle" tone="teal" />
        <StatCard label="Awaiting fee verification" value={stats.pendingFee} hint="Blocks approval until finance verifies" icon="creditCard" tone={stats.pendingFee ? "red" : ""} />
        <StatCard label="Consignments in customs" value={stats.inCustoms} hint="Declared, assessed or duty paid" icon="truck" tone="gold" />
      </div>

      {error && <ErrorBanner error={error} onRetry={() => refetch()} />}
      <Tabs active={tab} onChange={setTab} tabs={[{ value: "permits", label: "Permit applications", count: permits.length }, { value: "shipments", label: "Shipments", count: shipments.length }]} />

      {tab === "permits" ? (
        <>
          <form className="toolbar" onSubmit={apply} style={{ marginTop: -4 }}>
            <SearchInput value={search} onChange={setSearch} placeholder="Search reference, permit no., invoice, supplier or organisation" />
            <button type="submit" className="btn btn-outline">Search</button>
            <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by permit status">{STATUSES.map((s) => <option key={s} value={s}>{s ? titleCase(s) : "All statuses"}</option>)}</select>
            {(term || status) && <button type="button" className="btn btn-ghost" onClick={() => { setSearch(""); setTerm(""); setStatus(""); }}>Clear</button>}
            <span className="small muted" style={{ marginLeft: "auto" }}>{permits.length} permit{permits.length === 1 ? "" : "s"}</span>
          </form>
          {loading && !data ? <Loading /> : permits.length === 0 ? <Card><EmptyState icon="ship" title="No permits match" text="Change the filters." /></Card> : (
            <Card flush>
              <DataTable rows={permits} onRowClick={(p) => setDetailId(p.id)} columns={[
                { key: "referenceNo", label: "Permit", render: (p) => <><div className="cell-main mono">{p.permitNo || p.referenceNo}</div><div className="cell-sub">{p.permitType === "VEHICLE_IMPORT" ? "Vehicles" : "Parts"} · {p.quantity} unit(s) · {fmtDate(p.submittedAt || p.createdAt)}</div></> },
                { key: "orgName", label: "Importer", render: (p) => <><strong>{p.orgName}</strong><div className="cell-sub">{p.licenseNo || "No licence link"}</div></> },
                { key: "goods", label: "Goods", render: (p) => <>{p.permitType === "VEHICLE_IMPORT" ? [p.make, p.model, p.variant].filter(Boolean).join(" ") : p.goodsDescription}<div className="cell-sub">{p.supplierName} · CIF {p.currency} {Number(p.cifValue || 0).toLocaleString("en-IN")}</div></> },
                { key: "payment", label: "Fee", render: (p) => p.payment ? <Badge tone={p.payment.status === "VERIFIED" ? "green" : p.payment.status === "PENDING" ? "amber" : "red"}>{titleCase(p.payment.status)}</Badge> : <span className="muted">No invoice</span> },
                { key: "shipment", label: "Customs", render: (p) => p.shipment ? <StatusBadge value={p.shipment.customsStatus} /> : <span className="muted">—</span> },
                { key: "status", label: "Permit status", render: (p) => <StatusBadge value={p.status} /> },
                { key: "action", label: "", align: "right", render: () => <span className="btn-link">Open <Icon name="arrowRight" /></span> },
              ]} />
            </Card>
          )}
        </>
      ) : (
        shipments.length === 0 ? <Card><EmptyState icon="truck" title="No shipments yet" text="A shipment record is created automatically when a permit is approved." /></Card> : (
          <Card flush>
            <DataTable rows={shipments} onRowClick={(s) => { const p = permits.find((x) => String(x.id) === String(s.permitId)); if (p) setDetailId(p.id); }} columns={[
              { key: "shipmentNo", label: "Shipment", render: (s) => <><div className="cell-main mono">{s.shipmentNo}</div><div className="cell-sub">Permit {s.permitNo || s.permitReference}</div></> },
              { key: "orgName", label: "Importer", render: (s) => s.orgName },
              { key: "declarationNo", label: "Declaration / BL", render: (s) => <>{s.declarationNo || <span className="muted">Not lodged</span>}<div className="cell-sub">{s.blAwbNo || "—"} · {s.vesselFlight || "—"}</div></> },
              { key: "arrivalDate", label: "Arrival", render: (s) => <>{fmtDate(s.arrivalDate)}<div className="cell-sub">{s.port || "—"}</div></> },
              { key: "customsStatus", label: "Customs status", render: (s) => <StatusBadge value={s.customsStatus} /> },
              { key: "assessedValue", label: "Assessed / duty", align: "right", render: (s) => <>{s.assessedValue ? fmtMoney(s.assessedValue) : "—"}<div className="cell-sub">{s.dutyAmount !== null && s.dutyAmount !== undefined ? `Duty ${fmtMoney(s.dutyAmount)}` : "Duty not set"}</div></> },
              { key: "clearanceDate", label: "Released", render: (s) => s.clearanceDate ? fmtDate(s.clearanceDate) : "—" },
            ]} />
          </Card>
        )
      )}

      {detail && <PermitDetail permit={detail} user={user} inspectors={inspectors} onClose={() => { setDetailId(null); refetch(); }} onChanged={() => refetch()} />}
    </>
  );
}
