import { useEffect, useState } from "react";
import { useQuery, useMutation, gql } from "@apollo/client";
import { useAuth } from "../../context/AuthContext";
import {
  Banner, Button, Card, ConfirmModal, DataTable, DetailList, EmptyState, ErrorBanner, Input, Loading, Modal, PageHeader,
  Select, StatusBadge, useToast,
} from "../../components/ui";
import { fmtDateTime, roleLabel } from "../../lib/format";

const TEAM = gql`
  query TeamData {
    me { id email fullName phone role orgName orgId lastLoginAt createdAt }
    users { id email fullName phone role status orgName lastLoginAt createdAt }
    myOrg { id legalName tradeName orgCode }
  }
`;
const UPDATE_ME = gql`mutation UpdateMe($fullName: String!, $phone: String) { updateMyProfile(fullName: $fullName, phone: $phone) { id fullName phone } }`;
const CHANGE_PW = gql`mutation ChangePw($currentPassword: String!, $newPassword: String!) { changePassword(currentPassword: $currentPassword, newPassword: $newPassword) }`;
const INVITE = gql`mutation InviteStaff($input: StaffInput!) { inviteStaff(input: $input) { id email fullName role status } }`;
const SET_STATUS = gql`mutation SetUserStatus($userId: ID!, $status: String!) { setUserStatus(userId: $userId, status: $status) { id status } }`;
const RESET_PW = gql`mutation ResetPw($userId: ID!, $newPassword: String!) { resetUserPassword(userId: $userId, newPassword: $newPassword) }`;

function InviteModal({ onClose, onDone }) {
  const toast = useToast();
  const [form, setForm] = useState({ fullName: "", email: "", phone: "", role: "LICENSEE_STAFF", temporaryPassword: "" });
  const [error, setError] = useState("");
  const [invite, { loading }] = useMutation(INVITE);
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setError(""); };
  const submit = async (e) => {
    e.preventDefault();
    if (form.fullName.trim().length < 2) { setError("Enter the staff member's full name."); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) { setError("Enter a valid email address."); return; }
    if (form.temporaryPassword.length < 12) { setError("Temporary password must be at least 12 characters and use three character types."); return; }
    try {
      await invite({ variables: { input: { fullName: form.fullName.trim(), email: form.email.trim().toLowerCase(), phone: form.phone.trim() || null, role: form.role, temporaryPassword: form.temporaryPassword } } });
      toast.success("Staff account created. Share the temporary password securely; the user should change it after first sign-in.");
      onDone();
    } catch (err) { setError((err.message || "Could not create the account.").replace(/^GraphQL error:\s*/i, "")); }
  };
  return (
    <Modal open onClose={loading ? undefined : onClose} title="Invite team member" subtitle="Create a licensee account in your organisation. Administrator accounts can manage licensing, permits, payments and appeals."
      footer={<><Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button><Button variant="primary" icon="userCheck" loading={loading} onClick={submit}>Create account</Button></>}>
      {error && <ErrorBanner error={error} />}
      <div className="field-row">
        <Input label="Full name" required value={form.fullName} onChange={set("fullName")} placeholder="e.g. Nisha Karki" maxLength={160} />
        <Input label="Phone" value={form.phone} onChange={set("phone")} placeholder="+977 98XXXXXXXX" maxLength={40} />
      </div>
      <Input label="Email address" type="email" required value={form.email} onChange={set("email")} placeholder="name@yourbusiness.com.np" maxLength={180} />
      <Select label="Role" required value={form.role} onChange={set("role")} options={[
        { value: "LICENSEE_STAFF", label: "Licensee staff — day-to-day operations, read-only licensing and permits" },
        { value: "LICENSEE_ADMIN", label: "Licensee administrator — full control, including applications and payments" },
      ]} />
      <Input label="Temporary password" type="text" required value={form.temporaryPassword} onChange={set("temporaryPassword")} placeholder="At least 12 characters" hint="Use three of: lowercase, uppercase, numbers and symbols. Do not include the person's name, email or common words. Share it through a secure channel." autoComplete="new-password" />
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
    try {
      await reset({ variables: { userId: user.id, newPassword: pw } });
      toast.success(`Password reset for ${user.email}. All their sessions were signed out.`);
      onDone();
    } catch (err) { setError((err.message || "Could not reset the password.").replace(/^GraphQL error:\s*/i, "")); }
  };
  return (
    <Modal open onClose={loading ? undefined : onClose} title={`Reset password — ${user.fullName}`} subtitle={user.email}
      footer={<><Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button><Button variant="primary" icon="key" loading={loading} onClick={submit}>Reset password</Button></>}>
      {error && <ErrorBanner error={error} />}
      <div className="inline-note mb-2">A reset signs the user out everywhere and clears any lockout. The user must sign in with the new password.</div>
      <Input label="New temporary password" type="text" required value={pw} onChange={(e) => { setPw(e.target.value); setError(""); }} placeholder="At least 12 characters" hint="At least 12 characters, three character types, no name, email or common words." autoComplete="new-password" />
    </Modal>
  );
}

