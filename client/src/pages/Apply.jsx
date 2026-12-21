import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, gql } from "@apollo/client";
import { useAuth, homeFor } from "../context/AuthContext";
import { Icon } from "../components/Icons";
import { Button, ErrorBanner, Input, Select } from "../components/ui";

const REGISTER = gql`
  mutation RegisterApplicant($input: RegisterInput!) {
    registerApplicant(input: $input) {
      user { id email fullName role orgId }
      org { id legalName tradeName orgType status }
    }
  }
`;

const EMPTY = {
  orgType: "DEALER", legalName: "", tradeName: "", registrationNo: "", panVatNo: "",
  fullName: "", email: "", phone: "", city: "", province: "", address: "", password: "", confirm: "",
};

const PROVINCES = ["Koshi", "Madhesh", "Bagmati", "Gandaki", "Lumbini", "Karnali", "Sudurpashchim"];

export default function Apply() {
  const navigate = useNavigate();
  const { refresh } = useAuth();
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState("");
  const [register, { loading }] = useMutation(REGISTER);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    if (form.legalName.trim().length < 3) { setError("Enter the registered business name."); return; }
    if (!form.registrationNo.trim()) { setError("Company registration number is required."); return; }
    if (!form.panVatNo.trim()) { setError("PAN / VAT number is required."); return; }
    if (form.fullName.trim().length < 2) { setError("Enter the full name of the authorised person."); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) { setError("Enter a valid email address."); return; }
    if (form.password.length < 12) { setError("Password must be at least 12 characters long."); return; }
    if (form.password !== form.confirm) { setError("The two passwords do not match."); return; }
    try {
      const input = { ...form, confirm: undefined };
      delete input.confirm;
      const res = await register({ variables: { input } });
      const user = res.data?.registerApplicant?.user;
      await refresh();
      navigate(user ? homeFor(user) : "/app", { replace: true, state: { justRegistered: true } });
    } catch (err) {
      setError((err.message || "Registration failed.").replace(/^GraphQL error:\s*/i, ""));
    }
  };

  return (
    <div className="public-page">
      <div className="public-page-head">
        <div className="eyebrow"><span className="dot" /> Applicant registration</div>
        <h1>Register your business and apply for a licence</h1>
        <p>Create an applicant account for your vehicle dealership, import business or both. After registration you can complete your licence application, upload documents and pay the fee in the licensee workspace.</p>
      </div>

      <div className="two-col-public">
        <div className="public-card">
          <div className="section-label"><Icon name="building" size={13} /> Business details</div>
          {error && <ErrorBanner error={error} />}
          <form onSubmit={submit} noValidate>
            <Select label="I want to register as" required value={form.orgType} onChange={set("orgType")} options={[
              { value: "DEALER", label: "Vehicle dealer (new / used vehicles)" },
              { value: "IMPORTER", label: "Vehicle or parts importer" },
              { value: "BOTH", label: "Dealer and importer" },
            ]} />
            <Input label="Registered business name" required value={form.legalName} onChange={set("legalName")} placeholder="e.g. Bagmati EV Motors Pvt. Ltd." maxLength={220} />
            <div className="field-row">
              <Input label="Trading name (optional)" value={form.tradeName} onChange={set("tradeName")} placeholder="e.g. Bagmati EV" maxLength={220} />
              <Input label="Company registration number" required value={form.registrationNo} onChange={set("registrationNo")} placeholder="OCR / company registration no." maxLength={100} />
            </div>
            <div className="field-row">
              <Input label="PAN / VAT number" required value={form.panVatNo} onChange={set("panVatNo")} placeholder="e.g. 601234567" maxLength={100} />
              <Input label="Business phone" value={form.phone} onChange={set("phone")} placeholder="+977 1 XXXXXXX" maxLength={40} />
            </div>
            <div className="field-row">
              <Input label="City / municipality" value={form.city} onChange={set("city")} placeholder="e.g. Lalitpur" maxLength={100} />
              <Select label="Province" value={form.province} onChange={set("province")} placeholder="Select province" options={PROVINCES} />
            </div>
            <Input label="Registered / business address" value={form.address} onChange={set("address")} placeholder="Street, ward, municipality" maxLength={255} />

            <div className="form-section">
              <div className="form-section-title">Authorised account holder</div>
              <div className="field-row">
                <Input label="Full name" required value={form.fullName} onChange={set("fullName")} placeholder="Managing director or authorised officer" maxLength={160} />
                <Input label="Email address" type="email" required value={form.email} onChange={set("email")} placeholder="admin@yourbusiness.com.np" autoComplete="username" maxLength={180} />
              </div>
              <div className="field-row">
                <div className="field">
                  <label htmlFor="apply-pw">Password<span className="req">*</span></label>
                  <input id="apply-pw" type="password" value={form.password} onChange={set("password")} autoComplete="new-password" placeholder="At least 12 characters" required />
                  <span className="field-hint">At least 12 characters. Use three of: lowercase, uppercase, numbers and symbols. Do not use your name, email or common words.</span>
                </div>
                <Input label="Confirm password" type="password" required value={form.confirm} onChange={set("confirm")} autoComplete="new-password" placeholder="Repeat the password" />
              </div>
            </div>

            <div className="form-actions">
              <Link to="/login" className="btn btn-ghost">Already registered? Sign in</Link>
              <Button type="submit" variant="primary" loading={loading} icon="arrowRight">Create applicant account</Button>
            </div>
          </form>
        </div>

        <div className="stack">
          <div className="public-card">
            <div className="section-label"><Icon name="badge" size={13} /> What you can apply for</div>
            <div className="feature-list" style={{ gap: 10 }}>
              <div className="check-item"><Icon name="checkCircle" /><span><strong>Motor Vehicle Dealer Licence (MDL).</strong> Required to sell new vehicles as a dealer.</span></div>
              <div className="check-item"><Icon name="checkCircle" /><span><strong>Used Vehicle Dealer Authorisation (UDL).</strong> Required to buy and sell used vehicles.</span></div>
              <div className="check-item"><Icon name="checkCircle" /><span><strong>Motor Vehicle Importer Registration (MIR).</strong> Required to apply for vehicle import permits.</span></div>
              <div className="check-item"><Icon name="checkCircle" /><span><strong>Automotive Parts Importer Permit (PIP).</strong> Required to import vehicle parts.</span></div>
            </div>
          </div>
          <div className="public-card">
            <div className="section-label"><Icon name="clipboard" size={13} /> Prepare these before you start</div>
            <ul className="check-list">
              <li className="check-item"><Icon name="check" /> <span>Company registration and PAN / VAT certificate</span></li>
              <li className="check-item"><Icon name="check" /> <span>Citizenship or passport of each director / proprietor</span></li>
              <li className="check-item"><Icon name="check" /> <span>Lease deed or ownership proof for the proposed premises</span></li>
              <li className="check-item"><Icon name="check" /> <span>Site map and photographs of the showroom, yard or workshop</span></li>
              <li className="check-item"><Icon name="check" /> <span>Bank guarantee amount and technical staff details, where required</span></li>
              <li className="check-item"><Icon name="check" /> <span>Tax clearance certificate and police report</span></li>
            </ul>
            <p className="footnote mt-2">Document requirements depend on the licence type. You can upload PDF or image files after you sign in.</p>
          </div>
          <div className="inline-note warn">
            <strong>Demonstration only.</strong> This portal does not collect real payments. Do not submit real personal or business data. Use the demo accounts on the sign-in page to explore an existing business.
          </div>
        </div>
      </div>
    </div>
  );
}
