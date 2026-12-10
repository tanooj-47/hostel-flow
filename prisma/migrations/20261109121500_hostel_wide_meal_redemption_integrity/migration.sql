-- ==============================================================================
-- HostelFlow — Additive Migration: Hostel-Wide Meal Redemption Integrity (Block 03.2.4 Final Correction)
-- Purpose:
-- 1. Safely check for cross-facility duplicates before altering constraints.
-- 2. Drop facility-scoped unique index ("unique_student_meal_redemption").
-- 3. Enforce hostel-wide uniqueness per student, meal date, and meal type:
--    ("unique_student_hostel_wide_meal_redemption" ON student_id, meal_date, meal_type).
-- 4. Enforce hostel allocation authorization trigger ensuring student is actively
--    allocated to the hostel owning the mess facility at redemption time.
-- Target Database: PostgreSQL 16+
-- ==============================================================================

-- 1. PRE-CHECK FOR EXISTING CROSS-FACILITY DUPLICATES
-- If duplicate redemptions exist for the same student, meal_date, and meal_type across different facilities,
-- abort safely to prevent data loss or silent corruption.
DO $$
DECLARE
    duplicate_count INTEGER;
BEGIN
    SELECT COUNT(*) INTO duplicate_count
    FROM (
        SELECT student_id, meal_date, meal_type
        FROM "meal_redemptions"
        GROUP BY student_id, meal_date, meal_type
        HAVING COUNT(*) > 1
    ) duplicates;

    IF duplicate_count > 0 THEN
        RAISE EXCEPTION 'Cannot apply hostel-wide meal redemption constraint: % conflicting cross-facility duplicate redemption groups exist.', duplicate_count;
    END IF;
END $$;

-- 2. REPLACE FACILITY-SCORED INDEX WITH HOSTEL-WIDE UNIQUE CONSTRAINT
DROP INDEX IF EXISTS "unique_student_meal_redemption";

CREATE UNIQUE INDEX "unique_student_hostel_wide_meal_redemption" 
ON "meal_redemptions"("student_id", "meal_date", "meal_type");

-- 3. DATABASE TRIGGER: VALIDATE STUDENT ALLOCATION AND FACILITY HOSTEL MEMBERSHIP
-- Ensures that:
-- a) The student has an unambiguous, ACTIVE room allocation at the redemption date.
-- b) The redemption facility belongs to the student's assigned hostel.
-- c) Unauthorized redemption attempts at another hostel are strictly rejected.
CREATE OR REPLACE FUNCTION verify_meal_redemption_hostel_authorization()
RETURNS TRIGGER AS $$
DECLARE
    active_allocation_count INTEGER;
    allocated_hostel_id UUID;
    facility_hostel_id UUID;
BEGIN
    -- 1. Check for unambiguous active allocation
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

    -- 2. Check facility hostel membership
    SELECT hostel_id INTO facility_hostel_id
    FROM "mess_facilities"
    WHERE id = NEW.mess_facility_id;

    IF facility_hostel_id IS NULL THEN
        RAISE EXCEPTION 'Meal redemption integrity violation: Mess facility % does not exist.', NEW.mess_facility_id;
    END IF;

    IF facility_hostel_id != allocated_hostel_id THEN
        RAISE EXCEPTION 'Meal redemption authorization rejected: Facility % belongs to hostel %, but student % is assigned to hostel %.', 
            NEW.mess_facility_id, facility_hostel_id, NEW.student_id, allocated_hostel_id;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_verify_meal_redemption_hostel_authorization ON "meal_redemptions";

CREATE TRIGGER trg_verify_meal_redemption_hostel_authorization
BEFORE INSERT OR UPDATE ON "meal_redemptions"
FOR EACH ROW EXECUTE FUNCTION verify_meal_redemption_hostel_authorization();
