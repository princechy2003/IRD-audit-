import { useEffect, useState } from "react";
import { useQuery, useMutation, gql } from "@apollo/client";
import { useAuth } from "../../context/AuthContext";
import { Banner, Button, Card, DetailList, ErrorBanner, Input, Loading, PageHeader, Textarea, useToast } from "../../components/ui";
import { Icon } from "../../components/Icons";
import { can } from "../../lib/perms";

const SETTINGS = gql`
  query AgencySettings {
    publicSettings { agencyName agencyShort agencyTagline country currency currencySymbol supportEmail supportPhone address registerNotice environmentLabel paymentMode dataRetentionYears }
  }
`;
const SAVE = gql`
  mutation SaveSettings($input: SettingsInput!) {
    saveSettings(input: $input) { agencyName agencyTagline supportEmail supportPhone address registerNotice dataRetentionYears }
  }
`;

export default function Settings() {
  const { user } = useAuth();
  const canSave = can(user, "superAdmin");
  const toast = useToast();
  const { data, loading, error, refetch } = useQuery(SETTINGS, { fetchPolicy: "cache-and-network", errorPolicy: "all" });
  const s = data?.publicSettings;
  const [form, setForm] = useState({ agencyName: "", agencyTagline: "", supportEmail: "", supportPhone: "", address: "", registerNotice: "", dataRetentionYears: "7" });
  const [formError, setFormError] = useState("");
  const [save, { loading: saving }] = useMutation(SAVE);

  useEffect(() => {
    if (s) setForm({ agencyName: s.agencyName || "", agencyTagline: s.agencyTagline || "", supportEmail: s.supportEmail || "", supportPhone: s.supportPhone || "", address: s.address || "", registerNotice: s.registerNotice || "", dataRetentionYears: s.dataRetentionYears || "7" });
  }, [s]);

  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setFormError(""); };

  const submit = async (e) => {
    e.preventDefault();
    setFormError("");
    if (form.agencyName.trim().length < 3) { setFormError("Agency name is required."); return; }
    if (form.supportEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.supportEmail.trim())) { setFormError("Enter a valid support email address."); return; }
    if (!/^[1-9][0-9]?$/.test(form.dataRetentionYears.trim())) { setFormError("Data retention must be a whole number of years between 1 and 99."); return; }
    try {
      await save({ variables: { input: { agencyName: form.agencyName.trim(), agencyTagline: form.agencyTagline.trim(), supportEmail: form.supportEmail.trim(), supportPhone: form.supportPhone.trim(), address: form.address.trim(), registerNotice: form.registerNotice.trim(), dataRetentionYears: form.dataRetentionYears.trim() } } });
      toast.success("Agency portal settings updated.");
      refetch();
    } catch (err) { setFormError((err.message || "Could not save settings.").replace(/^GraphQL error:\s*/i, "")); }
  };

  if (loading && !s) return <><PageHeader eyebrow="Administration" title="Portal settings" /><Loading /></>;
  if (error && !s) return <><PageHeader eyebrow="Administration" title="Portal settings" /><ErrorBanner error={error} onRetry={() => refetch()} /></>;

  return (
    <>
      <PageHeader eyebrow="Administration" title="Portal & regulatory settings" subtitle="Agency identity shown across the public portal and workspaces, public register notice, contact details and the records retention policy." />

      {!canSave && <div className="alert-stack"><Banner tone="info" icon="lock"><strong>Read-only.</strong> Only a super administrator can change portal settings. The values below are shown as they appear to the public.</Banner></div>}

      <div className="grid grid-2-1">
        <Card title="Agency profile & notices" subtitle="These values are read by the public portal, the login page, the public register and every generated document." icon="settings">
          {formError && <ErrorBanner error={formError} />}
          <form onSubmit={submit} noValidate>
            <div className="field-row">
              <Input label="Agency name" required value={form.agencyName} onChange={set("agencyName")} disabled={!canSave} maxLength={180} />
              <Input label="Public register notice" value={form.registerNotice} onChange={set("registerNotice")} disabled={!canSave} placeholder="Short notice shown on the public register page" maxLength={600} hint="Use the public register notice to explain how to read licence statuses." />
            </div>
            <Textarea label="Agency tagline" rows={2} value={form.agencyTagline} onChange={set("agencyTagline")} disabled={!canSave} placeholder="One sentence describing the Authority's regulatory role." maxLength={400} />
            <div className="field-row">
              <Input label="Support email" type="email" value={form.supportEmail} onChange={set("supportEmail")} disabled={!canSave} placeholder="support@ttra.gov.np" maxLength={180} />
              <Input label="Support phone" value={form.supportPhone} onChange={set("supportPhone")} disabled={!canSave} placeholder="+977 1 XXXXXXX" maxLength={60} />
            </div>
            <Input label="Office address" value={form.address} onChange={set("address")} disabled={!canSave} placeholder="Street, city, Nepal" maxLength={300} />
            <Input label="Records retention period (years)" required value={form.dataRetentionYears} onChange={set("dataRetentionYears")} disabled={!canSave} placeholder="7" maxLength={2} hint="Published on the public footer. A whole number from 1 to 99. Production retention must follow the National Archives and records law." />
            {canSave && <div className="form-actions"><Button type="submit" variant="primary" icon="save" loading={saving}>Save settings</Button></div>}
          </form>
        </Card>

        <div className="stack">
          <Card title="Deployment profile" subtitle="Read-only technical settings from the server environment" icon="lock">
            <DetailList cols={1} items={[
              { label: "Environment label", value: s?.environmentLabel || "Demonstration environment" },
              { label: "Payment mode", value: s?.paymentMode === "demo" ? "demo — simulated gateway, no real money" : s?.paymentMode || "—" },
              { label: "Country / currency", value: `${s?.country || "Nepal"} · ${s?.currency || "NPR"} (${s?.currencySymbol || "Rs."})` },
              { label: "Agency short name", value: s?.agencyShort || "TTRA" },
            ]} />
            <div className="inline-note mt-2">These values come from server settings and environment variables. Changing payment mode to a live gateway requires server-side integration and secrets; it is not editable in the browser.</div>
          </Card>
          <Card title="Security controls active in this build" icon="shield">
            <ul className="check-list">
              <li className="check-item check-ok"><Icon name="checkCircle" /> <span>Server-side sessions, hashed tokens, HttpOnly SameSite=Strict cookie</span></li>
              <li className="check-item check-ok"><Icon name="checkCircle" /> <span>bcrypt password hashing and 12-character password policy</span></li>
              <li className="check-item check-ok"><Icon name="checkCircle" /> <span>Account lockout after five failed attempts for 15 minutes</span></li>
              <li className="check-item check-ok"><Icon name="checkCircle" /> <span>Role checks and organisation scoping on every resolver</span></li>
              <li className="check-item check-ok"><Icon name="checkCircle" /> <span>Helmet security headers, CSP, same-origin CORS and rate limits</span></li>
              <li className="check-item check-ok"><Icon name="checkCircle" /> <span>Upload validation by magic bytes and stored file name randomisation</span></li>
              <li className="check-item check-ok"><Icon name="checkCircle" /> <span>Audit trail for security, regulatory, finance and document events</span></li>
              <li className="check-item check-no"><Icon name="alertCircle" /> <span>Not yet included: real MFA, external identity, e-signature, independent penetration test</span></li>
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
