import { useState } from "react";
import { useQuery, useMutation, gql } from "@apollo/client";
import { useAuth } from "../../context/AuthContext";
import {
  Button, Card, ConfirmModal, DataTable, DetailList, EmptyState, ErrorBanner, Input, Loading, Modal, PageHeader,
  SearchInput, Select, StatCard, StatusBadge, useToast,
} from "../../components/ui";
import { Icon } from "../../components/Icons";
import DocumentPanel from "../../components/DocumentPanel";
import { downloadCsv } from "../../lib/download";
import { fmtDate, fmtMoney, titleCase } from "../../lib/format";

const DATA = gql`
  query InventoryData($status: String, $search: String) {
    vehicles(status: $status, search: $search) {
      id stockCode make model variant year vin engineNo color fuelType vehicleType hsCode costPrice sellingPrice status permitId permitNo branch receivedAt createdAt updatedAt
      sale { id invoiceNo customerName saleDate totalAmount registrationStatus registrationNo }
    }
    permits { id permitNo referenceNo make model status remainingQuantity validUntil }
  }
`;

const SAVE = gql`
  mutation SaveVehicle($input: VehicleInput!) {
    saveVehicle(input: $input) { id stockCode status }
  }
`;
const DELETE = gql`mutation DeleteVehicle($id: ID!) { deleteVehicle(id: $id) }`;

const STATUSES = [
  { value: "", label: "All stock statuses" },
  { value: "AVAILABLE", label: "Available" }, { value: "RESERVED", label: "Reserved" },
  { value: "IN_TRANSIT", label: "In transit" }, { value: "CUSTOMS", label: "At customs" },
  { value: "SOLD", label: "Sold" }, { value: "TRANSFERRED", label: "Transferred" },
];
const today = () => new Date().toISOString().slice(0, 10);
const EMPTY = {
  stockCode: "", make: "", model: "", variant: "", year: new Date().getFullYear(), vin: "", engineNo: "", color: "",
  fuelType: "ELECTRIC", vehicleType: "NEW", hsCode: "8703.80", costPrice: "", sellingPrice: "", status: "AVAILABLE",
  permitId: "", branch: "Main showroom", receivedAt: today(),
};

