import { useMemo, useState } from "react";
import { useQuery, useMutation, gql } from "@apollo/client";
import {
  Button, Card, DataTable, EmptyState, ErrorBanner, Input, Loading, Modal, PageHeader, SearchInput, Select,
  StatCard, StatusBadge, Tabs, Textarea, useToast,
} from "../../components/ui";
import { Icon } from "../../components/Icons";
import { fmtDate, fmtMoney, titleCase } from "../../lib/format";

const DATA = gql`
  query CustomersData {
    customers { id fullName customerType email phone address nationalId createdAt }
    inquiries { id customerName phone email source interestedModel budget status followUpDate notes assigneeName createdAt updatedAt }
  }
`;
const SAVE_CUSTOMER = gql`mutation SaveCustomer($input: CustomerInput!) { saveCustomer(input: $input) { id fullName } }`;
const SAVE_INQUIRY = gql`mutation SaveInquiry($input: InquiryInput!) { saveInquiry(input: $input) { id customerName status } }`;

const today = () => new Date().toISOString().slice(0, 10);
const LEAD_STATUSES = ["NEW", "CONTACTED", "QUALIFIED", "NEGOTIATION", "WON", "LOST"];
const SOURCES = [
  { value: "WALK_IN", label: "Walk-in showroom visit" }, { value: "PHONE", label: "Phone enquiry" }, { value: "WEBSITE", label: "Website / online form" },
  { value: "REFERRAL", label: "Customer referral" }, { value: "SOCIAL_MEDIA", label: "Social media" }, { value: "CAMPAIGN", label: "Campaign / event" },
];

function CustomerModal({ editing, onClose, onDone }) {
  const toast = useToast();
  const [form, setForm] = useState(editing ? { fullName: editing.fullName || "", customerType: editing.customerType || "INDIVIDUAL", email: editing.email || "", phone: editing.phone || "", address: editing.address || "", nationalId: editing.nationalId || "" } : { fullName: "", customerType: "INDIVIDUAL", email: "", phone: "", address: "", nationalId: "" });
  const [error, setError] = useState("");
  const [save, { loading }] = useMutation(SAVE_CUSTOMER);
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setError(""); };
  const submit = async (e) => {
    e.preventDefault();
    if (form.fullName.trim().length < 2) { setError("Enter the customer's name."); return; }
    try {
      await save({ variables: { input: { id: editing?.id || undefined, fullName: form.fullName.trim(), customerType: form.customerType, email: form.email.trim() || null, phone: form.phone.trim() || null, address: form.address.trim() || null, nationalId: form.nationalId.trim() || null } } });
      toast.success(editing ? "Customer updated." : "Customer added.");
      onDone();
    } catch (err) { setError((err.message || "Could not save the customer.").replace(/^GraphQL error:\s*/i, "")); }
  };
  return (
    <Modal open onClose={loading ? undefined : onClose} title={editing ? "Edit customer" : "Add customer"} subtitle="Customer records are private to your organisation and are needed for sales invoices and registration files."
      footer={<><Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button><Button variant="primary" icon="save" loading={loading} onClick={submit}>{editing ? "Save changes" : "Add customer"}</Button></>}>
      {error && <ErrorBanner error={error} />}
      <div className="field-row">
        <Input label="Full name / business name" required value={form.fullName} onChange={set("fullName")} placeholder="e.g. Sita Gurung" maxLength={160} />
        <Select label="Customer type" value={form.customerType} onChange={set("customerType")} options={[{ value: "INDIVIDUAL", label: "Individual" }, { value: "BUSINESS", label: "Business / company" }]} />
      </div>
      <div className="field-row">
        <Input label="Phone" value={form.phone} onChange={set("phone")} placeholder="+977 98XXXXXXXX" maxLength={40} />
        <Input label="Email" type="email" value={form.email} onChange={set("email")} placeholder="customer@example.com" maxLength={180} />
      </div>
      <Input label="Address" value={form.address} onChange={set("address")} placeholder="Ward, municipality, district" maxLength={255} />
      <Input label="Citizenship / national ID / PAN" value={form.nationalId} onChange={set("nationalId")} placeholder="ID number used for registration" maxLength={80} />
    </Modal>
  );
}

