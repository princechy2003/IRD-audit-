import { useState } from "react";
import { useQuery, useMutation, gql } from "@apollo/client";
import { useAuth } from "../../context/AuthContext";
import {
  Banner, Button, Card, ConfirmModal, DataTable, EmptyState, ErrorBanner, Input, Loading, Modal, PageHeader,
  SearchInput, Select, StatCard, StatusBadge, Tabs, useToast,
} from "../../components/ui";
import { fmtDateTime, roleLabel } from "../../lib/format";
import { can } from "../../lib/perms";

const DATA = gql`
  query RegulatorUsers($search: String, $role: String, $status: String) {
    users(search: $search, role: $role, status: $status) { id email fullName phone role status orgId orgName lastLoginAt createdAt }
    organizations { id legalName }
  }
`;
const INVITE = gql`mutation InviteStaff($input: StaffInput!) { inviteStaff(input: $input) { id email fullName role status } }`;
const SET_STATUS = gql`mutation SetUserStatus($userId: ID!, $status: String!) { setUserStatus(userId: $userId, status: $status) { id status } }`;
const RESET_PW = gql`mutation ResetPw($userId: ID!, $newPassword: String!) { resetUserPassword(userId: $userId, newPassword: $newPassword) }`;

const REGULATOR_ROLES = [
  { value: "LICENSING_OFFICER", label: "Licensing Officer — applications, permits, licences" },
  { value: "INSPECTOR", label: "Inspector — schedule and complete inspections" },
  { value: "ENFORCEMENT_OFFICER", label: "Enforcement Officer — complaints, cases, appeals" },
  { value: "FINANCE_OFFICER", label: "Finance Officer — payments, fee schedule" },
  { value: "SUPER_ADMIN", label: "Super Administrator — full access, settings, user management" },
];

function InviteModal({ onClose, onDone }) {
  const toast = useToast();
  const [form, setForm] = useState({ fullName: "", email: "", phone: "", role: "LICENSING_OFFICER", temporaryPassword: "" });
  const [error, setError] = useState("");
  const [invite, { loading }] = useMutation(INVITE);
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setError(""); };
  const submit = async (e) => {
    e.preventDefault();
    if (form.fullName.trim().length < 2) { setError("Enter the officer's full name."); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) { setError("Enter a valid email address."); return; }
    if (form.temporaryPassword.length < 12) { setError("Temporary password must be at least 12 characters and use three character types."); return; }
    try {
      await invite({ variables: { input: { fullName: form.fullName.trim(), email: form.email.trim().toLowerCase(), phone: form.phone.trim() || null, role: form.role, temporaryPassword: form.temporaryPassword } } });
      toast.success("Regulator account created. Share the temporary password securely.");
      onDone();
    } catch (err) { setError((err.message || "Could not create the account.").replace(/^GraphQL error:\s*/i, "")); }
  };
  return (
    <Modal open onClose={loading ? undefined : onClose} title="Create regulator account" subtitle="New accounts are active immediately with the role you choose. Share the temporary password through a secure channel."
      footer={<><Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button><Button variant="primary" icon="userCheck" loading={loading} onClick={submit}>Create account</Button></>}>
      {error && <ErrorBanner error={error} />}
      <div className="field-row">
        <Input label="Full name" required value={form.fullName} onChange={set("fullName")} placeholder="e.g. Dipesh Adhikari" maxLength={160} />
        <Input label="Phone" value={form.phone} onChange={set("phone")} placeholder="+977 1 XXXXXXX" maxLength={40} />
      </div>
      <Input label="Official email address" type="email" required value={form.email} onChange={set("email")} placeholder="name@ttra.gov.np" maxLength={180} />
      <Select label="Role" required value={form.role} onChange={set("role")} options={REGULATOR_ROLES} />
      <Input label="Temporary password" type="text" required value={form.temporaryPassword} onChange={set("temporaryPassword")} placeholder="At least 12 characters" hint="Three of: lowercase, uppercase, numbers and symbols. Do not include the person's name, email or common words." autoComplete="new-password" />
    </Modal>
  );
}

