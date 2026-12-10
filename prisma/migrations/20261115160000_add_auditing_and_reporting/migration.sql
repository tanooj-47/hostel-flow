-- ==============================================================================
-- HostelFlow — Migration: Block 03.2.7 Auditing & Reporting Database Foundation
-- Purpose:
-- 1. Create Enums for Audit Action Categories, Report Status, Report Format, and Report Types.
-- 2. Create 2 Domain Entities:
--    - audit_logs (Strictly append-only audit trail capturing user & system actions)
--    - report_jobs (Execution tracking, parameters, scheduled recurrence, and artifact metadata)
-- 3. Create Foreign Keys, Performance Indexes, and Integrity Check Constraints.
-- 4. Enforce Database-Level Append-Only Immutability on audit_logs:
--    - Trigger preventing UPDATE of persisted audit events.
--    - Trigger preventing DELETE of persisted audit events.
--    - PostgreSQL rewrite rules for zero-mutation defense in depth.
-- Target Database: PostgreSQL 16+
-- ==============================================================================

-- 1. CREATE ENUMS
CREATE TYPE "AuditActionCategory" AS ENUM (
    'IAM',
    'STUDENT_HOSTEL',
    'GATE_MOVEMENT',
    'LEAVE_RULE',
    'MESS',
    'FINANCIAL',
    'NOTIFICATION',
    'REPORTING',
    'SYSTEM'
);

CREATE TYPE "ReportStatus" AS ENUM (
    'PENDING',
    'PROCESSING',
    'COMPLETED',
    'FAILED',
    'CANCELLED',
    'EXPIRED'
);

CREATE TYPE "ReportFormat" AS ENUM (
    'PDF',
    'CSV',
    'XLSX'
);

CREATE TYPE "ReportType" AS ENUM (
    'STUDENT_ROSTER',
    'HOSTEL_OCCUPANCY',
    'GATE_MOVEMENT_LOG',
    'GATE_INSIDE_OUTSIDE_HEADCOUNT',
    'LEAVE_AND_PERMISSION_SUMMARY',
    'CURFEW_AND_RULE_VIOLATION',
    'MESS_ATTENDANCE_AND_CONSUMPTION',
    'MESS_REIMBURSEMENT_SUMMARY',
    'FINANCIAL_LEDGER_SUMMARY',
    'FINE_AND_WAIVER_REPORT',
    'STUDENT_BALANCE_SUMMARY',
    'AUDIT_LOG_REPORT',
    'CUSTOM'
);

-- 2. CREATE TABLE: audit_logs
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "actor_user_id" UUID,
    "actor_identity_snapshot" VARCHAR(128) NOT NULL,
    "actor_role_snapshot" VARCHAR(64),
    "action_category" "AuditActionCategory" NOT NULL,
    "action_name" VARCHAR(128) NOT NULL,
    "target_entity_type" VARCHAR(64) NOT NULL,
    "target_entity_id" UUID,
    "hostel_id" UUID,
    "scope" VARCHAR(64),
    "state_before" JSONB,
    "state_after" JSONB,
    "metadata" JSONB,
    "ip_address" VARCHAR(45),
    "user_agent" TEXT,
    "correlation_id" VARCHAR(128),
    "origin" VARCHAR(64),
    "idempotency_key" VARCHAR(128),
    "performed_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- 3. CREATE TABLE: report_jobs
CREATE TABLE "report_jobs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "report_type" "ReportType" NOT NULL,
    "requested_by_user_id" UUID NOT NULL,
    "hostel_id" UUID,
    "format" "ReportFormat" NOT NULL DEFAULT 'PDF',
    "status" "ReportStatus" NOT NULL DEFAULT 'PENDING',
    "parameters" JSONB,
    "date_range_start" TIMESTAMPTZ,
    "date_range_end" TIMESTAMPTZ,
    "is_scheduled" BOOLEAN NOT NULL DEFAULT false,
    "schedule_cron" VARCHAR(64),
    "timezone" VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
    "next_execution_at" TIMESTAMPTZ,
    "last_execution_at" TIMESTAMPTZ,
    "delivery_preferences" JSONB,
    "parent_job_id" UUID,
    "started_at" TIMESTAMPTZ,
    "completed_at" TIMESTAMPTZ,
    "failed_at" TIMESTAMPTZ,
    "error_message" TEXT,
    "artifact_storage_ref" VARCHAR(512),
    "file_size_bytes" INTEGER,
    "checksum_sha256" VARCHAR(64),
    "expires_at" TIMESTAMPTZ,
    "correlation_id" VARCHAR(128),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "report_jobs_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_report_jobs_file_size_positive" CHECK ("file_size_bytes" IS NULL OR "file_size_bytes" >= 0),
    CONSTRAINT "chk_report_jobs_no_self_parent" CHECK ("parent_job_id" IS NULL OR "parent_job_id" != "id")
);

