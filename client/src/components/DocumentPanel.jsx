import { useRef, useState } from "react";
import { useQuery, useMutation, gql } from "@apollo/client";
import { useAuth } from "../context/AuthContext";
import { Button, EmptyState, ErrorBanner, Loading, useToast } from "./ui";
import { Icon } from "./Icons";
import { fmtDate, fmtFileSize } from "../lib/format";

const DOCUMENTS = gql`
  query Documents($entityType: String!, $entityId: ID) {
    documents(entityType: $entityType, entityId: $entityId) {
      id orgId entityType entityId documentType fileName mimeType sizeBytes uploadedBy uploadedByName createdAt downloadUrl
    }
  }
`;

const DELETE_DOC = gql`mutation DeleteDoc($id: ID!) { deleteDocument(id: $id) }`;

const SUGGESTIONS = {
  APPLICATION: ["Application form", "Citizenship / passport", "PAN / VAT certificate", "Company registration", "Lease deed or ownership", "Site map / photographs", "Bank guarantee", "Tax clearance", "Police report", "Technical staff CV"],
  PERMIT: ["Proforma invoice", "Product type approval", "Manufacturer certificate", "Freight and insurance proof", "Supplier agreement", "Packing list"],
  ORGANIZATION: ["Company registration", "PAN / VAT certificate", "Tax clearance", "Bank guarantee", "Insurance policy", "Board resolution", "Audited accounts"],
  INSPECTION: ["Inspection photographs", "Corrective action evidence", "Stock and sales register", "Service records"],
  CASE: ["Evidence document", "Written statement", "Penalty receipt", "Appeal grounds"],
  VEHICLE: ["Customs declaration", "Bill of lading / airway bill", "Invoice", "Certificate of origin", "Inspection certificate"],
  SALE: ["Sales agreement", "Payment receipt", "Registration transfer form", "Customer identification"],
};

export default function DocumentPanel({ entityType, entityId, title = "Documents", readOnly = false }) {
  const { user, isRegulator } = useAuth();
  const toast = useToast();
  const fileRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState(null);
  const [docType, setDocType] = useState("");
  const [file, setFile] = useState(null);
  const { data, loading, error, refetch } = useQuery(DOCUMENTS, {
    variables: { entityType, entityId: entityId ? String(entityId) : null },
    fetchPolicy: "cache-and-network",
    skip: !entityType || (entityType !== "ORGANIZATION" && !entityId),
  });
  const [deleteDoc] = useMutation(DELETE_DOC);

  const docs = data?.documents || [];
  const suggestions = SUGGESTIONS[entityType] || SUGGESTIONS.ORGANIZATION;
  const canUpload = !readOnly && user && ["LICENSEE_ADMIN", "LICENSEE_STAFF"].includes(user.role);
  const listId = `doc-types-${entityType}`;

  const onPick = (e) => {
    setUploadError(null);
    const f = e.target.files?.[0] || null;
    if (f && f.size > 10 * 1024 * 1024) {
      setUploadError("File is larger than 10 MB.");
      e.target.value = "";
      return;
    }
    setFile(f);
    if (f && !docType.trim()) setDocType(f.name.replace(/\.[^.]+$/, "").slice(0, 80));
  };

  const upload = async () => {
    setUploadError(null);
    if (!file) { setUploadError("Choose a PDF or image file first."); return; }
    if (docType.trim().length < 2) { setUploadError("Enter a document type (at least 2 characters)."); return; }
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file, file.name);
      form.append("entityType", entityType);
      form.append("entityId", entityType === "ORGANIZATION" ? String(user.orgId) : String(entityId));
      form.append("documentType", docType.trim());
      const res = await fetch("/api/upload", {
        method: "POST",
        credentials: "include",
        headers: { "x-rt-client": "web" },
        body: form,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Upload failed (${res.status}).`);
      toast.success("Document uploaded.");
      setDocType("");
      setFile(null);
      if (fileRef.current) fileRef.current.value = "";
      refetch();
    } catch (err) {
      setUploadError(err.message || "Upload failed.");
    } finally {
      setUploading(false);
    }
  };

  const remove = async (d) => {
    if (!window.confirm(`Delete "${d.fileName}" (${d.documentType})? This cannot be undone.`)) return;
    try {
      await deleteDoc({ variables: { id: d.id } });
      toast.success("Document deleted.");
      refetch();
    } catch (err) { toast.error((err.message || "Delete failed.").replace(/^GraphQL error:\s*/i, "")); }
  };

  const canDelete = () => user && user.role === "SUPER_ADMIN";

  return (
    <div>
      <div className="section-label"><Icon name="file" size={13} /> {title} {docs.length > 0 && <span className="tab-count">{docs.length}</span>}</div>

      {canUpload ? (
        <div className="upload-box">
          <div className="upload-row">
            <input type="text" list={listId} placeholder="Document type, e.g. PAN certificate" value={docType} onChange={(e) => setDocType(e.target.value)} aria-label="Document type" style={{ flex: "1 1 220px" }} />
            <datalist id={listId}>{suggestions.map((s) => <option key={s} value={s} />)}</datalist>
            <input ref={fileRef} type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" onChange={onPick} disabled={uploading} aria-label="Choose a file" style={{ flex: "1 1 190px" }} />
            <Button size="sm" variant="primary" icon="upload" onClick={upload} loading={uploading} disabled={!file}>Upload</Button>
          </div>
          <span className="field-hint">PDF, PNG, JPG or WEBP. Maximum 10 MB. The server checks the file content, not the extension. Up to 30 files per record and 500 per organisation.</span>
          {uploadError && <ErrorBanner error={uploadError} />}
        </div>
      ) : !isRegulator ? (
        <div className="inline-note mb-2">Only licensee accounts can upload documents. You can view and download the files below.</div>
      ) : null}

      {loading && !data ? <Loading label="Loading documents…" /> : error && !data ? <ErrorBanner error={error} onRetry={() => refetch()} /> : docs.length === 0 ? (
        <EmptyState icon="file" title="No documents yet" text={canUpload ? "Upload supporting files to keep this record complete." : "No supporting documents have been attached to this record."} />
      ) : (
        <div className="doc-list">
          {docs.map((d) => (
            <div className="doc-row" key={d.id}>
              <span className="doc-icon"><Icon name="fileText" /></span>
              <div className="doc-meta">
                <div className="doc-name" title={d.fileName}>{d.documentType}</div>
                <div className="doc-sub" title={d.fileName}>{d.fileName} · {fmtFileSize(d.sizeBytes)} · {d.uploadedByName || "System"} · {fmtDate(d.createdAt)}</div>
              </div>
              <a className="btn btn-outline btn-sm btn-icon" href={d.downloadUrl} target="_blank" rel="noreferrer" title="Download" aria-label={`Download ${d.fileName}`}><Icon name="download" /></a>
              {canDelete(d) && !readOnly && (
                <button className="btn btn-ghost btn-sm btn-icon" onClick={() => remove(d)} title="Delete" aria-label={`Delete ${d.documentType}`}><Icon name="trash" /></button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
