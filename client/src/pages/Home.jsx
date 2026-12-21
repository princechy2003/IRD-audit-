import { Link, useOutletContext } from "react-router-dom";
import { useQuery, gql } from "@apollo/client";
import { Icon } from "../components/Icons";
import VerifyPanel from "../components/VerifyPanel";

const HOME = gql`
  query PublicHome {
    publicStats { activeLicenses licensedDealers licensedImporters permitsIssued inspectionsCompleted complaintsResolved licenseTypes registeredVehicles }
    licenseTypes { id code name appliesTo description validityMonths baseFee requiresInspection }
    publicLicenses { id licenseNo status licenseTypeName appliesTo orgName orgType orgCity issuedAt expiresAt }
  }
`;

const AUDIENCES = [
  {
    icon: "badge", title: "Vehicle dealers", tag: "Dealer licence holders",
    text: "Apply for a Motor Vehicle Dealer Licence and run daily showroom operations in one place.",
    points: ["Licence application, renewal and amendment", "Vehicle stock with VIN register", "Sales, VAT invoice and RC tracking", "Service jobs, spare parts and purchasing", "Customers, leads and expenses"],
    cta: "Dealer workspace", href: "/login",
  },
  {
    icon: "ship", title: "Vehicle & parts importers", tag: "Importer registration holders",
    text: "Register as a vehicle importer and move each consignment from permit to customs release.",
    points: ["Motor Vehicle Importer Registration (MIR)", "Automotive Parts Importer Permit (PIP)", "LPCO-style import permit with CIF value", "Customs declaration, assessment and duty", "Vehicle receiving against permit quota"],
    cta: "Importer workspace", href: "/login",
  },
  {
    icon: "shield", title: "Regulator & public", tag: "TTRA officers and citizens",
    text: "Licence, inspect, investigate and publish a trusted public register of authorised traders.",
    points: ["Application and permit case management", "Inspection scheduling and findings", "Complaints, cases, sanctions and appeals", "Fee verification and receipting", "Immutable-style audit trail and exports"],
    cta: "Regulator workspace", href: "/login",
  },
];

const STEPS = [
  { n: "01", t: "Register your organisation", d: "Create a licensee account with your company registration and PAN / VAT details." },
  { n: "02", t: "Apply for a licence", d: "Choose a licence type, add directors, premises, documents and pay the application fee." },
  { n: "03", t: "Inspection & decision", d: "TTRA reviews the file, verifies the fee, inspects the premises and issues a decision." },
  { n: "04", t: "Operate & comply", d: "Request import permits, sell and register vehicles, and keep your licence in good standing." },
];

