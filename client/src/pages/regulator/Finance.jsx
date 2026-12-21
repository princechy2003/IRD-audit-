import { useState } from "react";
import { useQuery, useMutation, gql } from "@apollo/client";
import { useAuth } from "../../context/AuthContext";
import {
  Badge, Banner, Button, Card, CheckRow, DataTable, EmptyState, ErrorBanner, Input, Loading, Modal, PageHeader,
  SearchInput, Select, StatCard, StatusBadge, Tabs, Textarea, useToast,
} from "../../components/ui";
import { downloadCsv } from "../../lib/download";
import { fmtDate, fmtDateTime, fmtMoney, titleCase } from "../../lib/format";
import { can } from "../../lib/perms";

const DATA = gql`
  query RegulatorFinance($status: String, $search: String) {
    payments(status: $status, search: $search) {
      id referenceNo orgName payableType applicationId permitId caseId relatedReference amount method status transactionRef paidAt verifiedAt receiptNo notes verifierName createdAt
    }
    feeSchedule { id code name appliesTo amount description isActive }
  }
`;
const VERIFY = gql`mutation VerifyPayment($id: ID!, $status: String!, $transactionRef: String, $note: String) { verifyPayment(id: $id, status: $status, transactionRef: $transactionRef, note: $note) { id referenceNo status receiptNo transactionRef } }`;
const SAVE_FEE = gql`mutation SaveFee($input: FeeInput!) { saveFee(input: $input) { id code name amount } }`;

const STATUSES = ["", "PENDING", "VERIFIED", "REJECTED", "REFUNDED"];

function VerifyModal({ payment, mode, onClose, onDone }) {
  const toast = useToast();
  const verify = mode === "VERIFIED";
  const [txn, setTxn] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [submit, { loading }] = useMutation(VERIFY);
  const go = async () => {
    setError("");
    if (verify && txn.trim().length < 4) { setError("Enter the bank or gateway transaction reference (at least 4 characters)."); return; }
    if (!verify && note.trim().length < 5) { setError("Record the reason for rejecting the payment."); return; }
    try {
      await submit({ variables: { id: payment.id, status: mode, transactionRef: verify ? txn.trim() : null, note: note.trim() || null } });
      toast.success(verify ? `Payment ${payment.referenceNo} verified and receipt issued.` : `Payment ${payment.referenceNo} rejected.`);
      onDone();
    } catch (err) { setError((err.message || "Action failed.").replace(/^GraphQL error:\s*/i, "")); }
  };
  return (
    <Modal open onClose={loading ? undefined : onClose} title={`${verify ? "Verify" : "Reject"} payment ${payment.referenceNo}`} subtitle={`${payment.orgName} · ${titleCase(payment.payableType)} · ${payment.relatedReference || "—"} · ${fmtMoney(payment.amount)}`}
      footer={<><Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button><Button variant={verify ? "primary" : "danger"} icon={verify ? "checkCircle" : "x"} loading={loading} onClick={go}>{verify ? "Verify & issue receipt" : "Reject payment"}</Button></>}>
      {error && <ErrorBanner error={error} />}
      <div className={`inline-note mb-2 ${verify ? "" : "danger"}`}>
        {verify
          ? "Confirm that the funds for this invoice reached the Authority's account or the payment gateway. Verification issues a receipt number and unblocks any linked application or permit decision."
          : "Rejection notifies the organisation with your reason. The related application or permit stays blocked. The organisation can pay again only if a new invoice is raised; contact finance support if needed."}
      </div>
      {verify ? (
        <>
          <Input label="Bank / gateway transaction reference" required value={txn} onChange={(e) => { setTxn(e.target.value); setError(""); }} placeholder="e.g. NCHL-20261221-004512 or DEMO-AB12CD34" hint="The reference shown on the bank statement, deposit slip or gateway report." maxLength={120} />
          <Input label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Deposit slip verified against bank statement" maxLength={500} />
        </>
      ) : (
        <Textarea label="Reason for rejection" required rows={3} value={note} onChange={(e) => { setNote(e.target.value); setError(""); }} placeholder="e.g. No matching credit found in the Authority's account for the stated reference." maxLength={500} />
      )}
    </Modal>
  );
}

