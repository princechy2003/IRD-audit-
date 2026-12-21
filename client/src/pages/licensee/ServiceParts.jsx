import { useMemo, useState } from "react";
import { useQuery, useMutation, gql } from "@apollo/client";
import {
  Badge, Button, Card, ConfirmModal, DataTable, EmptyState, ErrorBanner, Input, Loading, Modal, PageHeader,
  SearchInput, Select, StatCard, StatusBadge, Tabs, Textarea, useToast,
} from "../../components/ui";
import { Icon } from "../../components/Icons";
import { fmtDate, fmtMoney, titleCase } from "../../lib/format";

const DATA = gql`
  query ServicePartsData {
    serviceJobs { id jobNo customerName vehicleLabel serviceType complaint status technician laborCost partsCost openedAt closedAt notes createdAt }
    spareParts { id partNo name category brand stockQty reorderLevel unitCost unitPrice location lowStock createdAt }
    customers { id fullName phone }
    vehicles { id stockCode make model variant year vin }
  }
`;
const SAVE_JOB = gql`mutation SaveServiceJob($input: ServiceJobInput!) { saveServiceJob(input: $input) { id jobNo status } }`;
const SAVE_PART = gql`mutation SaveSparePart($input: SparePartInput!) { saveSparePart(input: $input) { id partNo name stockQty } }`;
const DELETE_PART = gql`mutation DeleteSparePart($id: ID!) { deleteSparePart(id: $id) }`;

const SERVICE_TYPES = [
  { value: "PERIODIC_SERVICE", label: "Periodic service" }, { value: "REPAIR", label: "Repair" }, { value: "WARRANTY", label: "Warranty work" },
  { value: "BATTERY_CHECK", label: "Battery / high-voltage check" }, { value: "INSPECTION", label: "Pre-delivery / general inspection" }, { value: "OTHER", label: "Other" },
];

function JobModal({ editing, customers, vehicles, onClose, onDone }) {
  const toast = useToast();
  const [form, setForm] = useState(editing ? {
    customerId: editing.customerId ? String(editing.customerId) : "", vehicleId: editing.vehicleId ? String(editing.vehicleId) : "",
    vehicleLabel: editing.vehicleLabel || "", serviceType: editing.serviceType || "PERIODIC_SERVICE", status: editing.status || "OPEN",
    technician: editing.technician || "", complaint: editing.complaint || "", laborCost: editing.laborCost ?? 0, partsCost: editing.partsCost ?? 0, notes: editing.notes || "",
  } : { customerId: "", vehicleId: "", vehicleLabel: "", serviceType: "PERIODIC_SERVICE", status: "OPEN", technician: "", complaint: "", laborCost: 0, partsCost: 0, notes: "" });
  const [error, setError] = useState("");
  const [save, { loading }] = useMutation(SAVE_JOB);
  const set = (k) => (e) => {
    const v = e.target.value;
    if (k === "vehicleId") {
      const veh = vehicles.find((x) => String(x.id) === String(v));
      setForm((f) => ({ ...f, vehicleId: v, vehicleLabel: veh ? `${veh.stockCode} · ${veh.make} ${veh.model}${veh.variant ? ` ${veh.variant}` : ""} (${veh.vin})` : f.vehicleLabel }));
    } else setForm((f) => ({ ...f, [k]: v }));
    setError("");
  };
  const submit = async (e) => {
    e.preventDefault();
    if (form.vehicleLabel.trim().length < 2) { setError("Enter the vehicle description or registration number."); return; }
    if (!(Number(form.laborCost) >= 0) || !(Number(form.partsCost) >= 0)) { setError("Costs cannot be negative."); return; }
    try {
      await save({ variables: { input: { id: editing?.id || undefined, customerId: form.customerId || null, vehicleId: form.vehicleId || null, vehicleLabel: form.vehicleLabel.trim(), serviceType: form.serviceType, status: form.status, technician: form.technician.trim() || null, complaint: form.complaint.trim() || null, laborCost: Number(form.laborCost) || 0, partsCost: Number(form.partsCost) || 0, notes: form.notes.trim() || null } } });
      toast.success(editing ? "Service job updated." : "Service job opened.");
      onDone();
    } catch (err) { setError((err.message || "Could not save the service job.").replace(/^GraphQL error:\s*/i, "")); }
  };
  const total = (Number(form.laborCost) || 0) + (Number(form.partsCost) || 0);
  return (
    <Modal open onClose={loading ? undefined : onClose} size="lg" title={editing ? `Edit ${editing.jobNo}` : "Open service job"} subtitle="Workshop job card for periodic service, repairs, warranty and battery checks."
      footer={<><Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button><Button variant="primary" icon="save" loading={loading} onClick={submit}>{editing ? "Save changes" : "Open job"}</Button></>}>
      {error && <ErrorBanner error={error} />}
      <div className="field-row-3">
        <Select label="Customer (optional)" value={form.customerId} onChange={set("customerId")} placeholder="Walk-in customer" options={customers.map((c) => ({ value: String(c.id), label: `${c.fullName}${c.phone ? ` · ${c.phone}` : ""}` }))} />
        <Select label="From inventory (optional)" value={form.vehicleId} onChange={set("vehicleId")} placeholder="Not an inventory vehicle" options={vehicles.map((v) => ({ value: String(v.id), label: `${v.stockCode} · ${v.make} ${v.model} · ${v.vin}` }))} />
        <Input label="Vehicle label / registration" required value={form.vehicleLabel} onChange={set("vehicleLabel")} placeholder="e.g. BA PA CHA 1234 · BYD Atto 3" maxLength={160} />
      </div>
      <div className="field-row-4">
        <Select label="Service type" value={form.serviceType} onChange={set("serviceType")} options={SERVICE_TYPES} />
        <Select label="Job status" value={form.status} onChange={set("status")} options={["OPEN", "IN_PROGRESS", "COMPLETED", "CANCELLED"]} />
        <Input label="Technician" value={form.technician} onChange={set("technician")} placeholder="Assigned technician" maxLength={160} />
        <div className="field"><label>Job total (calculated)</label><div className="inline-note"><strong>{fmtMoney(total)}</strong></div><span className="field-hint">Labour + parts</span></div>
      </div>
      <div className="field-row-3">
        <Input label="Labour cost (NPR)" type="number" min="0" step="0.01" value={form.laborCost} onChange={set("laborCost")} />
        <Input label="Parts cost (NPR)" type="number" min="0" step="0.01" value={form.partsCost} onChange={set("partsCost")} />
        <Input label="Customer complaint / request" value={form.complaint} onChange={set("complaint")} placeholder="e.g. 10,000 km periodic service" maxLength={500} />
      </div>
      <Textarea label="Technician notes & work done" rows={3} value={form.notes} onChange={set("notes")} placeholder="Diagnosis, parts replaced, next service due." maxLength={3000} />
    </Modal>
  );
}

