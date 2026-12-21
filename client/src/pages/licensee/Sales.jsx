import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useMutation, gql } from "@apollo/client";
import {
  Banner, Button, Card, DataTable, EmptyState, ErrorBanner, Input, Loading, Modal, PageHeader,
  SearchInput, Select, StatCard, StatusBadge, Textarea, useToast,
} from "../../components/ui";
import DocumentPanel from "../../components/DocumentPanel";
import { downloadCsv } from "../../lib/download";
import { fmtDate, fmtMoney, titleCase } from "../../lib/format";

const DATA = gql`
  query SalesData($search: String) {
    sales(search: $search) {
      id invoiceNo vehicleId vehicleLabel vin customerId customerName customerPhone saleDate salePrice discount taxableAmount taxAmount totalAmount
      paymentMode status registrationStatus registrationNo registrationDate salespersonName notes
    }
    vehicles(status: "AVAILABLE") { id stockCode make model variant year vin sellingPrice color }
    customers { id fullName phone email }
    myOrg { id legalName tradeName address city phone email panVatNo }
  }
`;

const SALE_FIELDS = `
  id invoiceNo vehicleId vehicleLabel vin customerId customerName customerPhone saleDate salePrice discount taxableAmount taxAmount totalAmount
  paymentMode status registrationStatus registrationNo registrationDate salespersonName notes
`;
const CREATE_SALE = gql`mutation CreateSale($input: SaleInput!) { createSale(input: $input) { ${SALE_FIELDS} } }`;
const UPDATE_REG = gql`mutation UpdateRegistration($input: RegistrationInput!) { updateRegistration(input: $input) { ${SALE_FIELDS} } }`;

const today = () => new Date().toISOString().slice(0, 10);

function SaleModal({ vehicles, customers, onClose, onDone }) {
  const toast = useToast();
  const [form, setForm] = useState({ vehicleId: "", customerId: "", salePrice: "", discount: "0", paymentMode: "BANK_TRANSFER", notes: "" });
  const [error, setError] = useState("");
  const [createSale, { loading }] = useMutation(CREATE_SALE);
  const set = (k) => (e) => {
    const v = e.target.value;
    if (k === "vehicleId") {
      const veh = vehicles.find((x) => String(x.id) === String(v));
      setForm((f) => ({ ...f, vehicleId: v, salePrice: veh ? String(veh.sellingPrice) : f.salePrice }));
    } else setForm((f) => ({ ...f, [k]: v }));
    setError("");
  };
  const price = Number(form.salePrice) || 0, disc = Number(form.discount) || 0, total = Math.max(0, price - disc);
  const taxable = total / 1.13, vat = total - taxable;

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    if (!form.vehicleId) { setError("Select a vehicle from available stock."); return; }
    if (!form.customerId) { setError("Select the customer buying the vehicle."); return; }
    if (!(price > 0)) { setError("Enter the agreed sale price."); return; }
    if (disc < 0 || disc > price) { setError("Discount must be between 0 and the sale price."); return; }
    try {
      const res = await createSale({ variables: { input: { vehicleId: form.vehicleId, customerId: form.customerId, salePrice: price, discount: disc, paymentMode: form.paymentMode, notes: form.notes.trim() || null } } });
      toast.success(`Sale completed. Invoice ${res.data.createSale.invoiceNo} issued.`);
      onDone(res.data.createSale);
    } catch (err) { setError((err.message || "Sale could not be created.").replace(/^GraphQL error:\s*/i, "")); }
  };

  return (
    <Modal open onClose={loading ? undefined : onClose} size="md" title="Record a vehicle sale" subtitle="Creates a VAT invoice, marks the vehicle Sold and starts the registration (RC) workflow."
      footer={<><Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button><Button variant="primary" icon="receipt" loading={loading} onClick={submit}>Complete sale</Button></>}>
      {error && <ErrorBanner error={error} />}
      {vehicles.length === 0 && <div className="inline-note warn mb-2">No available vehicles. Add stock or receive a released import consignment first.</div>}
      {customers.length === 0 && <div className="inline-note warn mb-2">No customers yet. <Link className="btn-link" to="/app/customers">Add the customer first</Link> or from the Customers page, then return here.</div>}
      <Select label="Vehicle" required value={form.vehicleId} onChange={set("vehicleId")} placeholder="Select available vehicle"
        options={vehicles.map((v) => ({ value: String(v.id), label: `${v.stockCode} · ${v.year || ""} ${v.make} ${v.model} · VIN ${v.vin} · ${fmtMoney(v.sellingPrice)}` }))} />
      <Select label="Customer" required value={form.customerId} onChange={set("customerId")} placeholder="Select customer"
        options={customers.map((c) => ({ value: String(c.id), label: `${c.fullName}${c.phone ? ` · ${c.phone}` : ""}` }))} />
      <div className="field-row-3">
        <Input label="Sale price (NPR)" type="number" step="0.01" min="1" required value={form.salePrice} onChange={set("salePrice")} />
        <Input label="Discount (NPR)" type="number" step="0.01" min="0" value={form.discount} onChange={set("discount")} />
        <Select label="Payment mode" value={form.paymentMode} onChange={set("paymentMode")} options={[{ value: "CASH", label: "Cash" }, { value: "BANK_TRANSFER", label: "Bank transfer" }, { value: "FINANCE", label: "Vehicle finance / loan" }, { value: "CHEQUE", label: "Cheque" }]} />
      </div>
      <div className="inline-note mb-2">
        <div className="row-between small"><span>Invoice total (VAT inclusive)</span><strong>{fmtMoney(total)}</strong></div>
        <div className="row-between small muted"><span>Taxable amount</span><span>{fmtMoney(taxable)}</span></div>
        <div className="row-between small muted"><span>VAT 13% (included)</span><span>{fmtMoney(vat)}</span></div>
      </div>
      <Textarea label="Notes" rows={2} value={form.notes} onChange={set("notes")} placeholder="Delivery terms, accessories, exchange vehicle or finance reference." maxLength={1000} />
    </Modal>
  );
}

