import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "./Icons";
import { titleCase } from "../lib/format";

/* ------------------------------------------------------------------ */
/* Button                                                              */
/* ------------------------------------------------------------------ */
export function Button({ children, variant = "primary", size, icon, iconRight, loading, className = "", type = "button", ...rest }) {
  const cls = ["btn", `btn-${variant}`, size ? `btn-${size}` : "", className].filter(Boolean).join(" ");
  return (
    <button type={type} className={cls} disabled={rest.disabled || loading} {...rest}>
      {loading ? <span className="spinner spinner-light" /> : icon ? <Icon name={icon} /> : null}
      {children}
      {iconRight && !loading ? <Icon name={iconRight} /> : null}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Badge                                                               */
/* ------------------------------------------------------------------ */
export function Badge({ tone = "gray", children, className = "" }) {
  return <span className={`badge badge-${tone} ${className}`}>{children}</span>;
}

export function StatusBadge({ value, label }) {
  const v = String(value || "UNKNOWN").toUpperCase();
  const tones = {
    green: ["ACTIVE", "APPROVED", "VALID", "PAID", "VERIFIED", "PASSED", "PASS", "COMPLETED", "RELEASED", "RECEIVED", "CLOSED", "RESOLVED", "DELIVERED", "REGISTERED", "ISSUED", "IN_STOCK", "SOLD", "ACCEPTED", "LOW"],
    amber: ["PENDING", "SUBMITTED", "UNDER_REVIEW", "INFO_REQUESTED", "SCHEDULED", "DRAFT", "PARTIAL", "DECLARED", "ASSESSED", "OPEN", "NEW", "IN_PROGRESS", "ON_HOLD", "MEDIUM", "DUE", "AWAITING_PAYMENT", "IN_TRANSIT", "TRIAGE"],
    red: ["SUSPENDED", "REVOKED", "FAILED", "FAIL", "REJECTED", "OVERDUE", "EXPIRED", "CANCELLED", "HIGH", "CRITICAL", "BLOCKED", "LAPSED", "ESCALATED", "WITHDRAWN", "UNPAID", "RESERVED"],
    blue: ["UNDER_REVIEW", "IN_REVIEW", "INSPECTION", "ESCALATED"],
    violet: ["APPEALED", "APPEAL", "INVESTIGATION", "SPECIAL"],
    teal: ["IMPORTER", "DEALER_IMPORTER", "BOTH"],
  };
  let tone = "gray";
  for (const [t, list] of Object.entries(tones)) {
    if (list.includes(v)) { tone = t; break; }
  }
  return <Badge tone={tone}>{label || titleCase(v)}</Badge>;
}

/* ------------------------------------------------------------------ */
/* Card / PageHeader / StatCard                                        */
/* ------------------------------------------------------------------ */
export function Card({ title, subtitle, icon, actions, children, flush, className = "", bodyClass = "" }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <div className="card-head">
          <div className="card-title-wrap">
            {icon && <span className="card-title-icon"><Icon name={icon} /></span>}
            <div>
              {title && <h2 className="card-title">{title}</h2>}
              {subtitle && <p className="card-sub">{subtitle}</p>}
            </div>
          </div>
          {actions && <div className="card-actions">{actions}</div>}
        </div>
      )}
      <div className={`card-body ${flush ? "flush" : ""} ${bodyClass}`}>{children}</div>
    </section>
  );
}

export function PageHeader({ eyebrow, title, subtitle, actions }) {
  return (
    <header className="page-head">
      <div className="page-head-text">
        {eyebrow && <div className="eyebrow"><span className="dot" />{eyebrow}</div>}
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

export function StatCard({ label, value, hint, icon, tone = "" }) {
  return (
    <div className={`stat-card ${tone ? `tone-${tone}` : ""}`}>
      <div className="stat-top">
        <span className="stat-label">{label}</span>
        {icon && <span className="stat-icon"><Icon name={icon} /></span>}
      </div>
      <div className="stat-value">{value}</div>
      {hint && <div className="stat-hint">{hint}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Modal / ConfirmModal                                                */
/* ------------------------------------------------------------------ */
export function Modal({ open, onClose, title, subtitle, size = "md", children, footer, className = "" }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === "Escape") onClose && onClose(); };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose && onClose(); }}>
      <div className={`modal modal-${size} ${className}`} role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : "Dialog"} ref={ref}>
        <div className="modal-head no-print">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          {onClose && <button className="modal-close" onClick={onClose} aria-label="Close dialog"><Icon name="x" /></button>}
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot no-print">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmModal({ open, onClose, onConfirm, title = "Confirm action", message, confirmLabel = "Confirm", variant = "primary", loading, children }) {
  return (
    <Modal
      open={open}
      onClose={loading ? undefined : onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button>
          <Button variant={variant} onClick={onConfirm} loading={loading}>{confirmLabel}</Button>
        </>
      }
    >
      {message && <p style={{ color: "var(--ink-2)", fontSize: "0.9rem", lineHeight: 1.65 }}>{message}</p>}
      {children}
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Form controls                                                       */
/* ------------------------------------------------------------------ */
export function Field({ label, required, hint, error, children, className = "" }) {
  return (
    <div className={`field ${className}`}>
      {label && <label>{label}{required && <span className="req">*</span>}</label>}
      {children}
      {hint && !error && <span className="field-hint">{hint}</span>}
      {error && <span className="field-error">{error}</span>}
    </div>
  );
}

export function Input({ label, required, hint, error, className = "", ...rest }) {
  return (
    <Field label={label} required={required} hint={hint} error={error} className={className}>
      <input {...rest} required={required} />
    </Field>
  );
}

export function Textarea({ label, required, hint, error, className = "", rows = 4, ...rest }) {
  return (
    <Field label={label} required={required} hint={hint} error={error} className={className}>
      <textarea rows={rows} {...rest} required={required} />
    </Field>
  );
}

export function Select({ label, required, hint, error, options = [], placeholder, className = "", children, ...rest }) {
  return (
    <Field label={label} required={required} hint={hint} error={error} className={className}>
      <select {...rest} required={required}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => (typeof o === "string"
          ? <option key={o} value={o}>{titleCase(o)}</option>
          : <option key={o.value} value={o.value}>{o.label}</option>))}
        {children}
      </select>
    </Field>
  );
}