function ResetModal({ user, onClose, onDone }) {
  const toast = useToast();
  const [pw, setPw] = useState("");
  const [error, setError] = useState("");
  const [reset, { loading }] = useMutation(RESET_PW);
  const submit = async (e) => {
    e.preventDefault();
    setError("");
    if (pw.length < 12) { setError("New password must be at least 12 characters and use three character types."); return; }
    try { await reset({ variables: { userId: user.id, newPassword: pw } }); toast.success(`Password reset for ${user.email}. Sessions revoked.`); onDone(); }
    catch (err) { setError((err.message || "Could not reset the password.").replace(/^GraphQL error:\s*/i, "")); }
  };
  return (
    <Modal open onClose={loading ? undefined : onClose} title={`Reset password — ${user.fullName}`} subtitle={user.email}
      footer={<><Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button><Button variant="primary" icon="key" loading={loading} onClick={submit}>Reset password</Button></>}>
      {error && <ErrorBanner error={error} />}
      <div className="inline-note warn mb-2">A reset signs the account out everywhere and clears any lockout. The officer must sign in with the new password.</div>
      <Input label="New temporary password" type="text" required value={pw} onChange={(e) => { setPw(e.target.value); setError(""); }} placeholder="At least 12 characters" hint="Three character types; no name, email or common words." autoComplete="new-password" />
    </Modal>
  );
}