function LeadModal({ editing, onClose, onDone }) {
  const toast = useToast();
  const [form, setForm] = useState(editing ? {
    customerName: editing.customerName || "", phone: editing.phone || "", email: editing.email || "", source: editing.source || "WALK_IN",
    interestedModel: editing.interestedModel || "", budget: editing.budget ?? "", status: editing.status || "NEW",
    followUpDate: editing.followUpDate ? String(editing.followUpDate).slice(0, 10) : "", notes: editing.notes || "",
  } : { customerName: "", phone: "", email: "", source: "WALK_IN", interestedModel: "", budget: "", status: "NEW", followUpDate: today(), notes: "" });
  const [error, setError] = useState("");
  const [save, { loading }] = useMutation(SAVE_INQUIRY);
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setError(""); };
  const submit = async (e) => {
    e.preventDefault();
    if (form.customerName.trim().length < 2) { setError("Enter the lead's name."); return; }
    if (!form.phone.trim() && !form.email.trim()) { setError("Enter a phone number or email so the team can follow up."); return; }
    try {
      await save({ variables: { input: { id: editing?.id || undefined, customerName: form.customerName.trim(), phone: form.phone.trim() || null, email: form.email.trim() || null, source: form.source, interestedModel: form.interestedModel.trim() || null, budget: form.budget === "" ? null : Number(form.budget), status: form.status, followUpDate: form.followUpDate || null, notes: form.notes.trim() || null } } });
      toast.success(editing ? "Lead updated." : "Lead added.");
      onDone();
    } catch (err) { setError((err.message || "Could not save the lead.").replace(/^GraphQL error:\s*/i, "")); }
  };
  return (
    <Modal open onClose={loading ? undefined : onClose} title={editing ? "Edit sales lead" : "Add sales lead"} subtitle="Track enquiries from first contact to a won or lost sale."
      footer={<><Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button><Button variant="primary" icon="save" loading={loading} onClick={submit}>{editing ? "Save changes" : "Add lead"}</Button></>}>
      {error && <ErrorBanner error={error} />}
      <div className="field-row">
        <Input label="Name" required value={form.customerName} onChange={set("customerName")} placeholder="e.g. Hari Thapa" maxLength={160} />
        <Input label="Interested model" value={form.interestedModel} onChange={set("interestedModel")} placeholder="e.g. BYD Atto 3" maxLength={160} />
      </div>
      <div className="field-row">
        <Input label="Phone" value={form.phone} onChange={set("phone")} placeholder="+977 98XXXXXXXX" maxLength={40} />
        <Input label="Email" type="email" value={form.email} onChange={set("email")} placeholder="lead@example.com" maxLength={180} />
      </div>
      <div className="field-row-3">
        <Select label="Source" value={form.source} onChange={set("source")} options={SOURCES} />
        <Select label="Stage" value={form.status} onChange={set("status")} options={LEAD_STATUSES} />
        <Input label="Budget (NPR)" type="number" min="0" step="0.01" value={form.budget} onChange={set("budget")} placeholder="Optional" />
      </div>
      <Input label="Next follow-up date" type="date" value={form.followUpDate} onChange={set("followUpDate")} />
      <Textarea label="Notes" rows={3} value={form.notes} onChange={set("notes")} placeholder="Requirements, trade-in, finance needs, test drive feedback." maxLength={2000} />
    </Modal>
  );
}

