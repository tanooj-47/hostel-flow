-- ==============================================================================
-- HostelFlow — Migration: Block 03.2.7 Targeted Audit Immutability Correction
-- Purpose:
-- 1. Remove obsolete rewrite rules ('protect_audit_logs_update', 'protect_audit_logs_delete')
--    that could silently suppress UPDATE and DELETE statements as no-ops.
-- 2. Upgrade the PL/pgSQL function 'prevent_audit_logs_mutation()' to handle:
--    - UPDATE (row-level: raises descriptive exception with record ID)
--    - DELETE (row-level: raises descriptive exception with record ID)
--    - TRUNCATE (statement-level: raises descriptive exception rejecting table truncation)
-- 3. Retain and verify BEFORE UPDATE and BEFORE DELETE row-level triggers.
-- 4. Add statement-level BEFORE TRUNCATE trigger ('trg_prevent_audit_logs_truncate') on 'audit_logs'.
-- Target Database: PostgreSQL 16+
-- ==============================================================================

-- 1. DROP OBSOLETE REWRITE RULES
-- Drop the rewrite rules that suppressed statements before triggers could execute
DROP RULE IF EXISTS protect_audit_logs_update ON "audit_logs";
DROP RULE IF EXISTS protect_audit_logs_delete ON "audit_logs";

-- 2. UPGRADE MUTATION PREVENTION FUNCTION
CREATE OR REPLACE FUNCTION prevent_audit_logs_mutation()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'TRUNCATE' THEN
        RAISE EXCEPTION 'chk_audit_logs_append_only: audit_logs table is strictly append-only; TRUNCATE operations are forbidden';
    ELSIF TG_OP = 'UPDATE' THEN
        RAISE EXCEPTION 'chk_audit_logs_append_only: audit_logs records are strictly append-only and cannot be modified (id: %)', OLD.id;
    ELSIF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'chk_audit_logs_append_only: audit_logs records are strictly append-only and cannot be deleted (id: %)', OLD.id;
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- 3. ENSURE ROW-LEVEL BEFORE UPDATE TRIGGER RAISES EXCEPTION
DROP TRIGGER IF EXISTS trg_prevent_audit_logs_update ON "audit_logs";
CREATE TRIGGER trg_prevent_audit_logs_update
BEFORE UPDATE ON "audit_logs"
FOR EACH ROW
EXECUTE FUNCTION prevent_audit_logs_mutation();

-- 4. ENSURE ROW-LEVEL BEFORE DELETE TRIGGER RAISES EXCEPTION
DROP TRIGGER IF EXISTS trg_prevent_audit_logs_delete ON "audit_logs";
CREATE TRIGGER trg_prevent_audit_logs_delete
BEFORE DELETE ON "audit_logs"
FOR EACH ROW
EXECUTE FUNCTION prevent_audit_logs_mutation();

-- 5. ADD STATEMENT-LEVEL BEFORE TRUNCATE TRIGGER
DROP TRIGGER IF EXISTS trg_prevent_audit_logs_truncate ON "audit_logs";
CREATE TRIGGER trg_prevent_audit_logs_truncate
BEFORE TRUNCATE ON "audit_logs"
FOR EACH STATEMENT
EXECUTE FUNCTION prevent_audit_logs_mutation();
