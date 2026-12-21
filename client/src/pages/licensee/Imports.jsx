import { useState } from "react";
import { useQuery, useMutation, gql } from "@apollo/client";
import { useAuth } from "../../context/AuthContext";
import {
  Badge, Banner, Button, Card, DataTable, DetailList, EmptyState, ErrorBanner, Input, Loading, Modal, PageHeader,
  Select, StatusBadge, Tabs, Textarea, useToast,
} from "../../components/ui";
import { Icon } from "../../components/Icons";
import DocumentPanel from "../../components/DocumentPanel";
import { downloadCsv } from "../../lib/download";
import { fmtDate, fmtDateTime, fmtMoney, titleCase } from "../../lib/format";

const DATA = gql`
  query ImportsData {
    permits {
      id referenceNo permitNo orgName licenseId licenseNo permitType status supplierName supplierCountry manufacturer
      invoiceNo invoiceDate currency invoiceValue freightCost insuranceCost cifValue hsCode goodsDescription make model variant
      modelYear color quantity vin originCountry portOfEntry expectedArrival validFrom validUntil reviewNotes decisionReason
      submittedAt decidedAt createdAt feeVerified vehiclesReceived remainingQuantity
      payment { id referenceNo amount status receiptNo transactionRef }
      shipment { id shipmentNo customsStatus declarationNo blAwbNo vesselFlight arrivalDate port assessedValue dutyAmount clearanceDate notes updatedAt }
    }
    myLicenses { id licenseNo status licenseTypeName licenseTypeCode appliesTo expiresAt daysToExpiry }
    shipments { id shipmentNo permitId permitNo permitReference orgName declarationNo blAwbNo vesselFlight arrivalDate port customsStatus assessedValue dutyAmount clearanceDate notes updatedAt }
  }
`;

const SAVE_PERMIT = gql`mutation SavePermit($input: PermitInput!) { savePermit(input: $input) { id referenceNo status } }`;
const SUBMIT_PERMIT = gql`mutation SubmitPermit($id: ID!) { submitPermit(id: $id) { id status submittedAt } }`;
const DELETE_PERMIT = gql`mutation DeletePermit($id: ID!) { deletePermit(id: $id) }`;
const PAY_FEE = gql`mutation PayFee($paymentId: ID!) { payFee(paymentId: $paymentId) { id status receiptNo amount } }`;
const SAVE_SHIPMENT = gql`mutation SaveShipment($input: ShipmentInput!) { saveShipment(input: $input) { id shipmentNo customsStatus declarationNo } }`;
const SAVE_VEHICLE = gql`mutation SaveVehicle($input: VehicleInput!) { saveVehicle(input: $input) { id stockCode status permitId } }`;

const CUSTOMS_FLOW = ["PENDING", "DECLARED", "ASSESSED", "DUTY_PAID", "INSPECTED", "RELEASED"];
const today = () => new Date().toISOString().slice(0, 10);

const EMPTY_PERMIT = {
  licenseId: "", permitType: "VEHICLE_IMPORT", supplierName: "", supplierCountry: "China", manufacturer: "",
  invoiceNo: "", invoiceDate: today(), currency: "USD", invoiceValue: "", freightCost: "", insuranceCost: "",
  hsCode: "8703.80", goodsDescription: "", make: "", model: "", variant: "", modelYear: new Date().getFullYear(),
  color: "", quantity: 1, vin: "", originCountry: "", portOfEntry: "Rasuwagadhi", expectedArrival: "",
};

