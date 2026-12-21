import { useMemo, useState } from "react";
import { useQuery, useMutation, gql } from "@apollo/client";
import {
  Badge, Button, Card, CheckRow, DataTable, EmptyState, ErrorBanner, Input, Loading, Modal, PageHeader,
  SearchInput, Select, StatCard, StatusBadge, Tabs, Textarea, useToast,
} from "../../components/ui";
import { fmtDate, fmtMoney } from "../../lib/format";

const DATA = gql`
  query SupplyData {
    suppliers { id name country contactName email phone address manufacturer createdAt }
    purchaseOrders { id poNo supplierId supplierName orderDate expectedDate currency totalAmount status notes createdAt }
  }
`;
const SAVE_SUPPLIER = gql`mutation SaveSupplier($input: SupplierInput!) { saveSupplier(input: $input) { id name } }`;
const SAVE_PO = gql`mutation SavePurchaseOrder($input: PurchaseOrderInput!) { savePurchaseOrder(input: $input) { id poNo status } }`;

const today = () => new Date().toISOString().slice(0, 10);

function SupplierModal({ editing, onClose, onDone }) {
  const toast = useToast();
  const [form, setForm] = useState(editing ? {
    name: editing.name || "", country: editing.country || "", contactName: editing.contactName || "", email: editing.email || "",
    phone: editing.phone || "", address: editing.address || "", manufacturer: Boolean(editing.manufacturer),
  } : { name: "", country: "", contactName: "", email: "", phone: "", address: "", manufacturer: false });
  const [error, setError] = useState("");
  const [save, { loading }] = useMutation(SAVE_SUPPLIER);
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setError(""); };
  const submit = async (e) => {
    e.preventDefault();
    if (form.name.trim().length < 2) { setError("Enter the supplier name."); return; }
    try {
      await save({ variables: { input: { id: editing?.id || undefined, name: form.name.trim(), country: form.country.trim() || null, contactName: form.contactName.trim() || null, email: form.email.trim() || null, phone: form.phone.trim() || null, address: form.address.trim() || null, manufacturer: Boolean(form.manufacturer) } } });
      toast.success(editing ? "Supplier updated." : "Supplier added.");
      onDone();
    } catch (err) { setError((err.message || "Could not save the supplier.").replace(/^GraphQL error:\s*/i, "")); }
  };
  return (
    <Modal open onClose={loading ? undefined : onClose} title={editing ? "Edit supplier" : "Add supplier"} subtitle="Record manufacturers, distributors and local parts suppliers for purchasing and import traceability."
      footer={<><Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button><Button variant="primary" icon="save" loading={loading} onClick={submit}>{editing ? "Save changes" : "Add supplier"}</Button></>}>
      {error && <ErrorBanner error={error} />}
      <div className="field-row">
        <Input label="Supplier / company name" required value={form.name} onChange={set("name")} placeholder="e.g. BYD Auto Industry Co., Ltd." maxLength={220} />
        <Input label="Country" value={form.country} onChange={set("country")} placeholder="e.g. China" maxLength={100} />
      </div>
      <div className="field-row">
        <Input label="Contact person" value={form.contactName} onChange={set("contactName")} placeholder="Name" maxLength={160} />
        <Input label="Phone" value={form.phone} onChange={set("phone")} placeholder="+86 …" maxLength={40} />
      </div>
      <Input label="Email" type="email" value={form.email} onChange={set("email")} placeholder="exports@supplier.com" maxLength={180} />
      <Input label="Address" value={form.address} onChange={set("address")} placeholder="Street, city, country" maxLength={255} />
      <CheckRow label="This supplier is a vehicle or parts manufacturer" checked={form.manufacturer} onChange={(e) => setForm((f) => ({ ...f, manufacturer: e.target.checked }))} hint="Manufacturers can issue product type approval and certificate of origin documents for import permits." />
    </Modal>
  );
}

