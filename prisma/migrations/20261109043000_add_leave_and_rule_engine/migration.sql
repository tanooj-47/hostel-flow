-- ==============================================================================
-- HostelFlow — Additive Migration: Leave, Permissions & Dynamic Rule Engine (Block 03.2.3 Final Audited)
-- Models: LeaveType, LeaveRequest, LeaveApproval, PermissionPass,
--         HostelRule, RuleVersion, RuleCondition, RuleSchedule,
--         RuleViolation, ViolationResolution
-- Target Database: PostgreSQL 16+
-- ==============================================================================

-- 1. CREATE ENUMS
CREATE TYPE "LeaveCategory" AS ENUM ('HOME', 'MEDICAL', 'EMERGENCY', 'OUTING', 'SPECIAL');
CREATE TYPE "LeaveRequestStatus" AS ENUM ('DRAFT', 'PENDING_PARENT_CONSENT', 'PENDING_WARDEN', 'APPROVED', 'ACTIVE', 'COMPLETED', 'CANCELLED', 'REJECTED', 'OVERDUE');
CREATE TYPE "LeaveApprovalDecision" AS ENUM ('APPROVED', 'REJECTED', 'FORWARDED');
CREATE TYPE "PassType" AS ENUM ('OUTING', 'NIGHT_OUT', 'SPECIAL_PERMISSION', 'EMERGENCY');
CREATE TYPE "PassStatus" AS ENUM ('ISSUED', 'ACTIVE', 'USED', 'EXPIRED', 'REVOKED');
CREATE TYPE "RuleCategory" AS ENUM ('CURFEW', 'ENTRY_RESTRICTION', 'EXIT_RESTRICTION', 'VISITOR', 'DISCIPLINARY');
CREATE TYPE "RuleVersionStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'DEPRECATED');
CREATE TYPE "ScheduleType" AS ENUM ('WEEKDAY', 'WEEKEND', 'HOLIDAY', 'EXAM_PERIOD', 'EMERGENCY_OVERRIDE');
CREATE TYPE "DayOfWeek" AS ENUM ('MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY');
CREATE TYPE "ViolationSeverity" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');
CREATE TYPE "ViolationStatus" AS ENUM ('DETECTED', 'UNDER_REVIEW', 'CONFIRMED', 'RESOLVED', 'DISMISSED');
CREATE TYPE "ResolutionAction" AS ENUM ('WARNING', 'FINE_REFERRAL', 'PARENT_ESCALATION', 'DISCIPLINARY_HEARING', 'WAIVER', 'DISMISSAL');

-- 2. CREATE TABLES: LEAVE & PERMISSIONS
CREATE TABLE "leave_types" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(64) NOT NULL,
    "category" "LeaveCategory" NOT NULL DEFAULT 'SPECIAL',
    "description" TEXT,
    "requires_parent_consent" BOOLEAN NOT NULL DEFAULT false,
    "requires_warden_approval" BOOLEAN NOT NULL DEFAULT true,
    "max_days_allowed" INTEGER,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "leave_types_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "leave_requests" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "student_id" UUID NOT NULL,
    "leave_type_id" UUID NOT NULL,
    "departure_datetime" TIMESTAMPTZ NOT NULL,
    "expected_arrival_datetime" TIMESTAMPTZ NOT NULL,
    "actual_arrival_datetime" TIMESTAMPTZ,
    "destination" VARCHAR(255) NOT NULL,
    "reason" TEXT NOT NULL,
    "contact_phone_during_leave" VARCHAR(20),
    "parent_consent_granted" BOOLEAN NOT NULL DEFAULT false,
    "parent_consent_details" JSONB,
    "status" "LeaveRequestStatus" NOT NULL DEFAULT 'DRAFT',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "leave_requests_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "leave_approvals" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "leave_request_id" UUID NOT NULL,
    "approver_user_id" UUID NOT NULL,
    "approval_role" "RoleCode" NOT NULL,
    "approval_level" INTEGER NOT NULL DEFAULT 1,
    "decision" "LeaveApprovalDecision" NOT NULL,
    "remarks" TEXT,
    "decided_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "leave_approvals_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "permission_passes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "student_id" UUID NOT NULL,
    "leave_request_id" UUID,
    "issued_by_user_id" UUID NOT NULL,
    "pass_number" VARCHAR(32) NOT NULL,
    "pass_type" "PassType" NOT NULL,
    "status" "PassStatus" NOT NULL DEFAULT 'ISSUED',
    "valid_from" TIMESTAMPTZ NOT NULL,
    "valid_to" TIMESTAMPTZ NOT NULL,
    "is_used" BOOLEAN NOT NULL DEFAULT false,
    "used_at" TIMESTAMPTZ,
    "revoked_at" TIMESTAMPTZ,
    "revocation_reason" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "permission_passes_pkey" PRIMARY KEY ("id")
);

