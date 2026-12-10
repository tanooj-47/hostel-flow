-- ==============================================================================
-- HostelFlow — Additive Migration: Fix PL/pgSQL Trigger Type Casts
-- Purpose:
-- 1. In 'verify_meal_redemption_hostel_authorization()': cast hb.hostel_id to text
--    before calling min() aggregate, then cast back to uuid, resolving
--    "function min(uuid) does not exist".
-- 2. In 'update_account_cached_balance()': cast enum operands to text before
--    comparing "NormalBalance" and "EntryDirection", resolving
--    "operator does not exist: NormalBalance = EntryDirection".
-- Target Database: PostgreSQL 16+
-- ==============================================================================

-- 1. Fix min(uuid) in verify_meal_redemption_hostel_authorization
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
    SELECT COUNT(*), MIN(hb.hostel_id::text)::uuid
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

-- 2. Fix enum comparison in update_account_cached_balance
CREATE OR REPLACE FUNCTION update_account_cached_balance()
RETURNS TRIGGER AS $$
DECLARE
    chart_normal_bal "NormalBalance";
    delta NUMERIC(12, 2);
BEGIN
    SELECT c.normal_balance INTO chart_normal_bal
    FROM "general_accounts" g
    JOIN "chart_of_accounts" c ON g.chart_id = c.id
    WHERE g.id = NEW.account_id;

    IF chart_normal_bal::text = NEW.entry_direction::text THEN
        delta := NEW.amount;
    ELSE
        delta := -NEW.amount;
    END IF;

    UPDATE "general_accounts"
    SET current_balance = current_balance + delta,
        updated_at = CLOCK_TIMESTAMP()
    WHERE id = NEW.account_id;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