function POModal({ editing, suppliers, onClose, onDone }) {
  const toast = useToast();
  const [form, setForm] = useState(editing ? {
    supplierId: editing.supplierId ? String(editing.supplierId) : "", orderDate: editing.orderDate ? String(editing.orderDate).slice(0, 10) : today(),
    expectedDate: editing.expectedDate ? String(editing.expectedDate).slice(0, 10) : "", currency: editing.currency || "NPR",
    totalAmount: editing.totalAmount ?? "", status: editing.status || "DRAFT", notes: editing.notes || "",
  } : { supplierId: "", orderDate: today(), expectedDate: "", currency: "NPR", totalAmount: "", status: "DRAFT", notes: "" });
  const [error, setError] = useState("");
  const [save, { loading }] = useMutation(SAVE_PO);
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setError(""); };
  const submit = async (e) => {
    e.preventDefault();
    if (!form.supplierId) { setError("Select a supplier."); return; }
    if (!(Number(form.totalAmount) >= 0)) { setError("Enter a valid order value."); return; }
    try {
      await save({ variables: { input: { id: editing?.id || undefined, supplierId: form.supplierId, orderDate: form.orderDate || today(), expectedDate: form.expectedDate || null, currency: form.currency, totalAmount: Number(form.totalAmount), status: form.status, notes: form.notes.trim() || null } } });
      toast.success(editing ? "Purchase order updated." : "Purchase order created.");
      onDone();
    } catch (err) { setError((err.message || "Could not save the purchase order.").replace(/^GraphQL error:\s*/i, "")); }
  };
  return (
    <Modal open onClose={loading ? undefined : onClose} title={editing ? `Edit ${editing.poNo}` : "New purchase order"} subtitle="Track orders for stock, spare parts and workshop supplies."
      footer={<><Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button><Button variant="primary" icon="save" loading={loading} onClick={submit}>{editing ? "Save changes" : "Create order"}</Button></>}>
      {error && <ErrorBanner error={error} />}
      <Select label="Supplier" required value={form.supplierId} onChange={set("supplierId")} placeholder={suppliers.length ? "Select supplier" : "Add a supplier first"} options={suppliers.map((s) => ({ value: String(s.id), label: `${s.name}${s.country ? ` · ${s.country}` : ""}${s.manufacturer ? " · manufacturer" : ""}` }))} />
      <div className="field-row-3">
        <Input label="Order date" type="date" value={form.orderDate} onChange={set("orderDate")} />
        <Input label="Expected delivery" type="date" value={form.expectedDate} onChange={set("expectedDate")} />
        <Select label="Currency" value={form.currency} onChange={set("currency")} options={["NPR", "USD", "EUR", "CNY", "INR"]} />
      </div>
      <div className="field-row">
        <Input label="Order value" type="number" min="0" step="0.01" required value={form.totalAmount} onChange={set("totalAmount")} placeholder="0.00" />
        <Select label="Status" value={form.status} onChange={set("status")} options={[{ value: "DRAFT", label: "Draft" }, { value: "ORDERED", label: "Ordered with supplier" }, { value: "RECEIVED", label: "Received" }, { value: "CANCELLED", label: "Cancelled" }]} />
      </div>
      <Textarea label="Notes" rows={3} value={form.notes} onChange={set("notes")} placeholder="Items, quantities, payment or delivery terms." maxLength={500} />
    </Modal>
  );
}

