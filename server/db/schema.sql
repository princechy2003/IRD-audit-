-- RegTrade 360 - MariaDB / MySQL schema
-- All timestamps are stored in UTC. Amounts are stored in the regulator's currency (NPR by default).
SET NAMES utf8mb4;
SET time_zone = '+00:00';

CREATE TABLE IF NOT EXISTS settings (
  sk VARCHAR(80) PRIMARY KEY,
  value LONGTEXT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS organizations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  org_code VARCHAR(24) NOT NULL UNIQUE,
  legal_name VARCHAR(220) NOT NULL,
  trade_name VARCHAR(220) NULL,
  org_type ENUM('DEALER','IMPORTER','BOTH') NOT NULL DEFAULT 'DEALER',
  registration_no VARCHAR(100) NULL,
  pan_vat_no VARCHAR(100) NULL,
  incorporated_date DATE NULL,
  email VARCHAR(180) NOT NULL,
  phone VARCHAR(40) NULL,
  website VARCHAR(220) NULL,
  address VARCHAR(255) NULL,
  city VARCHAR(100) NULL,
  province VARCHAR(100) NULL,
  country VARCHAR(100) NOT NULL DEFAULT 'Nepal',
  status ENUM('PENDING','ACTIVE','SUSPENDED','REVOKED') NOT NULL DEFAULT 'PENDING',
  risk_rating ENUM('LOW','MEDIUM','HIGH') NOT NULL DEFAULT 'LOW',
  profile JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_org_status (status),
  INDEX idx_org_name (legal_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS premises (
  id INT AUTO_INCREMENT PRIMARY KEY,
  org_id INT NOT NULL,
  name VARCHAR(160) NOT NULL,
  premise_type ENUM('SHOWROOM','WAREHOUSE','OFFICE','SERVICE_CENTER') NOT NULL DEFAULT 'SHOWROOM',
  address VARCHAR(255) NOT NULL,
  city VARCHAR(100) NOT NULL,
  province VARCHAR(100) NULL,
  area_sqm DECIMAL(10,2) NULL,
  ownership ENUM('OWNED','RENTED') NOT NULL DEFAULT 'RENTED',
  status ENUM('ACTIVE','INACTIVE') NOT NULL DEFAULT 'ACTIVE',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_premises_org FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE,
  INDEX idx_premises_org (org_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  org_id INT NULL,
  email VARCHAR(180) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  full_name VARCHAR(160) NOT NULL,
  phone VARCHAR(40) NULL,
  role ENUM('SUPER_ADMIN','LICENSING_OFFICER','INSPECTOR','ENFORCEMENT_OFFICER','FINANCE_OFFICER','LICENSEE_ADMIN','LICENSEE_STAFF') NOT NULL,
  status ENUM('ACTIVE','SUSPENDED','INVITED') NOT NULL DEFAULT 'ACTIVE',
  mfa_secret VARCHAR(64) NULL,
  mfa_enabled TINYINT(1) NOT NULL DEFAULT 0,
  failed_attempts INT NOT NULL DEFAULT 0,
  locked_until DATETIME NULL,
  last_login_at DATETIME NULL,
  password_changed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_users_org FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE SET NULL,
  INDEX idx_users_org (org_id),
  INDEX idx_users_role (role)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sessions (
  id CHAR(64) PRIMARY KEY,
  user_id INT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME NOT NULL,
  ip_address VARCHAR(64) NULL,
  user_agent VARCHAR(255) NULL,
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_sessions_user (user_id),
  INDEX idx_sessions_expiry (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS license_types (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(30) NOT NULL UNIQUE,
  name VARCHAR(160) NOT NULL,
  applies_to ENUM('DEALER','IMPORTER') NOT NULL,
  description TEXT NULL,
  validity_months INT NOT NULL DEFAULT 12,
  base_fee DECIMAL(14,2) NOT NULL DEFAULT 0,
  requires_inspection TINYINT(1) NOT NULL DEFAULT 1,
  required_documents JSON NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS applications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  reference_no VARCHAR(40) NOT NULL UNIQUE,
  org_id INT NOT NULL,
  license_type_id INT NOT NULL,
  application_type ENUM('NEW','RENEWAL','AMENDMENT') NOT NULL DEFAULT 'NEW',
  parent_license_id INT NULL,
  status ENUM('DRAFT','SUBMITTED','UNDER_REVIEW','INFO_REQUESTED','APPROVED','REJECTED','WITHDRAWN') NOT NULL DEFAULT 'DRAFT',
  payload JSON NULL,
  reviewer_id INT NULL,
  review_notes TEXT NULL,
  decision_reason TEXT NULL,
  submitted_at DATETIME NULL,
  decided_at DATETIME NULL,
  created_by INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_app_org FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT fk_app_type FOREIGN KEY (license_type_id) REFERENCES license_types(id),
  CONSTRAINT fk_app_reviewer FOREIGN KEY (reviewer_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_app_org (org_id),
  INDEX idx_app_status (status),
  CONSTRAINT chk_app_parent CHECK (parent_license_id IS NULL OR parent_license_id > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS documents (
  id INT AUTO_INCREMENT PRIMARY KEY,
  org_id INT NOT NULL,
  entity_type ENUM('ORGANIZATION','APPLICATION','PERMIT','INSPECTION','CASE','VEHICLE','SALE') NOT NULL,
  entity_id INT NULL,
  document_type VARCHAR(100) NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  stored_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  size_bytes INT NOT NULL,
  uploaded_by INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_doc_org FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE,
  INDEX idx_doc_entity (entity_type, entity_id),
  INDEX idx_doc_org (org_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS licenses (
  id INT AUTO_INCREMENT PRIMARY KEY,
  license_no VARCHAR(50) NOT NULL UNIQUE,
  org_id INT NOT NULL,
  license_type_id INT NOT NULL,
  application_id INT NULL,
  status ENUM('ACTIVE','EXPIRED','SUSPENDED','REVOKED') NOT NULL DEFAULT 'ACTIVE',
  issued_at DATE NOT NULL,
  expires_at DATE NOT NULL,
  conditions TEXT NULL,
  issued_by INT NULL,
  status_reason TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_lic_org FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT fk_lic_type FOREIGN KEY (license_type_id) REFERENCES license_types(id),
  INDEX idx_lic_org (org_id),
  INDEX idx_lic_status (status),
  INDEX idx_lic_expiry (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS import_permits (
  id INT AUTO_INCREMENT PRIMARY KEY,
  reference_no VARCHAR(40) NOT NULL UNIQUE,
  permit_no VARCHAR(60) NULL UNIQUE,
  org_id INT NOT NULL,
  license_id INT NULL,
  permit_type ENUM('VEHICLE_IMPORT','PARTS_IMPORT') NOT NULL DEFAULT 'VEHICLE_IMPORT',
  status ENUM('DRAFT','SUBMITTED','UNDER_REVIEW','INFO_REQUESTED','APPROVED','REJECTED','USED','EXPIRED','CANCELLED') NOT NULL DEFAULT 'DRAFT',
  supplier_name VARCHAR(220) NULL,
  supplier_country VARCHAR(100) NULL,
  manufacturer VARCHAR(160) NULL,
  invoice_no VARCHAR(100) NULL,
  invoice_date DATE NULL,
  currency VARCHAR(8) NOT NULL DEFAULT 'USD',
  invoice_value DECIMAL(16,2) NOT NULL DEFAULT 0,
  freight_cost DECIMAL(16,2) NOT NULL DEFAULT 0,
  insurance_cost DECIMAL(16,2) NOT NULL DEFAULT 0,
  cif_value DECIMAL(16,2) NOT NULL DEFAULT 0,
  hs_code VARCHAR(30) NULL,
  goods_description VARCHAR(500) NULL,
  make VARCHAR(100) NULL,
  model VARCHAR(120) NULL,
  variant VARCHAR(120) NULL,
  model_year INT NULL,
  color VARCHAR(60) NULL,
  quantity INT NOT NULL DEFAULT 1,
  vin VARCHAR(60) NULL,
  origin_country VARCHAR(100) NULL,
  port_of_entry VARCHAR(120) NULL,
  expected_arrival DATE NULL,
  valid_from DATE NULL,
  valid_until DATE NULL,
  reviewed_by INT NULL,
  review_notes TEXT NULL,
  decision_reason TEXT NULL,
  submitted_at DATETIME NULL,
  decided_at DATETIME NULL,
  created_by INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_permit_org FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT fk_permit_lic FOREIGN KEY (license_id) REFERENCES licenses(id) ON DELETE SET NULL,
  INDEX idx_permit_org (org_id),
  INDEX idx_permit_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS shipments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  shipment_no VARCHAR(40) NOT NULL UNIQUE,
  permit_id INT NOT NULL UNIQUE,
  org_id INT NOT NULL,
  declaration_no VARCHAR(80) NULL,
  bl_awb_no VARCHAR(80) NULL,
  vessel_flight VARCHAR(120) NULL,
  arrival_date DATE NULL,
  port VARCHAR(120) NULL,
  customs_status ENUM('PENDING','DECLARED','ASSESSED','DUTY_PAID','INSPECTED','RELEASED') NOT NULL DEFAULT 'PENDING',
  assessed_value DECIMAL(16,2) NULL,
  duty_amount DECIMAL(16,2) NULL,
  clearance_date DATE NULL,
  notes TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_ship_permit FOREIGN KEY (permit_id) REFERENCES import_permits(id) ON DELETE CASCADE,
  CONSTRAINT fk_ship_org FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE,
  INDEX idx_ship_status (customs_status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS vehicles (
  id INT AUTO_INCREMENT PRIMARY KEY,
  org_id INT NOT NULL,
  stock_code VARCHAR(40) NOT NULL,
  make VARCHAR(100) NOT NULL,
  model VARCHAR(120) NOT NULL,
  variant VARCHAR(120) NULL,
  year INT NULL,
  vin VARCHAR(60) NOT NULL UNIQUE,
  engine_no VARCHAR(80) NULL,
  color VARCHAR(60) NULL,
  fuel_type ENUM('ELECTRIC','PETROL','DIESEL','HYBRID','OTHER') NOT NULL DEFAULT 'ELECTRIC',
  vehicle_type ENUM('NEW','USED','DEMO') NOT NULL DEFAULT 'NEW',
  hs_code VARCHAR(30) NULL,
  cost_price DECIMAL(16,2) NOT NULL DEFAULT 0,
  selling_price DECIMAL(16,2) NOT NULL DEFAULT 0,
  status ENUM('IN_TRANSIT','CUSTOMS','AVAILABLE','RESERVED','SOLD','TRANSFERRED') NOT NULL DEFAULT 'AVAILABLE',
  permit_id INT NULL,
  branch VARCHAR(120) NULL,
  received_at DATE NULL,
  created_by INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_veh_org FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT fk_veh_permit FOREIGN KEY (permit_id) REFERENCES import_permits(id) ON DELETE SET NULL,
  UNIQUE KEY uq_org_stock (org_id, stock_code),
  INDEX idx_veh_status (status),
  INDEX idx_veh_permit (permit_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS customers (
  id INT AUTO_INCREMENT PRIMARY KEY,
  org_id INT NOT NULL,
  full_name VARCHAR(160) NOT NULL,
  customer_type ENUM('INDIVIDUAL','BUSINESS') NOT NULL DEFAULT 'INDIVIDUAL',
  email VARCHAR(180) NULL,
  phone VARCHAR(40) NULL,
  address VARCHAR(255) NULL,
  national_id VARCHAR(80) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_cust_org FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE,
  INDEX idx_cust_org (org_id),
  INDEX idx_cust_name (full_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sales (
  id INT AUTO_INCREMENT PRIMARY KEY,
  org_id INT NOT NULL,
  invoice_no VARCHAR(40) NOT NULL UNIQUE,
  vehicle_id INT NOT NULL UNIQUE,
  customer_id INT NOT NULL,
  sale_date DATE NOT NULL,
  sale_price DECIMAL(16,2) NOT NULL,
  discount DECIMAL(16,2) NOT NULL DEFAULT 0,
  taxable_amount DECIMAL(16,2) NOT NULL DEFAULT 0,
  tax_amount DECIMAL(16,2) NOT NULL DEFAULT 0,
  total_amount DECIMAL(16,2) NOT NULL,
  payment_mode ENUM('CASH','BANK_TRANSFER','FINANCE','CHEQUE') NOT NULL DEFAULT 'BANK_TRANSFER',
  status ENUM('COMPLETED','CANCELLED') NOT NULL DEFAULT 'COMPLETED',
  registration_status ENUM('PENDING','SUBMITTED','REGISTERED','TRANSFERRED') NOT NULL DEFAULT 'PENDING',
  registration_no VARCHAR(60) NULL,
  registration_date DATE NULL,
  salesperson_id INT NULL,
  notes TEXT NULL,
  created_by INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_sale_org FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT fk_sale_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicles(id),
  CONSTRAINT fk_sale_customer FOREIGN KEY (customer_id) REFERENCES customers(id),
  INDEX idx_sale_org (org_id),
  INDEX idx_sale_date (sale_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS inquiries (
  id INT AUTO_INCREMENT PRIMARY KEY,
  org_id INT NOT NULL,
  customer_name VARCHAR(160) NOT NULL,
  phone VARCHAR(40) NULL,
  email VARCHAR(180) NULL,
  source ENUM('WALK_IN','PHONE','WEBSITE','REFERRAL','SOCIAL_MEDIA','CAMPAIGN') NOT NULL DEFAULT 'WALK_IN',
  interested_model VARCHAR(160) NULL,
  budget DECIMAL(16,2) NULL,
  status ENUM('NEW','CONTACTED','QUALIFIED','NEGOTIATION','WON','LOST') NOT NULL DEFAULT 'NEW',
  follow_up_date DATE NULL,
  notes TEXT NULL,
  assigned_to INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_inq_org FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE,
  INDEX idx_inq_org (org_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fee_schedule (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(40) NOT NULL UNIQUE,
  name VARCHAR(180) NOT NULL,
  applies_to ENUM('APPLICATION','PERMIT','RENEWAL','INSPECTION','PENALTY','OTHER') NOT NULL,
  amount DECIMAL(14,2) NOT NULL DEFAULT 0,
  description VARCHAR(400) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS payments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  org_id INT NOT NULL,
  reference_no VARCHAR(50) NOT NULL UNIQUE,
  payable_type ENUM('LICENSE_FEE','PERMIT_FEE','RENEWAL_FEE','PENALTY','INSPECTION_FEE','OTHER') NOT NULL,
  application_id INT NULL,
  permit_id INT NULL,
  case_id INT NULL,
  amount DECIMAL(14,2) NOT NULL,
  method ENUM('BANK_TRANSFER','CASH','CARD','ONLINE_GATEWAY','DEMO') NULL,
  status ENUM('PENDING','VERIFIED','REJECTED','REFUNDED') NOT NULL DEFAULT 'PENDING',
  transaction_ref VARCHAR(120) NULL,
  paid_at DATETIME NULL,
  verified_by INT NULL,
  verified_at DATETIME NULL,
  receipt_no VARCHAR(50) NULL UNIQUE,
  notes VARCHAR(500) NULL,
  created_by INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_pay_org FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE,
  INDEX idx_pay_org (org_id),
  INDEX idx_pay_status (status),
  INDEX idx_pay_type (payable_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS suppliers (
  id INT AUTO_INCREMENT PRIMARY KEY,
  org_id INT NOT NULL,
  name VARCHAR(220) NOT NULL,
  country VARCHAR(100) NULL,
  contact_name VARCHAR(160) NULL,
  email VARCHAR(180) NULL,
  phone VARCHAR(40) NULL,
  address VARCHAR(255) NULL,
  manufacturer TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_sup_org FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE,
  INDEX idx_sup_org (org_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS purchase_orders (
  id INT AUTO_INCREMENT PRIMARY KEY,
  org_id INT NOT NULL,
  po_no VARCHAR(40) NOT NULL UNIQUE,
  supplier_id INT NULL,
  order_date DATE NOT NULL,
  expected_date DATE NULL,
  currency VARCHAR(8) NOT NULL DEFAULT 'USD',
  total_amount DECIMAL(16,2) NOT NULL DEFAULT 0,
  status ENUM('DRAFT','ORDERED','RECEIVED','CANCELLED') NOT NULL DEFAULT 'DRAFT',
  notes VARCHAR(500) NULL,
  created_by INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_po_org FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT fk_po_sup FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL,
  INDEX idx_po_org (org_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS service_jobs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  org_id INT NOT NULL,
  job_no VARCHAR(40) NOT NULL UNIQUE,
  customer_id INT NULL,
  vehicle_id INT NULL,
  vehicle_label VARCHAR(160) NULL,
  service_type ENUM('PERIODIC_SERVICE','REPAIR','WARRANTY','BATTERY_CHECK','INSPECTION','OTHER') NOT NULL DEFAULT 'PERIODIC_SERVICE',
  complaint VARCHAR(500) NULL,
  status ENUM('OPEN','IN_PROGRESS','COMPLETED','CANCELLED') NOT NULL DEFAULT 'OPEN',
  technician VARCHAR(160) NULL,
  labor_cost DECIMAL(14,2) NOT NULL DEFAULT 0,
  parts_cost DECIMAL(14,2) NOT NULL DEFAULT 0,
  opened_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  closed_at DATETIME NULL,
  notes TEXT NULL,
  created_by INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_job_org FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE,
  INDEX idx_job_org (org_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS spare_parts (
  id INT AUTO_INCREMENT PRIMARY KEY,
  org_id INT NOT NULL,
  part_no VARCHAR(80) NOT NULL,
  name VARCHAR(180) NOT NULL,
  category VARCHAR(100) NULL,
  brand VARCHAR(100) NULL,
  stock_qty INT NOT NULL DEFAULT 0,
  reorder_level INT NOT NULL DEFAULT 5,
  unit_cost DECIMAL(14,2) NOT NULL DEFAULT 0,
  unit_price DECIMAL(14,2) NOT NULL DEFAULT 0,
  location VARCHAR(120) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_part_org FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE,
  UNIQUE KEY uq_part_no (org_id, part_no),
  INDEX idx_part_org (org_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS expenses (
  id INT AUTO_INCREMENT PRIMARY KEY,
  org_id INT NOT NULL,
  category VARCHAR(100) NOT NULL,
  description VARCHAR(400) NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  expense_date DATE NOT NULL,
  payment_method ENUM('CASH','BANK_TRANSFER','CARD','CHEQUE') NOT NULL DEFAULT 'CASH',
  created_by INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_exp_org FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE,
  INDEX idx_exp_org (org_id),
  INDEX idx_exp_date (expense_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS inspections (
  id INT AUTO_INCREMENT PRIMARY KEY,
  inspection_no VARCHAR(40) NOT NULL UNIQUE,
  org_id INT NOT NULL,
  license_id INT NULL,
  permit_id INT NULL,
  application_id INT NULL,
  inspection_type ENUM('LICENSING','RENEWAL','IMPORT_GOODS','COMPLIANCE','FOLLOW_UP') NOT NULL DEFAULT 'LICENSING',
  scheduled_date DATE NOT NULL,
  conducted_date DATE NULL,
  inspector_id INT NULL,
  status ENUM('SCHEDULED','IN_PROGRESS','COMPLETED','CANCELLED') NOT NULL DEFAULT 'SCHEDULED',
  outcome ENUM('PENDING','PASSED','CONDITIONAL','FAILED') NOT NULL DEFAULT 'PENDING',
  findings TEXT NULL,
  checklist JSON NULL,
  corrective_action_due DATE NULL,
  completed_at DATETIME NULL,
  created_by INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_ins_org FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE,
  INDEX idx_ins_org (org_id),
  INDEX idx_ins_status (status),
  INDEX idx_ins_date (scheduled_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS complaints (
  id INT AUTO_INCREMENT PRIMARY KEY,
  reference_no VARCHAR(40) NOT NULL UNIQUE,
  complainant_name VARCHAR(160) NOT NULL,
  complainant_email VARCHAR(180) NULL,
  complainant_phone VARCHAR(40) NULL,
  org_id INT NULL,
  subject VARCHAR(200) NOT NULL,
  category ENUM('SALES_PRACTICE','IMPORT_VIOLATION','UNLICENSED_ACTIVITY','DOCUMENT_FRAUD','AFTER_SALES','PRICING','OTHER') NOT NULL DEFAULT 'OTHER',
  description TEXT NOT NULL,
  status ENUM('NEW','TRIAGED','INVESTIGATING','RESOLVED','DISMISSED','CLOSED') NOT NULL DEFAULT 'NEW',
  priority ENUM('LOW','MEDIUM','HIGH','URGENT') NOT NULL DEFAULT 'MEDIUM',
  assigned_to INT NULL,
  resolution_notes TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_comp_org FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE SET NULL,
  INDEX idx_comp_status (status),
  INDEX idx_comp_org (org_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cases (
  id INT AUTO_INCREMENT PRIMARY KEY,
  case_no VARCHAR(40) NOT NULL UNIQUE,
  org_id INT NOT NULL,
  complaint_id INT NULL,
  inspection_id INT NULL,
  title VARCHAR(220) NOT NULL,
  case_type ENUM('ENFORCEMENT','COMPLAINT','INSPECTION_FAILURE') NOT NULL DEFAULT 'ENFORCEMENT',
  status ENUM('OPEN','INVESTIGATING','HEARING','DECIDED','APPEALED','CLOSED') NOT NULL DEFAULT 'OPEN',
  priority ENUM('LOW','MEDIUM','HIGH','URGENT') NOT NULL DEFAULT 'MEDIUM',
  assigned_officer_id INT NULL,
  allegation TEXT NULL,
  findings TEXT NULL,
  decision TEXT NULL,
  decision_date DATE NULL,
  appeal_deadline DATE NULL,
  appeal_status ENUM('NONE','FILED','UPHELD','OVERTURNED') NOT NULL DEFAULT 'NONE',
  appeal_filed_at DATETIME NULL,
  appeal_outcome TEXT NULL,
  penalty_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
  created_by INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_case_org FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE,
  INDEX idx_case_org (org_id),
  INDEX idx_case_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS case_actions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  case_id INT NOT NULL,
  actor_id INT NULL,
  action_type ENUM('NOTE','NOTICE','SHOW_CAUSE','PENALTY','LICENSE_SUSPENSION','LICENSE_REVOCATION','APPEAL','DECISION','CLOSE') NOT NULL DEFAULT 'NOTE',
  description TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_action_case FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE CASCADE,
  INDEX idx_action_case (case_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  org_id INT NULL,
  user_id INT NULL,
  title VARCHAR(200) NOT NULL,
  message VARCHAR(600) NOT NULL,
  category VARCHAR(60) NOT NULL DEFAULT 'GENERAL',
  severity ENUM('INFO','WARNING','CRITICAL') NOT NULL DEFAULT 'INFO',
  link VARCHAR(200) NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_notif_org (org_id, is_read),
  INDEX idx_notif_user (user_id, is_read)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  actor_id INT NULL,
  actor_name VARCHAR(160) NULL,
  actor_role VARCHAR(40) NULL,
  action VARCHAR(80) NOT NULL,
  entity_type VARCHAR(60) NOT NULL,
  entity_id VARCHAR(80) NULL,
  description VARCHAR(600) NOT NULL,
  ip_address VARCHAR(64) NULL,
  user_agent VARCHAR(255) NULL,
  metadata JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_audit_actor (actor_id),
  INDEX idx_audit_entity (entity_type, entity_id),
  INDEX idx_audit_created (created_at),
  INDEX idx_audit_action (action)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE OR REPLACE VIEW v_public_licenses AS
SELECT l.id, l.license_no, l.status, l.issued_at, l.expires_at, l.conditions,
       lt.name AS license_type, lt.code AS license_type_code, lt.applies_to,
       o.id AS org_id, o.legal_name, o.trade_name, o.org_type, o.city, o.province, o.country
FROM licenses l
JOIN organizations o ON o.id = l.org_id
JOIN license_types lt ON lt.id = l.license_type_id;