function VehicleModal({ editing, permits, onClose, onDone }) {
  const toast = useToast();
  const [form, setForm] = useState(() => editing ? {
    stockCode: editing.stockCode || "", make: editing.make || "", model: editing.model || "", variant: editing.variant || "",
    year: editing.year || "", vin: editing.vin || "", engineNo: editing.engineNo || "", color: editing.color || "",
    fuelType: editing.fuelType || "ELECTRIC", vehicleType: editing.vehicleType || "NEW", hsCode: editing.hsCode || "",
    costPrice: editing.costPrice ?? "", sellingPrice: editing.sellingPrice ?? "", status: editing.status || "AVAILABLE",
    permitId: editing.permitId ? String(editing.permitId) : "", branch: editing.branch || "", receivedAt: editing.receivedAt ? String(editing.receivedAt).slice(0, 10) : today(),
  } : EMPTY);
  const [error, setError] = useState("");
  const [save, { loading }] = useMutation(SAVE);
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setError(""); };
  const linkable = permits.filter((p) => ["APPROVED", "USED"].includes(p.status) || String(p.id) === String(form.permitId));
  const locked = editing && ["SOLD", "TRANSFERRED"].includes(editing.status);

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    const vin = form.vin.trim().toUpperCase();
    if (!form.stockCode.trim() || !form.make.trim() || !form.model.trim()) { setError("Stock code, make and model are required."); return; }
    if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) { setError("VIN must be 17 characters and must not contain I, O or Q."); return; }
    if (!(Number(form.costPrice) >= 0)) { setError("Enter a valid cost price."); return; }
    if (!(Number(form.sellingPrice) > 0)) { setError("Selling price must be greater than zero."); return; }
    try {
      await save({ variables: { input: {
        id: editing?.id || undefined, stockCode: form.stockCode.trim(), make: form.make.trim(), model: form.model.trim(),
        variant: form.variant.trim(), year: form.year === "" ? null : Number(form.year), vin, engineNo: form.engineNo.trim(),
        color: form.color.trim(), fuelType: form.fuelType, vehicleType: form.vehicleType, hsCode: form.hsCode.trim() || null,
        costPrice: Number(form.costPrice), sellingPrice: Number(form.sellingPrice), status: form.status,
        permitId: form.permitId || null, branch: form.branch.trim(), receivedAt: form.receivedAt || today(),
      } } });
      toast.success(editing ? "Vehicle updated." : "Vehicle added to inventory.");
      onDone();
    } catch (err) { setError((err.message || "Could not save the vehicle.").replace(/^GraphQL error:\s*/i, "")); }
  };

  return (
    <Modal open onClose={loading ? undefined : onClose} size="lg" title={editing ? `Edit ${editing.stockCode}` : "Add vehicle to inventory"} subtitle="Every vehicle needs a unique 17-character VIN. Linked import permits must have released the consignment before stock is available."
      footer={<><Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button><Button variant="primary" icon="save" loading={loading} onClick={submit} disabled={locked}>{editing ? "Save changes" : "Add vehicle"}</Button></>}>
      {error && <ErrorBanner error={error} />}
      {locked && <div className="inline-note danger mb-2">This vehicle is {titleCase(editing.status).toLowerCase()} and is locked. Its record can only be viewed.</div>}
      <div className="field-row-3">
        <Input label="Stock code" required value={form.stockCode} onChange={set("stockCode")} placeholder="e.g. EV-025" disabled={locked} />
        <Input label="Make" required value={form.make} onChange={set("make")} placeholder="e.g. BYD" disabled={locked} />
        <Input label="Model" required value={form.model} onChange={set("model")} placeholder="e.g. Atto 3" disabled={locked} />
      </div>
      <div className="field-row-4">
        <Input label="Variant" value={form.variant} onChange={set("variant")} placeholder="e.g. Extended Range" disabled={locked} />
        <Input label="Year" type="number" min="1980" max={new Date().getFullYear() + 2} value={form.year} onChange={set("year")} disabled={locked} />
        <Input label="Colour" value={form.color} onChange={set("color")} placeholder="e.g. Surf Blue" disabled={locked} />
        <Select label="Fuel" value={form.fuelType} onChange={set("fuelType")} options={["ELECTRIC", "PETROL", "DIESEL", "HYBRID", "OTHER"]} disabled={locked} />
      </div>
      <div className="field-row-3">
        <Input label="VIN" required value={form.vin} onChange={set("vin")} placeholder="17 characters" hint="No I, O or Q." disabled={locked} />
        <Input label="Engine / motor number" value={form.engineNo} onChange={set("engineNo")} disabled={locked} />
        <Select label="Condition" value={form.vehicleType} onChange={set("vehicleType")} options={["NEW", "USED", "DEMO"]} disabled={locked} />
      </div>
      <div className="field-row-4">
        <Input label="Cost price (NPR)" type="number" step="0.01" min="0" required value={form.costPrice} onChange={set("costPrice")} disabled={locked} />
        <Input label="Selling price (NPR)" type="number" step="0.01" min="1" required value={form.sellingPrice} onChange={set("sellingPrice")} disabled={locked} />
        <Select label="Stock status" value={form.status} onChange={set("status")} options={["AVAILABLE", "RESERVED", "IN_TRANSIT", "CUSTOMS"]} disabled={locked} hint="Sales set a vehicle to Sold." />
        <Input label="HS code" value={form.hsCode} onChange={set("hsCode")} placeholder="8703.80" disabled={locked} />
      </div>
      <div className="field-row-3">
        <Select label="Import permit (optional)" value={form.permitId} onChange={set("permitId")} placeholder="Not linked to an import permit" options={linkable.map((p) => ({ value: String(p.id), label: `${p.permitNo || p.referenceNo} · ${titleCase(p.status)} · ${p.remainingQuantity ?? "?"} left${p.make ? ` · ${p.make} ${p.model || ""}` : ""}` }))} hint="Stock links to an approved permit and uses its quota." disabled={locked} />
        <Input label="Branch / location" value={form.branch} onChange={set("branch")} placeholder="e.g. Main showroom" disabled={locked} />
        <Input label="Received date" type="date" value={form.receivedAt} onChange={set("receivedAt")} disabled={locked} />
      </div>
    </Modal>
  );
}

