function camelKey(key) {
  return String(key).replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());
}

export function camelize(row) {
  if (!row) return row;
  const out = {};
  for (const [k, v] of Object.entries(row)) out[camelKey(k)] = v;
  return out;
}

export function camelizeAll(rows) {
  return (rows || []).map(camelize);
}

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

export function mapLicense(row) {
  const out = camelize(row);
  if (out.status === "ACTIVE" && out.expiresAt && String(out.expiresAt).slice(0, 10) < todayStr()) {
    out.status = "EXPIRED";
  }
  return out;
}

export function mapUser(row) {
  return camelize(row);
}
