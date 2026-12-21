import { useEffect, useRef, useState } from "react";
import { useLazyQuery, gql } from "@apollo/client";
import { Icon } from "./Icons";
import { Button } from "./ui";
import { fmtDate, titleCase } from "../lib/format";

const VERIFY_LICENSE = gql`
  query VerifyLicense($licenseNo: String!) {
    verifyLicense(licenseNo: $licenseNo) {
      found valid message
      license {
        id licenseNo status licenseTypeName appliesTo orgName orgType issuedAt expiresAt conditions statusReason
      }
      org { id legalName tradeName orgType city province }
    }
  }
`;

export default function VerifyPanel({ dark = true, sampleNumbers, initialNumber = "" }) {
  const [number, setNumber] = useState(initialNumber || "");
  const [verify, { data, loading, error }] = useLazyQuery(VERIFY_LICENSE, { fetchPolicy: "network-only" });
  const [searched, setSearched] = useState(false);
  const auto = useRef(false);
  useEffect(() => {
    if (initialNumber && !auto.current) {
      auto.current = true;
      setNumber(initialNumber);
      setSearched(true);
      verify({ variables: { licenseNo: initialNumber.trim().toUpperCase() } });
    }
  }, [initialNumber, verify]);
  const res = data?.verifyLicense;
  const lic = res?.license;
  const org = res?.org;

  const run = (value) => {
    const n = String(value || "").trim().toUpperCase();
    if (!n) return;
    setSearched(true);
    verify({ variables: { licenseNo: n } });
  };
  const submit = (e) => { e.preventDefault(); run(number); };
  const samples = sampleNumbers || ["TTRA-MDL-2026-0001", "TTRA-MIR-2026-0001"];

  return (
    <div className={dark ? "verify-card" : ""}>
      {dark && (
        <>
          <h2>Verify a licence</h2>
          <p>Check a dealer, importer or workshop licence in the TTRA register before you trade.</p>
        </>
      )}
      <form className="verify-form" onSubmit={submit}>
        <input value={number} onChange={(e) => setNumber(e.target.value)} placeholder="Licence number, e.g. TTRA-MDL-2026-0001" aria-label="Licence number" autoComplete="off" spellCheck="false" />
        <Button type="submit" variant="accent" loading={loading} icon="shield">Verify</Button>
      </form>

      {error && (
        <div className="verify-result invalid" role="alert">
          <div className="verify-result-head"><Icon name="alertCircle" /> Verification failed</div>
          {error.message.replace(/^GraphQL error:\s*/i, "")}
        </div>
      )}

      {searched && res && (
        <div className={`verify-result ${res.valid ? "valid" : "invalid"} fade-in`} role="status" aria-live="polite">
          <div className="verify-result-head">
            <Icon name={res.valid ? "checkCircle" : res.found ? "ban" : "alertCircle"} />
            {res.found ? `${lic.licenseNo} — ${res.valid ? "Valid licence" : `Licence ${titleCase(lic.status)}`}` : "Licence not found"}
          </div>
          <div>{res.message}</div>
          {res.found && lic && (
            <div className="verify-meta">
              <div><span>Licence holder</span><strong>{lic.orgName}</strong></div>
              <div><span>Trading name</span><strong>{org?.tradeName || "—"}</strong></div>
              <div><span>Licence type</span><strong>{lic.licenseTypeName}</strong></div>
              <div><span>Status</span><strong>{titleCase(lic.status)}</strong></div>
              <div><span>Issued</span><strong>{fmtDate(lic.issuedAt)}</strong></div>
              <div><span>Expires</span><strong>{fmtDate(lic.expiresAt)}</strong></div>
              <div><span>Location</span><strong>{[org?.city, org?.province].filter(Boolean).join(", ") || "—"}</strong></div>
              <div><span>Authorised for</span><strong>{titleCase(lic.appliesTo || lic.orgType || "—")}</strong></div>
            </div>
          )}
        </div>
      )}

      {!searched && (
        <div className="verify-hint">
          Try a demo licence:{" "}
          {samples.map((s) => (
            <code key={s} onClick={() => { setNumber(s); run(s); }} style={{ marginRight: 6 }}>{s}</code>
          ))}
        </div>
      )}
    </div>
  );
}