export default function Supply() {
  const [tab, setTab] = useState("orders");
  const [search, setSearch] = useState("");
  const [modal, setModal] = useState(null);
  const { data, loading, error, refetch } = useQuery(DATA, { fetchPolicy: "cache-and-network", errorPolicy: "all" });
  const suppliers = data?.suppliers || [];
  const orders = data?.purchaseOrders || [];
  const q = search.trim().toLowerCase();
  const fSuppliers = useMemo(() => !q ? suppliers : suppliers.filter((s) => [s.name, s.country, s.contactName, s.email].some((v) => String(v || "").toLowerCase().includes(q))), [suppliers, q]);
  const fOrders = useMemo(() => !q ? orders : orders.filter((o) => [o.poNo, o.supplierName, o.status, o.notes].some((v) => String(v || "").toLowerCase().includes(q))), [orders, q]);
  const openOrders = orders.filter((o) => ["DRAFT", "ORDERED"].includes(o.status));
  const onOrderValue = orders.filter((o) => o.status === "ORDERED").reduce((s, o) => s + Number(o.totalAmount || 0), 0);

  return (
    <>
      <PageHeader eyebrow="Supply & purchasing" title="Suppliers and purchase orders" subtitle="Keep supplier records and track purchase orders for vehicles, spare parts and workshop supplies."
        actions={<Button variant="primary" icon="plus" onClick={() => setModal({ kind: tab === "suppliers" ? "supplier" : "po", editing: null })}>{tab === "suppliers" ? "Add supplier" : "New purchase order"}</Button>} />

      <div className="stats-grid mb-3">
        <StatCard label="Suppliers" value={suppliers.length} hint={`${suppliers.filter((s) => s.manufacturer).length} manufacturers`} icon="package" />
        <StatCard label="Open orders" value={openOrders.length} hint="Draft or ordered" icon="clipboard" tone="blue" />
        <StatCard label="On order value" value={fmtMoney(onOrderValue)} hint="Orders placed with suppliers (mixed currencies)" icon="wallet" tone="gold" />
        <StatCard label="Received orders" value={orders.filter((o) => o.status === "RECEIVED").length} hint="Marked received" icon="checkCircle" tone="teal" />
      </div>

      {error && <ErrorBanner error={error} onRetry={() => refetch()} />}
      <Tabs active={tab} onChange={setTab} tabs={[{ value: "orders", label: "Purchase orders", count: orders.length }, { value: "suppliers", label: "Suppliers", count: suppliers.length }]} />
      <div className="toolbar" style={{ marginTop: -8 }}>
        <SearchInput value={search} onChange={setSearch} placeholder={tab === "orders" ? "Search PO number, supplier, status or notes" : "Search supplier, country or contact"} />
      </div>

      {loading && !data ? <Loading /> : tab === "suppliers" ? (
        fSuppliers.length === 0 ? <Card><EmptyState icon="package" title={suppliers.length ? "No supplier matches the search" : "No suppliers yet"} text="Add manufacturers or local suppliers before raising purchase orders." action={<Button variant="primary" icon="plus" onClick={() => setModal({ kind: "supplier", editing: null })}>Add supplier</Button>} /></Card> : (
          <Card flush>
            <DataTable rows={fSuppliers} columns={[
              { key: "name", label: "Supplier", render: (s) => <><div className="cell-main">{s.name}</div><div className="cell-sub">{s.contactName || "No contact"} · {s.email || "No email"}</div></> },
              { key: "country", label: "Country", render: (s) => s.country || "—" },
              { key: "phone", label: "Phone", render: (s) => s.phone || "—" },
              { key: "manufacturer", label: "Type", render: (s) => s.manufacturer ? <Badge tone="teal">Manufacturer</Badge> : <Badge tone="gray">Supplier</Badge> },
              { key: "actions", label: "", align: "right", render: (s) => <Button size="sm" variant="outline" icon="edit" onClick={() => setModal({ kind: "supplier", editing: s })}>Edit</Button> },
            ]} />
          </Card>
        )
      ) : (
        fOrders.length === 0 ? <Card><EmptyState icon="clipboard" title={orders.length ? "No order matches the search" : "No purchase orders yet"} text="Raise a purchase order to track goods on order and expected delivery dates." action={<Button variant="primary" icon="plus" onClick={() => setModal({ kind: "po", editing: null })}>New purchase order</Button>} /></Card> : (
          <Card flush>
            <DataTable rows={fOrders} columns={[
              { key: "poNo", label: "Order", render: (o) => <><div className="cell-main mono">{o.poNo}</div><div className="cell-sub">Ordered {fmtDate(o.orderDate)}{o.expectedDate ? ` · expected ${fmtDate(o.expectedDate)}` : ""}</div></> },
              { key: "supplierName", label: "Supplier", render: (o) => o.supplierName || "—" },
              { key: "totalAmount", label: "Value", align: "right", render: (o) => <strong>{o.currency} {Number(o.totalAmount || 0).toLocaleString("en-IN")}</strong> },
              { key: "status", label: "Status", render: (o) => <StatusBadge value={o.status} /> },
              { key: "notes", label: "Notes", render: (o) => <span className="small muted">{o.notes || "—"}</span> },
              { key: "actions", label: "", align: "right", render: (o) => <Button size="sm" variant="outline" icon="edit" onClick={() => setModal({ kind: "po", editing: o })}>Edit</Button> },
            ]} />
          </Card>
        )
      )}

      {modal?.kind === "supplier" && <SupplierModal editing={modal.editing} onClose={() => setModal(null)} onDone={() => { setModal(null); refetch(); }} />}
      {modal?.kind === "po" && <POModal editing={modal.editing} suppliers={suppliers} onClose={() => setModal(null)} onDone={() => { setModal(null); refetch(); }} />}
    </>
  );
}