function PartModal({ editing, onClose, onDone }) {
  const toast = useToast();
  const [form, setForm] = useState(editing ? {
    partNo: editing.partNo || "", name: editing.name || "", category: editing.category || "", brand: editing.brand || "",
    stockQty: editing.stockQty ?? 0, reorderLevel: editing.reorderLevel ?? 5, unitCost: editing.unitCost ?? 0, unitPrice: editing.unitPrice ?? 0, location: editing.location || "",
  } : { partNo: "", name: "", category: "", brand: "", stockQty: 0, reorderLevel: 5, unitCost: 0, unitPrice: 0, location: "" });
  const [error, setError] = useState("");
  const [save, { loading }] = useMutation(SAVE_PART);
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setError(""); };
  const submit = async (e) => {
    e.preventDefault();
    if (!form.partNo.trim() || !form.name.trim()) { setError("Part number and name are required."); return; }
    if (Number(form.stockQty) < 0 || Number(form.reorderLevel) < 0) { setError("Quantities cannot be negative."); return; }
    try {
      await save({ variables: { input: { id: editing?.id || undefined, partNo: form.partNo.trim(), name: form.name.trim(), category: form.category.trim() || null, brand: form.brand.trim() || null, stockQty: Math.trunc(Number(form.stockQty) || 0), reorderLevel: Math.trunc(Number(form.reorderLevel) || 0), unitCost: Number(form.unitCost) || 0, unitPrice: Number(form.unitPrice) || 0, location: form.location.trim() || null } } });
      toast.success(editing ? "Spare part updated." : "Spare part added.");
      onDone();
    } catch (err) { setError((err.message || "Could not save the spare part.").replace(/^GraphQL error:\s*/i, "")); }
  };
  return (
    <Modal open onClose={loading ? undefined : onClose} title={editing ? `Edit ${editing.partNo}` : "Add spare part"} subtitle="Spare parts stock is separate from vehicle inventory. Low-stock items are flagged when quantity is at or below the reorder level."
      footer={<><Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button><Button variant="primary" icon="save" loading={loading} onClick={submit}>{editing ? "Save changes" : "Add part"}</Button></>}>
      {error && <ErrorBanner error={error} />}
      <div className="field-row">
        <Input label="Part number" required value={form.partNo} onChange={set("partNo")} placeholder="e.g. BYD-BRK-001" maxLength={80} />
        <Input label="Part name" required value={form.name} onChange={set("name")} placeholder="e.g. Front brake pad set" maxLength={180} />
      </div>
      <div className="field-row-3">
        <Input label="Category" value={form.category} onChange={set("category")} placeholder="Brakes, filters, tyres…" maxLength={100} />
        <Input label="Brand" value={form.brand} onChange={set("brand")} placeholder="OEM / brand" maxLength={100} />
        <Input label="Storage location" value={form.location} onChange={set("location")} placeholder="e.g. Rack B2" maxLength={120} />
      </div>
      <div className="field-row-4">
        <Input label="Stock quantity" type="number" min="0" required value={form.stockQty} onChange={set("stockQty")} />
        <Input label="Reorder level" type="number" min="0" value={form.reorderLevel} onChange={set("reorderLevel")} />
        <Input label="Unit cost (NPR)" type="number" min="0" step="0.01" value={form.unitCost} onChange={set("unitCost")} />
        <Input label="Unit price (NPR)" type="number" min="0" step="0.01" value={form.unitPrice} onChange={set("unitPrice")} />
      </div>
    </Modal>
  );
}

