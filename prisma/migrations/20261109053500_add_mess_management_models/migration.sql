-- ==============================================================================
-- HostelFlow — Additive Migration: Mess Management, Attendance, Mess ID & Meal Redemption (Block 03.2.4 Final)
-- Models: MessFacility, MealSchedule, MessAttendance, MessPolicy,
--         MessReimbursement, ReimbursementAdjustment, MessIdCredential, MealRedemption
-- Target Database: PostgreSQL 16+
-- ==============================================================================

-- 1. CREATE ENUMS
CREATE TYPE "MealType" AS ENUM ('BREAKFAST', 'LUNCH', 'SNACKS', 'DINNER');
CREATE TYPE "AttendanceState" AS ENUM ('EXPECTED', 'OPTED_OUT', 'PRESENT', 'ABSENT', 'EXCUSED');
CREATE TYPE "AttendanceCaptureMethod" AS ENUM ('QR_SCAN', 'MANUAL_STAFF', 'BIOMETRIC', 'BULK_IMPORTED');
CREATE TYPE "MessPolicyStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'DEPRECATED');
CREATE TYPE "ReimbursementClaimType" AS ENUM ('MEAL_WISE', 'FULL_DAY');
CREATE TYPE "ReimbursementStatus" AS ENUM ('PENDING', 'APPROVED', 'SUPERSEDED_BY_FULL_DAY', 'PROCESSED', 'REJECTED', 'VOIDED');
CREATE TYPE "ReimbursementAdjustmentType" AS ENUM ('AMOUNT_CORRECTION', 'MEAL_RECALCULATION', 'ADMINISTRATIVE_OVERRIDE', 'REVERSAL');
CREATE TYPE "MessCredentialStatus" AS ENUM ('REQUESTED', 'APPROVED', 'ISSUED', 'SUSPENDED', 'REVOKED', 'EXPIRED', 'REPLACED');
CREATE TYPE "MealVerificationMethod" AS ENUM ('PRINTED_QR', 'MANUAL_STAFF', 'RFID_NFC', 'BIOMETRIC_FALLBACK');