-- 4. CREATE INDEXES: audit_logs
CREATE INDEX "audit_logs_actor_user_id_performed_at_idx" ON "audit_logs" ("actor_user_id", "performed_at" DESC);
CREATE INDEX "audit_logs_target_entity_type_target_entity_id_idx" ON "audit_logs" ("target_entity_type", "target_entity_id");
CREATE INDEX "audit_logs_action_category_action_name_idx" ON "audit_logs" ("action_category", "action_name");
CREATE INDEX "audit_logs_hostel_id_performed_at_idx" ON "audit_logs" ("hostel_id", "performed_at" DESC);
CREATE INDEX "audit_logs_correlation_id_idx" ON "audit_logs" ("correlation_id");
CREATE INDEX "audit_logs_performed_at_idx" ON "audit_logs" ("performed_at" DESC);
CREATE INDEX "audit_logs_idempotency_key_idx" ON "audit_logs" ("idempotency_key");

-- 5. CREATE INDEXES: report_jobs
CREATE INDEX "report_jobs_requested_by_user_id_created_at_idx" ON "report_jobs" ("requested_by_user_id", "created_at" DESC);
CREATE INDEX "report_jobs_hostel_id_created_at_idx" ON "report_jobs" ("hostel_id", "created_at" DESC);
CREATE INDEX "report_jobs_status_created_at_idx" ON "report_jobs" ("status", "created_at");
CREATE INDEX "report_jobs_is_scheduled_next_execution_at_idx" ON "report_jobs" ("is_scheduled", "next_execution_at");
CREATE INDEX "report_jobs_parent_job_id_idx" ON "report_jobs" ("parent_job_id");
CREATE INDEX "report_jobs_expires_at_idx" ON "report_jobs" ("expires_at");
CREATE INDEX "report_jobs_correlation_id_idx" ON "report_jobs" ("correlation_id");

-- 6. ADD FOREIGN KEYS
ALTER TABLE "audit_logs"
    ADD CONSTRAINT "audit_logs_actor_user_id_fkey"
    FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "audit_logs"
    ADD CONSTRAINT "audit_logs_hostel_id_fkey"
    FOREIGN KEY ("hostel_id") REFERENCES "hostels"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "report_jobs"
    ADD CONSTRAINT "report_jobs_requested_by_user_id_fkey"
    FOREIGN KEY ("requested_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "report_jobs"
    ADD CONSTRAINT "report_jobs_hostel_id_fkey"
    FOREIGN KEY ("hostel_id") REFERENCES "hostels"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "report_jobs"
    ADD CONSTRAINT "report_jobs_parent_job_id_fkey"
    FOREIGN KEY ("parent_job_id") REFERENCES "report_jobs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 7. APPEND-ONLY IMMUTABILITY TRIGGER ON audit_logs
CREATE OR REPLACE FUNCTION prevent_audit_logs_mutation()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'chk_audit_logs_append_only: audit_logs records are strictly append-only and cannot be modified or deleted (id: %)', OLD.id;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_prevent_audit_logs_update
BEFORE UPDATE ON "audit_logs"
FOR EACH ROW
EXECUTE FUNCTION prevent_audit_logs_mutation();

CREATE TRIGGER trg_prevent_audit_logs_delete
BEFORE DELETE ON "audit_logs"
FOR EACH ROW
EXECUTE FUNCTION prevent_audit_logs_mutation();

-- 8. POSTGRESQL REWRITE RULES (DEFENSE IN DEPTH)
CREATE RULE protect_audit_logs_update AS ON UPDATE TO "audit_logs" DO INSTEAD NOTHING;
CREATE RULE protect_audit_logs_delete AS ON DELETE TO "audit_logs" DO INSTEAD NOTHING;