function FeeModal({ editing, onClose, onDone }) {
  const toast = useToast();
  const [form, setForm] = useState(editing ? { code: editing.code || "", name: editing.name || "", appliesTo: editing.appliesTo || "APPLICATION", amount: editing.amount ?? "", description: editing.description || "", isActive: Boolean(editing.isActive) } : { code: "", name: "", appliesTo: "APPLICATION", amount: "", description: "", isActive: true });
  const [error, setError] = useState("");
  const [save, { loading }] = useMutation(SAVE_FEE);
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setError(""); };
  const submit = async () => {
    setError("");
    if (!form.code.trim() || !form.name.trim()) { setError("Fee code and name are required."); return; }
    if (!(Number(form.amount) >= 0)) { setError("Amount must be zero or more."); return; }
    try {
      await save({ variables: { input: { id: editing?.id || undefined, code: form.code.trim().toUpperCase(), name: form.name.trim(), appliesTo: form.appliesTo, amount: Number(form.amount), description: form.description.trim() || null, isActive: Boolean(form.isActive) } } });
      toast.success(editing ? "Fee updated." : "Fee added.");
      onDone();
    } catch (err) { setError((err.message || "Could not save the fee.").replace(/^GraphQL error:\s*/i, "")); }
  };
  return (
    <Modal open onClose={loading ? undefined : onClose} title={editing ? `Edit fee ${editing.code}` : "Add fee"} subtitle="Fee changes apply to new invoices generated after saving. Existing invoices keep their amount."
      footer={<><Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button><Button variant="primary" icon="save" loading={loading} onClick={submit}>{editing ? "Save changes" : "Add fee"}</Button></>}>
      {error && <ErrorBanner error={error} />}
      <div className="field-row">
        <Input label="Fee code" required value={form.code} onChange={set("code")} placeholder="e.g. FEE-MDL" hint="3–40 uppercase letters, numbers or hyphens." maxLength={40} />
        <Select label="Applies to" value={form.appliesTo} onChange={set("appliesTo")} options={["APPLICATION", "PERMIT", "RENEWAL", "INSPECTION", "PENALTY", "OTHER"]} />
      </div>
      <Input label="Fee name" required value={form.name} onChange={set("name")} placeholder="e.g. Motor Vehicle Dealer Licence application fee" maxLength={180} />
      <Input label="Amount (NPR)" type="number" min="0" step="0.01" required value={form.amount} onChange={set("amount")} placeholder="0.00" />
      <Textarea label="Description" rows={2} value={form.description} onChange={set("description")} placeholder="What the fee covers, statutory basis and any conditions." maxLength={400} />
      <CheckRow label="Fee is active" checked={form.isActive} onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))} hint="Inactive fees are not used for new invoices but remain visible in the schedule." />
    </Modal>
  );
}