-- 2. CREATE TABLES: CORE MESS & SCHEDULE
CREATE TABLE "mess_facilities" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "hostel_id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(128) NOT NULL,
    "description" TEXT,
    "capacity" INTEGER,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "operational_metadata" JSONB,
    "deleted_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "mess_facilities_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "meal_schedules" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "mess_facility_id" UUID NOT NULL,
    "meal_type" "MealType" NOT NULL,
    "display_name" VARCHAR(64) NOT NULL,
    "start_time" VARCHAR(8) NOT NULL,
    "end_time" VARCHAR(8) NOT NULL,
    "late_comer_grace_minutes" INTEGER NOT NULL DEFAULT 0,
    "opt_out_deadline_hours" INTEGER NOT NULL DEFAULT 2,
    "cutoff_time" VARCHAR(8),
    "timezone" VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
    "effective_start_date" DATE NOT NULL,
    "effective_end_date" DATE,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "meal_schedules_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "mess_attendance" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "student_id" UUID NOT NULL,
    "mess_facility_id" UUID NOT NULL,
    "meal_schedule_id" UUID NOT NULL,
    "meal_date" DATE NOT NULL,
    "meal_type" "MealType" NOT NULL,
    "attendance_state" "AttendanceState" NOT NULL DEFAULT 'EXPECTED',
    "is_opted_out" BOOLEAN NOT NULL DEFAULT false,
    "attendance_capture_at" TIMESTAMPTZ,
    "capture_method" "AttendanceCaptureMethod" NOT NULL DEFAULT 'QR_SCAN',
    "recorded_by_user_id" UUID,
    "audit_provenance" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "mess_attendance_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "mess_policies" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "hostel_id" UUID NOT NULL,
    "mess_facility_id" UUID,
    "name" VARCHAR(128) NOT NULL,
    "description" TEXT,
    "version_number" INTEGER NOT NULL,
    "effective_start_date" DATE NOT NULL,
    "effective_end_date" DATE,
    "status" "MessPolicyStatus" NOT NULL DEFAULT 'DRAFT',
    "min_consecutive_absence_days" INTEGER NOT NULL DEFAULT 1,
    "full_day_reimbursement_rate" DECIMAL(10,2) NOT NULL,
    "breakfast_rate" DECIMAL(10,2) NOT NULL,
    "lunch_rate" DECIMAL(10,2) NOT NULL,
    "snacks_rate" DECIMAL(10,2) NOT NULL,
    "dinner_rate" DECIMAL(10,2) NOT NULL,
    "requires_approved_leave" BOOLEAN NOT NULL DEFAULT true,
    "requires_gate_exit_evidence" BOOLEAN NOT NULL DEFAULT true,
    "allow_meal_wise_reimbursement" BOOLEAN NOT NULL DEFAULT true,
    "policy_snapshot" JSONB,
    "created_by_user_id" UUID NOT NULL,
    "published_by_user_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "mess_policies_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "mess_reimbursements" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "student_id" UUID NOT NULL,
    "hostel_id" UUID NOT NULL,
    "mess_facility_id" UUID,
    "mess_policy_id" UUID NOT NULL,
    "leave_request_id" UUID,
    "claim_type" "ReimbursementClaimType" NOT NULL,
    "meal_date" DATE,
    "meal_type" "MealType",
    "period_start" TIMESTAMPTZ,
    "period_end" TIMESTAMPTZ,
    "amount" DECIMAL(10,2) NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "status" "ReimbursementStatus" NOT NULL DEFAULT 'PENDING',
    "idempotency_key" VARCHAR(128) NOT NULL,
    "calculation_provenance" JSONB,
    "eligibility_evidence_ref" JSONB,
    "financial_reference_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "mess_reimbursements_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "reimbursement_adjustments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "reimbursement_id" UUID NOT NULL,
    "adjusted_by_user_id" UUID NOT NULL,
    "adjustment_type" "ReimbursementAdjustmentType" NOT NULL,
    "previous_amount" DECIMAL(10,2) NOT NULL,
    "adjusted_amount" DECIMAL(10,2) NOT NULL,
    "net_adjustment_delta" DECIMAL(10,2) NOT NULL,
    "reason" TEXT NOT NULL,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "original_provenance" JSONB,
    "revised_provenance" JSONB,
    "financial_adjustment_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "reimbursement_adjustments_pkey" PRIMARY KEY ("id")
);

-- 3. CREATE TABLES: MESS ID CREDENTIAL & MEAL REDEMPTION
CREATE TABLE "mess_id_credentials" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "student_id" UUID NOT NULL,
    "credential_identifier" VARCHAR(64) NOT NULL,
    "token_hash" VARCHAR(128) NOT NULL,
    "academic_session" VARCHAR(32) NOT NULL,
    "academic_year_number" INTEGER NOT NULL DEFAULT 1,
    "status" "MessCredentialStatus" NOT NULL DEFAULT 'REQUESTED',
    "issue_date" TIMESTAMPTZ,
    "expiry_date" TIMESTAMPTZ,
    "approved_by_user_id" UUID,
    "issued_by_user_id" UUID,
    "revoked_at" TIMESTAMPTZ,
    "revocation_reason" TEXT,
    "replaced_by_credential_id" UUID,
    "audit_metadata" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "mess_id_credentials_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "meal_redemptions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "student_id" UUID NOT NULL,
    "mess_facility_id" UUID NOT NULL,
    "meal_schedule_id" UUID NOT NULL,
    "credential_id" UUID,
    "meal_date" DATE NOT NULL,
    "meal_type" "MealType" NOT NULL,
    "verification_method" "MealVerificationMethod" NOT NULL DEFAULT 'PRINTED_QR',
    "redemption_timestamp" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recorded_by_user_id" UUID NOT NULL,
    "scanner_device_id" VARCHAR(64),
    "idempotency_key" VARCHAR(128) NOT NULL,
    "is_late_collection" BOOLEAN NOT NULL DEFAULT false,
    "manual_justification" TEXT,
    "audit_metadata" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "meal_redemptions_pkey" PRIMARY KEY ("id")
);

