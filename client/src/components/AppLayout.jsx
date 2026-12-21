import { useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useQuery, useMutation, gql } from "@apollo/client";
import { useAuth } from "../context/AuthContext";
import { Icon } from "./Icons";
import { Button, ErrorBanner, Input, Modal, useToast } from "./ui";
import { initials, roleLabel, fmtDateTime } from "../lib/format";

const NOTIFICATIONS = gql`
  query Notifications {
    notifications { id title message category severity link isRead createdAt }
  }
`;
const READ_ONE = gql`mutation ReadOne($id: ID!) { markNotificationRead(id: $id) { id isRead } }`;
const READ_ALL = gql`mutation ReadAll { markAllNotificationsRead }`;
const CHANGE_PW = gql`mutation ChangeMyPassword($currentPassword: String!, $newPassword: String!) { changePassword(currentPassword: $currentPassword, newPassword: $newPassword) }`;

function PasswordModal({ onClose }) {
  const toast = useToast();
  const [form, setForm] = useState({ current: "", next: "", confirm: "" });
  const [error, setError] = useState("");
  const [change, { loading }] = useMutation(CHANGE_PW);
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setError(""); };
  const submit = async (e) => {
    e.preventDefault();
    setError("");
    if (!form.current) { setError("Enter your current password."); return; }
    if (form.next.length < 12) { setError("New password must be at least 12 characters using three character types."); return; }
    if (form.next !== form.confirm) { setError("The new password and confirmation do not match."); return; }
    try {
      await change({ variables: { currentPassword: form.current, newPassword: form.next } });
      toast.success("Password changed. Your other sessions were signed out.");
      onClose();
    } catch (err) { setError((err.message || "Could not change the password.").replace(/^GraphQL error:\s*/i, "")); }
  };
  return (
    <Modal open onClose={loading ? undefined : onClose} title="Change your password" subtitle="Use at least 12 characters with three of: lowercase, uppercase, numbers and symbols. Do not reuse your name, email or a common password."
      footer={<><Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button><Button variant="primary" icon="key" loading={loading} onClick={submit}>Change password</Button></>}>
      {error && <ErrorBanner error={error} />}
      <Input label="Current password" type="password" autoComplete="current-password" value={form.current} onChange={set("current")} required />
      <Input label="New password" type="password" autoComplete="new-password" value={form.next} onChange={set("next")} required placeholder="At least 12 characters" hint="Changing your password signs out your other sessions. This session stays signed in." />
      <Input label="Confirm new password" type="password" autoComplete="new-password" value={form.confirm} onChange={set("confirm")} required />
    </Modal>
  );
}

const LICENSEE_NAV = [
  { group: "Workspace" },
  { to: "/app", label: "Dashboard", icon: "grid", end: true },
  { to: "/app/licensing", label: "Licensing", icon: "badge" },
  { to: "/app/imports", label: "Import permits", icon: "ship" },
  { to: "/app/inventory", label: "Vehicle inventory", icon: "car" },
  { to: "/app/sales", label: "Sales & registration", icon: "receipt" },
  { to: "/app/customers", label: "Customers & leads", icon: "users" },
  { group: "Operations" },
  { to: "/app/service", label: "Service & spare parts", icon: "wrench" },
  { to: "/app/supply", label: "Supply & purchasing", icon: "package" },
  { to: "/app/finance", label: "Finance", icon: "wallet" },
  { to: "/app/compliance", label: "Compliance", icon: "shield" },
  { group: "Administration" },
  { to: "/app/team", label: "Team & access", icon: "userCheck" },
  { to: "/app/organisation", label: "Organisation profile", icon: "building" },
];

const REGULATOR_NAV = [
  { group: "Oversight" },
  { to: "/regulator", label: "Dashboard", icon: "grid", end: true },
  { to: "/regulator/applications", label: "Applications & licences", icon: "fileCheck" },
  { to: "/regulator/permits", label: "Import permits", icon: "ship" },
  { to: "/regulator/inspections", label: "Inspections", icon: "clipboard" },
  { to: "/regulator/enforcement", label: "Enforcement", icon: "gavel" },
  { group: "Finance & insight" },
  { to: "/regulator/finance", label: "Payments & fees", icon: "coins" },
  { to: "/regulator/reports", label: "Reports & exports", icon: "barChart" },
  { to: "/regulator/audit", label: "Audit trail", icon: "history" },
  { group: "Administration" },
  { to: "/regulator/organisations", label: "Organisations", icon: "building" },
  { to: "/regulator/users", label: "Users & access", icon: "userCheck" },
  { to: "/regulator/settings", label: "Settings", icon: "settings" },
];

const ROLE_NAV = {
  SUPER_ADMIN: REGULATOR_NAV,
  LICENSING_OFFICER: REGULATOR_NAV,
  INSPECTOR: REGULATOR_NAV,
  ENFORCEMENT_OFFICER: REGULATOR_NAV,
  FINANCE_OFFICER: REGULATOR_NAV,
};

function titleFor(pathname, regulator) {
  const nav = regulator ? REGULATOR_NAV : LICENSEE_NAV;
  const active = [...nav].filter((n) => n.to).sort((a, b) => b.to.length - a.to.length).find((n) => pathname === n.to || pathname.startsWith(`${n.to}/`));
  return active?.label || (regulator ? "Regulator workspace" : "Licensee workspace");
}

