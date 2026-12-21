import "dotenv/config";
import express from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import multer from "multer";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { expressMiddleware } from "@apollo/server/express4";
import { getPool, closePool } from "./db/pool.js";
import { createApolloServer } from "./graphql/index.js";
import { resolveSession, loadSessionUser } from "./graphql/resolvers/public.js";
import { LICENSEE_ROLES, writeAudit, today } from "./lib/helpers.js";
import { buildExport } from "./export.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DIST = path.join(ROOT, "client", "dist");
const UPLOAD_DIR = path.resolve(ROOT, process.env.UPLOAD_DIR || ".data/uploads");
const MAX_UPLOAD_MB = Number(process.env.MAX_UPLOAD_MB || 10);
const PORT = Number(process.env.PORT || 3000);
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const pool = getPool();
const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);

app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
        fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
        imgSrc: ["'self'", "data:", "blob:"],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        upgradeInsecureRequests: null,
      },
    },
    crossOriginEmbedderPolicy: false,
    hsts: process.env.NODE_ENV === "production" ? { maxAge: 15552000, includeSubDomains: true } : false,
    referrerPolicy: { policy: "strict-origin-when-cross-origin" },
  })
);
app.use(cookieParser());
app.use("/api", (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  next();
});

const graphqlLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 3000,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { errors: [{ message: "Too many requests. Wait a few minutes and try again.", extensions: { code: "RATE_LIMITED" } }] },
});
const exportLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 200, standardHeaders: "draft-7", legacyHeaders: false });
const uploadLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 80, standardHeaders: "draft-7", legacyHeaders: false });

function requireClientHeader(req, res, next) {
  if (req.get("x-rt-client") !== "web") {
    return res.status(403).json({ error: "Request blocked: the required client header is missing." });
  }
  return next();
}

async function currentUser(req) {
  const session = await resolveSession(req);
  if (!session) return null;
  return loadSessionUser(pool, session.id);
}

function auditCtx(req, user) {
  return { user, ip: req.ip, userAgent: req.headers["user-agent"] || "" };
}

function detectMime(buf) {
  if (!buf || !buf.length) return null;
  if (buf.length >= 5 && buf.subarray(0, 5).toString("ascii") === "%PDF-") return "application/pdf";
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length >= 12 && buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  return null;
}

const EXT_BY_MIME = { "application/pdf": ".pdf", "image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp" };

// -------------------- Health --------------------
app.get("/api/health", async (_req, res) => {
  try {
    const [[row]] = await pool.query("SELECT VERSION() AS version, UTC_TIMESTAMP() AS utc");
    res.json({ status: "ok", database: "up", engine: "MariaDB/MySQL", version: row.version, utc: row.utc, time: new Date().toISOString() });
  } catch (err) {
    res.status(503).json({ status: "error", database: "down", message: "Database is not reachable." });
  }
});

// -------------------- GraphQL --------------------
const apollo = createApolloServer();
await apollo.start();
app.use(
  "/graphql",
  graphqlLimiter,
  requireClientHeader,
  express.json({ limit: "1mb" }),
  expressMiddleware(apollo, {
    context: async ({ req, res }) => {
      const user = await currentUser(req).catch((err) => {
        console.error("[context] session lookup failed:", err.message);
        return null;
      });
      return { pool, user, ip: req.ip, userAgent: req.headers["user-agent"] || "", req, res };
    },
  })
);

// -------------------- Document upload --------------------
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_MB * 1024 * 1024, files: 1, fields: 12, fieldSize: 4096 },
});

const ENTITY_TABLES = {
  APPLICATION: "applications",
  PERMIT: "import_permits",
  INSPECTION: "inspections",
  CASE: "cases",
  VEHICLE: "vehicles",
  SALE: "sales",
};