function InvoiceModal({ sale, org, onClose, onReg, onPay }) {
  const print = () => window.print();
  return (
    <Modal open onClose={onClose} size="lg" title={`Invoice ${sale.invoiceNo}`} subtitle={`${sale.customerName} · ${fmtDate(sale.saleDate)}`}
      footer={<>
        <Button variant="outline" icon="printer" onClick={print}>Print invoice</Button>
        {onReg && <Button variant="primary" icon="clipboard" onClick={onReg}>Update registration (RC)</Button>}
        {onPay && sale.registrationStatus === "PENDING" && <Button variant="accent" icon="creditCard" onClick={onPay}>Pay demo</Button>}
        <Button variant="ghost" onClick={onClose}>Close</Button>
      </>}>
      <div className="invoice-sheet print-area">
        <div className="invoice-top">
          <div>
            <div className="invoice-brand">{org?.tradeName || org?.legalName || "Licensed dealer"}<small>Tax invoice · {org?.city || "Nepal"}</small></div>
            <div className="small muted mt-1">{org?.legalName}<br />{org?.address || "—"}, {org?.city || ""}<br />PAN / VAT: {org?.panVatNo || "—"} · {org?.phone || ""}</div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div className="eyebrow" style={{ justifyContent: "flex-end" }}>Invoice</div>
            <div className="serif" style={{ fontSize: "1.35rem" }}>{sale.invoiceNo}</div>
            <div className="small muted mt-1">Date {fmtDate(sale.saleDate)}<br />Payment: {titleCase(sale.paymentMode)}<br />Salesperson: {sale.salespersonName || "—"}</div>
          </div>
        </div>
        <div className="grid grid-2 mt-3" style={{ gap: 18 }}>
          <div>
            <div className="field-label mb-2">Buyer</div>
            <div className="small" style={{ lineHeight: 1.7 }}><strong>{sale.customerName}</strong><br />{sale.customerPhone || "Phone not recorded"}</div>
          </div>
          <div>
            <div className="field-label mb-2">Vehicle</div>
            <div className="small" style={{ lineHeight: 1.7 }}><strong>{sale.vehicleLabel}</strong><br />VIN: <span className="mono">{sale.vin}</span><br />Registration: {titleCase(sale.registrationStatus)}{sale.registrationNo ? ` · ${sale.registrationNo}` : ""}</div>
          </div>
        </div>
        <table className="invoice-table">
          <tbody>
            <tr><td>Vehicle sale price</td><td>{fmtMoney(sale.salePrice)}</td></tr>
            {Number(sale.discount) > 0 && <tr><td>Discount</td><td>− {fmtMoney(sale.discount)}</td></tr>}
            <tr><td>Taxable amount (exclusive of VAT)</td><td>{fmtMoney(sale.taxableAmount)}</td></tr>
            <tr><td>VAT @ 13% (included in total)</td><td>{fmtMoney(sale.taxAmount)}</td></tr>
          </tbody>
        </table>
        <div className="invoice-total"><span>Total payable</span><span>{fmtMoney(sale.totalAmount)}</span></div>
        {sale.notes && <p className="invoice-note"><strong>Notes:</strong> {sale.notes}</p>}
        <p className="invoice-note">This invoice is a demonstration document generated by RegTrade 360. VAT is calculated as 13% inclusive of the discounted total. Computer-generated invoice — no signature required. Issued under {org?.legalName || "the licensed dealer"}.</p>
      </div>
      <div className="mt-3 no-print">
        <DocumentPanel entityType="SALE" entityId={sale.id} title="Sale documents (agreement, payment receipt, transfer form)" />
      </div>
    </Modal>
  );
}