export default function Customers() {
  const [tab, setTab] = useState("customers");
  const [search, setSearch] = useState("");
  const [modal, setModal] = useState(null);
  const { data, loading, error, refetch } = useQuery(DATA, { fetchPolicy: "cache-and-network", errorPolicy: "all" });
  const customers = data?.customers || [];
  const leads = data?.inquiries || [];
  const q = search.trim().toLowerCase();
  const filteredCustomers = useMemo(() => !q ? customers : customers.filter((c) => [c.fullName, c.email, c.phone, c.nationalId].some((v) => String(v || "").toLowerCase().includes(q))), [customers, q]);
  const filteredLeads = useMemo(() => !q ? leads : leads.filter((l) => [l.customerName, l.phone, l.email, l.interestedModel, l.source].some((v) => String(v || "").toLowerCase().includes(q))), [leads, q]);

  const openLeads = leads.filter((l) => !["WON", "LOST"].includes(l.status));
  const pipeline = openLeads.reduce((s, l) => s + Number(l.budget || 0), 0);
  const dueToday = openLeads.filter((l) => l.followUpDate && String(l.followUpDate).slice(0, 10) <= today());

  return (
    <>
      <PageHeader eyebrow="Customers & leads" title="Customers and sales pipeline" subtitle="Keep customer records for invoicing and registration, and manage showroom leads from first enquiry to a closed sale."
        actions={<Button variant="primary" icon="plus" onClick={() => setModal({ kind: tab === "customers" ? "customer" : "lead", editing: null })}>{tab === "customers" ? "Add customer" : "Add lead"}</Button>} />

      <div className="stats-grid mb-3">
        <StatCard label="Customers" value={customers.length} hint="Buyers on record" icon="users" />
        <StatCard label="Open leads" value={openLeads.length} hint={`${dueToday.length} follow-up${dueToday.length === 1 ? "" : "s"} due today or overdue`} icon="activity" tone={dueToday.length ? "red" : "teal"} />
        <StatCard label="Pipeline value" value={fmtMoney(pipeline)} hint="Total budget of open leads" icon="trendUp" tone="gold" />
        <StatCard label="Sales won" value={leads.filter((l) => l.status === "WON").length} hint="Leads marked Won" icon="checkCircle" tone="violet" />
      </div>

      {dueToday.length > 0 && tab === "leads" && (
        <div className="alert-stack"><div className="banner banner-warn"><Icon name="clock" /><div><strong>{dueToday.length} follow-up{dueToday.length > 1 ? "s are" : " is"} due.</strong> Contact {dueToday.slice(0, 3).map((l) => l.customerName).join(", ")}{dueToday.length > 3 ? ` and ${dueToday.length - 3} more` : ""} today.</div></div></div>
      )}
      {error && <ErrorBanner error={error} onRetry={() => refetch()} />}

      <div className="row-between mb-2">
        <Tabs active={tab} onChange={setTab} tabs={[{ value: "customers", label: "Customers", count: customers.length }, { value: "leads", label: "Sales leads", count: leads.length }]} />
      </div>
      <div className="toolbar" style={{ marginTop: -8 }}>
        <SearchInput value={search} onChange={setSearch} placeholder={tab === "customers" ? "Search name, phone, email or ID" : "Search lead, phone, model or source"} />
      </div>

      {loading && !data ? <Loading /> : tab === "customers" ? (
        filteredCustomers.length === 0 ? <Card><EmptyState icon="users" title={customers.length ? "No customer matches the search" : "No customers yet"} text="Add customers before you record a sale." action={<Button variant="primary" icon="plus" onClick={() => setModal({ kind: "customer", editing: null })}>Add customer</Button>} /></Card> : (
          <Card flush>
            <DataTable rows={filteredCustomers} columns={[
              { key: "fullName", label: "Customer", render: (c) => <><div className="cell-main">{c.fullName}</div><div className="cell-sub">{titleCase(c.customerType)} · added {fmtDate(c.createdAt)}</div></> },
              { key: "phone", label: "Contact", render: (c) => <>{c.phone || "—"}<div className="cell-sub">{c.email || "—"}</div></> },
              { key: "address", label: "Address", render: (c) => c.address || "—" },
              { key: "nationalId", label: "Citizenship / PAN", render: (c) => c.nationalId || "—" },
              { key: "actions", label: "", align: "right", render: (c) => <Button size="sm" variant="outline" icon="edit" onClick={() => setModal({ kind: "customer", editing: c })}>Edit</Button> },
            ]} />
          </Card>
        )
      ) : (
        filteredLeads.length === 0 ? <Card><EmptyState icon="activity" title={leads.length ? "No lead matches the search" : "No sales leads yet"} text="Capture walk-in, phone and online enquiries here so no customer is forgotten." action={<Button variant="primary" icon="plus" onClick={() => setModal({ kind: "lead", editing: null })}>Add lead</Button>} /></Card> : (
          <Card flush>
            <DataTable rows={filteredLeads} columns={[
              { key: "customerName", label: "Lead", render: (l) => <><div className="cell-main">{l.customerName}</div><div className="cell-sub">{l.phone || "—"} · {l.email || "—"}</div></> },
              { key: "interestedModel", label: "Interest", render: (l) => <>{l.interestedModel || "—"}<div className="cell-sub">{titleCase(l.source)}</div></> },
              { key: "budget", label: "Budget", align: "right", render: (l) => l.budget ? fmtMoney(l.budget) : "—" },
              { key: "status", label: "Stage", render: (l) => <StatusBadge value={l.status} /> },
              { key: "followUpDate", label: "Follow-up", render: (l) => { const overdue = l.followUpDate && String(l.followUpDate).slice(0, 10) <= today() && !["WON", "LOST"].includes(l.status); return <span style={overdue ? { color: "var(--red)", fontWeight: 700 } : undefined}>{fmtDate(l.followUpDate)}{overdue ? " · due" : ""}</span>; } },
              { key: "actions", label: "", align: "right", render: (l) => <Button size="sm" variant="outline" icon="edit" onClick={() => setModal({ kind: "lead", editing: l })}>Edit</Button> },
            ]} />
          </Card>
        )
      )}

      {modal?.kind === "customer" && <CustomerModal editing={modal.editing} onClose={() => setModal(null)} onDone={() => { setModal(null); refetch(); }} />}
      {modal?.kind === "lead" && <LeadModal editing={modal.editing} onClose={() => setModal(null)} onDone={() => { setModal(null); refetch(); }} />}
    </>
  );
}
