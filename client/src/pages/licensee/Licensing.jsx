import { useState } from "react";
import { useQuery, useMutation, gql } from "@apollo/client";
import { useAuth } from "../../context/AuthContext";
import {
  Badge, Banner, Button, Card, CheckRow, ConfirmModal, DataTable, DetailList, EmptyState, ErrorBanner, Input,
  Loading, Modal, PageHeader, Select, StatusBadge, Tabs, Textarea, useToast,
} from "../../components/ui";
import { Icon } from "../../components/Icons";
import DocumentPanel from "../../components/DocumentPanel";
import { fmtDate, fmtDateTime, fmtMoney, titleCase } from "../../lib/format";

const DATA = gql`
  query LicensingData {
    myApplications { id referenceNo status applicationType licenseTypeName licenseTypeCode parentLicenseNo submittedAt createdAt decidedAt decisionReason reviewNotes }
    myLicenses { id licenseNo status licenseTypeName licenseTypeCode appliesTo issuedAt expiresAt daysToExpiry conditions statusReason }
    licenseTypes { id code name appliesTo description validityMonths baseFee requiresInspection requiredDocuments isActive }
    feeSchedule { id code name appliesTo amount }
  }
`;

const APP_DETAIL = gql`
  query AppDetail($id: ID!) {
    application(id: $id) {
      id referenceNo status applicationType licenseTypeName licenseTypeCode appliesTo parentLicenseId parentLicenseNo
      submittedAt createdAt decidedAt decisionReason reviewNotes payload
      payment { id referenceNo payableType amount status receiptNo transactionRef method notes createdAt }
      inspections { id inspectionNo inspectionType scheduledDate conductedDate status outcome findings correctiveActionDue }
    }
  }
`;

const SAVE_APP = gql`
  mutation SaveApplication($input: ApplicationInput!) {
    saveApplication(input: $input) { id referenceNo status }
  }
`;
const SUBMIT_APP = gql`mutation SubmitApplication($id: ID!) { submitApplication(id: $id) { id status submittedAt } }`;
const WITHDRAW_APP = gql`mutation WithdrawApplication($id: ID!) { withdrawApplication(id: $id) { id status } }`;
const PAY_FEE = gql`mutation PayFee($paymentId: ID!) { payFee(paymentId: $paymentId) { id status receiptNo amount } }`;

const EMPTY_PAYLOAD = {
  business_scope: "",
  directors: [{ name: "", designation: "Director", share_percent: 100, citizenship: "" }],
  premises: { name: "", address: "", city: "", province: "", area_sqm: "", ownership: "RENTED" },
  bank_guarantee: { amount: "", bank: "", reference: "" },
  technical_staff: { count: "", lead_name: "", qualification: "" },
  documents_declared: [],
  declaration: false,
  organization_updates: {},
};

function normalizePayload(p, org) {
  const src = p && typeof p === "object" ? p : {};
  return {
    ...EMPTY_PAYLOAD,
    ...src,
    directors: src.directors?.length ? src.directors : EMPTY_PAYLOAD.directors,
    premises: { ...EMPTY_PAYLOAD.premises, ...(src.premises || {}) },
    bank_guarantee: { ...EMPTY_PAYLOAD.bank_guarantee, ...(src.bank_guarantee || {}) },
    technical_staff: { ...EMPTY_PAYLOAD.technical_staff, ...(src.technical_staff || {}) },
    documents_declared: Array.isArray(src.documents_declared) ? src.documents_declared : [],
    organization_updates: { ...(src.organization_updates || {}) },
    declaration: Boolean(src.declaration),
    _org: org,
  };
}