export default function Users() {
  const { user } = useAuth();
  const toast = useToast();
  const isSuper = can(user, "superAdmin");
  const [tab, setTab] = useState("regulator");
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [role, setRole] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [resetUser, setResetUser] = useState(null);
  const [toToggle, setToToggle] = useState(null);
  const { data, loading, error, refetch } = useQuery(DATA, { variables: { search: term || null, role: role || null, status: statusFilter || null }, fetchPolicy: "cache-and-network", notifyOnNetworkStatusChange: true, errorPolicy: "all" });
  const [setStatus, { loading: changing }] = useMutation(SET_STATUS);
  const users = data?.users || [];
  const apply = (e) => { e.preventDefault(); setTerm(search.trim()); };

  const isRegulatorRole = (r) => ["SUPER_ADMIN", "LICENSING_OFFICER", "INSPECTOR", "ENFORCEMENT_OFFICER", "FINANCE_OFFICER"].includes(r);
  const shown = users.filter((u) => tab === "regulator" ? isRegulatorRole(u.role) : !isRegulatorRole(u.role));
  const regulators = users.filter((u) => isRegulatorRole(u.role));
  const licensees = users.filter((u) => !isRegulatorRole(u.role));

  const toggle = async () => {
    try {
      await setStatus({ variables: { userId: toToggle.id, status: toToggle.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE" } });
      toast.success(toToggle.status === "ACTIVE" ? `${toToggle.fullName} suspended and signed out.` : `${toToggle.fullName} reactivated.`);
      setToToggle(null); refetch();
    } catch (err) { toast.error((err.message || "Action failed.").replace(/^GraphQL error:\s*/i, "")); setToToggle(null); }
  };

  return (
    <>
      <PageHeader eyebrow="Access control" title="Users & access" subtitle="All regulator and licensee user accounts with role, organisation, status and last sign-in. Super administrators create regulator accounts, reset passwords and suspend access."
        actions={isSuper && <Button variant="primary" icon="plus" onClick={() => setInviteOpen(true)}>Create regulator account</Button>} />

      {!isSuper && <div className="alert-stack"><Banner tone="info" icon="lock"><strong>Read-only view.</strong> Only a super administrator can create regulator accounts, reset passwords or suspend users. You can see who holds each role and when they last signed in.</Banner></div>}
      {error && <ErrorBanner error={error} onRetry={() => refetch()} />}

      <div className="stats-grid mb-3">
        <StatCard label="Regulator accounts" value={regulators.length} hint={`${regulators.filter((u) => u.status === "ACTIVE").length} active`} icon="shield" />
        <StatCard label="Licensee accounts" value={licensees.length} hint={`${licensees.filter((u) => u.status === "ACTIVE").length} active`} icon="building" tone="teal" />
        <StatCard label="Suspended accounts" value={users.filter((u) => u.status !== "ACTIVE").length} hint="Cannot sign in" icon="ban" tone={users.some((u) => u.status !== "ACTIVE") ? "red" : ""} />
        <StatCard label="Never signed in" value={users.filter((u) => !u.lastLoginAt).length} hint="Created but no login recorded" icon="clock" tone="gold" />
      </div>

      <Tabs active={tab} onChange={setTab} tabs={[{ value: "regulator", label: "Regulator users", count: regulators.length }, { value: "licensee", label: "Licensee users", count: licensees.length }]} />

      <form className="toolbar" onSubmit={apply} style={{ marginTop: -6 }}>
        <SearchInput value={search} onChange={setSearch} placeholder="Search name, email or organisation" />
        <button type="submit" className="btn btn-outline">Search</button>
        <select value={role} onChange={(e) => setRole(e.target.value)} aria-label="Filter by role">
          <option value="">All roles</option>
          {["SUPER_ADMIN", "LICENSING_OFFICER", "INSPECTOR", "ENFORCEMENT_OFFICER", "FINANCE_OFFICER", "LICENSEE_ADMIN", "LICENSEE_STAFF"].map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status"><option value="">All statuses</option><option value="ACTIVE">Active</option><option value="SUSPENDED">Suspended</option></select>
        {(term || role || statusFilter) && <button type="button" className="btn btn-ghost" onClick={() => { setSearch(""); setTerm(""); setRole(""); setStatusFilter(""); }}>Clear</button>}
      </form>

      {loading && !data ? <Loading /> : shown.length === 0 ? <Card><EmptyState icon="users" title="No user accounts match" text="Change the tab or filters." /></Card> : (
        <Card flush>
          <DataTable rows={shown} columns={[
            { key: "fullName", label: "User", render: (u) => <><div className="cell-main">{u.fullName} {u.id === user.id && <span className="badge badge-blue">You</span>}</div><div className="cell-sub">{u.email}{u.phone ? ` · ${u.phone}` : ""}</div></> },
            { key: "role", label: "Role", render: (u) => <><strong>{roleLabel(u.role)}</strong><div className="cell-sub">{u.role.startsWith("LICENSEE") ? "Licensee" : u.role === "SUPER_ADMIN" ? "Full system access" : "Regulator officer"}</div></> },
            { key: "orgName", label: "Organisation", render: (u) => u.orgName || <span className="muted">TTRA (regulator)</span> },
            { key: "lastLoginAt", label: "Last sign-in", render: (u) => u.lastLoginAt ? fmtDateTime(u.lastLoginAt) : "Never" },
            { key: "status", label: "Status", render: (u) => <StatusBadge value={u.status} /> },
            { key: "actions", label: "", align: "right", render: (u) => {
              if (!isSuper) return <span className="small muted">View only</span>;
              if (u.id === user.id) return <span className="small muted">Manage in profile</span>;
              return (
                <div className="table-actions" style={{ justifyContent: "flex-end" }}>
                  <Button size="sm" variant="outline" icon="key" onClick={() => setResetUser(u)}>Reset password</Button>
                  <Button size="sm" variant={u.status === "ACTIVE" ? "danger-soft" : "soft"} icon={u.status === "ACTIVE" ? "ban" : "checkCircle"} onClick={() => setToToggle(u)}>{u.status === "ACTIVE" ? "Suspend" : "Reactivate"}</Button>
                </div>
              );
            } },
          ]} />
        </Card>
      )}
      <p className="footnote mt-2">Licensee accounts are created by licensee administrators in their own workspace. A super administrator can reset or suspend any non-super-admin account when needed for support or investigation. Role changes are not available in this build.</p>

      {inviteOpen && <InviteModal onClose={() => setInviteOpen(false)} onDone={() => { setInviteOpen(false); refetch(); }} />}
      {resetUser && <ResetModal user={resetUser} onClose={() => setResetUser(null)} onDone={() => { setResetUser(null); refetch(); }} />}
      <ConfirmModal
        open={Boolean(toToggle)}
        onClose={() => setToToggle(null)}
        onConfirm={toggle}
        loading={changing}
        title={toToggle?.status === "ACTIVE" ? `Suspend ${toToggle?.fullName}?` : `Reactivate ${toToggle?.fullName}?`}
        message={toToggle?.status === "ACTIVE" ? "Access is removed immediately and all active sessions are signed out. Audit history is preserved. Pending work should be reassigned." : "The account can sign in again with its existing password."}
        confirmLabel={toToggle?.status === "ACTIVE" ? "Suspend account" : "Reactivate account"}
        variant={toToggle?.status === "ACTIVE" ? "danger" : "primary"}
      />
    </>
  );
}
