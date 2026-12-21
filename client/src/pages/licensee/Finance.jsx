import { useState } from "react";
import { useQuery, useMutation, gql } from "@apollo/client";
import { useAuth } from "../../context/AuthContext";
import {
  Banner, Button, Card, ConfirmModal, DataTable, EmptyState, ErrorBanner, Input, Loading, Modal, PageHeader,
  SearchInput, Select, StatCard, StatusBadge, Tabs, useToast,
} from "../../components/ui";
import { downloadCsv } from "../../lib/download";
import { fmtDate, fmtDateTime, fmtMoney, titleCase } from "../../lib/format";

const DATA = gql`
  query FinanceData($status: String, $search: String) {
    payments(status: $status, search: $search) {
      id referenceNo orgName payableType applicationId permitId caseId relatedReference amount method status transactionRef paidAt verifiedAt receiptNo notes verifierName createdAt
    }
    expenses { id category description amount expenseDate paymentMethod createdByName createdAt }
    myOrg { id legalName tradeName address city phone email panVatNo }
  }
`;
const PAY = gql`mutation PayFee($paymentId: ID!) { payFee(paymentId: $paymentId) { id status receiptNo amount transactionRef } }`;
const SAVE_EXPENSE = gql`mutation SaveExpense($input: ExpenseInput!) { saveExpense(input: $input) { id description amount } }`;
const DELETE_EXPENSE = gql`mutation DeleteExpense($id: ID!) { deleteExpense(id: $id) }`;

const today = () => new Date().toISOString().slice(0, 10);
const EMPTY_EXP = { category: "Rent", description: "", amount: "", expenseDate: today(), paymentMethod: "CASH" };
const CATEGORIES = ["Rent", "Salaries", "Utilities", "Marketing", "Transport", "Workshop", "Warranty", "Bank charges", "Professional fees", "Other"];

function ReceiptModal({ pay, org, onClose }) {
  return (
    <Modal open onClose={onClose} size="md" title={`Receipt ${pay.receiptNo || pay.referenceNo}`} subtitle={`${titleCase(pay.payableType)} · ${pay.orgName || org?.legalName || ""}`}
      footer={<><Button variant="outline" icon="printer" onClick={() => window.print()}>Print receipt</Button><Button variant="ghost" onClick={onClose}>Close</Button></>}>
      <div className="invoice-sheet print-area">
        <div className="invoice-top">
          <div>
            <div className="invoice-brand">Trade &amp; Transport Regulatory Authority<small>Official fee receipt · Demonstration</small></div>
            <div className="small muted mt-1">RegTrade 360 · {org?.city || "Nepal"}</div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div className="eyebrow" style={{ justifyContent: "flex-end" }}>Receipt</div>
            <div className="serif" style={{ fontSize: "1.3rem" }}>{pay.receiptNo || "Pending"}</div>
            <div className="small muted mt-1">{pay.status === "VERIFIED" ? `Paid ${fmtDateTime(pay.paidAt || pay.createdAt)}` : titleCase(pay.status)}</div>
          </div>
        </div>
        <div className="grid grid-2 mt-3" style={{ gap: 18 }}>
          <div><div className="field-label mb-2">Paid by</div><div className="small" style={{ lineHeight: 1.7 }}><strong>{pay.orgName || org?.legalName}</strong><br />PAN / VAT: {org?.panVatNo || "—"}<br />{org?.address || "—"}, {org?.city || ""}</div></div>
          <div><div className="field-label mb-2">Payment</div><div className="small" style={{ lineHeight: 1.7 }}>Invoice: <span className="mono">{pay.referenceNo}</span><br />Related record: {pay.relatedReference || "—"}<br />Method: {titleCase(pay.method || "—")} · Txn {pay.transactionRef || "—"}</div></div>
        </div>
        <table className="invoice-table">
          <tbody>
            <tr><td>{titleCase(pay.payableType)} — {pay.notes?.split(" — ")[0] || pay.referenceNo}</td><td>{fmtMoney(pay.amount)}</td></tr>
          </tbody>
        </table>
        <div className="invoice-total"><span>Amount received</span><span>{fmtMoney(pay.amount)}</span></div>
        <p className="invoice-note">This is a demonstration receipt. It is not valid as proof of payment to any government authority. Verified by: {pay.verifierName || "Demonstration gateway"}.</p>
      </div>
    </Modal>
  );
}