app.post("/api/upload", uploadLimiter, requireClientHeader, (req, res, next) => {
  upload.single("file")(req, res, (err) => {
    if (err) {
      if (err.code === "LIMIT_FILE_SIZE") return res.status(413).json({ error: `File is larger than ${MAX_UPLOAD_MB} MB.` });
      return res.status(400).json({ error: "Upload rejected. Send one file with the form fields." });
    }
    next();
  });
}, async (req, res) => {
  let savedPath = null;
  try {
    const user = await currentUser(req);
    if (!user) return res.status(401).json({ error: "Sign in to upload documents." });
    if (!LICENSEE_ROLES.includes(user.role) || !user.org_id) return res.status(403).json({ error: "Only licensee accounts can upload supporting documents." });
    if (!req.file) return res.status(400).json({ error: "Choose a PDF or image file to upload." });
    const entityType = String(req.body.entityType || "").toUpperCase();
    if (!["ORGANIZATION", ...Object.keys(ENTITY_TABLES)].includes(entityType)) return res.status(400).json({ error: "Select a valid record type for this document." });
    const documentType = String(req.body.documentType || "Supporting document").trim().slice(0, 100);
    if (documentType.length < 2) return res.status(400).json({ error: "Enter a document type." });

    let orgId;
    let entityId;
    if (entityType === "ORGANIZATION") {
      orgId = user.org_id;
      entityId = user.org_id;
    } else {
      const id = Number(req.body.entityId);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Select the record this document belongs to." });
      const table = ENTITY_TABLES[entityType];
      const [[row]] = await pool.query(`SELECT id, org_id FROM \`${table}\` WHERE id = ? LIMIT 1`, [id]);
      if (!row || row.org_id !== user.org_id) return res.status(403).json({ error: "You can only attach documents to your own records." });
      orgId = row.org_id;
      entityId = row.id;
    }

    const mime = detectMime(req.file.buffer);
    if (!mime) return res.status(415).json({ error: "Unsupported file content. Upload a PDF, PNG, JPEG or WebP file." });
    const originalName = path.basename(req.file.originalname || "document").replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 200) || "document";
    const [[quota]] = await pool.query("SELECT COUNT(*) AS n FROM documents WHERE org_id = ?", [orgId]);
    if (quota.n >= 500) return res.status(409).json({ error: "Document storage quota reached for this organisation." });
    const [[entityQuota]] = await pool.query("SELECT COUNT(*) AS n FROM documents WHERE entity_type = ? AND entity_id = ?", [entityType, entityId]);
    if (entityQuota.n >= 30) return res.status(409).json({ error: "This record already has 30 documents. Remove or replace an older file." });

    const storedName = `${crypto.randomUUID()}${EXT_BY_MIME[mime]}`;
    savedPath = path.join(UPLOAD_DIR, storedName);
    await fsp.writeFile(savedPath, req.file.buffer, { flag: "wx", mode: 0o600 });
    const [result] = await pool.query(
      `INSERT INTO documents (org_id, entity_type, entity_id, document_type, file_name, stored_name, mime_type, size_bytes, uploaded_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())`,
      [orgId, entityType, entityId, documentType, originalName, storedName, mime, req.file.size, user.id]
    );
    await writeAudit(auditCtx(req, user), pool, { action: "DOCUMENT_UPLOADED", entityType: "DOCUMENT", entityId: result.insertId, description: `Uploaded ${documentType} (${originalName}, ${Math.round(req.file.size / 1024)} KB) to ${entityType} #${entityId}.`, metadata: { mime, sizeBytes: req.file.size, target: `${entityType}:${entityId}` } });
    return res.status(201).json({
      id: result.insertId, orgId, entityType, entityId, documentType, fileName: originalName, mimeType: mime, sizeBytes: req.file.size,
      createdAt: new Date().toISOString(), downloadUrl: `/api/documents/${result.insertId}`,
    });
  } catch (err) {
    if (savedPath) await fsp.unlink(savedPath).catch(() => {});
    console.error("[upload] failed:", err.message);
    return res.status(500).json({ error: "The document could not be stored. Try again." });
  }
});

