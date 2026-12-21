const ROLE_LABELS = {
  SUPER_ADMIN: "Super Administrator",
  LICENSING_OFFICER: "Licensing Officer",
  INSPECTOR: "Inspector",
  ENFORCEMENT_OFFICER: "Enforcement Officer",
  FINANCE_OFFICER: "Finance Officer",
  LICENSEE_ADMIN: "Licensee Administrator",
  LICENSEE_STAFF: "Licensee Staff",
};

const REGULATOR_ROLES = ["SUPER_ADMIN", "LICENSING_OFFICER", "INSPECTOR", "ENFORCEMENT_OFFICER", "FINANCE_OFFICER"];

export function isRegulator(user) {
  return !!user && REGULATOR_ROLES.includes(user.role);
}

export function roleLabel(role) {
  return ROLE_LABELS[role] || humanize(role);
}

function humanize(value) {
  if (value === null || value === undefined) return "—";
  const s = String(value);
  if (!s) return "—";
  return s
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .replace(/\bEv\b/g, "EV");
}

export function money(value, decimals = 0) {
  const n = Number(value || 0);
  return `Rs. ${n.toLocaleString("en-IN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
}

function compactMoney(value) {
  const n = Number(value || 0);
  if (Math.abs(n) >= 10000000) return `Rs. ${(n / 10000000).toFixed(2)} Cr`;
  if (Math.abs(n) >= 100000) return `Rs. ${(n / 100000).toFixed(2)} L`;
  return money(n);
}

export function formatDate(value) {
  if (!value) return "—";
  const s = String(value).slice(0, 10);
  const d = new Date(`${s}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return s;
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}

export function formatDateTime(value) {
  if (!value) return "—";
  let s = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(s)) s = s.replace(" ", "T") + "Z";
  else if (/^\d{4}-\d{2}-\d{2}$/.test(s)) s = `${s}T00:00:00Z`;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function initials(name) {
  return String(name || "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
}

/* Aliases used across pages */
export const fmtDate = formatDate;
export const fmtDateTime = formatDateTime;
export const fmtMoney = money;
export const titleCase = humanize;

export function formatCurrency(value, opts = {}) {
  return opts.compact ? compactMoney(value) : money(value, opts.decimals ?? 2);
}

export function fmtFileSize(bytes) {
  const n = Number(bytes || 0);
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} B`;
}