-- 4. UNIQUE & BUSINESS CONSTRAINTS
CREATE UNIQUE INDEX "unique_mess_facility_per_hostel" ON "mess_facilities"("hostel_id", "code");
CREATE UNIQUE INDEX "unique_student_meal_attendance" ON "mess_attendance"("student_id", "mess_facility_id", "meal_date", "meal_type");
CREATE UNIQUE INDEX "unique_mess_policy_version" ON "mess_policies"("hostel_id", "mess_facility_id", "version_number");
CREATE UNIQUE INDEX "mess_reimbursements_idempotency_key_key" ON "mess_reimbursements"("idempotency_key");
CREATE UNIQUE INDEX "reimbursement_adjustments_idempotency_key_key" ON "reimbursement_adjustments"("idempotency_key");

CREATE UNIQUE INDEX "mess_id_credentials_credential_identifier_key" ON "mess_id_credentials"("credential_identifier");
CREATE UNIQUE INDEX "mess_id_credentials_token_hash_key" ON "mess_id_credentials"("token_hash");
CREATE UNIQUE INDEX "mess_id_credentials_replaced_by_credential_id_key" ON "mess_id_credentials"("replaced_by_credential_id");

-- Crucial: ONE-REDEMPTION RULE GUARANTEE
CREATE UNIQUE INDEX "unique_student_meal_redemption" ON "meal_redemptions"("student_id", "mess_facility_id", "meal_date", "meal_type");
CREATE UNIQUE INDEX "meal_redemptions_idempotency_key_key" ON "meal_redemptions"("idempotency_key");

-- Partial Unique Index for Active Meal-Wise Claims (Guarantees at most 1 active claim per student, date, meal)
CREATE UNIQUE INDEX "idx_unique_active_meal_reimbursement" 
ON "mess_reimbursements"("student_id", "meal_date", "meal_type")
WHERE ("claim_type" = 'MEAL_WISE' AND "status" NOT IN ('VOIDED', 'REJECTED', 'SUPERSEDED_BY_FULL_DAY'));

-- 5. PERFORMANCE INDEXES
CREATE INDEX "mess_facilities_hostel_id_idx" ON "mess_facilities"("hostel_id");
CREATE INDEX "mess_facilities_code_idx" ON "mess_facilities"("code");
CREATE INDEX "mess_facilities_is_active_idx" ON "mess_facilities"("is_active");

CREATE INDEX "meal_schedules_mess_facility_id_idx" ON "meal_schedules"("mess_facility_id");
CREATE INDEX "meal_schedules_meal_type_idx" ON "meal_schedules"("meal_type");
CREATE INDEX "meal_schedules_effective_start_date_effective_end_date_idx" ON "meal_schedules"("effective_start_date", "effective_end_date");
CREATE INDEX "meal_schedules_is_active_idx" ON "meal_schedules"("is_active");

CREATE INDEX "mess_attendance_student_id_meal_date_idx" ON "mess_attendance"("student_id", "meal_date" DESC);
CREATE INDEX "mess_attendance_mess_facility_id_idx" ON "mess_attendance"("mess_facility_id");
CREATE INDEX "mess_attendance_meal_schedule_id_idx" ON "mess_attendance"("meal_schedule_id");
CREATE INDEX "mess_attendance_meal_date_meal_type_idx" ON "mess_attendance"("meal_date", "meal_type");
CREATE INDEX "mess_attendance_attendance_state_idx" ON "mess_attendance"("attendance_state");