export default function Home() {
  const { settings } = useOutletContext() || {};
  const { data } = useQuery(HOME, { fetchPolicy: "cache-and-network", errorPolicy: "all" });
  const stats = data?.publicStats || {};
  const types = (data?.licenseTypes || []).filter((t) => t.isActive !== false);
  const licences = data?.publicLicenses || [];
  const recent = [...licences].filter((l) => l.status === "ACTIVE").slice(0, 3);
  const agency = settings?.agencyShort || "TTRA";

  return (
    <>
      <section className="hero">
        <div className="hero-inner">
          <div>
            <span className="hero-eyebrow"><span className="dot" /> {settings?.agencyName || "Trade & Transport Regulatory Authority"}</span>
            <h1>The national platform for <em>vehicle trade</em> licensing and import control.</h1>
            <p className="hero-lead">RegTrade 360 brings dealer licensing, importer registration, import permits, customs clearance, inspections and enforcement into one accountable system — built for {agency}, dealers, importers and the public.</p>
            <div className="hero-actions">
              <Link to="/apply" className="btn btn-accent btn-lg">Apply for a licence <Icon name="arrowRight" /></Link>
              <Link to="/register" className="btn btn-outline btn-lg"><Icon name="search" /> Search public register</Link>
            </div>
            <div className="hero-trust">
              <div className="hero-trust-item"><strong>{stats.activeLicenses ?? "—"}</strong><span>Active licences</span></div>
              <div className="hero-trust-item"><strong>{stats.licensedDealers ?? "—"}</strong><span>Licensed dealers</span></div>
              <div className="hero-trust-item"><strong>{stats.licensedImporters ?? "—"}</strong><span>Licensed importers</span></div>
              <div className="hero-trust-item"><strong>{stats.complaintsResolved ?? "—"}</strong><span>Complaints resolved</span></div>
            </div>
          </div>
          <VerifyPanel />
        </div>
      </section>

      <section className="section section-alt">
        <div className="section-inner">
          <div className="section-head center">
            <div className="eyebrow" style={{ justifyContent: "center" }}><span className="dot" /> One platform, three audiences</div>
            <h2>Built for the whole vehicle trade lifecycle</h2>
            <p>Each audience gets a focused workspace on the same register, workflow engine and audit trail.</p>
          </div>
          <div className="audience-grid">
            {AUDIENCES.map((a) => (
              <article className="feature-card" key={a.title}>
                <span className="feature-icon"><Icon name={a.icon} /></span>
                <div className="eyebrow" style={{ fontSize: "0.64rem" }}>{a.tag}</div>
                <h3>{a.title}</h3>
                <p>{a.text}</p>
                <ul className="feature-list">
                  {a.points.map((p) => <li key={p}><Icon name="check" /> {p}</li>)}
                </ul>
                <Link to={a.href} className="btn-link">Open {a.cta} <Icon name="arrowRight" /></Link>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="section-inner">
          <div className="section-head">
            <div className="eyebrow"><span className="dot" /> Licence catalogue</div>
            <h2>Licences and registrations we administer</h2>
            <p>Every licence type has its own eligibility rules, validity, fee and inspection requirement. Fees are indicative demonstration values in NPR.</p>
          </div>
          <div className="licence-type-grid">
            {types.map((t) => (
              <article className="type-card" key={t.id}>
                <span className="code">{t.code}</span>
                <h3>{t.name}</h3>
                <p>{t.description}</p>
                <div className="type-meta">
                  <div><strong>NPR {Number(t.baseFee || 0).toLocaleString("en-IN")}</strong><span>Base fee</span></div>
                  <div><strong>{t.validityMonths} months</strong><span>Validity</span></div>
                  <div><strong>{t.requiresInspection ? "Required" : "Not required"}</strong><span>Inspection</span></div>
                </div>
              </article>
            ))}
            {types.length === 0 && <p className="muted">Licence catalogue is loading…</p>}
          </div>
        </div>
      </section>

      <section className="section section-alt">
        <div className="section-inner">
          <div className="section-head">
            <div className="eyebrow"><span className="dot" /> How it works</div>
            <h2>From application to authorised trading</h2>
          </div>
          <div className="steps-grid">
            {STEPS.map((s) => (
              <div className="step-card" key={s.n}>
                <div className="step-num">{s.n}</div>
                <h3>{s.t}</h3>
                <p>{s.d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {recent.length > 0 && (
        <section className="section" style={{ paddingTop: 0 }}>
          <div className="section-inner">
            <div className="card">
              <div className="card-head">
                <div className="card-title-wrap">
                  <span className="card-title-icon"><Icon name="badge" /></span>
                  <div><h2 className="card-title">Recently verified in the public register</h2><p className="card-sub">The register lists every licence issued by {agency}, including expired, suspended and revoked licences.</p></div>
                </div>
                <Link to="/register" className="btn btn-outline btn-sm">View full register <Icon name="arrowRight" /></Link>
              </div>
              <div className="card-body">
                <div className="licence-card-grid">
                  {recent.map((l) => (
                    <div className="licence-card" key={l.id}>
                      <div className="lic-top">
                        <div><h3>{l.orgName}</h3><span className="lic-no">{l.licenseNo}</span></div>
                        <span className="badge badge-green">Active</span>
                      </div>
                      <p>{l.licenseTypeName}</p>
                      <div className="lic-expiry"><span>Issued {l.issuedAt ? String(l.issuedAt).slice(0, 10) : "—"}</span><span>Expires <strong>{l.expiresAt ? String(l.expiresAt).slice(0, 10) : "—"}</strong></span></div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      <section className="section" style={{ paddingTop: 0 }}>
        <div className="section-inner">
          <div className="public-cta">
            <div>
              <h2>Ready to trade? Start your application online.</h2>
              <p>Create an account, complete the application form and track every step from submission to licence issue. Public complaints are also accepted online and can be tracked with a reference number.</p>
            </div>
            <div className="button-row">
              <Link to="/apply" className="btn btn-accent btn-lg">Apply for a licence <Icon name="arrowRight" /></Link>
              <Link to="/complaints" className="btn btn-outline btn-lg"><Icon name="message" /> File a complaint</Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