function ExpenseModal({ editing, onClose, onDone }) {
  const toast = useToast();
  const [form, setForm] = useState(editing ? { category: editing.category || "Rent", description: editing.description || "", amount: editing.amount ?? "", expenseDate: editing.expenseDate ? String(editing.expenseDate).slice(0, 10) : today(), paymentMethod: editing.paymentMethod || "CASH" } : EMPTY_EXP);
  const [error, setError] = useState("");
  const [save, { loading }] = useMutation(SAVE_EXPENSE);
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setError(""); };
  const submit = async (e) => {
    e.preventDefault();
    if (!form.description.trim()) { setError("Enter a description."); return; }
    if (!(Number(form.amount) > 0)) { setError("Enter an amount greater than zero."); return; }
    try {
      await save({ variables: { input: { id: editing?.id || undefined, category: form.category, description: form.description.trim(), amount: Number(form.amount), expenseDate: form.expenseDate, paymentMethod: form.paymentMethod } } });
      toast.success(editing ? "Expense updated." : "Expense recorded.");
      onDone();
    } catch (err) { setError((err.message || "Could not save the expense.").replace(/^GraphQL error:\s*/i, "")); }
  };
  return (
    <Modal open onClose={loading ? undefined : onClose} title={editing ? "Edit expense" : "Record expense"} subtitle="Operating costs are private to your organisation and feed the management accounts in this workspace."
      footer={<><Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button><Button variant="primary" icon="save" loading={loading} onClick={submit}>{editing ? "Save changes" : "Record expense"}</Button></>}>
      {error && <ErrorBanner error={error} />}
      <div className="field-row">
        <Select label="Category" value={form.category} onChange={set("category")} options={CATEGORIES} />
        <Input label="Expense date" type="date" required value={form.expenseDate} onChange={set("expenseDate")} />
      </div>
      <Input label="Description" required value={form.description} onChange={set("description")} placeholder="e.g. Showroom rent for Poush" maxLength={400} />
      <div className="field-row">
        <Input label="Amount (NPR)" type="number" min="0.01" step="0.01" required value={form.amount} onChange={set("amount")} placeholder="0.00" />
        <Select label="Payment method" value={form.paymentMethod} onChange={set("paymentMethod")} options={[{ value: "CASH", label: "Cash" }, { value: "BANK_TRANSFER", label: "Bank transfer" }, { value: "CARD", label: "Card" }, { value: "CHEQUE", label: "Cheque" }]} />
      </div>
    </Modal>
  );
}