CREATE INDEX "mess_policies_hostel_id_idx" ON "mess_policies"("hostel_id");
CREATE INDEX "mess_policies_mess_facility_id_idx" ON "mess_policies"("mess_facility_id");
CREATE INDEX "mess_policies_status_idx" ON "mess_policies"("status");
CREATE INDEX "mess_policies_effective_start_date_effective_end_date_idx" ON "mess_policies"("effective_start_date", "effective_end_date");

CREATE INDEX "mess_reimbursements_student_id_created_at_idx" ON "mess_reimbursements"("student_id", "created_at" DESC);
CREATE INDEX "mess_reimbursements_hostel_id_idx" ON "mess_reimbursements"("hostel_id");
CREATE INDEX "mess_reimbursements_mess_facility_id_idx" ON "mess_reimbursements"("mess_facility_id");
CREATE INDEX "mess_reimbursements_mess_policy_id_idx" ON "mess_reimbursements"("mess_policy_id");
CREATE INDEX "mess_reimbursements_leave_request_id_idx" ON "mess_reimbursements"("leave_request_id");
CREATE INDEX "mess_reimbursements_claim_type_idx" ON "mess_reimbursements"("claim_type");
CREATE INDEX "mess_reimbursements_status_idx" ON "mess_reimbursements"("status");
CREATE INDEX "mess_reimbursements_period_start_period_end_idx" ON "mess_reimbursements"("period_start", "period_end");
CREATE INDEX "mess_reimbursements_meal_date_meal_type_idx" ON "mess_reimbursements"("meal_date", "meal_type");

CREATE INDEX "reimbursement_adjustments_reimbursement_id_idx" ON "reimbursement_adjustments"("reimbursement_id");
CREATE INDEX "reimbursement_adjustments_adjusted_by_user_id_idx" ON "reimbursement_adjustments"("adjusted_by_user_id");
CREATE INDEX "reimbursement_adjustments_adjustment_type_idx" ON "reimbursement_adjustments"("adjustment_type");
CREATE INDEX "reimbursement_adjustments_created_at_idx" ON "reimbursement_adjustments"("created_at");

CREATE INDEX "mess_id_credentials_student_id_idx" ON "mess_id_credentials"("student_id");
CREATE INDEX "mess_id_credentials_status_idx" ON "mess_id_credentials"("status");
CREATE INDEX "mess_id_credentials_credential_identifier_idx" ON "mess_id_credentials"("credential_identifier");
CREATE INDEX "mess_id_credentials_token_hash_idx" ON "mess_id_credentials"("token_hash");
CREATE INDEX "mess_id_credentials_academic_session_idx" ON "mess_id_credentials"("academic_session");

CREATE INDEX "meal_redemptions_student_id_redemption_timestamp_idx" ON "meal_redemptions"("student_id", "redemption_timestamp" DESC);
CREATE INDEX "meal_redemptions_mess_facility_id_idx" ON "meal_redemptions"("mess_facility_id");
CREATE INDEX "meal_redemptions_meal_schedule_id_idx" ON "meal_redemptions"("meal_schedule_id");
CREATE INDEX "meal_redemptions_meal_date_meal_type_idx" ON "meal_redemptions"("meal_date", "meal_type");
CREATE INDEX "meal_redemptions_credential_id_idx" ON "meal_redemptions"("credential_id");
CREATE INDEX "meal_redemptions_recorded_by_user_id_idx" ON "meal_redemptions"("recorded_by_user_id");