export default function Team() {
  const { user, refresh, isLicenseeAdmin } = useAuth();
  const toast = useToast();
  const { data, loading, error, refetch } = useQuery(TEAM, { fetchPolicy: "cache-and-network", errorPolicy: "all", skip: !isLicenseeAdmin });
  const [updateMe, { loading: savingMe }] = useMutation(UPDATE_ME);
  const [changePw, { loading: changingPw }] = useMutation(CHANGE_PW);
  const [setStatus, { loading: changingStatus }] = useMutation(SET_STATUS);
  const me = data?.me || { fullName: user.fullName, email: user.email, phone: user.phone, role: user.role };
  const members = data?.users || [];

  const [profile, setProfile] = useState({ fullName: "", phone: "" });
  const [profileErr, setProfileErr] = useState("");
  useEffect(() => { setProfile({ fullName: me.fullName || "", phone: me.phone || "" }); }, [me.fullName, me.phone]);
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [pwErr, setPwErr] = useState("");
  const [modal, setModal] = useState(null);
  const [toSuspend, setToSuspend] = useState(null);

  const saveProfile = async (e) => {
    e.preventDefault();
    setProfileErr("");
    if (profile.fullName.trim().length < 2) { setProfileErr("Enter your full name."); return; }
    try {
      await updateMe({ variables: { fullName: profile.fullName.trim(), phone: profile.phone.trim() || null } });
      await refresh();
      toast.success("Profile updated.");
    } catch (err) { setProfileErr((err.message || "Could not update profile.").replace(/^GraphQL error:\s*/i, "")); }
  };

  const savePassword = async (e) => {
    e.preventDefault();
    setPwErr("");
    if (!pw.current) { setPwErr("Enter your current password."); return; }
    if (pw.next.length < 12) { setPwErr("New password must be at least 12 characters long."); return; }
    if (pw.next !== pw.confirm) { setPwErr("The new passwords do not match."); return; }
    try {
      await changePw({ variables: { currentPassword: pw.current, newPassword: pw.next } });
      toast.success("Password changed.");
      setPw({ current: "", next: "", confirm: "" });
    } catch (err) { setPwErr((err.message || "Could not change password.").replace(/^GraphQL error:\s*/i, "")); }
  };

  const toggleStatus = async () => {
    try {
      await setStatus({ variables: { userId: toSuspend.id, status: toSuspend.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE" } });
      toast.success(toSuspend.status === "ACTIVE" ? `${toSuspend.fullName} suspended and signed out.` : `${toSuspend.fullName} reactivated.`);
      setToSuspend(null); refetch();
    } catch (err) { toast.error((err.message || "Action failed.").replace(/^GraphQL error:\s*/i, "")); setToSuspend(null); }
  };

  return (
    <>
      <PageHeader eyebrow="Team & access" title="Team, profile and security" subtitle="Manage your own sign-in details and, as an administrator, the staff accounts in your organisation." />

      {!isLicenseeAdmin && (
        <div className="alert-stack"><Banner tone="info" icon="lock"><strong>Team management is limited to administrators.</strong> You can update your own profile and password below. Ask a licensee administrator for staff account changes.</Banner></div>
      )}

      <div className="grid grid-2">
        <Card title="My profile" subtitle="Your name and contact number appear on audit entries and documents you create." icon="user">
          {profileErr && <ErrorBanner error={profileErr} />}
          <form onSubmit={saveProfile} noValidate>
            <div className="field-row">
              <Input label="Full name" required value={profile.fullName} onChange={(e) => setProfile((p) => ({ ...p, fullName: e.target.value }))} maxLength={160} />
              <Input label="Phone" value={profile.phone} onChange={(e) => setProfile((p) => ({ ...p, phone: e.target.value }))} maxLength={40} />
            </div>
            <DetailList cols={2} items={[
              { label: "Email (sign-in)", value: me.email },
              { label: "Role", value: roleLabel(me.role) },
              { label: "Last sign-in", value: me.lastLoginAt ? fmtDateTime(me.lastLoginAt) : "—" },
              { label: "Organisation", value: data?.myOrg?.tradeName || data?.myOrg?.legalName || user.orgName || "—" },
            ]} />
            <div className="form-actions"><Button type="submit" variant="primary" icon="save" loading={savingMe}>Save profile</Button></div>
          </form>
        </Card>

        <Card title="Change password" subtitle="Passwords need at least 12 characters and three character types. Never share your password." icon="lock">
          {pwErr && <ErrorBanner error={pwErr} />}
          <form onSubmit={savePassword} noValidate>
            <Input label="Current password" type="password" required value={pw.current} onChange={(e) => setPw((p) => ({ ...p, current: e.target.value }))} autoComplete="current-password" />
            <div className="field-row">
              <Input label="New password" type="password" required value={pw.next} onChange={(e) => setPw((p) => ({ ...p, next: e.target.value }))} autoComplete="new-password" hint="12+ characters; three of lowercase, uppercase, numbers, symbols." />
              <Input label="Confirm new password" type="password" required value={pw.confirm} onChange={(e) => setPw((p) => ({ ...p, confirm: e.target.value }))} autoComplete="new-password" />
            </div>
            <div className="form-actions"><Button type="submit" variant="primary" icon="key" loading={changingPw}>Change password</Button></div>
          </form>
          <div className="inline-note mt-2"><strong>Security controls in force.</strong> Five failed sign-in attempts lock an account for 15 minutes. Sessions are stored server-side, hashed, and sent in an HttpOnly SameSite=Strict cookie. Suspending a user signs them out immediately.</div>
        </Card>
      </div>

      {isLicenseeAdmin && (
        <div className="mt-3">
          <Card title={`Team members — ${data?.myOrg?.legalName || "your organisation"}`} subtitle="Administrators manage licensing, permits, payments and appeals. Staff run day-to-day operations with read-only licence and permit records." icon="users"
            actions={<Button variant="primary" size="sm" icon="plus" onClick={() => setModal({ kind: "invite" })}>Invite team member</Button>}>
            {error && !data && <ErrorBanner error={error} onRetry={() => refetch()} />}
            {loading && !data ? <Loading /> : members.length === 0 ? <EmptyState icon="users" title="No team members found" /> : (
              <DataTable rows={members} columns={[
                { key: "fullName", label: "Team member", render: (m) => <><div className="cell-main">{m.fullName} {m.id === user.id && <span className="badge badge-blue">You</span>}</div><div className="cell-sub">{m.email}{m.phone ? ` · ${m.phone}` : ""}</div></> },
                { key: "role", label: "Role", render: (m) => <><strong>{roleLabel(m.role)}</strong><div className="cell-sub">{m.role === "LICENSEE_ADMIN" ? "Full control" : "Operational access"}</div></> },
                { key: "lastLoginAt", label: "Last sign-in", render: (m) => m.lastLoginAt ? fmtDateTime(m.lastLoginAt) : "Never" },
                { key: "status", label: "Status", render: (m) => <StatusBadge value={m.status} /> },
                { key: "actions", label: "", align: "right", render: (m) => m.id === user.id ? <span className="small muted">Manage in profile</span> : (
                  <div className="table-actions" style={{ justifyContent: "flex-end" }}>
                    <Button size="sm" variant="outline" icon="key" onClick={() => setModal({ kind: "reset", user: m })}>Reset password</Button>
                    <Button size="sm" variant={m.status === "ACTIVE" ? "danger-soft" : "soft"} icon={m.status === "ACTIVE" ? "ban" : "checkCircle"} onClick={() => setToSuspend(m)}>{m.status === "ACTIVE" ? "Suspend" : "Reactivate"}</Button>
                  </div>
                ) },
              ]} />
            )}
            <p className="footnote mt-2">You cannot suspend your own account. Role changes are not available in this build: create a new account with the correct role and suspend the old one.</p>
          </Card>
        </div>
      )}

      {modal?.kind === "invite" && <InviteModal onClose={() => setModal(null)} onDone={() => { setModal(null); refetch(); }} />}
      {modal?.kind === "reset" && <ResetModal user={modal.user} onClose={() => setModal(null)} onDone={() => { setModal(null); refetch(); }} />}
      <ConfirmModal
        open={Boolean(toSuspend)}
        onClose={() => setToSuspend(null)}
        onConfirm={toggleStatus}
        loading={changingStatus}
        title={toSuspend?.status === "ACTIVE" ? `Suspend ${toSuspend?.fullName}?` : `Reactivate ${toSuspend?.fullName}?`}
        message={toSuspend?.status === "ACTIVE" ? "The account loses access immediately and all active sessions are signed out. Historical audit entries remain unchanged." : "The account can sign in again with its existing password."}
        confirmLabel={toSuspend?.status === "ACTIVE" ? "Suspend account" : "Reactivate account"}
        variant={toSuspend?.status === "ACTIVE" ? "danger" : "primary"}
      />
    </>
  );
}
