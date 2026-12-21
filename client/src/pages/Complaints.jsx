import { useState } from "react";
import { useMutation, useLazyQuery, useQuery, gql } from "@apollo/client";
import { useOutletContext } from "react-router-dom";
import { Icon } from "../components/Icons";
import { Button, ErrorBanner, Input, Select, StatusBadge, Textarea } from "../components/ui";
import { fmtDateTime } from "../lib/format";

const ORGS = gql`query PublicLicensedOrgs { publicLicenses { id orgName licenseNo status } }`;

const SUBMIT = gql`
  mutation SubmitComplaint($input: ComplaintInput!) {
    submitPublicComplaint(input: $input) { referenceNo message }
  }
`;

const TRACK = gql`
  query TrackComplaint($referenceNo: String!, $email: String!) {
    trackComplaint(referenceNo: $referenceNo, email: $email) {
      referenceNo subject status priority createdAt updatedAt
    }
  }
`;

const CATEGORIES = [
  { value: "UNLICENSED_TRADING", label: "Trading without a licence" },
  { value: "FRAUD_OR_MISREPRESENTATION", label: "Fraud or false documents" },
  { value: "PRICING_OR_REFUND", label: "Pricing, deposit or refund dispute" },
  { value: "WARRANTY_OR_SERVICE", label: "Warranty or service dispute" },
  { value: "VEHICLE_SAFETY", label: "Vehicle safety or odometer / VIN tampering" },
  { value: "IMPORT_VIOLATION", label: "Illegal import or customs violation" },
  { value: "OTHER", label: "Other" },
];

const EMPTY = { complainantName: "", email: "", phone: "", orgId: "", subject: "", category: "UNLICENSED_TRADING", description: "" };

