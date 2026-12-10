-- ==============================================================================
-- HostelFlow — Additive Migration: Explicit Hostel-Scoped Meal Redemption (Block 03.2.4 Final Correction)
-- Purpose:
-- 1. Safely add "hostel_id" to "meal_redemptions" as a historical snapshot of the authorized hostel.
-- 2. Populate "hostel_id" for existing rows from mess_facilities (preventing nulls).
-- 3. Enforce NOT NULL and foreign key constraint to "hostels"("id").
-- 4. Check for any conflicts under (student_id, hostel_id, meal_date, meal_type) before creating constraint.
-- 5. Drop previous index and create:
--    "unique_student_hostel_scoped_meal_redemption" ON (student_id, hostel_id, meal_date, meal_type).
-- 6. Update database triggers to enforce:
--    a) Authorized allocation validation and hostel identity derivation/immutability.
--    b) Hostel-scoped meal reimbursement blocking against redemptions in the same hostel.
-- Target Database: PostgreSQL 16+
-- ==============================================================================

-- 1. ADD hostel_id COLUMN TO meal_redemptions (nullable initially for safe backfill)
ALTER TABLE "meal_redemptions" ADD COLUMN IF NOT EXISTS "hostel_id" UUID;

-- 2. BACKFILL hostel_id FROM mess_facilities FOR EXISTING RECORDS
UPDATE "meal_redemptions" mr
SET "hostel_id" = mf."hostel_id"
FROM "mess_facilities" mf
WHERE mr."mess_facility_id" = mf."id"
  AND mr."hostel_id" IS NULL;

-- 3. ENFORCE NOT NULL AND FOREIGN KEY
ALTER TABLE "meal_redemptions" ALTER COLUMN "hostel_id" SET NOT NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'meal_redemptions_hostel_id_fkey'
    ) THEN
        ALTER TABLE "meal_redemptions" 
        ADD CONSTRAINT "meal_redemptions_hostel_id_fkey" 
        FOREIGN KEY ("hostel_id") REFERENCES "hostels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;

-- 4. PRE-CHECK FOR CONFLICTS UNDER (student_id, hostel_id, meal_date, meal_type)
DO $$
DECLARE
    conflict_count INTEGER;
BEGIN
    SELECT COUNT(*) INTO conflict_count
    FROM (
        SELECT student_id, hostel_id, meal_date, meal_type
        FROM "meal_redemptions"
        GROUP BY student_id, hostel_id, meal_date, meal_type
        HAVING COUNT(*) > 1
    ) conflicts;

    IF conflict_count > 0 THEN
        RAISE EXCEPTION 'Cannot apply hostel-scoped meal redemption constraint: % conflicting duplicate records exist under (student_id, hostel_id, meal_date, meal_type).', conflict_count;
    END IF;
END $$;

-- 5. DROP PREVIOUS INDEXES AND CREATE EXPLICIT HOSTEL-SCOPED UNIQUE INDEX
DROP INDEX IF EXISTS "unique_student_meal_redemption";
DROP INDEX IF EXISTS "unique_student_hostel_wide_meal_redemption";

CREATE UNIQUE INDEX "unique_student_hostel_scoped_meal_redemption" 
ON "meal_redemptions"("student_id", "hostel_id", "meal_date", "meal_type");

CREATE INDEX IF NOT EXISTS "meal_redemptions_hostel_id_idx" ON "meal_redemptions"("hostel_id");

-- 6. ENFORCE ALLOCATION VALIDATION, HOSTEL DERIVATION & IMMUTABILITY TRIGGER
CREATE OR REPLACE FUNCTION verify_meal_redemption_hostel_authorization()
RETURNS TRIGGER AS $$
DECLARE
    active_allocation_count INTEGER;
    allocated_hostel_id UUID;
    facility_hostel_id UUID;