export function CheckRow({ label, hint, ...rest }) {
  return (
    <label className="check-row">
      <input type="checkbox" {...rest} />
      <span><strong style={{ color: "var(--ink)" }}>{label}</strong>{hint && <span className="field-hint" style={{ display: "block" }}>{hint}</span>}</span>
    </label>
  );
}

export function SearchInput({ value, onChange, placeholder = "Search…" }) {
  return (
    <div className="input-search">
      <Icon name="search" />
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Tabs / Empty / Loading                                              */
/* ------------------------------------------------------------------ */
export function Tabs({ tabs, active, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.value} role="tab" aria-selected={active === t.value} className={`tab ${active === t.value ? "active" : ""}`} onClick={() => onChange(t.value)}>
          {t.label}
          {t.count !== undefined && <span className="tab-count">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function EmptyState({ icon = "inbox", title = "Nothing here yet", text, action }) {
  return (
    <div className="empty">
      <span className="empty-icon"><Icon name={icon} /></span>
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}

export function Loading({ label = "Loading…" }) {
  return <div className="loading"><span className="spinner" /> {label}</div>;
}

/* ------------------------------------------------------------------ */
/* Tables                                                              */
/* ------------------------------------------------------------------ */
export function DataTable({ columns, rows, keyField = "id", empty = "No records found.", onRowClick, rowClass }) {
  if (!rows || rows.length === 0) {
    return <div className="empty"><span className="empty-icon"><Icon name="inbox" /></span><h3>{empty}</h3></div>;
  }
  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead>
          <tr>{columns.map((c) => <th key={c.key} className={c.align === "right" ? "right" : ""} style={c.width ? { width: c.width } : undefined}>{c.label}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={typeof keyField === "function" ? keyField(r) : r[keyField] ?? i} onClick={onRowClick ? () => onRowClick(r) : undefined} className={rowClass ? rowClass(r) : ""} style={onRowClick ? { cursor: "pointer" } : undefined}>
              {columns.map((c) => (
                <td key={c.key} className={c.align === "right" ? "right" : ""}>{c.render ? c.render(r) : (r[c.key] ?? "—")}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DetailList({ items, cols = 2 }) {
  return (
    <dl className={`detail-grid ${cols === 3 ? "cols-3" : ""}`}>
      {items.filter(Boolean).map((it, i) => (
        <div className="detail-item" key={it.label ?? i}>
          <dt>{it.label}</dt>
          <dd>{it.value === null || it.value === undefined || it.value === "" ? "—" : it.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/* ------------------------------------------------------------------ */
/* Toasts                                                              */
/* ------------------------------------------------------------------ */
const ToastCtx = createContext(null);
export function useToast() { return useContext(ToastCtx); }

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const push = useCallback((message, tone = "success") => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t, { id, message, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4600);
  }, []);
  const api = useMemo(() => ({ push, success: (m) => push(m, "success"), error: (m) => push(m, "error"), warn: (m) => push(m, "warn") }), [push]);
  return (
    <ToastCtx.Provider value={api}>
      {children}
      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.tone}`} role="status">
            <Icon name={t.tone === "error" ? "alertCircle" : t.tone === "warn" ? "alertTriangle" : "checkCircle"} />
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/* ------------------------------------------------------------------ */
/* Dialog helpers                                                      */
/* ------------------------------------------------------------------ */
export function ReasonModal({ open, onClose, title, subtitle, label = "Reason / remarks", placeholder, required = true, confirmLabel = "Confirm", variant = "primary", loading, onConfirm, children, hint }) {
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  useEffect(() => { if (open) { setReason(""); setErr(""); } }, [open]);
  const submit = () => {
    if (required && !reason.trim()) { setErr("Please enter a reason."); return; }
    onConfirm(reason.trim());
    if (!loading) setReason("");
  };
  return (
    <Modal
      open={open}
      onClose={loading ? undefined : onClose}
      title={title}
      subtitle={subtitle}
      footer={<><Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button><Button variant={variant} onClick={submit} loading={loading}>{confirmLabel}</Button></>}
    >
      {children}
      <Textarea label={label} value={reason} onChange={(e) => { setReason(e.target.value); setErr(""); }} placeholder={placeholder} required={required} error={err} hint={hint} rows={3} />
    </Modal>
  );
}

export function ErrorBanner({ error, onRetry }) {
  if (!error) return null;
  const text = typeof error === "string" ? error : error.message || "Something went wrong.";
  return (
    <div className="banner banner-danger mb-2" role="alert">
      <Icon name="alertCircle" />
      <div className="grow"><strong>Request failed.</strong> {text.replace(/^GraphQL error:\s*/i, "")}</div>
      {onRetry && <Button size="sm" variant="outline" onClick={onRetry}>Retry</Button>}
    </div>
  );
}

export function Banner({ tone = "info", icon, children, actions }) {
  const ic = icon || (tone === "warn" ? "alertTriangle" : tone === "danger" ? "alertCircle" : tone === "success" ? "checkCircle" : "info");
  return (
    <div className={`banner banner-${tone}`}>
      <Icon name={ic} />
      <div className="grow">{children}</div>
      {actions}
    </div>
  );
}