/* ------------------------------------------------------------------ */
function PermitWizard({ editing, licences, org, onClose, onDone }) {
  const toast = useToast();
  const [form, setForm] = useState(() => {
    if (!editing) return EMPTY_PERMIT;
    return {
      licenseId: editing.licenseId ? String(editing.licenseId) : "", permitType: editing.permitType,
      supplierName: editing.supplierName || "", supplierCountry: editing.supplierCountry || "", manufacturer: editing.manufacturer || "",
      invoiceNo: editing.invoiceNo || "", invoiceDate: editing.invoiceDate ? String(editing.invoiceDate).slice(0, 10) : today(),
      currency: editing.currency || "USD", invoiceValue: editing.invoiceValue ?? "", freightCost: editing.freightCost ?? "", insuranceCost: editing.insuranceCost ?? "",
      hsCode: editing.hsCode || "", goodsDescription: editing.goodsDescription || "", make: editing.make || "", model: editing.model || "",
      variant: editing.variant || "", modelYear: editing.modelYear || "", color: editing.color || "", quantity: editing.quantity || 1,
      vin: editing.vin || "", originCountry: editing.originCountry || "", portOfEntry: editing.portOfEntry || "", expectedArrival: editing.expectedArrival ? String(editing.expectedArrival).slice(0, 10) : "",
    };
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [savePermit] = useMutation(SAVE_PERMIT);
  const isVehicle = form.permitType === "VEHICLE_IMPORT";
  const neededCode = isVehicle ? "MIR" : "PIP";
  const importerLicences = licences.filter((l) => l.licenseTypeCode === neededCode && l.appliesTo === "IMPORTER");
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setError(""); };

  const chooseLicence = (id) => {
    const lic = licences.find((l) => String(l.id) === String(id));
    setForm((f) => ({ ...f, licenseId: id, permitType: lic?.licenseTypeCode === "PIP" ? "PARTS_IMPORT" : lic?.licenseTypeCode === "MIR" ? "VEHICLE_IMPORT" : f.permitType }));
    setError("");
  };

  const cif = (Number(form.invoiceValue) || 0) + (Number(form.freightCost) || 0) + (Number(form.insuranceCost) || 0);

  const save = async (alsoSubmit) => {
    setError("");
    if (!form.licenseId) { setError("Select the importer licence for this permit."); return; }
    if (form.supplierName.trim().length < 2) { setError("Enter the supplier name."); return; }
    if (!form.invoiceNo.trim()) { setError("Enter the commercial invoice number."); return; }
    if (!(Number(form.invoiceValue) > 0)) { setError("Enter a valid invoice value."); return; }
    if (form.goodsDescription.trim().length < 10) { setError("Describe the goods in at least 10 characters."); return; }
    if (!/^[0-9]{4}(\.[0-9]{2,4})?$/.test(form.hsCode.trim())) { setError("HS code must be 4 digits or a dotted 6/8-digit code, e.g. 8703.80."); return; }
    if (isVehicle && (!form.make.trim() || !form.model.trim())) { setError("Make and model are required for a vehicle import permit."); return; }
    if (!(Number(form.quantity) >= 1)) { setError("Quantity must be at least 1."); return; }
    setBusy(true);
    try {
      const input = {
        id: editing?.id || undefined,
        licenseId: form.licenseId,
        permitType: form.permitType,
        supplierName: form.supplierName.trim(), supplierCountry: form.supplierCountry.trim(), manufacturer: form.manufacturer.trim(),
        invoiceNo: form.invoiceNo.trim(), invoiceDate: form.invoiceDate, currency: form.currency.trim().toUpperCase(),
        invoiceValue: Number(form.invoiceValue), freightCost: Number(form.freightCost) || 0, insuranceCost: Number(form.insuranceCost) || 0,
        hsCode: form.hsCode.trim(), goodsDescription: form.goodsDescription.trim(),
        make: form.make.trim(), model: form.model.trim(), variant: form.variant.trim(),
        modelYear: form.modelYear === "" ? null : Number(form.modelYear), color: form.color.trim(),
        quantity: Number(form.quantity), vin: form.vin.trim().toUpperCase(), originCountry: form.originCountry.trim(),
        portOfEntry: form.portOfEntry.trim(), expectedArrival: form.expectedArrival || null,
      };
      const res = await savePermit({ variables: { input } });
      const p = res.data.savePermit;
      if (alsoSubmit) {
        await submitPermit({ variables: { id: p.id } });
        toast.success("Permit submitted. Pay the permit fee invoice so TTRA can approve it.");
      } else toast.success("Permit draft saved.");
      onDone(p.id);
    } catch (err) {
      setError((err.message || "Could not save the permit.").replace(/^GraphQL error:\s*/i, ""));
    } finally { setBusy(false); }
  };

  return (
    <Modal
      open
      onClose={busy ? undefined : onClose}
      size="lg"
      title={editing ? `Edit ${editing.referenceNo}` : "New import permit"}
      subtitle="An import permit is a licence-linked authorisation (similar to an LPCO) to import specified vehicles or automotive parts."
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button variant="outline" onClick={() => save(false)} loading={busy} disabled={busy}>Save draft</Button><Button variant="primary" icon="send" onClick={() => save(true)} loading={busy} disabled={busy}>Save & submit</Button></>}
    >
      {error && <ErrorBanner error={error} />}
      {editing?.status === "INFO_REQUESTED" && editing.reviewNotes && <div className="inline-note warn mb-2"><strong>Reviewer note:</strong> {editing.reviewNotes}</div>}

      <div className="section-label">Importer licence</div>
      <div className="field-row">
        <Select label="Importer licence" required value={form.licenseId} onChange={(e) => chooseLicence(e.target.value)} placeholder="Select an importer licence"
          options={licences.filter((l) => l.appliesTo === "IMPORTER").map((l) => ({ value: String(l.id), label: `${l.licenseNo} · ${l.licenseTypeCode} · ${titleCase(l.status)} · expires ${fmtDate(l.expiresAt)}` }))}
          hint={importerLicences.length === 0 ? `No ${neededCode} licence found on your account. A ${isVehicle ? "vehicle import permit requires a Motor Vehicle Importer Registration (MIR)" : "parts import permit requires an Automotive Parts Importer Permit (PIP)"}.` : undefined}
        />
        <Select label="Permit type" required value={form.permitType} onChange={(e) => { setForm((f) => ({ ...f, permitType: e.target.value, licenseId: "" })); setError(""); }} options={[
          { value: "VEHICLE_IMPORT", label: "Vehicle import (requires MIR)" },
          { value: "PARTS_IMPORT", label: "Automotive parts import (requires PIP)" },
        ]} />
      </div>
      {!editing && importerLicences.length === 0 && (
        <div className="inline-note warn mb-2">You do not hold an active {neededCode} licence. You can prepare a draft, but you cannot submit it until TTRA approves that licence.</div>
      )}

      <div className="section-label">Supplier & invoice</div>
      <div className="field-row-3">
        <Input label="Supplier name" required value={form.supplierName} onChange={set("supplierName")} placeholder="e.g. Shenzhen Green Mobility Co." />
        <Input label="Supplier country" value={form.supplierCountry} onChange={set("supplierCountry")} placeholder="China" />
        <Input label="Manufacturer" value={form.manufacturer} onChange={set("manufacturer")} placeholder="e.g. BYD Auto" />
      </div>
      <div className="field-row-4">
        <Input label="Invoice number" required value={form.invoiceNo} onChange={set("invoiceNo")} placeholder="INV-2026-001" />
        <Input label="Invoice date" type="date" required value={form.invoiceDate} onChange={set("invoiceDate")} />
        <Select label="Currency" value={form.currency} onChange={set("currency")} options={["USD", "EUR", "CNY", "INR", "NPR"]} />
        <Input label="Invoice value" type="number" step="0.01" min="0.01" required value={form.invoiceValue} onChange={set("invoiceValue")} placeholder="0.00" />
      </div>
      <div className="field-row-3">
        <Input label="Freight cost" type="number" step="0.01" min="0" value={form.freightCost} onChange={set("freightCost")} placeholder="0.00" />
        <Input label="Insurance cost" type="number" step="0.01" min="0" value={form.insuranceCost} onChange={set("insuranceCost")} placeholder="0.00" />
        <div className="field"><label>CIF value (calculated)</label><div className="inline-note"><strong>{form.currency} {cif.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></div><span className="field-hint">CIF = invoice + freight + insurance. Used for permit fees and customs assessment.</span></div>
      </div>

      <div className="section-label">Goods</div>
      <div className="field-row">
        <Input label="HS code" required value={form.hsCode} onChange={set("hsCode")} placeholder="8703.80" hint="4 digits or dotted 6/8-digit customs code." />
        <Input label="Country of origin" value={form.originCountry} onChange={set("originCountry")} placeholder="China" />
      </div>
      <div className="field-row-4">
        <Input label="Make" required={isVehicle} value={form.make} onChange={set("make")} placeholder="e.g. Deepal" />
        <Input label="Model" required={isVehicle} value={form.model} onChange={set("model")} placeholder="e.g. S07" />
        <Input label="Variant" value={form.variant} onChange={set("variant")} placeholder="e.g. Long Range" />
        <Input label="Model year" type="number" min="1980" max={new Date().getFullYear() + 2} value={form.modelYear} onChange={set("modelYear")} />
      </div>
      <div className="field-row-4">
        <Input label="Colour" value={form.color} onChange={set("color")} placeholder="e.g. Pearl White" />
        <Input label="Quantity" type="number" min="1" max="500" required value={form.quantity} onChange={set("quantity")} />
        <Input label="VIN (if a single vehicle)" value={form.vin} onChange={set("vin")} placeholder="17 characters" hint="17 characters, no I, O or Q." />
        <Input label="Port of entry" value={form.portOfEntry} onChange={set("portOfEntry")} placeholder="e.g. Rasuwagadhi" />
      </div>
      <Textarea label="Goods description" required rows={3} value={form.goodsDescription} onChange={set("goodsDescription")} placeholder="Describe the vehicles or parts, specifications, battery capacity, accessories and quantity." hint="At least 10 characters." />
      <div className="field-row">
        <Input label="Expected arrival date" type="date" value={form.expectedArrival} onChange={set("expectedArrival")} />
        <div />
      </div>
      <p className="footnote">Permit fees: vehicles {fmtMoney(8000)} per permit and parts {fmtMoney(3000)} per permit (configured in the TTRA fee schedule). Permits are approved only after the fee is verified and while the linked importer licence is active.</p>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
function PermitDetail({ permit, org, onClose, onChanged, onEdit }) {
  const toast = useToast();
  const [payFee, { loading: paying }] = useMutation(PAY_FEE);
  const [submitPermit, { loading: submitting }] = useMutation(SUBMIT_PERMIT);
  const [deletePermit, { loading: deleting }] = useMutation(DELETE_PERMIT);
  const [saveShipment, { loading: savingShip }] = useMutation(SAVE_SHIPMENT);
  const [ship, setShip] = useState(() => ({
    declarationNo: permit.shipment?.declarationNo || "", blAwbNo: permit.shipment?.blAwbNo || "",
    vesselFlight: permit.shipment?.vesselFlight || "", arrivalDate: permit.shipment?.arrivalDate ? String(permit.shipment.arrivalDate).slice(0, 10) : "",
    port: permit.shipment?.port || permit.portOfEntry || "", notes: permit.shipment?.notes || "",
  }));
  const [shipError, setShipError] = useState("");
  const [receiveOpen, setReceiveOpen] = useState(false);
  const p = permit;
  const canEdit = ["DRAFT", "INFO_REQUESTED"].includes(p.status);
  const canSubmit = ["DRAFT", "INFO_REQUESTED"].includes(p.status);
  const shipEditable = p.status === "APPROVED" && p.shipment && ["PENDING", "DECLARED"].includes(p.shipment.customsStatus);
  const flowIdx = p.shipment ? CUSTOMS_FLOW.indexOf(p.shipment.customsStatus) : -1;
  const canReceive = p.status === "APPROVED" && p.shipment?.customsStatus === "RELEASED" && (p.remainingQuantity || 0) > 0;

  const run = async (fn, ok) => {
    try { await fn(); toast.success(ok); onChanged(); } catch (err) { toast.error((err.message || "Action failed.").replace(/^GraphQL error:\s*/i, "")); }
  };
  const pay = () => {
    if (!p.payment) return;
    if (!window.confirm(`Pay ${fmtMoney(p.payment.amount)} for ${p.payment.referenceNo} through the demonstration gateway?`)) return;
    run(() => payFee({ variables: { paymentId: p.payment.id } }), "Payment confirmed. Receipt issued.");
  };
  const submit = () => run(() => submitPermit({ variables: { id: p.id } }), "Permit submitted for review.");
  const remove = () => {
    if (!window.confirm(`Delete draft permit ${p.referenceNo}?`)) return;
    run(async () => { await deletePermit({ variables: { id: p.id } }); onClose(); }, "Draft deleted.");
  };
  const saveShip = async () => {
    setShipError("");
    try {
      await saveShipment({ variables: { input: { permitId: p.id, declarationNo: ship.declarationNo.trim() || null, blAwbNo: ship.blAwbNo.trim() || null, vesselFlight: ship.vesselFlight.trim() || null, arrivalDate: ship.arrivalDate || null, port: ship.port.trim() || null, notes: ship.notes.trim() || null } } });
      toast.success(ship.declarationNo.trim() ? "Customs declaration lodged." : "Shipment details saved.");
      onChanged();
    } catch (err) { setShipError((err.message || "Could not save shipment.").replace(/^GraphQL error:\s*/i, "")); }
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={p.permitNo || p.referenceNo}
      subtitle={`${p.permitType === "VEHICLE_IMPORT" ? "Vehicle import" : "Automotive parts import"} · ${p.orgName}`}
      footer={<>
        {p.status === "DRAFT" && <Button variant="danger-soft" onClick={remove} loading={deleting}>Delete draft</Button>}
        <span className="grow" />
        {p.payment?.status === "PENDING" && <Button variant="accent" icon="creditCard" loading={paying} onClick={pay}>Pay demo · {fmtMoney(p.payment.amount)}</Button>}
        {canEdit && p.status === "INFO_REQUESTED" && <Button variant="outline" icon="edit" onClick={() => onEdit(p)}>Edit & resubmit</Button>}
        {canEdit && p.status === "DRAFT" && <Button variant="outline" icon="edit" onClick={() => onEdit(p)}>Edit draft</Button>}
        {canSubmit && p.status === "DRAFT" && <Button variant="primary" icon="send" loading={submitting} onClick={submit}>Submit permit</Button>}
        {canReceive && <Button variant="primary" icon="plus" onClick={() => setReceiveOpen(true)}>Receive vehicle ({p.remainingQuantity} remaining)</Button>}
        <Button variant="ghost" onClick={onClose}>Close</Button>
      </>}
    >
      <div className="row-between mb-3">
        <div className="row"><StatusBadge value={p.status} /><span className="mono small muted">{p.referenceNo}</span></div>
        <Badge tone={p.feeVerified ? "green" : "amber"}>Fee {p.feeVerified ? "verified" : "not verified"}</Badge>
      </div>

      {p.status === "INFO_REQUESTED" && <div className="banner banner-warn mb-3"><Icon name="alertTriangle" /><div><strong>Information requested.</strong> {p.reviewNotes}</div></div>}
      {p.status === "REJECTED" && <div className="banner banner-danger mb-3"><Icon name="alertCircle" /><div><strong>Permit rejected.</strong> {p.decisionReason}</div></div>}
      {p.status === "APPROVED" && <div className="banner banner-success mb-3"><Icon name="checkCircle" /><div><strong>Permit approved.</strong> Valid {fmtDate(p.validFrom)} to {fmtDate(p.validUntil)}. {p.decisionReason}</div></div>}
      {p.status === "USED" && <div className="banner banner-success mb-3"><Icon name="checkCircle" /><div><strong>Permit fully used.</strong> All {p.quantity} unit(s) are received in your inventory.</div></div>}

      <div className="section-label">Permit details</div>
      <DetailList cols={3} items={[
        { label: "Linked licence", value: p.licenseNo || "—" },
        { label: "Permit type", value: p.permitType === "VEHICLE_IMPORT" ? "Motor vehicle import" : "Automotive parts import" },
        { label: "Submitted", value: p.submittedAt ? fmtDateTime(p.submittedAt) : "Not submitted" },
        { label: "Valid from", value: p.validFrom ? fmtDate(p.validFrom) : "—" },
        { label: "Valid until", value: p.validUntil ? fmtDate(p.validUntil) : "—" },
        { label: "Decided", value: p.decidedAt ? fmtDateTime(p.decidedAt) : "Pending" },
        { label: "Supplier", value: `${p.supplierName}${p.supplierCountry ? `, ${p.supplierCountry}` : ""}` },
        { label: "Manufacturer", value: p.manufacturer || "—" },
        { label: "Invoice", value: `${p.invoiceNo} · ${fmtDate(p.invoiceDate)}` },
        { label: "Invoice / freight / insurance", value: `${p.currency} ${Number(p.invoiceValue || 0).toLocaleString("en-IN")} + ${Number(p.freightCost || 0).toLocaleString("en-IN")} + ${Number(p.insuranceCost || 0).toLocaleString("en-IN")}` },
        { label: "CIF value", value: <strong>{p.currency} {Number(p.cifValue || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</strong> },
        { label: "HS code", value: p.hsCode || "—" },
        { label: "Goods", value: p.goodsDescription },
        { label: "Vehicle details", value: p.permitType === "VEHICLE_IMPORT" ? [p.make, p.model, p.variant, p.modelYear, p.color].filter(Boolean).join(" · ") || "—" : "Automotive parts" },
        { label: "Quantity / VIN", value: `${p.quantity} unit(s)${p.vin ? ` · VIN ${p.vin}` : ""}` },
        { label: "Origin / port of entry", value: `${p.originCountry || "—"} → ${p.portOfEntry || "—"}` },
        { label: "Expected arrival", value: p.expectedArrival ? fmtDate(p.expectedArrival) : "—" },
        { label: "Vehicles received", value: `${p.vehiclesReceived || 0} of ${p.quantity}` },
        { label: "CIF in NPR (indicative)", value: `${fmtMoney(Number(p.cifValue || 0) * (p.currency === "NPR" ? 1 : p.currency === "USD" ? 133 : 1))}${p.currency !== "NPR" ? ` (at 1 ${p.currency} = ${p.currency === "USD" ? "133" : "1"} NPR)` : ""}` },
      ]} />

      <div className="section-label">Fee payment</div>
      {p.payment ? (
        <div className={`inline-note ${p.payment.status === "VERIFIED" ? "success" : p.payment.status === "PENDING" ? "warn" : "danger"}`}>
          <div className="row-between">
            <div><strong>{p.payment.referenceNo}</strong> · {fmtMoney(p.payment.amount)} · {titleCase(p.payment.status)} {p.payment.receiptNo ? `· receipt ${p.payment.receiptNo}` : ""}</div>
            <StatusBadge value={p.payment.status} />
          </div>
          {p.payment.status === "PENDING" && <div className="small mt-1">Approval is blocked until this fee is verified. Pay through the demonstration gateway, or a finance officer can verify a bank transfer.</div>}
        </div>
      ) : <p className="small muted">A fee invoice is generated when the permit is submitted.</p>}

      <div className="section-label">Shipment & customs clearance</div>
      {!p.shipment ? <p className="small muted">A shipment record is created when the permit is approved.</p> : (
        <>
          <div className="row-between mb-2">
            <div><strong className="mono">{p.shipment.shipmentNo}</strong> <span className="small muted">· customs status <strong>{titleCase(p.shipment.customsStatus)}</strong></span></div>
            <StatusBadge value={p.shipment.customsStatus} />
          </div>
          <div className="step-track">
            {CUSTOMS_FLOW.map((s, i) => <div key={s} className={`step ${i < flowIdx ? "done" : i === flowIdx ? "current" : ""}`}>{s.replace("_", " ")}</div>)}
          </div>
          <DetailList cols={3} items={[
            { label: "Declaration no.", value: p.shipment.declarationNo || "Not lodged" },
            { label: "BL / AWB no.", value: p.shipment.blAwbNo || "—" },
            { label: "Vessel / flight", value: p.shipment.vesselFlight || "—" },
            { label: "Arrival date", value: p.shipment.arrivalDate ? fmtDate(p.shipment.arrivalDate) : "—" },
            { label: "Port", value: p.shipment.port || "—" },
            { label: "Assessed value", value: p.shipment.assessedValue ? fmtMoney(p.shipment.assessedValue) : "Not assessed" },
            { label: "Duty amount", value: p.shipment.dutyAmount !== null && p.shipment.dutyAmount !== undefined ? fmtMoney(p.shipment.dutyAmount) : "—" },
            { label: "Clearance date", value: p.shipment.clearanceDate ? fmtDate(p.shipment.clearanceDate) : "—" },
            { label: "Notes", value: p.shipment.notes || "—" },
          ]} />
          {shipEditable && (
            <div className="form-section">
              <div className="form-section-title">Lodge or update customs declaration</div>
              <p className="field-hint mb-2">Enter the customs declaration number to lodge the declaration (status becomes Declared). Customs officers at TTRA then assess value, record duty, inspect and release the consignment, one step at a time. Shipment details lock once assessed.</p>
              {shipError && <ErrorBanner error={shipError} />}
              <div className="field-row-3">
                <Input label="Declaration number" value={ship.declarationNo} onChange={(e) => setShip((s) => ({ ...s, declarationNo: e.target.value }))} placeholder="e.g. CUS-2026-00871" />
                <Input label="BL / AWB number" value={ship.blAwbNo} onChange={(e) => setShip((s) => ({ ...s, blAwbNo: e.target.value }))} placeholder="Bill of lading or airway bill" />
                <Input label="Vessel / flight" value={ship.vesselFlight} onChange={(e) => setShip((s) => ({ ...s, vesselFlight: e.target.value }))} placeholder="e.g. KMTC Surabaya" />
              </div>
              <div className="field-row-3">
                <Input label="Arrival date" type="date" value={ship.arrivalDate} onChange={(e) => setShip((s) => ({ ...s, arrivalDate: e.target.value }))} />
                <Input label="Port" value={ship.port} onChange={(e) => setShip((s) => ({ ...s, port: e.target.value }))} placeholder="e.g. Rasuwagadhi" />
                <Input label="Shipping notes" value={ship.notes} onChange={(e) => setShip((s) => ({ ...s, notes: e.target.value }))} placeholder="Container or consignment notes" />
              </div>
              <div className="row-between">
                <span className="footnote">Declaration number and arrival date are required to lodge. {p.shipment.customsStatus === "DECLARED" ? "Already lodged — you can correct details until customs assesses." : ""}</span>
                <Button variant="primary" icon="save" loading={savingShip} onClick={saveShip}>{ship.declarationNo.trim() ? (p.shipment.customsStatus === "DECLARED" ? "Update declaration" : "Lodge declaration") : "Save shipment details"}</Button>
              </div>
            </div>
          )}
          {p.shipment.customsStatus === "RELEASED" && canReceive && (
            <div className="inline-note success mt-2"><strong>Customs released this consignment.</strong> Receive each vehicle against this permit. {p.remainingQuantity} unit(s) remain. The permit becomes Used when the full quantity is received.</div>
          )}
          {p.shipment.customsStatus === "RELEASED" && !canReceive && p.status === "USED" && <div className="inline-note success mt-2">All units have been received and added to inventory.</div>}
        </>
      )}

      <div className="mt-3">
        <DocumentPanel entityType="PERMIT" entityId={p.id} title="Supporting documents (proforma invoice, type approval, freight proof)" />
      </div>

      {receiveOpen && (
        <ReceiveVehicleModal
          permit={p}
          onClose={() => setReceiveOpen(false)}
          onDone={() => { setReceiveOpen(false); onChanged(); }}
        />
      )}
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
function ReceiveVehicleModal({ permit, onClose, onDone }) {
  const toast = useToast();
  const p = permit;
  const [form, setForm] = useState({
    stockCode: "", make: p.make || "", model: p.model || "", variant: p.variant || "", year: p.modelYear || new Date().getFullYear(),
    vin: p.quantity === 1 ? (p.vin || "") : "", engineNo: "", color: p.color || "", fuelType: "ELECTRIC", vehicleType: "NEW",
    hsCode: p.hsCode || "8703.80", costPrice: "", sellingPrice: "", branch: "Main showroom", status: "AVAILABLE",
  });
  const [error, setError] = useState("");
  const [saveVehicle, { loading }] = useMutation(SAVE_VEHICLE);
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setError(""); };

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    const vin = form.vin.trim().toUpperCase();
    if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) { setError("VIN must be 17 characters and must not contain I, O or Q."); return; }
    if (!form.stockCode.trim()) { setError("Enter a stock code."); return; }
    if (!(Number(form.costPrice) >= 0) || !(Number(form.sellingPrice) > 0)) { setError("Enter valid cost and selling prices in NPR."); return; }
    try {
      await saveVehicle({ variables: { input: {
        stockCode: form.stockCode.trim(), make: form.make.trim(), model: form.model.trim(), variant: form.variant.trim(),
        year: Number(form.year) || null, vin, engineNo: form.engineNo.trim(), color: form.color.trim(), fuelType: form.fuelType,
        vehicleType: form.vehicleType, hsCode: form.hsCode.trim(), costPrice: Number(form.costPrice), sellingPrice: Number(form.sellingPrice),
        status: form.status, permitId: String(p.id), branch: form.branch.trim(), receivedAt: today(),
      } } });
      toast.success(`Vehicle ${form.stockCode} received against permit ${p.permitNo || p.referenceNo}.`);
      onDone();
    } catch (err) { setError((err.message || "Could not receive the vehicle.").replace(/^GraphQL error:\s*/i, "")); }
  };

  return (
    <Modal open onClose={loading ? undefined : onClose} title="Receive vehicle into inventory" subtitle={`Permit ${p.permitNo || p.referenceNo} · ${p.remainingQuantity} unit(s) remaining`}
      footer={<><Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button><Button variant="primary" icon="save" loading={loading} onClick={submit}>Add to inventory</Button></>}>
      {error && <ErrorBanner error={error} />}
      <div className="inline-note mb-2">The vehicle is linked to this permit and counts against its quota. Customs must have released the consignment before stock can be marked Available.</div>
      <div className="field-row-3">
        <Input label="Stock code" required value={form.stockCode} onChange={set("stockCode")} placeholder="e.g. EV-026" />
        <Input label="Make" required value={form.make} onChange={set("make")} />
        <Input label="Model" required value={form.model} onChange={set("model")} />
      </div>
      <div className="field-row-4">
        <Input label="Variant" value={form.variant} onChange={set("variant")} />
        <Input label="Year" type="number" min="1980" max={new Date().getFullYear() + 2} value={form.year} onChange={set("year")} />
        <Input label="Colour" value={form.color} onChange={set("color")} />
        <Select label="Fuel" value={form.fuelType} onChange={set("fuelType")} options={["ELECTRIC", "PETROL", "DIESEL", "HYBRID", "OTHER"]} />
      </div>
      <div className="field-row-3">
        <Input label="VIN" required value={form.vin} onChange={set("vin")} placeholder="17 characters" hint="No I, O or Q." />
        <Input label="Engine number" value={form.engineNo} onChange={set("engineNo")} />
        <Select label="Condition" value={form.vehicleType} onChange={set("vehicleType")} options={["NEW", "USED", "DEMO"]} />
      </div>
      <div className="field-row-4">
        <Input label="Cost price (NPR)" type="number" step="0.01" min="0" required value={form.costPrice} onChange={set("costPrice")} placeholder="Landed cost" />
        <Input label="Selling price (NPR)" type="number" step="0.01" min="1" required value={form.sellingPrice} onChange={set("sellingPrice")} placeholder="Retail price" />
        <Select label="Stock status" value={form.status} onChange={set("status")} options={["AVAILABLE", "RESERVED", "IN_TRANSIT", "CUSTOMS"]} />
        <Input label="Branch / location" value={form.branch} onChange={set("branch")} />
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
export default function Imports() {
  const { org, isLicenseeAdmin } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState("permits");
  const [wizard, setWizard] = useState(null);
  const [detailId, setDetailId] = useState(null);
  const { data, loading, error, refetch } = useQuery(DATA, { fetchPolicy: "cache-and-network", errorPolicy: "all" });

  const permits = data?.permits || [];
  const licences = data?.myLicenses || [];
  const shipments = data?.shipments || [];
  const detail = permits.find((p) => String(p.id) === String(detailId));
  const importerLicences = licences.filter((l) => l.appliesTo === "IMPORTER");
  const openCount = permits.filter((p) => ["DRAFT", "SUBMITTED", "UNDER_REVIEW", "INFO_REQUESTED", "APPROVED"].includes(p.status)).length;

  return (
    <>
      <PageHeader
        eyebrow="Imports"
        title="Import permits & customs clearance"
        subtitle="Apply for vehicle or parts import permits, pay permit fees, lodge customs declarations and receive released vehicles into stock."
        actions={<>
          <Button variant="outline" icon="download" onClick={() => downloadCsv("permits")}>Export CSV</Button>
          {isLicenseeAdmin && <Button variant="primary" icon="plus" onClick={() => setWizard({ key: Date.now(), editing: null })}>New permit</Button>}
        </>}
      />
      {!isLicenseeAdmin && <div className="alert-stack"><Banner tone="info"><strong>Staff access.</strong> Staff can view permits and download documents. Creating, submitting or deleting permits needs a licensee administrator.</Banner></div>}
      {org?.status === "SUSPENDED" && <div className="alert-stack"><Banner tone="danger" icon="ban"><strong>Licence suspended.</strong> Existing permits cannot be used and new permits cannot be submitted while the licence is suspended.</Banner></div>}
      {importerLicences.length === 0 && (
        <div className="alert-stack"><Banner tone="warn" icon="info" actions={<a href="/app/licensing" className="btn btn-outline btn-sm">Go to licensing</a>}><strong>No importer licence on file.</strong> Import permits need an active MIR (vehicles) or PIP (parts) licence. You can prepare a draft permit now, but it cannot be submitted until the licence is approved.</Banner></div>
      )}
      {error && <ErrorBanner error={error} onRetry={() => refetch()} />}

      <div className="stats-grid mb-3">
        <div className="stat-card"><div className="stat-top"><span className="stat-label">Open permits</span><span className="stat-icon"><Icon name="ship" /></span></div><div className="stat-value">{openCount}</div><div className="stat-hint">Draft, in review or approved</div></div>
        <div className="stat-card tone-gold"><div className="stat-top"><span className="stat-label">Approved permits</span><span className="stat-icon"><Icon name="checkCircle" /></span></div><div className="stat-value">{permits.filter((p) => p.status === "APPROVED").length}</div><div className="stat-hint">Valid authorisations</div></div>
        <div className="stat-card tone-teal"><div className="stat-top"><span className="stat-label">Shipments tracked</span><span className="stat-icon"><Icon name="truck" /></span></div><div className="stat-value">{shipments.length}</div><div className="stat-hint">{shipments.filter((s) => s.customsStatus === "RELEASED").length} released by customs</div></div>
        <div className="stat-card tone-violet"><div className="stat-top"><span className="stat-label">Vehicles received</span><span className="stat-icon"><Icon name="car" /></span></div><div className="stat-value">{permits.reduce((s, p) => s + (p.vehiclesReceived || 0), 0)}</div><div className="stat-hint">Across all import permits</div></div>
      </div>

      <Tabs active={tab} onChange={setTab} tabs={[{ value: "permits", label: "Permits", count: permits.length }, { value: "shipments", label: "Shipments", count: shipments.length }]} />

      {loading && !data ? <Loading /> : tab === "permits" ? (
        permits.length === 0 ? <Card><EmptyState icon="ship" title="No import permits yet" text="Create a permit to import vehicles or parts. You need an importer licence (MIR or PIP) to submit it." action={isLicenseeAdmin && <Button variant="primary" icon="plus" onClick={() => setWizard({ key: Date.now(), editing: null })}>New permit</Button>} /></Card> : (
          <Card flush>
            <DataTable
              rows={permits}
              onRowClick={(p) => setDetailId(p.id)}
              columns={[
                { key: "referenceNo", label: "Permit", render: (p) => <><div className="cell-main mono">{p.permitNo || p.referenceNo}</div><div className="cell-sub">{p.permitType === "VEHICLE_IMPORT" ? "Vehicles" : "Parts"} · {p.quantity} unit(s) · {p.supplierName}</div></> },
                { key: "goods", label: "Goods", render: (p) => <>{p.permitType === "VEHICLE_IMPORT" ? [p.make, p.model, p.variant].filter(Boolean).join(" ") : (p.goodsDescription || "Automotive parts")}<div className="cell-sub">HS {p.hsCode || "—"} · {p.originCountry || "—"} → {p.portOfEntry || "—"}</div></> },
                { key: "cifValue", label: "CIF value", align: "right", render: (p) => <>{p.currency} {Number(p.cifValue || 0).toLocaleString("en-IN")}<div className="cell-sub">{p.feeVerified ? "Fee verified" : "Fee pending"}</div></> },
                { key: "shipment", label: "Shipment", render: (p) => p.shipment ? <StatusBadge value={p.shipment.customsStatus} /> : <span className="muted">—</span> },
                { key: "status", label: "Permit status", render: (p) => <StatusBadge value={p.status} /> },
                { key: "action", label: "", align: "right", render: () => <span className="btn-link">Open <Icon name="arrowRight" /></span> },
              ]}
            />
          </Card>
        )
      ) : (
        shipments.length === 0 ? <Card><EmptyState icon="truck" title="No shipments yet" text="A shipment is created automatically when a permit is approved." /></Card> : (
          <Card flush>
            <DataTable
              rows={shipments}
              columns={[
                { key: "shipmentNo", label: "Shipment", render: (s) => <><div className="cell-main mono">{s.shipmentNo}</div><div className="cell-sub">Permit {s.permitNo || s.permitReference}</div></> },
                { key: "declarationNo", label: "Declaration / BL", render: (s) => <>{s.declarationNo || <span className="muted">Not lodged</span>}<div className="cell-sub">{s.blAwbNo || "—"} · {s.vesselFlight || "—"}</div></> },
                { key: "arrivalDate", label: "Arrival", render: (s) => <>{fmtDate(s.arrivalDate)}<div className="cell-sub">{s.port || "—"}</div></> },
                { key: "customsStatus", label: "Customs status", render: (s) => <StatusBadge value={s.customsStatus} /> },
                { key: "assessedValue", label: "Assessed value", align: "right", render: (s) => s.assessedValue ? fmtMoney(s.assessedValue) : "—" },
                { key: "dutyAmount", label: "Duty", align: "right", render: (s) => s.dutyAmount !== null && s.dutyAmount !== undefined ? fmtMoney(s.dutyAmount) : "—" },
                { key: "clearanceDate", label: "Released", render: (s) => s.clearanceDate ? fmtDate(s.clearanceDate) : "—" },
              ]}
            />
          </Card>
        )
      )}

      {wizard && <PermitWizard key={wizard.key} editing={wizard.editing} licences={licences} org={org} onClose={() => setWizard(null)} onDone={(id) => { setWizard(null); refetch().then(() => { if (id) setDetailId(id); }); }} />}
      {detail && (
        <PermitDetail
          key={`${detail.id}-${detail.updatedAt || ""}-${detail.status}-${detail.shipment?.customsStatus || ""}-${detail.feeVerified}`}
          permit={detail}
          org={org}
          onClose={() => { setDetailId(null); refetch(); }}
          onChanged={() => refetch()}
          onEdit={(p) => { setDetailId(null); setWizard({ key: Date.now(), editing: p }); }}
        />
      )}
    </>
  );
}