export default function Finance() {
  const { user, isLicenseeAdmin } = useAuth();
  const canPay = Boolean(user && ["LICENSEE_ADMIN", "LICENSEE_STAFF"].includes(user.role));
  const toast = useToast();
  const [tab, setTab] = useState("payments");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [receipt, setReceipt] = useState(null);
  const [toPay, setToPay] = useState(null);
  const [expModal, setExpModal] = useState(null);
  const [toDelete, setToDelete] = useState(null);
  const { data, loading, error, refetch } = useQuery(DATA, { variables: { status: status || null, search: term || null }, fetchPolicy: "cache-and-network", notifyOnNetworkStatusChange: true, errorPolicy: "all" });
  const [payFee, { loading: paying }] = useMutation(PAY);
  const [delExpense, { loading: deleting }] = useMutation(DELETE_EXPENSE);
  const payments = data?.payments || [];
  const expenses = data?.expenses || [];
  const org = data?.myOrg;
  const apply = (e) => { e.preventDefault(); setTerm(search.trim()); };
  const pendingTotal = payments.filter((p) => p.status === "PENDING").reduce((s, p) => s + Number(p.amount || 0), 0);
  const verifiedTotal = payments.filter((p) => p.status === "VERIFIED").reduce((s, p) => s + Number(p.amount || 0), 0);
  const expenseTotal = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);

  const payNow = async () => {
    try {
      const res = await payFee({ variables: { paymentId: toPay.id } });
      const updated = { ...toPay, ...res.data.payFee, status: "VERIFIED", paidAt: new Date().toISOString() };
      toast.success(`Payment confirmed. Receipt ${updated.receiptNo} issued.`);
      setToPay(null);
      await refetch();
      setReceipt(updated);
    } catch (err) { toast.error((err.message || "Payment failed.").replace(/^GraphQL error:\s*/i, "")); setToPay(null); }
  };
  const removeExpense = async () => {
    try { await delExpense({ variables: { id: toDelete.id } }); toast.success("Expense deleted."); setToDelete(null); refetch(); }
    catch (err) { toast.error((err.message || "Delete failed.").replace(/^GraphQL error:\s*/i, "")); setToDelete(null); }
  };

  return (
    <>
      <PageHeader eyebrow="Finance" title="Fees, payments and expenses" subtitle="Pay TTRA invoices, download receipts, track penalties and record your organisation's operating expenses."
        actions={<Button variant="outline" icon="download" onClick={() => downloadCsv("payments")}>Export payments</Button>} />

      {pendingTotal > 0 && (
        <div className="alert-stack"><Banner tone="warn" icon="creditCard"><strong>{fmtMoney(pendingTotal)} in fees is unpaid.</strong> TTRA cannot approve an application or permit until the related invoice is verified. In this demonstration build, the Pay demo button confirms payment instantly through a simulated gateway.</Banner></div>
      )}
      {error && <ErrorBanner error={error} onRetry={() => refetch()} />}

      <div className="stats-grid mb-3">
        <StatCard label="Pending fees" value={fmtMoney(pendingTotal)} hint={`${payments.filter((p) => p.status === "PENDING").length} unpaid invoice(s)`} icon="clock" tone={pendingTotal ? "red" : ""} />
        <StatCard label="Paid to TTRA" value={fmtMoney(verifiedTotal)} hint="Verified payments and penalties" icon="checkCircle" tone="teal" />
        <StatCard label="Expenses recorded" value={fmtMoney(expenseTotal)} hint={`${expenses.length} entries`} icon="receipt" tone="gold" />
        <StatCard label="Net position (indicative)" value={fmtMoney(expenses.length ? -expenseTotal : 0)} hint="Expenses only; sales are on the Sales page" icon="wallet" tone="violet" />
      </div>

      <Tabs active={tab} onChange={setTab} tabs={[{ value: "payments", label: "Fees & payments", count: payments.length }, { value: "expenses", label: "Expenses", count: expenses.length }]} />

      {tab === "payments" && (
        <>
          <form className="toolbar" onSubmit={apply} style={{ marginTop: -6 }}>
            <SearchInput value={search} onChange={setSearch} placeholder="Search invoice, receipt, transaction or related reference" />
            <button type="submit" className="btn btn-outline">Search</button>
            <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by payment status">
              <option value="">All statuses</option><option value="PENDING">Pending</option><option value="VERIFIED">Verified</option><option value="REJECTED">Rejected</option>
            </select>
            {(term || status) && <button type="button" className="btn btn-ghost" onClick={() => { setSearch(""); setTerm(""); setStatus(""); }}>Clear</button>}
          </form>
          {loading && !data ? <Loading /> : payments.length === 0 ? <Card><EmptyState icon="creditCard" title="No fee invoices" text="Invoices are created when you submit an application or import permit, or when a penalty is imposed." /></Card> : (
            <Card flush>
              <DataTable rows={payments} columns={[
                { key: "referenceNo", label: "Invoice", render: (p) => <><div className="cell-main mono">{p.referenceNo}</div><div className="cell-sub">{titleCase(p.payableType)} · {p.relatedReference || "—"} · {fmtDate(p.createdAt)}</div></> },
                { key: "amount", label: "Amount", align: "right", render: (p) => <strong>{fmtMoney(p.amount)}</strong> },
                { key: "status", label: "Status", render: (p) => <><StatusBadge value={p.status} />{p.receiptNo && <div className="cell-sub mono">{p.receiptNo}</div>}</> },
                { key: "method", label: "Method", render: (p) => <>{titleCase(p.method || "—")}<div className="cell-sub">{p.transactionRef || "No transaction ref"}</div></> },
                { key: "actions", label: "", align: "right", render: (p) => (
                  <div className="table-actions" style={{ justifyContent: "flex-end" }}>
                    {p.status === "PENDING" && canPay && <Button size="sm" variant="accent" icon="creditCard" onClick={() => setToPay(p)}>Pay demo</Button>}
                    {p.status === "VERIFIED" && <Button size="sm" variant="outline" icon="printer" onClick={() => setReceipt(p)}>Receipt</Button>}
                  </div>
                ) },
              ]} />
            </Card>
          )}
        </>
      )}

      {tab === "expenses" && (
        loading && !data ? <Loading /> : expenses.length === 0 ? <Card><EmptyState icon="receipt" title="No expenses recorded" text="Record rent, salaries, utilities and other operating costs to see your monthly expense position." action={<Button variant="primary" icon="plus" onClick={() => setExpModal({ editing: null })}>Record expense</Button>} /></Card> : (
          <>
            <div className="toolbar"><span className="small muted">{expenses.length} expense entr{expenses.length === 1 ? "y" : "ies"} · total {fmtMoney(expenseTotal)}</span><span className="grow" /><Button variant="primary" size="sm" icon="plus" onClick={() => setExpModal({ editing: null })}>Record expense</Button></div>
            <Card flush>
              <DataTable rows={expenses} columns={[
                { key: "expenseDate", label: "Date", render: (e) => fmtDate(e.expenseDate) },
                { key: "category", label: "Category", render: (e) => <><strong>{e.category}</strong><div className="cell-sub">{e.description}</div></> },
                { key: "paymentMethod", label: "Method", render: (e) => titleCase(e.paymentMethod) },
                { key: "createdByName", label: "Recorded by", render: (e) => e.createdByName || "—" },
                { key: "amount", label: "Amount", align: "right", render: (e) => <strong>{fmtMoney(e.amount)}</strong> },
                { key: "actions", label: "", align: "right", render: (e) => <div className="table-actions" style={{ justifyContent: "flex-end" }}><Button size="sm" variant="ghost" icon="edit" onClick={() => setExpModal({ editing: e })}>Edit</Button><Button size="sm" variant="ghost" icon="trash" onClick={() => setToDelete(e)} aria-label="Delete expense" /></div> },
              ]} />
            </Card>
          </>
        )
      )}

      <ConfirmModal open={Boolean(toPay)} onClose={() => setToPay(null)} onConfirm={payNow} loading={paying} title={`Pay ${fmtMoney(toPay?.amount)}?`} message={`This confirms payment of invoice ${toPay?.referenceNo || ""} through the demonstration payment gateway. A receipt number is issued and the payment is marked Verified. No real money moves.`} confirmLabel="Pay now (demo)" />
      {receipt && <ReceiptModal pay={receipt} org={org} onClose={() => setReceipt(null)} />}
      {expModal && <ExpenseModal editing={expModal.editing} onClose={() => setExpModal(null)} onDone={() => { setExpModal(null); refetch(); }} />}
      <ConfirmModal open={Boolean(toDelete)} onClose={() => setToDelete(null)} onConfirm={removeExpense} loading={deleting} title="Delete this expense?" message="This removes the expense entry from your records. This cannot be undone." confirmLabel="Delete expense" variant="danger" />
    </>
  );
}