-- 3. CREATE TABLES: DYNAMIC RULE ENGINE
CREATE TABLE "hostel_rules" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "hostel_id" UUID,
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(128) NOT NULL,
    "category" "RuleCategory" NOT NULL,
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "hostel_rules_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "rule_versions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "rule_id" UUID NOT NULL,
    "version_number" INTEGER NOT NULL,
    "status" "RuleVersionStatus" NOT NULL DEFAULT 'DRAFT',
    "effective_from" TIMESTAMPTZ NOT NULL,
    "effective_to" TIMESTAMPTZ,
    "change_reason" TEXT,
    "config_snapshot" JSONB,
    "created_by_user_id" UUID NOT NULL,
    "published_by_user_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "rule_versions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "rule_conditions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "rule_version_id" UUID NOT NULL,
    "target_group" VARCHAR(64) NOT NULL,
    "metric" VARCHAR(64) NOT NULL,
    "operator" VARCHAR(16) NOT NULL,
    "threshold_value" VARCHAR(128) NOT NULL,
    "grace_period_minutes" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "rule_conditions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "rule_schedules" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "rule_version_id" UUID NOT NULL,
    "schedule_type" "ScheduleType" NOT NULL DEFAULT 'WEEKDAY',
    "day_of_week" "DayOfWeek",
    "curfew_time" VARCHAR(8) NOT NULL,
    "timezone" VARCHAR(64) NOT NULL DEFAULT 'UTC',
    "grace_period_minutes" INTEGER NOT NULL DEFAULT 0,
    "effective_start_date" DATE,
    "effective_end_date" DATE,
    "priority_precedence" INTEGER NOT NULL DEFAULT 10,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "rule_schedules_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "rule_violations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "student_id" UUID NOT NULL,
    "rule_version_id" UUID NOT NULL,
    "movement_event_id" UUID,
    "violation_timestamp" TIMESTAMPTZ NOT NULL,
    "severity" "ViolationSeverity" NOT NULL DEFAULT 'MEDIUM',
    "status" "ViolationStatus" NOT NULL DEFAULT 'DETECTED',
    "notes" TEXT,
    "violation_metadata" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "rule_violations_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "violation_resolutions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "violation_id" UUID NOT NULL,
    "resolved_by_user_id" UUID NOT NULL,
    "action" "ResolutionAction" NOT NULL,
    "remarks" TEXT NOT NULL,
    "penalty_fine_id" UUID,
    "resolved_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "violation_resolutions_pkey" PRIMARY KEY ("id")
);

-- 4. UNIQUE & BUSINESS CONSTRAINTS
CREATE UNIQUE INDEX "leave_types_code_key" ON "leave_types"("code");
CREATE UNIQUE INDEX "permission_passes_pass_number_key" ON "permission_passes"("pass_number");
CREATE UNIQUE INDEX "permission_passes_leave_request_id_key" ON "permission_passes"("leave_request_id");
CREATE UNIQUE INDEX "hostel_rules_code_key" ON "hostel_rules"("code");
CREATE UNIQUE INDEX "unique_rule_version" ON "rule_versions"("rule_id", "version_number");
CREATE UNIQUE INDEX "violation_resolutions_violation_id_key" ON "violation_resolutions"("violation_id");

-- 5. PERFORMANCE INDEXES
CREATE INDEX "leave_types_code_idx" ON "leave_types"("code");
CREATE INDEX "leave_types_category_idx" ON "leave_types"("category");
CREATE INDEX "leave_types_is_active_idx" ON "leave_types"("is_active");

CREATE INDEX "leave_requests_student_id_departure_datetime_idx" ON "leave_requests"("student_id", "departure_datetime" DESC);
CREATE INDEX "leave_requests_leave_type_id_idx" ON "leave_requests"("leave_type_id");
CREATE INDEX "leave_requests_status_idx" ON "leave_requests"("status");
CREATE INDEX "leave_requests_departure_datetime_expected_arrival_dateti_idx" ON "leave_requests"("departure_datetime", "expected_arrival_datetime");

CREATE INDEX "leave_approvals_leave_request_id_idx" ON "leave_approvals"("leave_request_id");
CREATE INDEX "leave_approvals_approver_user_id_idx" ON "leave_approvals"("approver_user_id");
CREATE INDEX "leave_approvals_decision_idx" ON "leave_approvals"("decision");

