import { useId } from "react";

const PALETTE = ["#236045", "#c08a3e", "#2f6fa8", "#b43a2d", "#63439f", "#0f7b71", "#7fb39a", "#8a8f7c", "#d9a85c", "#1c4b37"];

export function AreaChart({ data = [], height = 200, valueFormatter = (v) => v, color = "#236045" }) {
  const gid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const w = 560, h = height, padL = 44, padR = 12, padT = 14, padB = 28;
  if (!data.length) return <div className="chart-empty">No chart data.</div>;
  const max = Math.max(1, ...data.map((d) => Number(d.value) || 0));
  const niceMax = Math.ceil(max / 4) * 4 || 4;
  const innerW = w - padL - padR, innerH = h - padT - padB;
  const stepX = data.length > 1 ? innerW / (data.length - 1) : 0;
  const pts = data.map((d, i) => [padL + (data.length > 1 ? i * stepX : innerW / 2), padT + innerH - ((Number(d.value) || 0) / niceMax) * innerH]);
  const line = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ");
  const area = `${line} L ${pts[pts.length - 1][0].toFixed(1)} ${padT + innerH} L ${pts[0][0].toFixed(1)} ${padT + innerH} Z`;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => niceMax * t);
  const labelEvery = Math.ceil(data.length / 6);
  return (
    <div className="chart-box">
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Trend chart">
        <defs>
          <linearGradient id={`g${gid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.26" />
            <stop offset="100%" stopColor={color} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {ticks.map((t, i) => {
          const y = padT + innerH - (t / niceMax) * innerH;
          return (
            <g key={i}>
              <line x1={padL} x2={w - padR} y1={y} y2={y} stroke="#e7e4da" strokeDasharray={i === 0 ? "0" : "3 4"} />
              <text x={padL - 7} y={y + 3} textAnchor="end" fontSize="8.5" fill="#8a958c">{compact(t)}</text>
            </g>
          );
        })}
        <path d={area} fill={`url(#g${gid})`} />
        <path d={line} fill="none" stroke={color} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
        {pts.map((p, i) => (
          <g key={i}>
            <circle cx={p[0]} cy={p[1]} r="3.4" fill="#fff" stroke={color} strokeWidth="2" />
            <circle cx={p[0]} cy={p[1]} r="11" fill="transparent"><title>{`${data[i].label}: ${valueFormatter(data[i].value)}`}</title></circle>
            {(i % labelEvery === 0 || i === data.length - 1) && (
              <text x={p[0]} y={h - 8} textAnchor="middle" fontSize="8.5" fill="#718176">{data[i].label}</text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}

function compact(n) {
  if (n >= 1e7) return `${(n / 1e7).toFixed(1)}Cr`;
  if (n >= 1e5) return `${(n / 1e5).toFixed(1)}L`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(0)}k`;
  return String(Math.round(n));
}

export function DonutChart({ data = [], size = 168, thickness = 24, centerLabel, centerValue, legend = true, valueFormatter = (v) => v }) {
  const total = data.reduce((s, d) => s + (Number(d.value) || 0), 0);
  if (!data.length || total === 0) return <div className="chart-empty">No chart data.</div>;
  const r = (size - thickness) / 2, c = 2 * Math.PI * r, cx = size / 2;
  let offset = 0;
  return (
    <div className="chart-box">
      <div style={{ display: "flex", alignItems: "center", gap: 20, flexWrap: "wrap" }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ flexShrink: 0, width: size, height: size }} role="img" aria-label="Donut chart">
          <g transform={`rotate(-90 ${cx} ${cx})`}>
            <circle cx={cx} cy={cx} r={r} fill="none" stroke="#eeece5" strokeWidth={thickness} />
            {data.map((d, i) => {
              const val = Number(d.value) || 0;
              const frac = val / total;
              const len = frac * c;
              const el = (
                <circle key={d.label ?? i} cx={cx} cy={cx} r={r} fill="none" stroke={d.color || PALETTE[i % PALETTE.length]} strokeWidth={thickness} strokeDasharray={`${Math.max(0, len - 1.5)} ${c - Math.max(0, len - 1.5)}`} strokeDashoffset={-offset}>
                  <title>{`${d.label}: ${valueFormatter(val)}`}</title>
                </circle>
              );
              offset += len;
              return el;
            })}
          </g>
          {(centerValue !== undefined || centerLabel) && (
            <>
              <text x={cx} y={cx - 1} textAnchor="middle" fontSize="21" fontFamily="DM Serif Display, Georgia, serif" fill="#16231b">{centerValue}</text>
              {centerLabel && <text x={cx} y={cx + 15} textAnchor="middle" fontSize="8.5" fill="#718176" letterSpacing="0.06em">{String(centerLabel).toUpperCase()}</text>}
            </>
          )}
        </svg>
        {legend && (
          <div className="chart-legend" style={{ flexDirection: "column", gap: 7, marginTop: 0, flex: 1, minWidth: 130 }}>
            {data.map((d, i) => (
              <div className="legend-item" key={d.label ?? i} style={{ justifyContent: "space-between", width: "100%" }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                  <span className="legend-dot" style={{ background: d.color || PALETTE[i % PALETTE.length] }} />
                  {d.label}
                </span>
                <strong style={{ color: "var(--ink)" }}>{valueFormatter(Number(d.value) || 0)}</strong>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function HBars({ data = [], valueFormatter = (v) => v }) {
  if (!data.length) return <div className="chart-empty">No data.</div>;
  const max = Math.max(1, ...data.map((d) => Number(d.value) || 0));
  return (
    <div className="hbar-list">
      {data.map((d, i) => (
        <div className="hbar" key={d.label ?? i}>
          <span className="hbar-label" title={d.label}>{d.label}</span>
          <span className="hbar-track"><span className="hbar-fill" style={{ width: `${Math.max(2, ((Number(d.value) || 0) / max) * 100)}%`, background: d.color || undefined }} /></span>
          <span className="hbar-val">{valueFormatter(d.value)}</span>
        </div>
      ))}
    </div>
  );
}