export default function Complaints() {
  const { settings } = useOutletContext() || {};
  const [form, setForm] = useState(EMPTY);
  const [submitted, setSubmitted] = useState(null);
  const [formError, setFormError] = useState("");
  const [trackRef, setTrackRef] = useState("");
  const [trackEmail, setTrackEmail] = useState("");
  const [trackError, setTrackError] = useState("");

  const { data: orgData } = useQuery(ORGS, { fetchPolicy: "cache-first", errorPolicy: "all" });
  const orgs = [];
  const seen = new Set();
  for (const l of orgData?.publicLicenses || []) {
    if (l.orgName && !seen.has(l.orgId || l.orgName)) { seen.add(l.orgId || l.orgName); orgs.push({ value: l.orgId || l.orgName, label: l.orgName }); }
  }
  const [submit, { loading }] = useMutation(SUBMIT);
  const [track, { data: trackData, loading: tracking, error: trackQueryError }] = useLazyQuery(TRACK, { fetchPolicy: "network-only" });
  const [trackSearch] = useState(null);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const onSubmit = async (e) => {
    e.preventDefault();
    setFormError("");
    if (!form.complainantName.trim() || form.complainantName.trim().length < 2) { setFormError("Enter your full name."); return; }
    if (!form.email.trim() && !form.phone.trim()) { setFormError("Enter an email address or a phone number so we can contact you."); return; }
    if (form.subject.trim().length < 5) { setFormError("Enter a short subject (at least 5 characters)."); return; }
    if (form.description.trim().length < 20) { setFormError("Describe the complaint in at least 20 characters."); return; }
    try {
      const input = { ...form, orgId: form.orgId || null };
      const res = await submit({ variables: { input } });
      setSubmitted(res.data?.submitPublicComplaint);
      setTrackRef(res.data?.submitPublicComplaint?.referenceNo || "");
      setTrackEmail(form.email);
      setForm(EMPTY);
    } catch (err) {
      setFormError((err.message || "Complaint could not be submitted.").replace(/^GraphQL error:\s*/i, ""));
    }
  };

  const onTrack = (e) => {
    e.preventDefault();
    setTrackError("");
    if (!trackRef.trim() || !trackEmail.trim()) { setTrackError("Enter the reference number and the email address used in the complaint."); return; }
    track({ variables: { referenceNo: trackRef.trim(), email: trackEmail.trim() } });
  };

  const tracked = trackData?.trackComplaint;

  return (
    <div className="public-page">
      <div className="public-page-head">
        <div className="eyebrow"><span className="dot" /> Public complaints</div>
        <h1>Report an unlicensed trader or a vehicle trade problem</h1>
        <p>The Authority investigates complaints about unlicensed vehicle trading, false documents, import violations and consumer disputes. You will receive a reference number to track the complaint.</p>
      </div>

      <div className="two-col-public">
        <div className="public-card">
          {submitted ? (
            <div className="result-panel fade-in">
              <span className="feature-icon" style={{ background: "#fff", color: "var(--forest-600)" }}><Icon name="checkCircle" /></span>
              <h3>Complaint received</h3>
              <p>{submitted.message || "The Authority has recorded your complaint. Keep the reference number safe."}</p>
              <div className="ref-code">{submitted.referenceNo}</div>
              <p className="small muted">A complaint officer will triage it. You can check progress with the reference number and your email address in the panel on this page.</p>
              <div className="button-row mt-2">
                <Button variant="outline" icon="plus" onClick={() => setSubmitted(null)}>Submit another complaint</Button>
              </div>
            </div>
          ) : (
            <>
              <div className="section-label"><Icon name="message" size={13} /> Complaint details</div>
              {formError && <ErrorBanner error={formError} />}
              <form onSubmit={onSubmit} noValidate>
                <div className="field-row">
                  <Input label="Your full name" required value={form.complainantName} onChange={set("complainantName")} placeholder="e.g. Sita Gurung" maxLength={160} />
                  <Input label="Phone number" value={form.phone} onChange={set("phone")} placeholder="+977 98XXXXXXXX" maxLength={40} />
                </div>
                <Input label="Email address" type="email" value={form.email} onChange={set("email")} placeholder="you@example.com" hint="Required if you want to track the complaint online." maxLength={180} />
                <Select label="Who is the complaint about?" value={form.orgId} onChange={set("orgId")} placeholder="Not linked to a licensed business / I am not sure" options={orgs} />
                <Select label="Complaint category" required value={form.category} onChange={set("category")} options={CATEGORIES} />
                <Input label="Subject" required value={form.subject} onChange={set("subject")} placeholder="Short summary, e.g. Deposit taken by an unlicensed showroom" maxLength={200} />
                <Textarea label="What happened?" required rows={5} value={form.description} onChange={set("description")} placeholder="Include dates, vehicle details, amounts, names and any evidence you can provide." maxLength={5000} hint="Do not include passwords or bank card numbers." />
                <div className="form-actions">
                  <Button type="submit" variant="primary" loading={loading} icon="send">Submit complaint</Button>
                </div>
              </form>
              <p className="footnote mt-2">False or malicious complaints may be referred for action. Your contact details are used only to process the complaint and are not published in the public register.</p>
            </>
          )}
        </div>

        <div className="stack">
          <div className="public-card">
            <div className="section-label"><Icon name="search" size={13} /> Track a complaint</div>
            <p className="small muted mb-2">Enter the complaint reference number and the email address you gave when you submitted it.</p>
            {trackError && <ErrorBanner error={trackError} />}
            {trackQueryError && <ErrorBanner error={trackQueryError} />}
            <form onSubmit={onTrack} noValidate>
              <Input label="Complaint reference" required value={trackRef} onChange={(e) => setTrackRef(e.target.value)} placeholder="CMP-2026-0001" />
              <Input label="Email address" type="email" required value={trackEmail} onChange={(e) => setTrackEmail(e.target.value)} placeholder="you@example.com" />
              <Button type="submit" variant="outline" loading={tracking} icon="search">Check status</Button>
            </form>
            {tracked && (
              <div className="inline-note success mt-3 fade-in">
                <div className="row-between mb-2">
                  <strong className="mono">{tracked.referenceNo}</strong>
                  <StatusBadge value={tracked.status} />
                </div>
                <div style={{ fontWeight: 600, marginBottom: 4 }}>{tracked.subject}</div>
                <div className="small muted">Priority: {tracked.priority} · Received {fmtDateTime(tracked.createdAt)} · Updated {fmtDateTime(tracked.updatedAt)}</div>
              </div>
            )}
          </div>

          <div className="public-card">
            <div className="section-label"><Icon name="info" size={13} /> What happens next</div>
            <ol className="check-list">
              <li className="check-item"><Icon name="check" /> <span><strong>1. Triage.</strong> An enforcement officer checks the complaint and sets a priority.</span></li>
              <li className="check-item"><Icon name="check" /> <span><strong>2. Investigation.</strong> The officer may request records, inspect premises or open an enforcement case.</span></li>
              <li className="check-item"><Icon name="check" /> <span><strong>3. Outcome.</strong> The complaint is resolved, dismissed or closed with reasons. Serious matters proceed to a case, sanction and appeal.</span></li>
            </ol>
            <p className="footnote mt-2">For emergencies or a crime in progress, contact the police (100). This portal is for regulatory complaints only.</p>
            {settings?.supportEmail && <p className="footnote mt-2">Assistance: <a className="btn-link" href={`mailto:${settings.supportEmail}`}>{settings.supportEmail}</a></p>}
          </div>
        </div>
      </div>
    </div>
  );
}