CREATE INDEX "permission_passes_student_id_idx" ON "permission_passes"("student_id");
CREATE INDEX "permission_passes_issued_by_user_id_idx" ON "permission_passes"("issued_by_user_id");
CREATE INDEX "permission_passes_pass_number_idx" ON "permission_passes"("pass_number");
CREATE INDEX "permission_passes_pass_type_idx" ON "permission_passes"("pass_type");
CREATE INDEX "permission_passes_status_idx" ON "permission_passes"("status");
CREATE INDEX "permission_passes_valid_from_valid_to_idx" ON "permission_passes"("valid_from", "valid_to");
CREATE INDEX "permission_passes_is_used_idx" ON "permission_passes"("is_used");

CREATE INDEX "hostel_rules_code_idx" ON "hostel_rules"("code");
CREATE INDEX "hostel_rules_hostel_id_idx" ON "hostel_rules"("hostel_id");
CREATE INDEX "hostel_rules_category_idx" ON "hostel_rules"("category");
CREATE INDEX "hostel_rules_is_active_idx" ON "hostel_rules"("is_active");

CREATE INDEX "rule_versions_rule_id_idx" ON "rule_versions"("rule_id");
CREATE INDEX "rule_versions_status_idx" ON "rule_versions"("status");
CREATE INDEX "rule_versions_effective_from_effective_to_idx" ON "rule_versions"("effective_from", "effective_to");

CREATE INDEX "rule_conditions_rule_version_id_idx" ON "rule_conditions"("rule_version_id");

CREATE INDEX "rule_schedules_rule_version_id_idx" ON "rule_schedules"("rule_version_id");
CREATE INDEX "rule_schedules_schedule_type_idx" ON "rule_schedules"("schedule_type");
CREATE INDEX "rule_schedules_priority_precedence_created_at_idx" ON "rule_schedules"("priority_precedence" DESC, "created_at" DESC);

CREATE INDEX "rule_violations_student_id_violation_timestamp_idx" ON "rule_violations"("student_id", "violation_timestamp" DESC);
CREATE INDEX "rule_violations_rule_version_id_idx" ON "rule_violations"("rule_version_id");
CREATE INDEX "rule_violations_movement_event_id_idx" ON "rule_violations"("movement_event_id");
CREATE INDEX "rule_violations_status_idx" ON "rule_violations"("status");
CREATE INDEX "rule_violations_severity_idx" ON "rule_violations"("severity");

CREATE INDEX "violation_resolutions_violation_id_idx" ON "violation_resolutions"("violation_id");
CREATE INDEX "violation_resolutions_resolved_by_user_id_idx" ON "violation_resolutions"("resolved_by_user_id");
CREATE INDEX "violation_resolutions_action_idx" ON "violation_resolutions"("action");