function RegistrationModal({ sale, onClose, onDone }) {
  const toast = useToast();
  const order = ["PENDING", "SUBMITTED", "REGISTERED", "TRANSFERRED"];
  const minIdx = order.indexOf(sale.registrationStatus);
  const options = order.slice(Math.max(0, minIdx)).map((s) => ({ value: s, label: titleCase(s) }));
  const [form, setForm] = useState({ registrationStatus: sale.registrationStatus, registrationNo: sale.registrationNo || "", registrationDate: sale.registrationDate ? String(sale.registrationDate).slice(0, 10) : today() });
  const [error, setError] = useState("");
  const [update, { loading }] = useMutation(UPDATE_REG);
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setError(""); };

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    if (["REGISTERED", "TRANSFERRED"].includes(form.registrationStatus) && !form.registrationNo.trim()) { setError("Enter the registration number for a registered vehicle."); return; }
    if (form.registrationStatus === "TRANSFERRED" && sale.registrationStatus !== "REGISTERED" && sale.registrationStatus !== "TRANSFERRED") { setError("A vehicle must be registered before ownership can be transferred."); return; }
    try {
      const res = await update({ variables: { input: { saleId: sale.id, registrationStatus: form.registrationStatus, registrationNo: form.registrationNo.trim() || null, registrationDate: form.registrationDate || null } } });
      toast.success("Registration status updated.");
      onDone(res.data.updateRegistration);
    } catch (err) { setError((err.message || "Could not update registration.").replace(/^GraphQL error:\s*/i, "")); }
  };

  return (
    <Modal open onClose={loading ? undefined : onClose} size="sm" title="Vehicle registration (RC)" subtitle={`${sale.invoiceNo} · ${sale.vehicleLabel}`}
      footer={<><Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button><Button variant="primary" icon="save" loading={loading} onClick={submit}>Save registration</Button></>}>
      {error && <ErrorBanner error={error} />}
      <div className="inline-note mb-2">Current status: <strong>{titleCase(sale.registrationStatus)}</strong>. Registration moves forward only: Pending → Submitted → Registered → Transferred. The Department of Transport records the permanent registration number.</div>
      <Select label="Registration status" value={form.registrationStatus} onChange={set("registrationStatus")} options={options} />
      <Input label="Registration number" value={form.registrationNo} onChange={set("registrationNo")} placeholder="e.g. BA PA CHA 1234" hint="Required once the vehicle is registered." />
      <Input label="Registration date" type="date" value={form.registrationDate} onChange={set("registrationDate")} hint="Defaults to today when the status becomes Registered." />
    </Modal>
  );
}

