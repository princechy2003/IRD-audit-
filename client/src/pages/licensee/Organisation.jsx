import { useEffect, useState } from "react";
import { useQuery, useMutation, gql } from "@apollo/client";
import { useAuth } from "../../context/AuthContext";
import {
  Badge, Banner, Button, Card, DataTable, DetailList, EmptyState, ErrorBanner, Input, Loading, PageHeader, StatusBadge, useToast,
} from "../../components/ui";
import DocumentPanel from "../../components/DocumentPanel";
import { fmtDate, fmtMoney, titleCase } from "../../lib/format";

const ORG = gql`
  query MyOrganisation {
    myOrg {
      id orgCode legalName tradeName orgType registrationNo panVatNo incorporatedDate email phone website address city province country status riskRating
      profile createdAt updatedAt activeLicenses
      premises { id name premiseType address city province areaSqm ownership status }
      licenses { id licenseNo status licenseTypeName appliesTo issuedAt expiresAt daysToExpiry }
    }
  }
`;
const UPDATE = gql`
  mutation UpdateOrgContact($input: OrgContactInput!) {
    updateOrganizationContact(input: $input) { id tradeName email phone website address city province updatedAt }
  }
`;

export default function Organisation() {
  const { isLicenseeAdmin, refresh } = useAuth();
  const toast = useToast();
  const { data, loading, error, refetch } = useQuery(ORG, { fetchPolicy: "cache-and-network", errorPolicy: "all" });
  const [update, { loading: saving }] = useMutation(UPDATE);
  const org = data?.myOrg;
  const [form, setForm] = useState({ tradeName: "", email: "", phone: "", website: "", address: "", city: "", province: "" });
  const [formError, setFormError] = useState("");
  useEffect(() => {
    if (org) setForm({ tradeName: org.tradeName || "", email: org.email || "", phone: org.phone || "", website: org.website || "", address: org.address || "", city: org.city || "", province: org.province || "" });
  }, [org]);

  if (loading && !org) return <><PageHeader eyebrow="Organisation" title="Organisation profile" /><Loading /></>;
  if (error && !org) return <><PageHeader eyebrow="Organisation" title="Organisation profile" /><ErrorBanner error={error} onRetry={() => refetch()} /></>;
  if (!org) return null;

  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setFormError(""); };
  const profile = org.profile || {};
  const directors = Array.isArray(profile.directors) ? profile.directors : [];

  const save = async (e) => {
    e.preventDefault();
    setFormError("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) { setFormError("Enter a valid organisation email address."); return; }
    try {
      await update({ variables: { input: { tradeName: form.tradeName.trim() || null, email: form.email.trim(), phone: form.phone.trim() || null, website: form.website.trim() || null, address: form.address.trim() || null, city: form.city.trim() || null, province: form.province.trim() || null } } });
      await refetch();
      await refresh();
      toast.success("Organisation contact details updated.");
    } catch (err) { setFormError((err.message || "Could not update organisation.").replace(/^GraphQL error:\s*/i, "")); }
  };

  const orgTone = org.status === "ACTIVE" ? "green" : org.status === "PENDING" ? "amber" : "red";

  return (
    <>
      <PageHeader eyebrow="Organisation" title="Organisation profile" subtitle="Legal identity, registered contact details, premises, licences and supporting documents held by TTRA." />

      {["SUSPENDED", "REVOKED"].includes(org.status) && (
        <div className="alert-stack"><Banner tone="danger" icon="ban"><strong>Organisation status: {titleCase(org.status)}.</strong> {org.status === "SUSPENDED" ? "The organisation may not trade while all licences are suspended." : "The organisation may not trade. Submit a new licence application to re-enter the register."}</Banner></div>
      )}
      {org.status === "PENDING" && org.activeLicenses === 0 && (
        <div className="alert-stack"><Banner tone="warn" icon="info"><strong>Organisation status: Pending.</strong> The organisation becomes Active when the first licence is issued.</Banner></div>
      )}

      <Card>
        <div className="profile-hero">
          <span className="profile-logo">{String(org.tradeName || org.legalName || "O").slice(0, 1).toUpperCase()}</span>
          <div className="grow">
            <div className="row" style={{ gap: 8 }}><h2 className="serif" style={{ fontSize: "1.55rem", lineHeight: 1.15 }}>{org.legalName}</h2><Badge tone={orgTone}>{titleCase(org.status)}</Badge></div>
            <div className="small muted mt-1">{org.tradeName ? `Trading as ${org.tradeName} · ` : ""}{org.orgCode} · {titleCase(org.orgType)} · {[org.city, org.province, org.country].filter(Boolean).join(", ")}</div>
          </div>
          <div className="row">
            <Badge tone="teal">{org.activeLicenses || 0} active licence{org.activeLicenses === 1 ? "" : "s"}</Badge>
            <Badge tone={org.riskRating === "HIGH" ? "red" : org.riskRating === "MEDIUM" ? "amber" : "green"}>{titleCase(org.riskRating || "LOW")} risk</Badge>
          </div>
        </div>
      </Card>

      <div className="grid grid-2 mt-3">
        <Card title="Registered identity" subtitle="These details come from the company registration and cannot be edited here." icon="building">
          <DetailList cols={2} items={[
            { label: "Organisation code", value: <span className="mono">{org.orgCode}</span> },
            { label: "Legal name", value: org.legalName },
            { label: "Trading name", value: org.tradeName || "—" },
            { label: "Organisation type", value: titleCase(org.orgType) },
            { label: "Company registration no.", value: org.registrationNo || "—" },
            { label: "PAN / VAT number", value: org.panVatNo || "—" },
            { label: "Incorporated", value: org.incorporatedDate ? fmtDate(org.incorporatedDate) : "—" },
            { label: "Country", value: org.country || "Nepal" },
            { label: "Registered since", value: fmtDate(org.createdAt) },
            { label: "Last updated", value: fmtDate(org.updatedAt) },
          ]} />
          <div className="inline-note mt-3"><strong>Need to change the legal name, ownership or directors?</strong> Submit an Amendment application from Licensing with the new documents. The reviewer updates the register on approval.</div>
        </Card>

        <Card title="Contact & location" subtitle={isLicenseeAdmin ? "Editable by licensee administrators. Changes are audited." : "Only a licensee administrator can change these details."} icon="mapPin">
          {formError && <ErrorBanner error={formError} />}
          <form onSubmit={save} noValidate>
            <div className="field-row">
              <Input label="Trading name" value={form.tradeName} onChange={set("tradeName")} disabled={!isLicenseeAdmin} maxLength={220} />
              <Input label="Email" type="email" value={form.email} onChange={set("email")} disabled={!isLicenseeAdmin} maxLength={180} />
            </div>
            <div className="field-row">
              <Input label="Phone" value={form.phone} onChange={set("phone")} disabled={!isLicenseeAdmin} maxLength={40} />
              <Input label="Website" value={form.website} onChange={set("website")} disabled={!isLicenseeAdmin} placeholder="https://" maxLength={220} />
            </div>
            <div className="field-row-3">
              <Input label="Address" value={form.address} onChange={set("address")} disabled={!isLicenseeAdmin} maxLength={255} />
              <Input label="City" value={form.city} onChange={set("city")} disabled={!isLicenseeAdmin} maxLength={100} />
              <Input label="Province" value={form.province} onChange={set("province")} disabled={!isLicenseeAdmin} maxLength={100} />
            </div>
            {isLicenseeAdmin && <div className="form-actions"><Button type="submit" variant="primary" icon="save" loading={saving}>Save contact details</Button></div>}
          </form>
        </Card>
      </div>

      <div className="grid grid-2 mt-3">
        <Card title="Directors / proprietors" subtitle="Recorded from your latest approved application" icon="users">
          {directors.length === 0 ? <EmptyState icon="users" title="No directors recorded" text="Directors are captured in the licence application." /> : (
            <div className="stack-sm">
              {directors.map((d, i) => (
                <div className="person-row" key={i}>
                  <span className="avatar">{String(d.name || "?").slice(0, 1).toUpperCase()}</span>
                  <div className="grow"><div className="person-name">{d.name}</div><div className="person-sub">{d.designation || "Director"} · {d.share_percent ?? 0}% shareholding{d.citizenship ? ` · Citizenship ${d.citizenship}` : ""}</div></div>
                  <Badge tone="green">{d.share_percent ?? 0}%</Badge>
                </div>
              ))}
            </div>
          )}
          {profile.bank_guarantee?.amount ? <div className="inline-note mt-3"><strong>Bank guarantee:</strong> {fmtMoney(profile.bank_guarantee.amount)} · {profile.bank_guarantee.bank || "Bank"} {profile.bank_guarantee.reference ? `· Ref ${profile.bank_guarantee.reference}` : ""}</div> : null}
          {profile.business_scope && <p className="small muted mt-2"><strong>Declared business scope:</strong> {profile.business_scope}</p>}
        </Card>

        <Card title="Registered premises" subtitle="Premises declared in licence applications and approved by inspectors" icon="mapPin" flush>
          {(org.premises || []).length === 0 ? <EmptyState icon="mapPin" title="No premises recorded" text="Premises are recorded when a licence is approved." /> : (
            <DataTable rows={org.premises} columns={[
              { key: "name", label: "Premise", render: (p) => <><div className="cell-main">{p.name}</div><div className="cell-sub">{p.premiseType} · {titleCase(p.ownership)}</div></> },
              { key: "address", label: "Address", render: (p) => <>{p.address}<div className="cell-sub">{[p.city, p.province].filter(Boolean).join(", ")}</div></> },
              { key: "areaSqm", label: "Area", align: "right", render: (p) => p.areaSqm ? `${Number(p.areaSqm).toLocaleString("en-IN")} m²` : "—" },
              { key: "status", label: "Status", render: (p) => <StatusBadge value={p.status} /> },
            ]} />
          )}
        </Card>
      </div>

      <div className="mt-3">
        <Card title="Licences on record" subtitle="Full licence history for this organisation" icon="badge" flush>
          {(org.licenses || []).length === 0 ? <EmptyState icon="badge" title="No licences issued yet" /> : (
            <DataTable rows={org.licenses} columns={[
              { key: "licenseNo", label: "Licence", render: (l) => <><div className="cell-main mono">{l.licenseNo}</div><div className="cell-sub">{l.licenseTypeName}</div></> },
              { key: "appliesTo", label: "Authorised for", render: (l) => titleCase(l.appliesTo || "—") },
              { key: "issuedAt", label: "Issued", render: (l) => fmtDate(l.issuedAt) },
              { key: "expiresAt", label: "Expires", render: (l) => <>{fmtDate(l.expiresAt)}{l.status === "ACTIVE" && l.daysToExpiry <= 45 && <div className="cell-sub" style={{ color: "var(--amber)" }}>Renew soon ({l.daysToExpiry} days)</div>}</> },
              { key: "status", label: "Status", render: (l) => <StatusBadge value={l.status} /> },
            ]} />
          )}
        </Card>
      </div>

      <div className="mt-3">
        <Card title="Organisation documents" subtitle="Registration certificate, PAN / VAT, tax clearance, bank guarantee and insurance" icon="file">
          <DocumentPanel entityType="ORGANIZATION" entityId={org.id} title="Stored files" />
        </Card>
      </div>
    </>
  );
}