/* ------------------------------------------------------------------ */
/* Application wizard                                                  */
/* ------------------------------------------------------------------ */
function ApplicationWizard({ types, licences, editing, preset, org, onClose, onDone }) {
  const toast = useToast();
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [form, setForm] = useState(() => {
    const base = normalizePayload(editing?.payload, org);
    return {
      licenseTypeCode: editing?.licenseTypeCode || preset?.licenseTypeCode || "",
      applicationType: editing?.applicationType || preset?.applicationType || "NEW",
      parentLicenseId: editing?.parentLicenseId ? String(editing.parentLicenseId) : preset?.parentLicenseId ? String(preset.parentLicenseId) : "",
      ...base,
    };
  });
  const [saveApp] = useMutation(SAVE_APP);
  const [submitApp] = useMutation(SUBMIT_APP);
  const isEditing = Boolean(editing);
  const resubmission = editing?.status === "INFO_REQUESTED";
  const type = types.find((t) => t.code === form.licenseTypeCode);
  const requiredDocs = Array.isArray(type?.requiredDocuments) ? type.requiredDocuments : [];
  const matchingParents = licences.filter((l) => l.licenseTypeCode === form.licenseTypeCode && l.status !== "REVOKED");
  const isAmend = form.applicationType === "AMENDMENT";

  const set = (k, v) => { setForm((f) => ({ ...f, [k]: v })); setError(""); };
  const setPrem = (k, v) => { setForm((f) => ({ ...f, premises: { ...f.premises, [k]: v } })); setError(""); };
  const setDir = (i, k, v) => setForm((f) => ({ ...f, directors: f.directors.map((d, idx) => (idx === i ? { ...d, [k]: v } : d)) }));
  const addDir = () => setForm((f) => ({ ...f, directors: [...f.directors, { name: "", designation: "Director", share_percent: 0, citizenship: "" }] }));
  const removeDir = (i) => setForm((f) => ({ ...f, directors: f.directors.filter((_, idx) => idx !== i) }));
  const toggleDoc = (doc) => setForm((f) => ({ ...f, documents_declared: f.documents_declared.includes(doc) ? f.documents_declared.filter((x) => x !== doc) : [...f.documents_declared, doc] }));
  const setOrgUpd = (k, v) => setForm((f) => ({ ...f, organization_updates: { ...f.organization_updates, [k]: v } }));
  const setBank = (k, v) => setForm((f) => ({ ...f, bank_guarantee: { ...f.bank_guarantee, [k]: v } }));
  const setStaff = (k, v) => setForm((f) => ({ ...f, technical_staff: { ...f.technical_staff, [k]: v } }));

  const validateStep = (s) => {
    if (s === 0) {
      if (!form.licenseTypeCode) return "Select a licence type.";
      if (form.applicationType !== "NEW" && !form.parentLicenseId) return "Select the licence this application relates to.";
      if (form.applicationType !== "NEW" && !matchingParents.length) return "You have no matching licence for this application type. Use a new application.";
    }
    if (s === 1) {
      if (!form.directors.some((d) => String(d.name || "").trim())) return resubmission ? "" : "Add at least one director or proprietor with a name.";
      if (!resubmission) {
        if (!String(form.premises.address || "").trim()) return "Enter the proposed premises address.";
        if (!String(form.premises.city || "").trim()) return "Enter the premises city.";
      }
    }
    if (s === 2) {
      if (!resubmission) {
        if (form.documents_declared.length < 3) return "Confirm at least three document types you have prepared.";
        if (!form.declaration) return "Tick the declaration to confirm the information is true.";
      }
    }
    return "";
  };

  const next = () => { const msg = validateStep(step); if (msg) { setError(msg); return; } setStep((s) => Math.min(2, s + 1)); };
  const back = () => { setError(""); setStep((s) => Math.max(0, s - 1)); };

  const buildPayload = () => ({
    business_scope: form.business_scope.trim(),
    directors: form.directors.filter((d) => String(d.name || "").trim()).map((d) => ({
      name: String(d.name).trim(), designation: String(d.designation || "Director").trim(),
      share_percent: Number(d.share_percent) || 0, citizenship: String(d.citizenship || "").trim(),
    })),
    premises: {
      name: String(form.premises.name || "").trim(), address: String(form.premises.address || "").trim(),
      city: String(form.premises.city || "").trim(), province: String(form.premises.province || "").trim(),
      area_sqm: form.premises.area_sqm === "" ? null : Number(form.premises.area_sqm),
      ownership: String(form.premises.ownership || "RENTED"),
    },
    bank_guarantee: {
      amount: form.bank_guarantee.amount === "" ? null : Number(form.bank_guarantee.amount),
      bank: String(form.bank_guarantee.bank || "").trim(), reference: String(form.bank_guarantee.reference || "").trim(),
    },
    technical_staff: {
      count: form.technical_staff.count === "" ? null : Number(form.technical_staff.count),
      lead_name: String(form.technical_staff.lead_name || "").trim(), qualification: String(form.technical_staff.qualification || "").trim(),
    },
    documents_declared: form.documents_declared,
    declaration: Boolean(form.declaration),
    ...(isAmend ? { organization_updates: form.organization_updates } : {}),
  });

  const save = async (alsoSubmit) => {
    setError("");
    for (let s = 0; s <= 2; s += 1) { const msg = validateStep(s); if (msg) { setStep(s); setError(msg); return; } }
    setBusy(alsoSubmit ? "submit" : "save");
    try {
      const input = {
        id: editing?.id || undefined,
        licenseTypeCode: form.licenseTypeCode,
        applicationType: form.applicationType,
        parentLicenseId: form.applicationType === "NEW" ? null : form.parentLicenseId,
        payload: buildPayload(),
      };
      const saved = await saveApp({ variables: { input } });
      const app = saved.data?.saveApplication;
      if (alsoSubmit) {
        await submitApp({ variables: { id: app.id } });
        toast.success(resubmission ? "Application resubmitted for review." : "Application submitted. Pay the fee invoice in Finance to start the review.");
      } else {
        toast.success("Draft saved.");
      }
      onDone();
    } catch (err) {
      setError((err.message || "Could not save the application.").replace(/^GraphQL error:\s*/i, ""));
    } finally { setBusy(""); }
  };

  return (
    <Modal
      open
      onClose={busy ? undefined : onClose}
      size="lg"
      title={isEditing ? `Edit ${editing.referenceNo}` : "New licence application"}
      subtitle={resubmission ? "The reviewer requested more information. Update the details, then resubmit." : "Complete the three steps, save a draft at any time, then submit."}
      footer={
        <>
          <Button variant="outline" onClick={back} disabled={step === 0 || Boolean(busy)} icon="arrowLeft">Back</Button>
          {step < 2 ? (
            <Button variant="primary" onClick={next} iconRight="arrowRight" disabled={Boolean(busy)}>Continue</Button>
          ) : (
            <>
              <Button variant="outline" onClick={() => save(false)} loading={busy === "save"} disabled={Boolean(busy)} icon="save">Save draft</Button>
              <Button variant="primary" onClick={() => save(true)} loading={busy === "submit"} disabled={Boolean(busy)} icon="send">{resubmission ? "Resubmit application" : "Submit application"}</Button>
            </>
          )}
        </>
      }
    >
      <div className="step-track">
        {["Licence & basis", "Directors & premises", "Documents & declaration"].map((label, i) => (
          <div key={label} className={`step ${i < step ? "done" : i === step ? "current" : ""}`}>{label}</div>
        ))}
      </div>
      {step > 0 && <div className="inline-note mb-2">{type?.name} · {titleCase(form.applicationType)} {form.parentLicenseId && form.applicationType !== "NEW" ? `· ${licences.find((l) => String(l.id) === String(form.parentLicenseId))?.licenseNo || ""}` : ""}</div>}
      {error && <ErrorBanner error={error} />}

      {step === 0 && (
        <>
          {resubmission && editing?.reviewNotes && (
            <div className="inline-note warn mb-3"><strong>Reviewer note:</strong> {editing.reviewNotes}</div>
          )}
          <Select label="Licence type" required value={form.licenseTypeCode} onChange={(e) => { set("licenseTypeCode", e.target.value); set("parentLicenseId", ""); }} disabled={isEditing} options={types.filter((t) => t.isActive !== false).map((t) => ({ value: t.code, label: `${t.name} (${t.code})` }))} placeholder="Select a licence type" />
          {type && (
            <div className="inline-note mb-3">
              <strong>{type.name}</strong> — applies to {titleCase(type.appliesTo)}. Validity {type.validityMonths} months. Base fee {fmtMoney(type.baseFee)}. {type.requiresInspection ? "A passed premises inspection is required before approval." : "No premises inspection is required."} {type.description}
            </div>
          )}
          <Select label="Application type" required value={form.applicationType} onChange={(e) => { set("applicationType", e.target.value); set("parentLicenseId", ""); }} disabled={isEditing} options={[
            { value: "NEW", label: "New licence" },
            { value: "RENEWAL", label: "Renewal of an existing licence" },
            { value: "AMENDMENT", label: "Amendment (contact, premises or scope change)" },
          ]} />
          {form.applicationType !== "NEW" && (
            <Select label={form.applicationType === "RENEWAL" ? "Licence to renew" : "Licence to amend"} required value={form.parentLicenseId} onChange={(e) => set("parentLicenseId", e.target.value)} placeholder={matchingParents.length ? "Select the licence" : "No matching licence found"} options={matchingParents.map((l) => ({ value: String(l.id), label: `${l.licenseNo} · ${titleCase(l.status)} · expires ${fmtDate(l.expiresAt)}` }))} disabled={isEditing} hint="Only a licence of the same type can be renewed or amended. A revoked licence cannot be renewed." />
          )}
          {form.applicationType === "RENEWAL" && (
            <div className="inline-note mb-2">Renewal fee is {type ? fmtMoney(Math.round(Number(type.baseFee) * 0.8)) : "80% of the base fee"} (20% concession). Submit at least 30 days before expiry.</div>
          )}
          <Textarea label="Business scope" value={form.business_scope} onChange={(e) => set("business_scope", e.target.value)} placeholder="Describe the vehicles or parts you will deal in, brands, and whether you operate a showroom, yard or workshop." rows={3} maxLength={1000} hint="Used by the reviewer to assess your application and set licence conditions." />
          {isAmend && (
            <div className="form-section">
              <div className="form-section-title">Requested organisation changes</div>
              <p className="field-hint mb-2">Leave a field blank if it does not change. Current contact details: {org?.tradeName || org?.legalName} · {org?.email} · {org?.phone || "no phone"} · {org?.city || "—"}.</p>
              <div className="field-row">
                <Input label="Trading name" value={form.organization_updates.trade_name || ""} onChange={(e) => setOrgUpd("trade_name", e.target.value)} placeholder={org?.tradeName || ""} />
                <Input label="Email" value={form.organization_updates.email || ""} onChange={(e) => setOrgUpd("email", e.target.value)} placeholder={org?.email || ""} />
              </div>
              <div className="field-row">
                <Input label="Phone" value={form.organization_updates.phone || ""} onChange={(e) => setOrgUpd("phone", e.target.value)} placeholder={org?.phone || ""} />
                <Input label="City" value={form.organization_updates.city || ""} onChange={(e) => setOrgUpd("city", e.target.value)} placeholder={org?.city || ""} />
              </div>
              <Input label="Address" value={form.organization_updates.address || ""} onChange={(e) => setOrgUpd("address", e.target.value)} placeholder={org?.address || ""} />
            </div>
          )}
        </>
      )}

      {step === 1 && (
        <>
          <div className="form-section-title">Directors / proprietors</div>
          {form.directors.map((d, i) => (
            <div key={i} style={{ border: "1px solid var(--line)", borderRadius: 12, padding: "12px 12px 2px", marginBottom: 10, background: "var(--surface-2)" }}>
              <div className="row-between" style={{ marginBottom: 6 }}>
                <span className="field-label">Director {i + 1}</span>
                {form.directors.length > 1 && <button className="btn-link" onClick={() => removeDir(i)} type="button"><Icon name="trash" /> Remove</button>}
              </div>
              <div className="field-row-3">
                <Input label="Full name" value={d.name} onChange={(e) => setDir(i, "name", e.target.value)} placeholder="e.g. Ram Bahadur Shrestha" required={i === 0} />
                <Input label="Designation" value={d.designation} onChange={(e) => setDir(i, "designation", e.target.value)} placeholder="Director / Proprietor" />
                <Input label="Share %" type="number" min="0" max="100" value={d.share_percent} onChange={(e) => setDir(i, "share_percent", e.target.value)} />
              </div>
              <Input label="Citizenship / passport number" value={d.citizenship} onChange={(e) => setDir(i, "citizenship", e.target.value)} placeholder="Optional in demo" />
            </div>
          ))}
          <Button variant="outline" size="sm" icon="plus" onClick={addDir}>Add another director</Button>

          <div className="form-section mt-3">
            <div className="form-section-title">Proposed premises</div>
            <div className="field-row">
              <Input label="Premises name" value={form.premises.name} onChange={(e) => setPrem("name", e.target.value)} placeholder="e.g. Main showroom, Pulchowk" />
              <Select label="Ownership" value={form.premises.ownership} onChange={(e) => setPrem("ownership", e.target.value)} options={[{ value: "OWNED", label: "Owned" }, { value: "RENTED", label: "Rented" }, { value: "LEASED", label: "Leased" }]} />
            </div>
            <Input label="Address" value={form.premises.address} onChange={(e) => setPrem("address", e.target.value)} placeholder="Street, ward, municipality" />
            <div className="field-row-3">
              <Input label="City" value={form.premises.city} onChange={(e) => setPrem("city", e.target.value)} placeholder="e.g. Lalitpur" />
              <Input label="Province" value={form.premises.province} onChange={(e) => setPrem("province", e.target.value)} placeholder="e.g. Bagmati" />
              <Input label="Area (sq m)" type="number" min="0" value={form.premises.area_sqm} onChange={(e) => setPrem("area_sqm", e.target.value)} placeholder="e.g. 350" />
            </div>
          </div>

          <div className="form-section">
            <div className="form-section-title">Bank guarantee & technical staff</div>
            <div className="field-row-3">
              <Input label="Guarantee amount (NPR)" type="number" min="0" value={form.bank_guarantee.amount} onChange={(e) => setBank("amount", e.target.value)} placeholder="e.g. 1000000" />
              <Input label="Bank" value={form.bank_guarantee.bank} onChange={(e) => setBank("bank", e.target.value)} placeholder="Bank name" />
              <Input label="Guarantee reference" value={form.bank_guarantee.reference} onChange={(e) => setBank("reference", e.target.value)} placeholder="BG number" />
            </div>
            <div className="field-row-3">
              <Input label="Technical staff count" type="number" min="0" value={form.technical_staff.count} onChange={(e) => setStaff("count", e.target.value)} placeholder="e.g. 3" />
              <Input label="Lead technician" value={form.technical_staff.lead_name} onChange={(e) => setStaff("lead_name", e.target.value)} placeholder="Name" />
              <Input label="Qualification" value={form.technical_staff.qualification} onChange={(e) => setStaff("qualification", e.target.value)} placeholder="e.g. Diploma in automobile engineering" />
            </div>
          </div>
        </>
      )}

      {step === 2 && (
        <>
          {resubmission ? (
            <div className="inline-note success mb-3">You are resubmitting after an information request. The server will send the updated file back to the reviewer. Any outstanding fee must already be paid.</div>
          ) : (
            <>
              <div className="section-label"><Icon name="fileText" size={13} /> Documents you have prepared ({form.documents_declared.length}/{requiredDocs.length})</div>
              <p className="field-hint mb-2">Tick each document you have ready. You must attach the actual files to this application after saving it, using the Documents section of the application. At least three document types are required to submit.</p>
              <div className="grid grid-2" style={{ gap: 6, marginBottom: 14 }}>
                {requiredDocs.map((doc) => (
                  <label key={doc} className="check-row" style={{ padding: "6px 10px", border: "1px solid var(--line)", borderRadius: 9, background: form.documents_declared.includes(doc) ? "var(--forest-50)" : "var(--surface-2)" }}>
                    <input type="checkbox" checked={form.documents_declared.includes(doc)} onChange={() => toggleDoc(doc)} />
                    <span>{doc}</span>
                  </label>
                ))}
                {requiredDocs.length === 0 && <p className="muted small">Select a licence type to see its required documents.</p>}
              </div>
              <CheckRow label="Declaration" checked={form.declaration} onChange={(e) => set("declaration", e.target.checked)} hint="I declare that the information and documents in this application are true and complete. I understand that a false statement may lead to refusal, suspension or revocation of the licence." />
            </>
          )}
          <div className="inline-note mt-2">
            <strong>Fee on submission.</strong> When you submit, the system generates an invoice for the application fee. Reviewers cannot approve the application until Finance verifies the fee payment. {type?.requiresInspection ? "A premises inspection is also required for this licence type." : ""}
          </div>
        </>
      )}
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Application detail                                                  */
/* ------------------------------------------------------------------ */
function ApplicationDetail({ appId, onClose, onEdit, onChanged }) {
  const toast = useToast();
  const { data, loading, error, refetch } = useQuery(APP_DETAIL, { variables: { id: appId }, fetchPolicy: "network-only", errorPolicy: "all" });
  const [payFee, { loading: paying }] = useMutation(PAY_FEE);
  const [submitApp, { loading: submitting }] = useMutation(SUBMIT_APP);
  const [withdrawApp, { loading: withdrawing }] = useMutation(WITHDRAW_APP);
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const a = data?.application;

  const after = async () => { await refetch(); onChanged && onChanged(); };
  const act = async (fn, label) => {
    try { await fn(); toast.success(label); await after(); } catch (err) { toast.error((err.message || "Action failed.").replace(/^GraphQL error:\s*/i, "")); }
  };
  const pay = async () => {
    if (!a?.payment) return;
    if (!window.confirm(`Pay ${fmtMoney(a.payment.amount)} for ${a.payment.referenceNo} through the demonstration payment gateway?`)) return;
    act(() => payFee({ variables: { paymentId: a.payment.id } }), "Payment confirmed. Receipt issued.");
  };

  const canEdit = a && ["DRAFT", "INFO_REQUESTED"].includes(a.status);
  const canSubmit = a && ["DRAFT", "INFO_REQUESTED"].includes(a.status);
  const canWithdraw = a && ["DRAFT", "SUBMITTED", "INFO_REQUESTED"].includes(a.status);
  const payload = a?.payload || {};

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={a ? `${a.referenceNo}` : "Application"}
      subtitle={a ? `${a.licenseTypeName} · ${titleCase(a.applicationType)} application${a.parentLicenseNo ? ` · parent ${a.parentLicenseNo}` : ""}` : undefined}
      footer={
        a && (
          <>
            {canWithdraw && <Button variant="danger-soft" onClick={() => setConfirmWithdraw(true)} disabled={Boolean(paying || submitting || withdrawing)}>Withdraw</Button>}
            <span className="grow" />
            {a.payment?.status === "PENDING" && <Button variant="accent" icon="creditCard" loading={paying} onClick={pay}>Pay demo · {fmtMoney(a.payment.amount)}</Button>}
            {canEdit && <Button variant="outline" icon="edit" onClick={() => onEdit(a)}>Edit {a.status === "INFO_REQUESTED" ? "& resubmit" : "draft"}</Button>}
            {canSubmit && a.status === "DRAFT" && <Button variant="primary" icon="send" loading={submitting} onClick={() => act(() => submitApp({ variables: { id: a.id } }), "Application submitted.")}>Submit application</Button>}
            <Button variant="ghost" onClick={onClose}>Close</Button>
          </>
        )
      }
    >
      {loading && !a ? <Loading label="Loading application…" /> : error && !a ? <ErrorBanner error={error} onRetry={() => refetch()} /> : a && (
        <>
          <div className="row-between mb-3">
            <div className="row"><StatusBadge value={a.status} /> <span className="small muted">Created {fmtDate(a.createdAt)}{a.submittedAt ? ` · submitted ${fmtDateTime(a.submittedAt)}` : ""}</span></div>
            <div className="row">
              <Badge tone={a.feeVerified ? "green" : "amber"}>Fee {a.feeVerified ? "verified" : "not verified"}</Badge>
            </div>
          </div>

          {a.status === "INFO_REQUESTED" && (
            <div className="banner banner-warn mb-3"><Icon name="alertTriangle" /><div><strong>Action requested by the reviewer.</strong><div className="pre-line mt-1">{a.reviewNotes}</div></div></div>
          )}
          {a.status === "REJECTED" && (
            <div className="banner banner-danger mb-3"><Icon name="alertCircle" /><div><strong>Application rejected.</strong> {a.decisionReason}</div></div>
          )}
          {a.status === "APPROVED" && (
            <div className="banner banner-success mb-3"><Icon name="checkCircle" /><div><strong>Application approved.</strong> {a.decisionReason}</div></div>
          )}

          <div className="section-label">Application details</div>
          <DetailList cols={3} items={[
            { label: "Reference", value: <span className="mono">{a.referenceNo}</span> },
            { label: "Licence type", value: `${a.licenseTypeName} (${a.licenseTypeCode})` },
            { label: "Application type", value: titleCase(a.applicationType) },
            { label: "Parent licence", value: a.parentLicenseNo || "—" },
            { label: "Submitted", value: a.submittedAt ? fmtDateTime(a.submittedAt) : "Not submitted" },
            { label: "Decided", value: a.decidedAt ? fmtDateTime(a.decidedAt) : "Pending" },
            { label: "Decision reason", value: a.decisionReason || "—" },
            { label: "Reviewer notes", value: a.reviewNotes || "—" },
            { label: "Business scope", value: payload.business_scope || "—" },
          ]} />

          <div className="section-label">Payment</div>
          {a.payment ? (
            <div className={`inline-note ${a.payment.status === "VERIFIED" ? "success" : a.payment.status === "PENDING" ? "warn" : "danger"}`}>
              <div className="row-between">
                <div>
                  <strong>{a.payment.referenceNo}</strong> · {titleCase(a.payment.payableType)} · <strong>{fmtMoney(a.payment.amount)}</strong>
                  <div className="small muted mt-1">
                    {a.payment.status === "VERIFIED" ? `Receipt ${a.payment.receiptNo || "—"} · ref ${a.payment.transactionRef || "—"} · paid ${fmtDate(a.payment.createdAt)}` : a.payment.status === "PENDING" ? "Awaiting payment. Use the demonstration gateway to pay instantly, or pay by bank transfer in a live deployment." : (a.payment.notes || "Payment not completed.")}
                  </div>
                </div>
                <StatusBadge value={a.payment.status} />
              </div>
            </div>
          ) : <p className="small muted">An invoice is generated when the application is submitted.</p>}

          <div className="section-label">Directors, premises & documents declared</div>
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
            </div>
          </div>
          {(payload.documents_declared || []).length > 0 && (
            <div className="row mt-2">
              {payload.documents_declared.map((d) => <span className="chip" key={d}><Icon name="check" size={12} /> {d}</span>)}
            </div>
          )}

          <div className="section-label">Inspections</div>
          {(a.inspections || []).length === 0 ? <p className="small muted">No inspection linked to this application yet.</p> : (
            <div className="stack-sm">
              {a.inspections.map((i) => (
                <div className="doc-row" key={i.id}>
                  <span className="doc-icon"><Icon name="clipboard" /></span>
                  <div className="doc-meta"><div className="doc-name">{i.inspectionNo} · {titleCase(i.inspectionType)} inspection</div><div className="doc-sub">Scheduled {fmtDate(i.scheduledDate)}{i.conductedDate ? ` · conducted ${fmtDate(i.conductedDate)}` : ""}{i.findings ? ` · ${i.findings}` : ""}</div></div>
                  <StatusBadge value={i.outcome !== "PENDING" ? i.outcome : i.status} />
                </div>
              ))}
            </div>
          )}

          <div className="mt-3">
            <DocumentPanel entityType="APPLICATION" entityId={a.id} title="Supporting documents" />
          </div>

          <ConfirmModal
            open={confirmWithdraw}
            onClose={() => setConfirmWithdraw(false)}
            onConfirm={async () => { setConfirmWithdraw(false); await act(() => withdrawApp({ variables: { id: a.id } }), "Application withdrawn."); }}
            title="Withdraw this application?"
            message="Withdrawal closes the application. Any pending fee invoice for it is cancelled. You can start a new application later."
            confirmLabel="Withdraw application"
            variant="danger"
            loading={withdrawing}
          />
        </>
      )}
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */
export default function Licensing() {
  const { user, org, isLicenseeAdmin } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState("licences");
  const [wizard, setWizard] = useState(null);
  const [detailId, setDetailId] = useState(null);
  const { data, loading, error, refetch } = useQuery(DATA, { fetchPolicy: "cache-and-network", errorPolicy: "all" });

  const licences = data?.myLicenses || [];
  const apps = data?.myApplications || [];
  const types = data?.licenseTypes || [];
  const fees = data?.feeSchedule || [];

  return (
    <>
      <PageHeader
        eyebrow="Licensing"
        title="Licences & applications"
        subtitle="Apply for a licence, renew or amend an existing one, pay fees and respond to information requests."
        actions={isLicenseeAdmin && <Button variant="primary" icon="plus" onClick={() => setWizard({ key: Date.now(), preset: null })}>New application</Button>}
      />
      {!isLicenseeAdmin && <div className="alert-stack"><Banner tone="info"><strong>Read-only access.</strong> Staff accounts can view licences and applications. Only a licensee administrator can create, edit, submit or pay for applications.</Banner></div>}
      {org?.status === "SUSPENDED" && <div className="alert-stack"><Banner tone="danger" icon="ban"><strong>Licence suspended.</strong> You may still view records and file an appeal in Compliance, but you cannot trade or obtain new import permits.</Banner></div>}
      {error && <ErrorBanner error={error} onRetry={() => refetch()} />}

      <div className="grid grid-1-2 mb-3" style={{ alignItems: "start" }}>
        <div className="inline-note">
          <strong>Licence fees in this build</strong>
          <div className="mt-2 stack-sm">
            {fees.filter((f) => ["APPLICATION", "RENEWAL"].includes(f.appliesTo)).map((f) => (
              <div className="row-between small" key={f.id}><span>{f.name}</span><strong>{fmtMoney(f.amount)}</strong></div>
            ))}
          </div>
        </div>
        <div className="inline-note">
          <strong>How a licence application is decided</strong>
          <div className="small muted mt-1">1. You submit the application and pay the invoice. 2. TTRA licensing officer reviews the file and may request more information. 3. Where the licence type requires it, an inspector schedules and completes a premises inspection. 4. The officer approves or rejects with reasons. 5. On approval the licence number and expiry date are issued, and the organisation becomes Active in the public register.</div>
        </div>
      </div>

      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { value: "licences", label: "My licences", count: licences.length },
          { value: "applications", label: "Applications", count: apps.length },
        ]}
      />

      {loading && !data ? <Loading /> : tab === "licences" ? (
        licences.length === 0 ? (
          <Card><EmptyState icon="badge" title="No licence records yet" text={isLicenseeAdmin ? "Start a new application. Your licence appears here once the Authority approves it." : "This organisation has not applied for a licence yet."} action={isLicenseeAdmin && <Button variant="primary" icon="plus" onClick={() => setWizard({ key: Date.now(), preset: null })}>New application</Button>} /></Card>
        ) : (
          <div className="licence-card-grid">
            {licences.map((l) => (
              <article className={`licence-card ${l.status === "SUSPENDED" ? "suspended" : ""}`} key={l.id}>
                <div className="lic-top">
                  <div>
                    <h3>{l.licenseTypeName}</h3>
                    <span className="lic-no">{l.licenseNo}</span>
                  </div>
                  <StatusBadge value={l.status} />
                </div>
                <p>{l.appliesTo ? `Authorised for ${titleCase(l.appliesTo).toLowerCase()} trade.` : ""} {l.conditions || "Standard conditions apply."}</p>
                {l.statusReason && <div className="inline-note danger">{l.statusReason}</div>}
                <div className="lic-expiry">
                  <span>Issued <strong>{fmtDate(l.issuedAt)}</strong></span>
                  <span>Expires <strong>{fmtDate(l.expiresAt)}</strong></span>
                </div>
                <div className="row-between">
                  <div className="row">
                    <span className="chip">{l.daysToExpiry === null ? "—" : l.daysToExpiry >= 0 ? `${l.daysToExpiry} days left` : `${Math.abs(l.daysToExpiry)} days overdue`}</span>
                    {l.daysToExpiry !== null && l.daysToExpiry >= 0 && l.daysToExpiry <= 45 && l.status === "ACTIVE" && <Badge tone="amber">Renew soon</Badge>}
                  </div>
                  {isLicenseeAdmin && l.status !== "REVOKED" && (
                    <div className="button-row">
                      <Button size="sm" variant="outline" icon="refresh" onClick={() => setWizard({ key: Date.now(), preset: { licenseTypeCode: l.licenseTypeCode, applicationType: "RENEWAL", parentLicenseId: l.id } })}>Renew</Button>
                      <Button size="sm" variant="ghost" icon="edit" onClick={() => setWizard({ key: Date.now(), preset: { licenseTypeCode: l.licenseTypeCode, applicationType: "AMENDMENT", parentLicenseId: l.id } })}>Amend</Button>
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        )
      ) : (
        <div className="stack-sm">
          {apps.length === 0 ? <Card><EmptyState icon="fileText" title="No applications yet" text="Applications you start appear here with their live status." /></Card> : (
            <Card flush>
              <DataTable
                rows={apps}
                onRowClick={(a) => setDetailId(a.id)}
                columns={[
                  { key: "referenceNo", label: "Reference", render: (a) => <><div className="cell-main mono">{a.referenceNo}</div><div className="cell-sub">{titleCase(a.applicationType)} application</div></> },
                  { key: "licenseTypeName", label: "Licence type", render: (a) => <>{a.licenseTypeName}<div className="cell-sub">{a.parentLicenseNo ? `Parent ${a.parentLicenseNo}` : "New licence"}</div></> },
                  { key: "status", label: "Status", render: (a) => <StatusBadge value={a.status} /> },
                  { key: "createdAt", label: "Created", render: (a) => fmtDate(a.createdAt) },
                  { key: "submittedAt", label: "Submitted", render: (a) => a.submittedAt ? fmtDate(a.submittedAt) : "—" },
                  { key: "action", label: "", align: "right", render: (a) => <span className="btn-link">Open <Icon name="arrowRight" /></span> },
                ]}
              />
            </Card>
          )}
        </div>
      )}

      {wizard && (
        <ApplicationWizard
          key={wizard.key}
          types={types}
          licences={licences}
          editing={wizard.editing || null}
          preset={wizard.preset}
          org={org}
          onClose={() => setWizard(null)}
          onDone={() => { setWizard(null); refetch(); }}
        />
      )}
      {detailId && (
        <ApplicationDetail
          appId={detailId}
          onClose={() => { setDetailId(null); refetch(); }}
          onChanged={() => refetch()}
          onEdit={(a) => { setDetailId(null); setWizard({ key: Date.now(), editing: a, preset: null }); }}
        />
      )}
    </>
  );
}