export default function Sales() {
  const toast = useToast();
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [saleModal, setSaleModal] = useState(false);
  const [invoice, setInvoice] = useState(null);
  const [regSale, setRegSale] = useState(null);
  const { data, loading, error, refetch } = useQuery(DATA, { variables: { search: term || null }, fetchPolicy: "cache-and-network", notifyOnNetworkStatusChange: true, errorPolicy: "all" });
  const sales = data?.sales || [];
  const vehicles = data?.vehicles || [];
  const customers = data?.customers || [];
  const org = data?.myOrg;
  const apply = (e) => { e.preventDefault(); setTerm(search.trim()); };
  const totalRevenue = sales.reduce((s, x) => s + Number(x.totalAmount || 0), 0);
  const pendingReg = sales.filter((s) => s.registrationStatus === "PENDING").length;
  const pendingRegSales = sales.filter((s) => s.registrationStatus === "PENDING");

  const openReg = (s) => { setInvoice(null); setRegSale(s); };
  const payReg = () => toast.error("This demonstration build does not include registration fees. Use the link to update the RC status.");

  return (
    <>
      <PageHeader eyebrow="Sales & registration" title="Vehicle sales, VAT invoices & RC tracking" subtitle="Record a sale against available stock, issue a VAT-inclusive invoice and track each vehicle from Pending to Registered and Transferred."
        actions={<><Button variant="outline" icon="download" onClick={() => downloadCsv("sales")}>Export CSV</Button><Button variant="primary" icon="plus" onClick={() => setSaleModal(true)}>New sale</Button></>} />

      {pendingRegSales.length > 0 && (
        <div className="alert-stack"><Banner tone="warn" icon="clipboard"><strong>{pendingReg.length} sold vehicle{pendingReg.length > 1 ? "s are" : " is"} not yet registered.</strong> Collect the customer's documents and submit the registration application to the Department of Transport, then record the status here.</Banner></div>
      )}
      {error && <ErrorBanner error={error} onRetry={() => refetch()} />}

      <div className="stats-grid mb-3">
        <StatCard label="Completed sales" value={sales.length} hint="Invoices issued" icon="receipt" />
        <StatCard label="Total sales value" value={fmtMoney(totalRevenue)} hint="VAT-inclusive" icon="trendUp" tone="gold" />
        <StatCard label="Available vehicles" value={vehicles.length} hint="Ready to sell" icon="car" tone="teal" />
        <StatCard label="Registration pending" value={pendingReg} hint="RC not yet submitted" icon="clipboard" tone={pendingReg ? "red" : ""} />
      </div>

      <form className="toolbar" onSubmit={apply}>
        <SearchInput value={search} onChange={setSearch} placeholder="Search invoice, customer, vehicle, VIN or registration no." />
        <button type="submit" className="btn btn-outline">Search</button>
        {(term) && <button type="button" className="btn btn-ghost" onClick={() => { setSearch(""); setTerm(""); }}>Clear</button>}
        <span className="small muted" style={{ marginLeft: "auto" }}>{sales.length} sale{sales.length === 1 ? "" : "s"}</span>
      </form>

      {loading && !data ? <Loading /> : sales.length === 0 ? (
        <Card><EmptyState icon="receipt" title="No sales recorded" text="Record your first sale from available stock." action={<Button variant="primary" icon="plus" onClick={() => setSaleModal(true)}>New sale</Button>} /></Card>
      ) : (
        <Card flush>
          <DataTable
            rows={sales}
            onRowClick={(s) => setInvoice(s)}
            columns={[
              { key: "invoiceNo", label: "Invoice", render: (s) => <><div className="cell-main mono">{s.invoiceNo}</div><div className="cell-sub">{fmtDate(s.saleDate)} · {titleCase(s.paymentMode)}</div></> },
              { key: "vehicle", label: "Vehicle", render: (s) => <>{s.vehicleLabel}<div className="cell-sub mono">{s.vin}</div></> },
              { key: "customerName", label: "Customer", render: (s) => <>{s.customerName}<div className="cell-sub">{s.customerPhone || "—"}</div></> },
              { key: "totalAmount", label: "Invoice total", align: "right", render: (s) => <><strong>{fmtMoney(s.totalAmount)}</strong><div className="cell-sub">VAT {fmtMoney(s.taxAmount)}</div></> },
              { key: "registrationStatus", label: "Registration", render: (s) => <><StatusBadge value={s.registrationStatus} />{s.registrationNo && <div className="cell-sub mono">{s.registrationNo}</div>}</> },
              { key: "actions", label: "", align: "right", render: (s) => <div className="table-actions" style={{ justifyContent: "flex-end" }} onClick={(e) => e.stopPropagation()}><Button size="sm" variant="outline" icon="eye" onClick={() => setInvoice(s)}>Invoice</Button><Button size="sm" variant="ghost" icon="clipboard" onClick={() => openReg(s)}>RC</Button></div> },
            ]}
          />
        </Card>
      )}

      {saleModal && <SaleModal vehicles={vehicles} customers={customers} onClose={() => setSaleModal(false)} onDone={(s) => { setSaleModal(false); setInvoice(s); refetch(); }} />}
      {invoice && <InvoiceModal sale={invoice} org={org} onClose={() => setInvoice(null)} onReg={() => openReg(invoice)} />}
      {regSale && <RegistrationModal sale={regSale} onClose={() => setRegSale(null)} onDone={(updated) => { setRegSale(null); refetch(); if (invoice?.id === updated.id) setInvoice(updated); }} />}
    </>
  );
}