BEGIN
    -- Check immutability on UPDATE
    IF TG_OP = 'UPDATE' THEN
        IF OLD.student_id != NEW.student_id OR
           OLD.hostel_id != NEW.hostel_id OR
           OLD.mess_facility_id != NEW.mess_facility_id OR
           OLD.meal_date != NEW.meal_date OR
           OLD.meal_type != NEW.meal_type OR
           OLD.redemption_timestamp != NEW.redemption_timestamp THEN
            RAISE EXCEPTION 'Database integrity violation: Core redemption audit attributes (student_id, hostel_id, mess_facility_id, meal_date, meal_type, redemption_timestamp) are immutable.';
        END IF;
    END IF;

    -- Validate unambiguous active student allocation on meal date
    SELECT COUNT(*), MIN(hb.hostel_id)
    INTO active_allocation_count, allocated_hostel_id
    FROM "student_allocations" sa
    JOIN "beds" b ON sa.bed_id = b.id
    JOIN "rooms" r ON b.room_id = r.id
    JOIN "floors" f ON r.floor_id = f.id
    JOIN "hostel_blocks" hb ON f.block_id = hb.id
    WHERE sa.student_id = NEW.student_id
      AND sa.allocation_status = 'ACTIVE'
      AND sa.check_in_date <= NEW.meal_date
      AND (sa.check_out_date IS NULL OR sa.check_out_date >= NEW.meal_date);

    IF active_allocation_count = 0 THEN
        RAISE EXCEPTION 'Meal redemption authorization rejected: Student % has no active hostel allocation on date %.', NEW.student_id, NEW.meal_date;
    ELSIF active_allocation_count > 1 THEN
        RAISE EXCEPTION 'Meal redemption authorization rejected: Student % has % ambiguous overlapping active allocations on date %.', NEW.student_id, active_allocation_count, NEW.meal_date;
    END IF;

    -- Verify facility existence and owning hostel
    SELECT hostel_id INTO facility_hostel_id
    FROM "mess_facilities"
    WHERE id = NEW.mess_facility_id;

    IF facility_hostel_id IS NULL THEN
        RAISE EXCEPTION 'Meal redemption integrity violation: Mess facility % does not exist.', NEW.mess_facility_id;
    END IF;

    -- Enforce that mess facility belongs to the student's allocated hostel
    IF facility_hostel_id != allocated_hostel_id THEN
        RAISE EXCEPTION 'Meal redemption authorization rejected: Facility % belongs to hostel %, but student % is assigned to hostel %.', 
            NEW.mess_facility_id, facility_hostel_id, NEW.student_id, allocated_hostel_id;
    END IF;

    -- Database-derived hostel_id: client input cannot override derived allocation
    IF NEW.hostel_id IS NULL OR NEW.hostel_id != allocated_hostel_id THEN
        NEW.hostel_id := allocated_hostel_id;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_verify_meal_redemption_hostel_authorization ON "meal_redemptions";

CREATE TRIGGER trg_verify_meal_redemption_hostel_authorization
BEFORE INSERT OR UPDATE ON "meal_redemptions"
FOR EACH ROW EXECUTE FUNCTION verify_meal_redemption_hostel_authorization();

-- 7. UPDATE REIMBURSEMENT FRAUD PREVENTION TRIGGER TO BE HOSTEL-SCOPED
-- If a student redeemed a meal in a given hostel, a meal-wise reimbursement in that same hostel/date/meal is blocked.
CREATE OR REPLACE FUNCTION verify_reimbursement_against_redemption()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.claim_type = 'MEAL_WISE' AND NEW.status NOT IN ('VOIDED', 'REJECTED', 'SUPERSEDED_BY_FULL_DAY') THEN
        IF EXISTS (
            SELECT 1 FROM "meal_redemptions"
            WHERE "student_id" = NEW.student_id
              AND "hostel_id" = NEW.hostel_id
              AND "meal_date" = NEW.meal_date
              AND "meal_type" = NEW.meal_type
        ) THEN
            RAISE EXCEPTION 'Reimbursement fraud prevention: Student % has already redeemed meal % in hostel % on date %. Reimbursement claim rejected.', 
                NEW.student_id, NEW.meal_type, NEW.hostel_id, NEW.meal_date;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