export default function AppLayout() {
  const { user, org, logout, isRegulator } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef(null);
  const nav = (isRegulator ? ROLE_NAV[user.role] : LICENSEE_NAV) || LICENSEE_NAV;

  const { data, refetch } = useQuery(NOTIFICATIONS, { fetchPolicy: "cache-and-network", errorPolicy: "all", pollInterval: 60000 });
  const [readOne] = useMutation(READ_ONE);
  const [readAll] = useMutation(READ_ALL);
  const notifications = data?.notifications || [];
  const unread = notifications.filter((n) => !n.isRead).length;

  useEffect(() => { setOpen(false); setNotifOpen(false); }, [location.pathname]);
  useEffect(() => {
    if (!notifOpen) return;
    const onClick = (e) => { if (notifRef.current && !notifRef.current.contains(e.target)) setNotifOpen(false); };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [notifOpen]);

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  const openNotif = async (n) => {
    if (!n.isRead) { try { await readOne({ variables: { id: n.id } }); refetch(); } catch { /* keep UI usable */ } }
    setNotifOpen(false);
    if (n.link) navigate(n.link);
  };

  const markAll = async () => { try { await readAll(); refetch(); } catch { /* ignore */ } };

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">Skip to content</a>
      <div className={`sidebar-overlay ${open ? "open" : ""}`} onClick={() => setOpen(false)} />
      <aside className={`sidebar ${open ? "open" : ""}`} aria-label="Workspace navigation">
        <div className="sidebar-top">
          <div className="sidebar-brand">
            <span className="brand-mark">R3</span>
            <span className="brand-text">
              <span className="brand-name">RegTrade <span style={{ color: "#e5b567" }}>360</span></span>
              <span className="brand-sub">TTRA regulatory platform</span>
            </span>
          </div>
          <div className="workspace-chip">
            <Icon name={isRegulator ? "shield" : "building"} />
            <span>
              <strong>{isRegulator ? "Regulator workspace" : (org?.tradeName || org?.legalName || "Licensee workspace")}</strong>
              {isRegulator ? "TTRA · Nepal" : `Licence holder · ${org?.orgCode || "—"}`}
            </span>
            <span className="ws-tag">DEMO</span>
          </div>
        </div>

        <nav className="side-nav">
          {nav.map((item, i) => item.group ? (
            <div className="nav-group" key={`g-${i}`}>{item.group}</div>
          ) : (
            <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}>
              <Icon name={item.icon} />
              <span>{item.label}</span>
              {item.to === "/app/licensing" && org?.activeLicenses === 0 && <span className="nav-badge">!</span>}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-foot">
          <div className="side-user">
            <span className="avatar">{initials(user.fullName)}</span>
            <div className="grow">
              <div className="side-user-name">{user.fullName}</div>
              <div className="side-user-role">{roleLabel(user.role)}</div>
            </div>
          </div>
          <button className="side-logout" onClick={handleLogout}><Icon name="logout" /> Sign out</button>
        </div>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <div className="topbar-inner">
            <div className="topbar-left">
              <button className="icon-btn mobile-topbar-btn" onClick={() => setOpen(true)} aria-label="Open navigation"><Icon name="menu" /></button>
              <div style={{ minWidth: 0 }}>
                <div className="topbar-title">{titleFor(location.pathname, isRegulator)}</div>
                <div className="topbar-crumb">{isRegulator ? "Trade & Transport Regulatory Authority · Demonstration environment" : `${org?.legalName || "Licensee"} · Demonstration environment`}</div>
              </div>
            </div>
            <div className="topbar-actions">
              <span className="top-date">{new Date().toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short", year: "numeric" })}</span>
              {!isRegulator && org && (
                <span className="org-chip" title={org.legalName}><Icon name="building" /><span>{org.tradeName || org.legalName}</span></span>
              )}
              <div className="notif-wrap" ref={notifRef}>
                <button className="icon-btn" onClick={() => setNotifOpen((v) => !v)} aria-label={`Notifications, ${unread} unread`} aria-expanded={notifOpen}>
                  <Icon name="bell" />
                  {unread > 0 && <span className="notif-dot">{unread > 9 ? "9+" : unread}</span>}
                </button>
                {notifOpen && (
                  <div className="notif-panel">
                    <div className="notif-head">
                      <strong>Notifications {unread > 0 && <span className="badge badge-amber">{unread} new</span>}</strong>
                      {unread > 0 && <button className="btn-link" onClick={markAll}>Mark all read</button>}
                    </div>
                    <div className="notif-list">
                      {notifications.length === 0 ? (
                        <div className="notif-empty">No notifications yet.</div>
                      ) : notifications.slice(0, 25).map((n) => (
                        <button key={n.id} className={`notif-item ${n.isRead ? "" : "unread"}`} onClick={() => openNotif(n)}>
                          <span className={`notif-bullet ${n.severity}`} />
                          <span className="grow">
                            <span className="notif-title">{n.title}</span>
                            <span className="notif-msg" style={{ display: "block" }}>{n.message}</span>
                            <span className="notif-time" style={{ display: "block" }}>{n.category?.replace(/_/g, " ")} · {fmtDateTime(n.createdAt)}</span>
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              <button type="button" className="avatar" onClick={() => setPwOpen(true)} title={`${user.fullName} · ${roleLabel(user.role)} — change password`} aria-label="Account: change password" style={{ border: 0, cursor: "pointer" }}>{initials(user.fullName)}</button>
            </div>
          </div>
        </header>

        <main id="main-content" className="content">
          <Outlet />
        </main>
      </div>
      {pwOpen && <PasswordModal onClose={() => setPwOpen(false)} />}
    </div>
  );
}