export default function RegulatorFinance() {
  const { user } = useAuth();
  const canFinance = can(user, "finance");
  const [tab, setTab] = useState("payments");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [verify, setVerify] = useState(null);
  const [feeModal, setFeeModal] = useState(null);
  const { data, loading, error, refetch } = useQuery(DATA, { variables: { status: status || null, search: term || null }, fetchPolicy: "cache-and-network", notifyOnNetworkStatusChange: true, errorPolicy: "all" });
  const payments = data?.payments || [];
  const fees = data?.feeSchedule || [];
  const apply = (e) => { e.preventDefault(); setTerm(search.trim()); };
  const pending = payments.filter((p) => p.status === "PENDING");
  const verified = payments.filter((p) => p.status === "VERIFIED");
  const pendingTotal = pending.reduce((s, p) => s + Number(p.amount || 0), 0);
  const verifiedTotal = verified.reduce((s, p) => s + Number(p.amount || 0), 0);

  return (
    <>
      <PageHeader eyebrow="Finance" title="Payments, verification & fee schedule" subtitle="Verify or reject fee payments against bank and gateway references, issue receipts and maintain the statutory fee schedule."
        actions={<Button variant="outline" icon="download" onClick={() => downloadCsv("payments")}>Export payments</Button>} />

      {!canFinance && <div className="alert-stack"><Banner tone="info" icon="lock"><strong>Read-only view for your role.</strong> Only finance officers and super administrators can verify payments or edit the fee schedule. Outstanding invoices are visible here for context when reviewing applications and permits.</Banner></div>}
      {error && <ErrorBanner error={error} onRetry={() => refetch()} />}

      <div className="stats-grid mb-3">
        <StatCard label="Pending verification" value={pending.length} hint={`${fmtMoney(pendingTotal)} awaiting funds`} icon="clock" tone={pending.length ? "red" : ""} />
        <StatCard label="Verified (filtered)" value={verified.length} hint={`${fmtMoney(verifiedTotal)} receipted`} icon="checkCircle" tone="teal" />
        <StatCard label="Total payments (filtered)" value={payments.length} hint="All payable types" icon="coins" tone="gold" />
        <StatCard label="Active fees" value={fees.filter((f) => f.isActive).length} hint={`${fees.length} fees in schedule`} icon="percent" tone="violet" />
      </div>

      <Tabs active={tab} onChange={setTab} tabs={[{ value: "payments", label: "Payments", count: payments.length }, { value: "fees", label: "Fee schedule", count: fees.length }]} />

      {tab === "payments" ? (
        <>
          <form className="toolbar" onSubmit={apply} style={{ marginTop: -6 }}>
            <SearchInput value={search} onChange={setSearch} placeholder="Search invoice, receipt, transaction reference or organisation" />
            <button type="submit" className="btn btn-outline">Search</button>
            <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by payment status">{STATUSES.map((s) => <option key={s} value={s}>{s ? titleCase(s) : "All statuses"}</option>)}</select>
            {(term || status) && <button type="button" className="btn btn-ghost" onClick={() => { setSearch(""); setTerm(""); setStatus(""); }}>Clear</button>}
            <span className="small muted" style={{ marginLeft: "auto" }}>{payments.length} payment{payments.length === 1 ? "" : "s"}</span>
          </form>
          {loading && !data ? <Loading /> : payments.length === 0 ? <Card><EmptyState icon="coins" title="No payments match" text="Change the filters." /></Card> : (
            <Card flush>
              <DataTable rows={payments} columns={[
                { key: "referenceNo", label: "Invoice", render: (p) => <><div className="cell-main mono">{p.referenceNo}</div><div className="cell-sub">{titleCase(p.payableType)} · {p.relatedReference || "—"} · {fmtDate(p.createdAt)}</div></> },
                { key: "orgName", label: "Organisation", render: (p) => <><strong>{p.orgName}</strong><div className="cell-sub">{p.notes?.split(" — ")[0] || "—"}</div></> },
                { key: "amount", label: "Amount", align: "right", render: (p) => <strong>{fmtMoney(p.amount)}</strong> },
                { key: "status", label: "Status", render: (p) => <><StatusBadge value={p.status} />{p.receiptNo && <div className="cell-sub mono">{p.receiptNo}</div>}{p.verifierName && <div className="cell-sub">{p.verifierName}</div>}</> },
                { key: "method", label: "Method / reference", render: (p) => <>{titleCase(p.method || "—")}<div className="cell-sub mono">{p.transactionRef || "No reference"}</div></> },
                { key: "actions", label: "", align: "right", render: (p) => p.status === "PENDING" && canFinance ? (
                  <div className="table-actions" style={{ justifyContent: "flex-end" }}>
                    <Button size="sm" variant="primary" icon="checkCircle" onClick={() => setVerify({ payment: p, mode: "VERIFIED" })}>Verify</Button>
                    <Button size="sm" variant="danger-soft" icon="x" onClick={() => setVerify({ payment: p, mode: "REJECTED" })}>Reject</Button>
                  </div>
                ) : <span className="small muted">{p.status === "PENDING" ? "Finance only" : fmtDateTime(p.verifiedAt || p.paidAt || p.createdAt)}</span> },
              ]} />
            </Card>
          )}
          <p className="footnote mt-2">Payments made through the licensee demonstration gateway are already marked Verified with a DEMO transaction reference. Payments made by bank transfer remain Pending until a finance officer verifies the reference here. Every verification or rejection writes an audit entry and notifies the organisation.</p>
        </>
      ) : (
        <>
          <div className="toolbar"><span className="small muted">Fees apply to new invoices only. Existing invoices keep the amount set when they were created.</span><span className="grow" />{canFinance && <Button variant="primary" size="sm" icon="plus" onClick={() => setFeeModal({ editing: null })}>Add fee</Button>}</div>
          {loading && !data ? <Loading /> : fees.length === 0 ? <Card><EmptyState icon="percent" title="No fees configured" /></Card> : (
            <Card flush>
              <DataTable rows={fees} columns={[
                { key: "code", label: "Code", render: (f) => <span className="mono cell-main">{f.code}</span> },
                { key: "name", label: "Fee", render: (f) => <><strong>{f.name}</strong><div className="cell-sub">{f.description || "—"}</div></> },
                { key: "appliesTo", label: "Category", render: (f) => <Badge tone="gray">{titleCase(f.appliesTo)}</Badge> },
                { key: "amount", label: "Amount", align: "right", render: (f) => <strong>{fmtMoney(f.amount)}</strong> },
                { key: "isActive", label: "Status", render: (f) => <Badge tone={f.isActive ? "green" : "gray"}>{f.isActive ? "Active" : "Inactive"}</Badge> },
                { key: "actions", label: "", align: "right", render: (f) => canFinance ? <Button size="sm" variant="outline" icon="edit" onClick={() => setFeeModal({ editing: f })}>Edit</Button> : <span className="small muted">View only</span> },
              ]} />
            </Card>
          )}
        </>
      )}

      {verify && <VerifyModal payment={verify.payment} mode={verify.mode} onClose={() => setVerify(null)} onDone={() => { setVerify(null); refetch(); }} />}
      {feeModal && <FeeModal editing={feeModal.editing} onClose={() => setFeeModal(null)} onDone={() => { setFeeModal(null); refetch(); }} />}
    </>
  );
}
