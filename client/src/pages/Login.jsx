import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useMutation, gql } from "@apollo/client";
import { useAuth, homeFor } from "../context/AuthContext";
import { Brand } from "../components/PublicLayout";
import { Icon } from "../components/Icons";
import { Button, ErrorBanner, Input } from "../components/ui";

const LOGIN = gql`
  mutation Login($email: String!, $password: String!) {
    login(email: $email, password: $password) {
      user { id email fullName role orgId orgName }
      org { id legalName tradeName orgType status }
    }
  }
`;

const DEMO_ACCOUNTS = [
  { group: "Regulator", items: [
    { label: "Super Administrator", email: "admin@ttra.gov.np", password: "Admin@12345678", note: "Full TTRA oversight" },
    { label: "Licensing Officer", email: "licensing@ttra.gov.np", password: "Officer@12345678", note: "Applications, permits" },
    { label: "Inspector", email: "inspector@ttra.gov.np", password: "Officer@12345678", note: "Inspections" },
    { label: "Enforcement Officer", email: "enforcement@ttra.gov.np", password: "Officer@12345678", note: "Complaints, cases" },
    { label: "Finance Officer", email: "finance@ttra.gov.np", password: "Officer@12345678", note: "Payments, fees" },
  ] },
  { group: "Licensees", items: [
    { label: "Alfa Green EV — admin", email: "admin@alfagreen.com.np", password: "Dealer@12345678", note: "Dealer · rich demo data" },
    { label: "Alfa Green EV — staff", email: "ops@alfagreen.com.np", password: "Dealer@12345678", note: "Limited staff access" },
    { label: "Himalayan Motors — admin", email: "admin@himalayanmotors.com.np", password: "Dealer@12345678", note: "Dealer + importer" },
    { label: "Everest Imports — admin", email: "admin@everestimports.com.np", password: "Dealer@12345678", note: "Importer · permits" },
    { label: "Sunrise EV — admin", email: "admin@sunriseev.com.np", password: "Dealer@12345678", note: "App ready to approve" },
    { label: "Lumbini Motors — admin", email: "admin@lumbinimotors.com.np", password: "Dealer@12345678", note: "Suspended · appeal" },
    { label: "Nepal Prestige — admin", email: "admin@prestigemotors.com.np", password: "Dealer@12345678", note: "Info requested" },
    { label: "Kathmandu Auto Gallery", email: "admin@kathmanduautogallery.com.np", password: "Dealer@12345678", note: "New applicant" },
  ] },
];

export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const { refresh } = useAuth();
  const [email, setEmail] = useState(location.state?.email || "");
  const [password, setPassword] = useState(location.state?.password || "");
  const [showPw, setShowPw] = useState(false);
  const [formError, setFormError] = useState("");
  const [login, { loading }] = useMutation(LOGIN);

  const doLogin = async (em, pw) => {
    setFormError("");
    try {
      const res = await login({ variables: { email: em, password: pw } });
      const user = res.data?.login?.user;
      await refresh();
      const from = location.state?.from;
      const home = homeFor(user);
      navigate(from && from.startsWith(home) ? from : home, { replace: true });
    } catch (err) {
      setFormError((err.message || "Sign-in failed.").replace(/^GraphQL error:\s*/i, ""));
    }
  };

  const submit = (e) => {
    e.preventDefault();
    if (!email.trim() || !password) { setFormError("Enter your email and password."); return; }
    doLogin(email.trim().toLowerCase(), password);
  };

  const quick = (acct) => {
    setEmail(acct.email);
    setPassword(acct.password);
    doLogin(acct.email, acct.password);
  };

  return (
    <div className="login-page">
      <section className="login-art">
        <Brand light />
        <div>
          <h1>One system for <em>licensing, imports</em> and compliance.</h1>
          <p>RegTrade 360 connects vehicle dealers, importers and the Trade &amp; Transport Regulatory Authority in a single controlled workflow.</p>
          <div className="login-points">
            <div className="login-point"><Icon name="badge" /><span>Licence applications, inspections, renewals and conditions with a full decision trail.</span></div>
            <div className="login-point"><Icon name="ship" /><span>Import permits linked to customs declaration, assessment, duty and release.</span></div>
            <div className="login-point"><Icon name="car" /><span>Vehicle stock, sales, VAT invoices and registration tracking for every dealer.</span></div>
            <div className="login-point"><Icon name="shield" /><span>Complaints, enforcement cases, appeals, penalties and audited access.</span></div>
          </div>
        </div>
        <p style={{ fontSize: "0.78rem", color: "#8fa697" }}>Demonstration environment · Not a live government service · Session cookies are HttpOnly and SameSite=Strict</p>
      </section>

      <section className="login-panel">
        <div className="login-card">
          <div className="row" style={{ justifyContent: "space-between", marginBottom: 14 }}>
            <Link to="/" className="btn-link"><Icon name="arrowLeft" /> Back to public portal</Link>
            <span className="badge badge-green">Secure sign-in</span>
          </div>
          <h2>Sign in to your workspace</h2>
          <p>Use a regulator or licensee account. Accounts lock for 15 minutes after five failed attempts.</p>

          <div className="login-form-box">
            {formError && <ErrorBanner error={formError} />}
            <form onSubmit={submit} noValidate>
              <Input label="Email address" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@organisation.gov.np" required />
              <div className="field">
                <label htmlFor="login-password">Password<span className="req">*</span></label>
                <div style={{ position: "relative" }}>
                  <input id="login-password" type={showPw ? "text" : "password"} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Enter your password" required style={{ paddingRight: 44 }} />
                  <button type="button" onClick={() => setShowPw((v) => !v)} aria-label={showPw ? "Hide password" : "Show password"} style={{ position: "absolute", right: 6, top: "50%", transform: "translateY(-50%)", width: 34, height: 34, display: "grid", placeItems: "center", color: "var(--muted)" }}>
                    <Icon name="eye" size={17} />
                  </button>
                </div>
              </div>
              <Button type="submit" variant="primary" className="btn-block btn-lg" loading={loading} icon="lock">Sign in securely</Button>
            </form>
            <p className="demo-note" style={{ textAlign: "center", marginTop: 12 }}>
              New dealer or importer? <Link to="/apply" className="btn-link">Register your organisation</Link>
            </p>
          </div>

          <div className="demo-box">
            <div className="demo-box-head">
              <span className="demo-box-title">Demo accounts — click to sign in</span>
              <span className="badge badge-amber">Demo data</span>
            </div>
            {DEMO_ACCOUNTS.map((g) => (
              <div key={g.group} style={{ marginBottom: 10 }}>
                <div className="field-label" style={{ marginBottom: 5 }}>{g.group}</div>
                <div className="demo-grid">
                  {g.items.map((a) => (
                    <button key={a.email} type="button" className="demo-btn" onClick={() => quick(a)} disabled={loading} title={`${a.email} · ${a.note}`}>
                      <strong>{a.label}</strong>
                      <span>{a.note}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <p className="demo-note">All demonstration accounts use shared passwords shown on the card. Regulator super admin: <strong>admin@ttra.gov.np</strong> / <strong>Admin@12345678</strong>.</p>
          </div>
        </div>
      </section>
    </div>
  );
}
