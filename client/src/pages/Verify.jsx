import { Link, useSearchParams } from "react-router-dom";
import VerifyPanel from "../components/VerifyPanel";
import { Icon } from "../components/Icons";

const TIPS = [
  { icon: "search", t: "Match the number exactly", d: "The licence number on the certificate or premises display must match the register entry, including the year and sequence." },
  { icon: "shield", t: "Check the scope of trade", d: "A dealer licence does not authorise imports. A parts importer permit does not authorise vehicle sales. Check the licence type." },
  { icon: "alertTriangle", t: "Check the status and expiry", d: "Only an Active licence that has not expired authorises trading. Suspended and revoked holders may not trade." },
];

export default function Verify() {
  const [params] = useSearchParams();
  const initial = params.get("no") || "";
  return (
    <div className="public-page">
      <div className="public-page-head">
        <div className="eyebrow"><span className="dot" /> Licence verification</div>
        <h1>Verify a dealer, importer or workshop licence</h1>
        <p>Enter a licence number to check its status in the official register maintained by the Trade &amp; Transport Regulatory Authority. Verification is free and does not require an account.</p>
      </div>

      <div className="verify-page-card">
        <h2 style={{ fontSize: "1.25rem" }}>Enter a licence number</h2>
        <p>You can copy the number from a licence certificate, a sales invoice or a premises display.</p>
        <VerifyPanel dark={false} initialNumber={initial} />
      </div>

      <div className="verify-tips">
        {TIPS.map((t) => (
          <div className="verify-tip" key={t.t}>
            <Icon name={t.icon} />
            <div><strong>{t.t}</strong><p>{t.d}</p></div>
          </div>
        ))}
      </div>

      <div className="mt-4">
        <Link to="/register" className="btn btn-outline"><Icon name="list" /> Browse the full public register</Link>
      </div>
    </div>
  );
}