-- 6. FOREIGN KEY CONSTRAINTS
ALTER TABLE "mess_facilities" ADD CONSTRAINT "mess_facilities_hostel_id_fkey" FOREIGN KEY ("hostel_id") REFERENCES "hostels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "meal_schedules" ADD CONSTRAINT "meal_schedules_mess_facility_id_fkey" FOREIGN KEY ("mess_facility_id") REFERENCES "mess_facilities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "mess_attendance" ADD CONSTRAINT "mess_attendance_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "mess_attendance" ADD CONSTRAINT "mess_attendance_mess_facility_id_fkey" FOREIGN KEY ("mess_facility_id") REFERENCES "mess_facilities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "mess_attendance" ADD CONSTRAINT "mess_attendance_meal_schedule_id_fkey" FOREIGN KEY ("meal_schedule_id") REFERENCES "meal_schedules"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "mess_attendance" ADD CONSTRAINT "mess_attendance_recorded_by_user_id_fkey" FOREIGN KEY ("recorded_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "mess_policies" ADD CONSTRAINT "mess_policies_hostel_id_fkey" FOREIGN KEY ("hostel_id") REFERENCES "hostels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "mess_policies" ADD CONSTRAINT "mess_policies_mess_facility_id_fkey" FOREIGN KEY ("mess_facility_id") REFERENCES "mess_facilities"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "mess_policies" ADD CONSTRAINT "mess_policies_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "mess_policies" ADD CONSTRAINT "mess_policies_published_by_user_id_fkey" FOREIGN KEY ("published_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "mess_reimbursements" ADD CONSTRAINT "mess_reimbursements_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "mess_reimbursements" ADD CONSTRAINT "mess_reimbursements_hostel_id_fkey" FOREIGN KEY ("hostel_id") REFERENCES "hostels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "mess_reimbursements" ADD CONSTRAINT "mess_reimbursements_mess_facility_id_fkey" FOREIGN KEY ("mess_facility_id") REFERENCES "mess_facilities"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "mess_reimbursements" ADD CONSTRAINT "mess_reimbursements_mess_policy_id_fkey" FOREIGN KEY ("mess_policy_id") REFERENCES "mess_policies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "mess_reimbursements" ADD CONSTRAINT "mess_reimbursements_leave_request_id_fkey" FOREIGN KEY ("leave_request_id") REFERENCES "leave_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "reimbursement_adjustments" ADD CONSTRAINT "reimbursement_adjustments_reimbursement_id_fkey" FOREIGN KEY ("reimbursement_id") REFERENCES "mess_reimbursements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reimbursement_adjustments" ADD CONSTRAINT "reimbursement_adjustments_adjusted_by_user_id_fkey" FOREIGN KEY ("adjusted_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "mess_id_credentials" ADD CONSTRAINT "mess_id_credentials_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "mess_id_credentials" ADD CONSTRAINT "mess_id_credentials_approved_by_user_id_fkey" FOREIGN KEY ("approved_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "mess_id_credentials" ADD CONSTRAINT "mess_id_credentials_issued_by_user_id_fkey" FOREIGN KEY ("issued_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "mess_id_credentials" ADD CONSTRAINT "mess_id_credentials_replaced_by_credential_id_fkey" FOREIGN KEY ("replaced_by_credential_id") REFERENCES "mess_id_credentials"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "meal_redemptions" ADD CONSTRAINT "meal_redemptions_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "meal_redemptions" ADD CONSTRAINT "meal_redemptions_mess_facility_id_fkey" FOREIGN KEY ("mess_facility_id") REFERENCES "mess_facilities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "meal_redemptions" ADD CONSTRAINT "meal_redemptions_meal_schedule_id_fkey" FOREIGN KEY ("meal_schedule_id") REFERENCES "meal_schedules"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "meal_redemptions" ADD CONSTRAINT "meal_redemptions_credential_id_fkey" FOREIGN KEY ("credential_id") REFERENCES "mess_id_credentials"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "meal_redemptions" ADD CONSTRAINT "meal_redemptions_recorded_by_user_id_fkey" FOREIGN KEY ("recorded_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 7. ADVANCED POSTGRESQL CHECK & EXCLUSION CONSTRAINTS
-- Check serving start precedes serving end
ALTER TABLE "meal_schedules" ADD CONSTRAINT "chk_meal_schedule_time_order"
CHECK ("start_time" < "end_time");

-- Temporal check constraints for meal schedule effective range
ALTER TABLE "meal_schedules" ADD CONSTRAINT "chk_meal_schedule_effective_date_range"
CHECK ("effective_end_date" IS NULL OR "effective_start_date" <= "effective_end_date");

-- Check positive reimbursement amounts
ALTER TABLE "mess_reimbursements" ADD CONSTRAINT "chk_mess_reimbursements_positive_amount"
CHECK ("amount" >= 0);

-- Full-Day claims must specify period_start and period_end where period_start < period_end
ALTER TABLE "mess_reimbursements" ADD CONSTRAINT "chk_full_day_claim_period_coherence"
CHECK (
    "claim_type" != 'FULL_DAY' OR
    ("period_start" IS NOT NULL AND "period_end" IS NOT NULL AND "period_start" < "period_end")
);

-- Meal-Wise claims must specify meal_date and meal_type
ALTER TABLE "mess_reimbursements" ADD CONSTRAINT "chk_meal_wise_claim_specification"
CHECK (
    "claim_type" != 'MEAL_WISE' OR
    ("meal_date" IS NOT NULL AND "meal_type" IS NOT NULL)
);

-- Policy effective range check
ALTER TABLE "mess_policies" ADD CONSTRAINT "chk_mess_policy_effective_date_range"
CHECK ("effective_end_date" IS NULL OR "effective_start_date" <= "effective_end_date");

-- Adjustment justification check (minimum 10 characters)
ALTER TABLE "reimbursement_adjustments" ADD CONSTRAINT "chk_adjustment_reason_min_length"
CHECK (char_length(trim("reason")) >= 10);

-- Net delta check constraint: previous_amount + net_adjustment_delta = adjusted_amount
ALTER TABLE "reimbursement_adjustments" ADD CONSTRAINT "chk_adjustment_delta_consistency"
CHECK ("previous_amount" + "net_adjustment_delta" = "adjusted_amount");

-- Mess credential date range check
ALTER TABLE "mess_id_credentials" ADD CONSTRAINT "chk_mess_credential_date_range"
CHECK ("expiry_date" IS NULL OR "issue_date" IS NULL OR "issue_date" < "expiry_date");

-- GiST Exclusion Constraint: Prevent overlapping active FULL_DAY claims for the same student
-- Requires btree_gist extension (configured in foundation migration)
ALTER TABLE "mess_reimbursements" ADD CONSTRAINT "no_overlapping_full_day_reimbursements"
EXCLUDE USING gist (
    "student_id" WITH =,
    tstzrange("period_start", "period_end", '[]') WITH &&
) WHERE ("claim_type" = 'FULL_DAY' AND "status" NOT IN ('VOIDED', 'REJECTED'));

-- 8. BIDIRECTIONAL FULL-DAY DOMINANCE CONCURRENCY INTEGRITY TRIGGER
-- Prevents any overlapping active claims in either direction:
-- 1. Inserting/updating a MEAL_WISE claim when an active FULL_DAY claim covers that date.
-- 2. Inserting/updating a FULL_DAY claim when active MEAL_WISE claims exist in that interval without being SUPERSEDED.
CREATE OR REPLACE FUNCTION verify_reimbursement_bidirectional_integrity()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.claim_type = 'MEAL_WISE' AND NEW.status NOT IN ('VOIDED', 'REJECTED', 'SUPERSEDED_BY_FULL_DAY') THEN
        IF EXISTS (
            SELECT 1 FROM "mess_reimbursements"
            WHERE "student_id" = NEW.student_id
              AND "id" != NEW.id
              AND "claim_type" = 'FULL_DAY'
              AND "status" NOT IN ('VOIDED', 'REJECTED')
              AND tstzrange("period_start", "period_end", '[]') @> (NEW.meal_date::timestamptz)
        ) THEN
            RAISE EXCEPTION 'Double reimbursement violation: An active FULL_DAY absence rebate already covers date % for student %', NEW.meal_date, NEW.student_id;
        END IF;
    ELSIF NEW.claim_type = 'FULL_DAY' AND NEW.status NOT IN ('VOIDED', 'REJECTED') THEN
        IF EXISTS (
            SELECT 1 FROM "mess_reimbursements"
            WHERE "student_id" = NEW.student_id
              AND "id" != NEW.id
              AND "claim_type" = 'MEAL_WISE'
              AND "status" NOT IN ('VOIDED', 'REJECTED', 'SUPERSEDED_BY_FULL_DAY')
              AND tstzrange(NEW.period_start, NEW.period_end, '[]') @> ("meal_date"::timestamptz)
        ) THEN
            RAISE EXCEPTION 'Double reimbursement violation: Cannot approve FULL_DAY rebate covering interval [% to %] while active un-superseded MEAL_WISE claims exist for student %', NEW.period_start, NEW.period_end, NEW.student_id;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_check_bidirectional_reimbursement_overlap
BEFORE INSERT OR UPDATE ON "mess_reimbursements"
FOR EACH ROW EXECUTE FUNCTION verify_reimbursement_bidirectional_integrity();

-- 9. FRAUD PREVENTION: PREVENT REIMBURSEMENT FOR CONSUMED MEAL
-- If a student successfully redeemed a meal, an active MEAL_WISE reimbursement claim for that meal is strictly prohibited.
CREATE OR REPLACE FUNCTION verify_reimbursement_against_redemption()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.claim_type = 'MEAL_WISE' AND NEW.status NOT IN ('VOIDED', 'REJECTED', 'SUPERSEDED_BY_FULL_DAY') THEN
        IF EXISTS (
            SELECT 1 FROM "meal_redemptions"
            WHERE "student_id" = NEW.student_id
              AND "meal_date" = NEW.meal_date
              AND "meal_type" = NEW.meal_type
        ) THEN
            RAISE EXCEPTION 'Reimbursement fraud prevention: Student % has already redeemed meal % on date %. Reimbursement claim rejected.', NEW.student_id, NEW.meal_type, NEW.meal_date;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_check_meal_reimbursement_against_redemption
BEFORE INSERT OR UPDATE ON "mess_reimbursements"
FOR EACH ROW EXECUTE FUNCTION verify_reimbursement_against_redemption();

-- 10. PUBLISHED MESS POLICY IMMUTABILITY TRIGGER
-- Draft policies may be edited. Published/deprecated policies cannot be mutated in core financial rates or deleted.
CREATE OR REPLACE FUNCTION protect_mess_policies_immutability()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.status IN ('PUBLISHED', 'DEPRECATED') THEN
            RAISE EXCEPTION 'Database integrity violation: Published and deprecated mess policies are binding financial rules and cannot be deleted.';
        END IF;
    ELSIF TG_OP = 'UPDATE' THEN
        IF OLD.status IN ('PUBLISHED', 'DEPRECATED') THEN
            IF NEW.status = 'DRAFT' THEN
                RAISE EXCEPTION 'Database integrity violation: A published mess policy cannot be reverted to DRAFT status.';
            END IF;
            IF OLD.hostel_id != NEW.hostel_id OR
               OLD.version_number != NEW.version_number OR
               OLD.full_day_reimbursement_rate != NEW.full_day_reimbursement_rate OR
               OLD.breakfast_rate != NEW.breakfast_rate OR
               OLD.lunch_rate != NEW.lunch_rate OR
               OLD.snacks_rate != NEW.snacks_rate OR
               OLD.dinner_rate != NEW.dinner_rate OR
               OLD.effective_start_date != NEW.effective_start_date OR
               OLD.policy_snapshot::text IS DISTINCT FROM NEW.policy_snapshot::text THEN
                RAISE EXCEPTION 'Database integrity violation: Core financial rates and parameters of a published mess policy are immutable. Create a new version to adjust rates.';
            END IF;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_mess_policies_immutable
BEFORE UPDATE OR DELETE ON "mess_policies"
FOR EACH ROW EXECUTE FUNCTION protect_mess_policies_immutability();