export default function Inventory() {
  const { isLicenseeAdmin } = useAuth();
  const toast = useToast();
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [status, setStatus] = useState("");
  const [modal, setModal] = useState(null);
  const [view, setView] = useState(null);
  const [toDelete, setToDelete] = useState(null);
  const { data, loading, error, refetch } = useQuery(DATA, { variables: { status: status || null, search: term || null }, fetchPolicy: "cache-and-network", notifyOnNetworkStatusChange: true, errorPolicy: "all" });
  const [del, { loading: deleting }] = useMutation(DELETE);
  const vehicles = data?.vehicles || [];
  const permits = data?.permits || [];

  const apply = (e) => { e.preventDefault(); setTerm(search.trim()); };
  const remove = async () => {
    try { await del({ variables: { id: toDelete.id } }); toast.success(`Vehicle ${toDelete.stockCode} deleted.`); setToDelete(null); setView(null); refetch(); }
    catch (err) { toast.error((err.message || "Delete failed.").replace(/^GraphQL error:\s*/i, "")); setToDelete(null); }
  };
  const counts = vehicles.reduce((acc, v) => { acc[v.status] = (acc[v.status] || 0) + 1; return acc; }, {});
  const totalValue = vehicles.filter((v) => v.status === "AVAILABLE").reduce((s, v) => s + Number(v.sellingPrice || 0), 0);

  return (
    <>
      <PageHeader eyebrow="Inventory" title="Vehicle inventory & VIN register" subtitle="Every vehicle in stock with VIN, engine number, landed cost, selling price, import permit link and sale status."
        actions={<><Button variant="outline" icon="download" onClick={() => downloadCsv("vehicles")}>Export CSV</Button><Button variant="primary" icon="plus" onClick={() => setModal({ editing: null })}>Add vehicle</Button></>} />

      <div className="stats-grid mb-3">
        <StatCard label="Available stock" value={counts.AVAILABLE || 0} hint="Ready to sell" icon="car" />
        <StatCard label="In transit / customs" value={(counts.IN_TRANSIT || 0) + (counts.CUSTOMS || 0)} hint={`${counts.IN_TRANSIT || 0} in transit · ${counts.CUSTOMS || 0} at customs`} icon="truck" tone="blue" />
        <StatCard label="Sold" value={counts.SOLD || 0} hint="Locked after sale" icon="receipt" tone="gold" />
        <StatCard label="Retail value available" value={fmtMoney(totalValue)} hint="Sum of selling prices of available stock" icon="wallet" tone="teal" />
      </div>

      <form className="toolbar" onSubmit={apply}>
        <SearchInput value={search} onChange={setSearch} placeholder="Search stock code, make, model, VIN or engine no." />
        <button type="submit" className="btn btn-outline">Search</button>
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">{STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select>
        {(term || status) && <button type="button" className="btn btn-ghost" onClick={() => { setSearch(""); setTerm(""); setStatus(""); }}>Clear</button>}
        <span className="small muted" style={{ marginLeft: "auto" }}>{vehicles.length} vehicle{vehicles.length === 1 ? "" : "s"}</span>
      </form>

      {error && <ErrorBanner error={error} onRetry={() => refetch()} />}
      {loading && !data ? <Loading /> : vehicles.length === 0 ? (
        <Card><EmptyState icon="car" title="No vehicles found" text={term || status ? "No vehicle matches these filters." : "Add a vehicle manually or receive one against a released import permit."} action={<Button variant="primary" icon="plus" onClick={() => setModal({ editing: null })}>Add vehicle</Button>} /></Card>
      ) : (
        <Card flush>
          <DataTable
            rows={vehicles}
            onRowClick={(v) => setView(v)}
            columns={[
              { key: "stockCode", label: "Vehicle", render: (v) => <><div className="cell-main">{v.stockCode} · {v.year || ""} {v.make} {v.model}</div><div className="cell-sub">{v.variant || "—"} · {v.color || "—"} · {titleCase(v.vehicleType)}</div></> },
              { key: "vin", label: "VIN / engine", render: (v) => <><div className="mono">{v.vin}</div><div className="cell-sub">Engine {v.engineNo || "—"}</div></> },
              { key: "fuelType", label: "Fuel", render: (v) => <>{titleCase(v.fuelType)}{v.permitNo ? <div className="cell-sub">Permit {v.permitNo}</div> : <div className="cell-sub">No permit link</div>}</> },
              { key: "costPrice", label: "Cost", align: "right", render: (v) => fmtMoney(v.costPrice) },
              { key: "sellingPrice", label: "Selling price", align: "right", render: (v) => <strong>{fmtMoney(v.sellingPrice)}</strong> },
              { key: "status", label: "Status", render: (v) => <StatusBadge value={v.status} /> },
              { key: "actions", label: "", align: "right", render: (v) => <div className="table-actions" style={{ justifyContent: "flex-end" }} onClick={(e) => e.stopPropagation()}><Button size="sm" variant="outline" icon="eye" onClick={() => setView(v)}>View</Button>{isLicenseeAdmin && !["SOLD", "TRANSFERRED"].includes(v.status) && <Button size="sm" variant="ghost" icon="edit" onClick={() => setModal({ editing: v })}>Edit</Button>}</div> },
            ]}
          />
        </Card>
      )}

      {modal && <VehicleModal editing={modal.editing} permits={permits} onClose={() => setModal(null)} onDone={() => { setModal(null); refetch(); }} />}

      {view && (
        <Modal open onClose={() => setView(null)} size="lg" title={`${view.stockCode} — ${view.make} ${view.model}`} subtitle={`${view.year || ""} ${view.variant || ""} · VIN ${view.vin}`}
          footer={<>
            {isLicenseeAdmin && !["SOLD", "TRANSFERRED"].includes(view.status) && <Button variant="danger-soft" icon="trash" onClick={() => setToDelete(view)}>Delete</Button>}
            <span className="grow" />
            {isLicenseeAdmin && !["SOLD", "TRANSFERRED"].includes(view.status) && <Button variant="primary" icon="edit" onClick={() => { setModal({ editing: view }); setView(null); }}>Edit vehicle</Button>}
            <Button variant="ghost" onClick={() => setView(null)}>Close</Button>
          </>}>
          <div className="row mb-3"><StatusBadge value={view.status} /><span className="chip">{titleCase(view.fuelType)}</span><span className="chip">{titleCase(view.vehicleType)}</span>{view.permitNo && <span className="chip"><Icon name="ship" size={12} /> Permit {view.permitNo}</span>}</div>
          <DetailList cols={3} items={[
            { label: "Stock code", value: view.stockCode }, { label: "VIN", value: <span className="mono">{view.vin}</span> }, { label: "Engine / motor no.", value: view.engineNo || "—" },
            { label: "Make / model", value: `${view.make} ${view.model}` }, { label: "Variant", value: view.variant || "—" }, { label: "Model year", value: view.year || "—" },
            { label: "Colour", value: view.color || "—" }, { label: "HS code", value: view.hsCode || "—" }, { label: "Branch", value: view.branch || "—" },
            { label: "Cost price", value: fmtMoney(view.costPrice) }, { label: "Selling price", value: <strong>{fmtMoney(view.sellingPrice)}</strong> }, { label: "Margin", value: fmtMoney(Number(view.sellingPrice) - Number(view.costPrice)) },
            { label: "Received", value: fmtDate(view.receivedAt) }, { label: "Created", value: fmtDate(view.createdAt) }, { label: "Last updated", value: fmtDate(view.updatedAt) },
          ]} />
          {view.sale && (
            <>
              <div className="section-label">Sale record</div>
              <div className="inline-note success"><strong>{view.sale.invoiceNo}</strong> · {view.sale.customerName} · {fmtDate(view.sale.saleDate)} · {fmtMoney(view.sale.totalAmount)} · registration {titleCase(view.sale.registrationStatus)}{view.sale.registrationNo ? ` (${view.sale.registrationNo})` : ""}</div>
            </>
          )}
          <div className="mt-3"><DocumentPanel entityType="VEHICLE" entityId={view.id} title="Vehicle documents (customs declaration, invoice, certificate of origin)" /></div>
        </Modal>
      )}

      <ConfirmModal open={Boolean(toDelete)} onClose={() => setToDelete(null)} onConfirm={remove} loading={deleting} title={`Delete ${toDelete?.stockCode || "vehicle"}?`} message="Only unsold vehicles without a sale record can be deleted. This cannot be undone. The deletion is written to the audit trail." confirmLabel="Delete vehicle" variant="danger" />
    </>
  );
}