app.get("/api/documents/:id", async (req, res) => {
  try {
    const user = await currentUser(req);
    if (!user) return res.status(401).json({ error: "Sign in to download documents." });
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Invalid document." });
    const [[doc]] = await pool.query(
      "SELECT d.*, o.legal_name AS org_name FROM documents d JOIN organizations o ON o.id = d.org_id WHERE d.id = ? LIMIT 1",
      [id]
    );
    if (!doc) return res.status(404).json({ error: "Document not found." });
    const isRegulator = !LICENSEE_ROLES.includes(user.role);
    if (!isRegulator && doc.org_id !== user.org_id) return res.status(403).json({ error: "You cannot access this document." });
    if (!/^[a-f0-9-]{36}\.(pdf|png|jpg|webp)$/.test(doc.stored_name)) return res.status(404).json({ error: "Document file is unavailable." });
    const abs = path.join(UPLOAD_DIR, doc.stored_name);
    if (!abs.startsWith(UPLOAD_DIR + path.sep)) return res.status(404).json({ error: "Document file is unavailable." });
    await fsp.access(abs, fs.constants.R_OK).catch(() => { throw new Error("missing file"); });
    await writeAudit(auditCtx(req, user), pool, { action: "DOCUMENT_DOWNLOADED", entityType: "DOCUMENT", entityId: doc.id, description: `Downloaded ${doc.file_name} (${doc.document_type}) belonging to ${doc.org_name}.` });
    const ext = path.extname(doc.stored_name);
    res.setHeader("Content-Type", doc.mime_type);
    res.setHeader("Content-Length", String(doc.size_bytes));
    res.setHeader("Content-Disposition", `attachment; filename="document${ext}"; filename*=UTF-8''${encodeURIComponent(doc.file_name)}`);
    res.setHeader("Cache-Control", "private, no-store");
    fs.createReadStream(abs).pipe(res);
  } catch (err) {
    if (!res.headersSent) res.status(404).json({ error: "Document file is unavailable." });
  }
});

// -------------------- CSV exports --------------------
app.get("/api/export/:type", exportLimiter, async (req, res) => {
  try {
    const user = await currentUser(req);
    if (!user) return res.status(401).json({ error: "Sign in to export reports." });
    const type = String(req.params.type || "").replace(/\.csv$/i, "").toLowerCase();
    const result = await buildExport(type, user, pool);
    if (!result) return res.status(404).json({ error: "Report type not found." });
    if (result.forbidden) return res.status(403).json({ error: "This export is limited to regulator officers." });
    await writeAudit(auditCtx(req, user), pool, { action: "EXPORT_DOWNLOADED", entityType: "REPORT", entityId: type, description: `Exported ${type} register as CSV (${result.filename}).` });
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${result.filename}"`);
    res.setHeader("Cache-Control", "no-store");
    res.send(result.csv);
  } catch (err) {
    console.error("[export] failed:", err.message);
    res.status(500).json({ error: "The export could not be generated." });
  }
});

app.use("/api", (_req, res) => res.status(404).json({ error: "API route not found." }));

// -------------------- Static React client --------------------
app.use(express.static(DIST, { index: false, maxAge: "1h", setHeaders: (res, filePath) => { if (filePath.endsWith("index.html")) res.setHeader("Cache-Control", "no-store"); } }));
app.get("*", (req, res) => {
  const indexPath = path.join(DIST, "index.html");
  if (fs.existsSync(indexPath)) {
    res.setHeader("Cache-Control", "no-store");
    return res.sendFile(indexPath);
  }
  return res.status(503).send("Client build not found. Run `npm run build` in the project root.");
});

app.use((err, _req, res, _next) => {
  console.error("[express] unhandled error:", err.message);
  if (res.headersSent) return;
  res.status(500).json({ error: "Unexpected server error." });
});

// -------------------- Housekeeping --------------------
async function housekeeping() {
  try {
    await pool.query("UPDATE licenses SET status = 'EXPIRED', updated_at = UTC_TIMESTAMP() WHERE status = 'ACTIVE' AND expires_at < CURDATE()");
    await pool.query("UPDATE import_permits SET status = 'EXPIRED', updated_at = UTC_TIMESTAMP() WHERE status = 'APPROVED' AND valid_until IS NOT NULL AND valid_until < CURDATE()");
    await pool.query("DELETE FROM sessions WHERE expires_at <= UTC_TIMESTAMP()");
  } catch (err) {
    console.error("[housekeeping] failed:", err.message);
  }
}
await housekeeping();
const housekeepingTimer = setInterval(housekeeping, 20 * 60 * 1000);
housekeepingTimer.unref();

const server = app.listen(PORT, "0.0.0.0", () => {
  console.log(`RegTrade 360 API and client listening on http://0.0.0.0:${PORT} (${today()})`);
});

async function shutdown() {
  clearInterval(housekeepingTimer);
  server.close(async () => {
    await closePool().catch(() => {});
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 5000).unref();
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