export default function ServiceParts() {
  const toast = useToast();
  const [tab, setTab] = useState("jobs");
  const [search, setSearch] = useState("");
  const [jobModal, setJobModal] = useState(null);
  const [partModal, setPartModal] = useState(null);
  const [toDelete, setToDelete] = useState(null);
  const { data, loading, error, refetch } = useQuery(DATA, { fetchPolicy: "cache-and-network", errorPolicy: "all" });
  const [del, { loading: deleting }] = useMutation(DELETE_PART);
  const jobs = data?.serviceJobs || [];
  const parts = data?.spareParts || [];
  const q = search.trim().toLowerCase();
  const fJobs = useMemo(() => !q ? jobs : jobs.filter((j) => [j.jobNo, j.customerName, j.vehicleLabel, j.technician, j.serviceType, j.status].some((v) => String(v || "").toLowerCase().includes(q))), [jobs, q]);
  const fParts = useMemo(() => !q ? parts : parts.filter((p) => [p.partNo, p.name, p.category, p.brand, p.location].some((v) => String(v || "").toLowerCase().includes(q))), [parts, q]);
  const openJobs = jobs.filter((j) => ["OPEN", "IN_PROGRESS"].includes(j.status));
  const lowStock = parts.filter((p) => p.lowStock);
  const stockValue = parts.reduce((s, p) => s + Number(p.stockQty || 0) * Number(p.unitCost || 0), 0);

  const remove = async () => {
    try { await del({ variables: { id: toDelete.id } }); toast.success("Spare part deleted."); setToDelete(null); refetch(); }
    catch (err) { toast.error((err.message || "Delete failed.").replace(/^GraphQL error:\s*/i, "")); setToDelete(null); }
  };

  return (
    <>
      <PageHeader eyebrow="Service & spare parts" title="Workshop jobs and spare parts" subtitle="Manage after-sales service jobs and keep spare parts stock at the right level for your workshop."
        actions={<Button variant="primary" icon="plus" onClick={() => tab === "jobs" ? setJobModal({ editing: null }) : setPartModal({ editing: null })}>{tab === "jobs" ? "Open service job" : "Add spare part"}</Button>} />

      <div className="stats-grid mb-3">
        <StatCard label="Open jobs" value={openJobs.length} hint="Open or in progress" icon="wrench" />
        <StatCard label="Completed jobs" value={jobs.filter((j) => j.status === "COMPLETED").length} hint="Closed job cards" icon="checkCircle" tone="teal" />
        <StatCard label="Low-stock parts" value={lowStock.length} hint="At or below reorder level" icon="alertTriangle" tone={lowStock.length ? "red" : "gold"} />
        <StatCard label="Parts stock value" value={fmtMoney(stockValue)} hint="Quantity × unit cost" icon="package" tone="gold" />
      </div>

      {lowStock.length > 0 && tab === "parts" && (
        <div className="alert-stack"><div className="banner banner-warn"><Icon name="alertTriangle" /><div><strong>{lowStock.length} part{lowStock.length > 1 ? "s are" : " is"} at or below the reorder level:</strong> {lowStock.slice(0, 4).map((p) => `${p.partNo} (${p.stockQty} left)`).join(", ")}{lowStock.length > 4 ? ` and ${lowStock.length - 4} more` : ""}. Raise a purchase order in Supply &amp; purchasing.</div></div></div>
      )}
      {error && <ErrorBanner error={error} onRetry={() => refetch()} />}

      <Tabs active={tab} onChange={setTab} tabs={[{ value: "jobs", label: "Service jobs", count: jobs.length }, { value: "parts", label: "Spare parts", count: parts.length }]} />
      <div className="toolbar" style={{ marginTop: -8 }}>
        <SearchInput value={search} onChange={setSearch} placeholder={tab === "jobs" ? "Search job no., customer, vehicle, technician or status" : "Search part no., name, category, brand or location"} />
      </div>

      {loading && !data ? <Loading /> : tab === "jobs" ? (
        fJobs.length === 0 ? <Card><EmptyState icon="wrench" title={jobs.length ? "No job matches the search" : "No service jobs yet"} text="Open a job card for every vehicle that enters the workshop." action={<Button variant="primary" icon="plus" onClick={() => setJobModal({ editing: null })}>Open service job</Button>} /></Card> : (
          <Card flush>
            <DataTable rows={fJobs} columns={[
              { key: "jobNo", label: "Job", render: (j) => <><div className="cell-main mono">{j.jobNo}</div><div className="cell-sub">Opened {fmtDate(j.openedAt)}{j.closedAt ? ` · closed ${fmtDate(j.closedAt)}` : ""}</div></> },
              { key: "vehicleLabel", label: "Vehicle / customer", render: (j) => <>{j.vehicleLabel}<div className="cell-sub">{j.customerName || "Walk-in customer"}</div></> },
              { key: "serviceType", label: "Service", render: (j) => <>{titleCase(j.serviceType)}<div className="cell-sub">{j.technician ? `Technician: ${j.technician}` : "Unassigned"}</div></> },
              { key: "status", label: "Status", render: (j) => <StatusBadge value={j.status} /> },
              { key: "total", label: "Job value", align: "right", render: (j) => <><strong>{fmtMoney(Number(j.laborCost || 0) + Number(j.partsCost || 0))}</strong><div className="cell-sub">Labour {fmtMoney(j.laborCost)} · parts {fmtMoney(j.partsCost)}</div></> },
              { key: "actions", label: "", align: "right", render: (j) => <Button size="sm" variant="outline" icon="edit" onClick={() => setJobModal({ editing: j })}>Edit</Button> },
            ]} />
          </Card>
        )
      ) : (
        fParts.length === 0 ? <Card><EmptyState icon="package" title={parts.length ? "No part matches the search" : "No spare parts yet"} text="Add parts so the workshop can track stock and reorder levels." action={<Button variant="primary" icon="plus" onClick={() => setPartModal({ editing: null })}>Add spare part</Button>} /></Card> : (
          <Card flush>
            <DataTable rows={fParts} columns={[
              { key: "partNo", label: "Part", render: (p) => <><div className="cell-main mono">{p.partNo}</div><div className="cell-sub">{p.name}</div></> },
              { key: "category", label: "Category / brand", render: (p) => <>{p.category || "—"}<div className="cell-sub">{p.brand || "—"}</div></> },
              { key: "stockQty", label: "Stock", render: (p) => <><strong>{p.stockQty}</strong> in stock<div className="cell-sub">Reorder at {p.reorderLevel}{p.location ? ` · ${p.location}` : ""}</div></> },
              { key: "status", label: "Level", render: (p) => p.lowStock ? <Badge tone={p.stockQty === 0 ? "red" : "amber"}>{p.stockQty === 0 ? "Out of stock" : "Low stock"}</Badge> : <Badge tone="green">OK</Badge> },
              { key: "unitPrice", label: "Cost / price", align: "right", render: (p) => <>{fmtMoney(p.unitPrice)}<div className="cell-sub">cost {fmtMoney(p.unitCost)}</div></> },
              { key: "actions", label: "", align: "right", render: (p) => <div className="table-actions" style={{ justifyContent: "flex-end" }}><Button size="sm" variant="ghost" icon="edit" onClick={() => setPartModal({ editing: p })}>Edit</Button><Button size="sm" variant="ghost" icon="trash" onClick={() => setToDelete(p)} aria-label={`Delete ${p.partNo}`} /></div> },
            ]} />
          </Card>
        )
      )}

      {jobModal && <JobModal editing={jobModal.editing} customers={data?.customers || []} vehicles={data?.vehicles || []} onClose={() => setJobModal(null)} onDone={() => { setJobModal(null); refetch(); }} />}
      {partModal && <PartModal editing={partModal.editing} onClose={() => setPartModal(null)} onDone={() => { setPartModal(null); refetch(); }} />}
      <ConfirmModal open={Boolean(toDelete)} onClose={() => setToDelete(null)} onConfirm={remove} loading={deleting} title={`Delete ${toDelete?.partNo || "part"}?`} message="This removes the spare part from stock records. This cannot be undone." confirmLabel="Delete spare part" variant="danger" />
    </>
  );
}
