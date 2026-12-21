import { useState } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";
import { useQuery, gql } from "@apollo/client";
import { useAuth } from "../context/AuthContext";
import { Icon } from "./Icons";

const PUBLIC_SETTINGS = gql`
  query PublicSettings {
    publicSettings {
      agencyName agencyShort agencyTagline country currency currencySymbol supportEmail supportPhone address registerNotice environmentLabel paymentMode dataRetentionYears
    }
  }
`;

export function Brand({ light = false }) {
  return (
    <Link to="/" className="brand" aria-label="RegTrade 360 home">
      <span className="brand-mark">R3</span>
      <span className="brand-text">
        <span className="brand-name" style={light ? { color: "#fff" } : undefined}>RegTrade <span>360</span></span>
        <span className="brand-sub" style={light ? { color: "#9eb5a6" } : undefined}>Licensing · Imports · Compliance</span>
      </span>
    </Link>
  );
}

const NAV = [
  { to: "/", label: "Home", end: true },
  { to: "/register", label: "Public register" },
  { to: "/verify", label: "Verify licence" },
  { to: "/complaints", label: "Complaints" },
];

export default function PublicLayout() {
  const [open, setOpen] = useState(false);
  const { user, isRegulator } = useAuth();
  const { data } = useQuery(PUBLIC_SETTINGS, { fetchPolicy: "cache-first", errorPolicy: "all" });
  const s = data?.publicSettings || {};
  const year = new Date().getFullYear();

  return (
    <div className="public-shell">
      <a href="#main" className="skip-link">Skip to content</a>
      <div className="demo-ribbon">
        <strong>{s.environmentLabel || "Demonstration environment"}</strong> — RegTrade 360 is a demonstration build for the {s.agencyName || "Trade & Transport Regulatory Authority (TTRA)"}. It is not a live government service.
      </div>
      <header className="public-header">
        <div className="public-header-inner">
          <Brand />
          <nav className="public-nav" aria-label="Main navigation">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => (isActive ? "active" : "")}>{n.label}</NavLink>
            ))}
          </nav>
          <div className="public-header-actions">
            {user ? (
              <Link className="btn btn-primary btn-sm" to={isRegulator ? "/regulator" : "/app"}>Open workspace <Icon name="arrowRight" size={14} /></Link>
            ) : (
              <>
                <Link className="btn btn-ghost btn-sm" to="/login">Sign in</Link>
                <Link className="btn btn-primary btn-sm" to="/apply">Apply for a licence</Link>
              </>
            )}
            <button className="btn btn-outline btn-sm btn-icon mobile-toggle" onClick={() => setOpen((v) => !v)} aria-label="Toggle navigation" aria-expanded={open}>
              <Icon name={open ? "x" : "menu"} />
            </button>
          </div>
        </div>
        {open && (
          <nav className="mobile-nav-panel" aria-label="Mobile navigation">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end} onClick={() => setOpen(false)} className={({ isActive }) => (isActive ? "active" : "")}>{n.label}</NavLink>
            ))}
            <NavLink to="/apply" onClick={() => setOpen(false)} className={({ isActive }) => (isActive ? "active" : "")}>Apply for a licence</NavLink>
            {!user && <NavLink to="/login" onClick={() => setOpen(false)} className={({ isActive }) => (isActive ? "active" : "")}>Sign in</NavLink>}
          </nav>
        )}
      </header>

      <main id="main" style={{ flex: 1 }}>
        <Outlet context={{ settings: s }} />
      </main>

      <footer className="site-footer">
        <div className="footer-inner">
          <div>
            <Brand light />
            <p>{s.agencyTagline || "One connected platform for vehicle dealer licensing, importer permits, customs clearance, inspections and enforcement."}</p>
          </div>
          <div>
            <div className="footer-title">Public services</div>
            <div className="footer-links">
              <Link to="/register">Public register of licensees</Link>
              <Link to="/verify">Verify a licence</Link>
              <Link to="/complaints">Submit or track a complaint</Link>
              <Link to="/apply">Apply for a licence</Link>
            </div>
          </div>
          <div>
            <div className="footer-title">Workspaces</div>
            <div className="footer-links">
              <Link to="/login">Licensee workspace</Link>
              <Link to="/login">Regulator workspace</Link>
              <Link to="/">System overview</Link>
            </div>
          </div>
          <div>
            <div className="footer-title">Contact the Authority</div>
            <div className="footer-links">
              {s.address && <span>{s.address}</span>}
              {s.supportEmail && <a href={`mailto:${s.supportEmail}`}>{s.supportEmail}</a>}
              {s.supportPhone && <span>{s.supportPhone}</span>}
              <span>{s.country || "Nepal"}</span>
            </div>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© {year} {s.agencyShort || "TTRA"} · RegTrade 360 demonstration build. Not a certified production system.</span>
          <span>Data retention policy: {s.dataRetentionYears || "7"} years · Currency: {s.currency || "NPR"}</span>
        </div>
      </footer>
    </div>
  );
}
