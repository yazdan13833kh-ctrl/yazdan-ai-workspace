-- Farhangian University remote-work system
-- MySQL 8.0+ / MariaDB 10.6+ baseline schema
-- Apply only to a NEW, dedicated database after approval. Never run against an existing project database.
-- National IDs must be encrypted at application level; only a keyed HMAC hash is stored for uniqueness.

CREATE TABLE IF NOT EXISTS organizational_units (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(160) NOT NULL,
  code VARCHAR(40) NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_units_code (code),
  KEY ix_units_active_name (is_active, name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  unit_id BIGINT UNSIGNED NULL,
  username VARCHAR(80) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('president','employee') NOT NULL,
  first_name VARCHAR(100) NOT NULL,
  last_name VARCHAR(100) NOT NULL,
  national_id_ciphertext VARBINARY(512) NULL,
  national_id_hmac BINARY(32) NULL,
  job_title VARCHAR(160) NULL,
  phone_ciphertext VARBINARY(512) NULL,
  date_of_birth_ciphertext VARBINARY(512) NULL,
  account_status ENUM('invited','active','suspended','disabled') NOT NULL DEFAULT 'invited',
  must_change_password BOOLEAN NOT NULL DEFAULT TRUE,
  failed_login_count SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  locked_until DATETIME NULL,
  last_login_at DATETIME NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_username (username),
  UNIQUE KEY uq_users_national_id_hmac (national_id_hmac),
  KEY ix_users_unit_status (unit_id, account_status),
  KEY ix_users_role_status (role, account_status),
  CONSTRAINT fk_users_unit FOREIGN KEY (unit_id) REFERENCES organizational_units(id) ON DELETE RESTRICT,
  CONSTRAINT fk_users_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS auth_sessions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  token_hash BINARY(32) NOT NULL,
  expires_at DATETIME NOT NULL,
  revoked_at DATETIME NULL,
  last_seen_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_sessions_token_hash (token_hash),
  KEY ix_sessions_user_expiry (user_id, expires_at),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS remote_work_requests (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  employee_id BIGINT UNSIGNED NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  reason_category VARCHAR(120) NOT NULL,
  reason_detail TEXT NULL,
  planned_tasks TEXT NOT NULL,
  expected_outputs TEXT NOT NULL,
  status ENUM('pending','approved','rejected','revision_requested','cancelled') NOT NULL DEFAULT 'pending',
  reviewer_id BIGINT UNSIGNED NULL,
  review_comment TEXT NULL,
  reviewed_at DATETIME NULL,
  president_seen_at DATETIME NULL,
  submitted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_requests_employee_date (employee_id, submitted_at),
  KEY ix_requests_status_date (status, submitted_at),
  KEY ix_requests_dates (start_date, end_date),
  CONSTRAINT fk_requests_employee FOREIGN KEY (employee_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT fk_requests_reviewer FOREIGN KEY (reviewer_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS work_reports (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  employee_id BIGINT UNSIGNED NOT NULL,
  request_id BIGINT UNSIGNED NULL,
  title VARCHAR(200) NOT NULL,
  report_date DATE NOT NULL,
  description TEXT NOT NULL,
  progress_percent TINYINT UNSIGNED NOT NULL DEFAULT 0,
  results TEXT NULL,
  notes TEXT NULL,
  status ENUM('submitted','under_review','accepted','rejected','revision_requested') NOT NULL DEFAULT 'submitted',
  reviewer_id BIGINT UNSIGNED NULL,
  review_comment TEXT NULL,
  reviewed_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_reports_employee_date (employee_id, report_date),
  KEY ix_reports_status_date (status, report_date),
  CONSTRAINT fk_reports_employee FOREIGN KEY (employee_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT fk_reports_request FOREIGN KEY (request_id) REFERENCES remote_work_requests(id) ON DELETE SET NULL,
  CONSTRAINT fk_reports_reviewer FOREIGN KEY (reviewer_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS file_attachments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  uploaded_by BIGINT UNSIGNED NOT NULL,
  request_id BIGINT UNSIGNED NULL,
  report_id BIGINT UNSIGNED NULL,
  original_name VARCHAR(255) NOT NULL,
  storage_key VARCHAR(512) NOT NULL,
  mime_type VARCHAR(160) NOT NULL,
  file_size BIGINT UNSIGNED NOT NULL,
  sha256 BINARY(32) NOT NULL,
  scan_status ENUM('pending','validated','clean','blocked','failed') NOT NULL DEFAULT 'pending',
  file_data LONGBLOB NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_attachments_storage_key (storage_key),
  KEY ix_attachments_request (request_id),
  KEY ix_attachments_report (report_id),
  CONSTRAINT fk_attachments_user FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT fk_attachments_request FOREIGN KEY (request_id) REFERENCES remote_work_requests(id) ON DELETE CASCADE,
  CONSTRAINT fk_attachments_report FOREIGN KEY (report_id) REFERENCES work_reports(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS work_missions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  created_by BIGINT UNSIGNED NOT NULL,
  title VARCHAR(200) NOT NULL,
  description TEXT NOT NULL,
  due_at DATETIME NOT NULL,
  audience ENUM('all_employees','selected_employees') NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_missions_creator_due (created_by, due_at),
  CONSTRAINT fk_missions_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mission_assignments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  mission_id BIGINT UNSIGNED NOT NULL,
  employee_id BIGINT UNSIGNED NOT NULL,
  status ENUM('assigned','in_progress','submitted','completed','overdue') NOT NULL DEFAULT 'assigned',
  progress_percent TINYINT UNSIGNED NOT NULL DEFAULT 0,
  employee_note TEXT NULL,
  submitted_at DATETIME NULL,
  employee_seen_at DATETIME NULL,
  president_seen_at DATETIME NULL,
  completed_at DATETIME NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_mission_employee (mission_id, employee_id),
  KEY ix_assignments_employee_status (employee_id, status),
  CONSTRAINT fk_assignments_mission FOREIGN KEY (mission_id) REFERENCES work_missions(id) ON DELETE CASCADE,
  CONSTRAINT fk_assignments_employee FOREIGN KEY (employee_id) REFERENCES users(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS private_messages (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  sender_id BIGINT UNSIGNED NOT NULL,
  recipient_id BIGINT UNSIGNED NOT NULL,
  body TEXT NOT NULL,
  read_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_messages_thread_time (sender_id, recipient_id, created_at),
  KEY ix_messages_recipient_unread (recipient_id, read_at, created_at),
  CONSTRAINT fk_messages_sender FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT fk_messages_recipient FOREIGN KEY (recipient_id) REFERENCES users(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  actor_id BIGINT UNSIGNED NULL,
  action VARCHAR(100) NOT NULL,
  entity_type VARCHAR(80) NOT NULL,
  entity_id BIGINT UNSIGNED NULL,
  details JSON NULL,
  request_id VARCHAR(80) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_audit_actor_time (actor_id, created_at),
  KEY ix_audit_entity_time (entity_type, entity_id, created_at),
  CONSTRAINT fk_audit_actor FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Required application-layer controls:
-- 1. Enforce exactly two roles: president and employee; never trust a client-side role selector.
-- 2. Store Argon2id password hashes; never store plaintext passwords or national IDs.
-- 3. Encrypt national_id_ciphertext and phone_ciphertext with an application-managed key.
-- 4. Compute national_id_hmac with a separate secret key for duplicate detection.
-- 5. Enforce authorization on every query; employees may access only their own rows and conversations.
-- 6. Validate file size/type, malware-scan uploads, and serve files only through short-lived authorized URLs.
-- 7. Write immutable audit events for approvals, rejections, account changes, and sensitive file access.

CREATE TABLE IF NOT EXISTS app_settings (
  setting_key VARCHAR(120) NOT NULL PRIMARY KEY,
  setting_value VARCHAR(255) NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Each user's own Gmail identity; refresh tokens are encrypted at application level and used only for password-reset messages.
CREATE TABLE IF NOT EXISTS user_google_accounts (
  user_id BIGINT UNSIGNED NOT NULL,
  google_sub VARCHAR(255) NOT NULL,
  email VARCHAR(254) NOT NULL,
  display_name VARCHAR(200) NULL,
  status ENUM('connected','disconnected') NOT NULL DEFAULT 'connected',
  connected_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  refresh_token_ciphertext VARBINARY(2048) NULL,
  granted_scopes VARCHAR(1000) NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id),
  UNIQUE KEY uq_google_accounts_sub (google_sub),
  CONSTRAINT fk_google_accounts_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS password_reset_codes (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  code_hash BINARY(32) NOT NULL,
  expires_at DATETIME NOT NULL,
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_password_reset_user_expiry (user_id,expires_at),
  CONSTRAINT fk_password_reset_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
