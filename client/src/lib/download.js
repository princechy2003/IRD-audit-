export function downloadCsv(type) {
  const a = document.createElement("a");
  a.href = `/api/export/${encodeURIComponent(type)}`;
  a.rel = "noopener";
  a.download = "";
  document.body.appendChild(a);
  a.click();
  a.remove();
}