-- 6. FOREIGN KEY CONSTRAINTS
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_leave_type_id_fkey" FOREIGN KEY ("leave_type_id") REFERENCES "leave_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "leave_approvals" ADD CONSTRAINT "leave_approvals_leave_request_id_fkey" FOREIGN KEY ("leave_request_id") REFERENCES "leave_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "leave_approvals" ADD CONSTRAINT "leave_approvals_approver_user_id_fkey" FOREIGN KEY ("approver_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "permission_passes" ADD CONSTRAINT "permission_passes_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "permission_passes" ADD CONSTRAINT "permission_passes_leave_request_id_fkey" FOREIGN KEY ("leave_request_id") REFERENCES "leave_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "permission_passes" ADD CONSTRAINT "permission_passes_issued_by_user_id_fkey" FOREIGN KEY ("issued_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "hostel_rules" ADD CONSTRAINT "hostel_rules_hostel_id_fkey" FOREIGN KEY ("hostel_id") REFERENCES "hostels"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "rule_versions" ADD CONSTRAINT "rule_versions_rule_id_fkey" FOREIGN KEY ("rule_id") REFERENCES "hostel_rules"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "rule_versions" ADD CONSTRAINT "rule_versions_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "rule_versions" ADD CONSTRAINT "rule_versions_published_by_user_id_fkey" FOREIGN KEY ("published_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "rule_conditions" ADD CONSTRAINT "rule_conditions_rule_version_id_fkey" FOREIGN KEY ("rule_version_id") REFERENCES "rule_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "rule_schedules" ADD CONSTRAINT "rule_schedules_rule_version_id_fkey" FOREIGN KEY ("rule_version_id") REFERENCES "rule_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "rule_violations" ADD CONSTRAINT "rule_violations_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "rule_violations" ADD CONSTRAINT "rule_violations_rule_version_id_fkey" FOREIGN KEY ("rule_version_id") REFERENCES "rule_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "rule_violations" ADD CONSTRAINT "rule_violations_movement_event_id_fkey" FOREIGN KEY ("movement_event_id") REFERENCES "gate_movement_events"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "violation_resolutions" ADD CONSTRAINT "violation_resolutions_violation_id_fkey" FOREIGN KEY ("violation_id") REFERENCES "rule_violations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "violation_resolutions" ADD CONSTRAINT "violation_resolutions_resolved_by_user_id_fkey" FOREIGN KEY ("resolved_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 7. ADVANCED POSTGRESQL CHECK & EXCLUSION CONSTRAINTS
-- Check constraints for temporal coherence
ALTER TABLE "leave_requests" ADD CONSTRAINT "chk_leave_requests_departure_before_arrival"
CHECK ("departure_datetime" < "expected_arrival_datetime");

ALTER TABLE "permission_passes" ADD CONSTRAINT "chk_permission_passes_valid_range"
CHECK ("valid_from" < "valid_to");

ALTER TABLE "rule_versions" ADD CONSTRAINT "chk_rule_versions_effective_range"
CHECK ("effective_to" IS NULL OR "effective_from" < "effective_to");

ALTER TABLE "rule_schedules" ADD CONSTRAINT "chk_rule_schedules_date_range"
CHECK (
    "effective_start_date" IS NULL OR 
    "effective_end_date" IS NULL OR 
    "effective_start_date" <= "effective_end_date"
);

-- Emergency overrides must have explicit end dates (cannot silently become permanent)
ALTER TABLE "rule_schedules" ADD CONSTRAINT "chk_emergency_override_must_have_end_date"
CHECK (
    "schedule_type" != 'EMERGENCY_OVERRIDE' OR
    ("effective_start_date" IS NOT NULL AND "effective_end_date" IS NOT NULL)
);

-- Advanced GiST Exclusion Constraint: Prevent overlapping active/approved leaves for the same student.
-- Audited Policy: Only APPROVED and ACTIVE leaves are mutually exclusive at the database level.
-- Multiple PENDING requests are allowed simultaneously to avoid blocking students from applying for future leaves
-- or alternative dates. Concurrent approval is serialized by PostgreSQL transaction locks and checked by this GiST constraint.
ALTER TABLE "leave_requests" ADD CONSTRAINT "no_overlapping_approved_leaves"
EXCLUDE USING gist (
    "student_id" WITH =,
    tstzrange("departure_datetime", "expected_arrival_datetime", '[]') WITH &&
) WHERE ("status" IN ('APPROVED', 'ACTIVE'));

-- 8. DATABASE-LEVEL RULE-VERSION IMMUTABILITY TRIGGER
-- Safeguards:
-- 1. DRAFT versions can be edited or deleted.
-- 2. PUBLISHED/DEPRECATED versions CANNOT be deleted.
-- 3. Once PUBLISHED, core config attributes (rule_id, version_number, config_snapshot, effective_from) CANNOT be mutated.
-- 4. Legitimate transitions: DRAFT -> PUBLISHED (setting published_by_user_id, status), PUBLISHED -> DEPRECATED (setting effective_to, status).
CREATE OR REPLACE FUNCTION protect_rule_versions_immutability()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.status IN ('PUBLISHED', 'DEPRECATED') THEN
            RAISE EXCEPTION 'Database integrity violation: Published and deprecated rule versions are permanent legal hostel policies and cannot be deleted.';
        END IF;
    ELSIF TG_OP = 'UPDATE' THEN
        -- If old status was already PUBLISHED or DEPRECATED:
        IF OLD.status IN ('PUBLISHED', 'DEPRECATED') THEN
            -- Cannot revert back to DRAFT
            IF NEW.status = 'DRAFT' THEN
                RAISE EXCEPTION 'Database integrity violation: A published or deprecated rule version cannot be reverted to DRAFT status.';
            END IF;
            -- Cannot mutate core config or effective_from
            IF OLD.rule_id != NEW.rule_id OR
               OLD.version_number != NEW.version_number OR
               OLD.created_by_user_id != NEW.created_by_user_id OR
               OLD.effective_from != NEW.effective_from OR
               OLD.config_snapshot::text IS DISTINCT FROM NEW.config_snapshot::text THEN
                RAISE EXCEPTION 'Database integrity violation: Core policy parameters of a published rule version are immutable. Create a new version to modify policy.';
            END IF;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_rule_versions_immutable
BEFORE UPDATE OR DELETE ON "rule_versions"
FOR EACH ROW EXECUTE FUNCTION protect_rule_versions_immutability();
