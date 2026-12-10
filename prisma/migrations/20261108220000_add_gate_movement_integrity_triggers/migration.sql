-- ==============================================================================
-- HostelFlow — Additive Migration: Gate Movement Integrity & Constraints (Block 03.2.2 Final)
-- Hardening: Database-level Event Immutability, Monotonic Key Protection & Reconcile Helpers
-- Target Database: PostgreSQL 16+
-- ==============================================================================

-- 1. DATABASE-LEVEL MOVEMENT EVENT IMMUTABILITY RULE
-- Protect original movement events from being silently deleted or having their core attributes mutated.
-- Allowed status updates during lifecycle: verification_status, failure_reason, sync_batch_id, updated_at.
-- Mutating device_event_id, qr_token_jti, student_id, movement_type, device_reported_at, or server_authoritative_at is blocked.

CREATE OR REPLACE FUNCTION protect_gate_movement_events_immutability()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'Database integrity violation: gate_movement_events records are append-only and cannot be deleted.';
    ELSIF TG_OP = 'UPDATE' THEN
        IF OLD.student_id != NEW.student_id OR
           OLD.device_id != NEW.device_id OR
           OLD.gate_id != NEW.gate_id OR
           OLD.device_event_id != NEW.device_event_id OR
           OLD.qr_token_jti != NEW.qr_token_jti OR
           OLD.movement_type != NEW.movement_type OR
           OLD.device_reported_at != NEW.device_reported_at OR
           OLD.server_authoritative_at != NEW.server_authoritative_at THEN
            RAISE EXCEPTION 'Database integrity violation: Core attributes of gate_movement_events are immutable. Use manual_movement_corrections for auditable corrections.';
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_gate_movement_events_immutable
BEFORE UPDATE OR DELETE ON "gate_movement_events"
FOR EACH ROW EXECUTE FUNCTION protect_gate_movement_events_immutability();

-- 2. PROTECT MANUAL CORRECTIONS AUDIT TABLE FROM MUTATION
CREATE OR REPLACE FUNCTION protect_manual_corrections_immutability()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'Database integrity violation: manual_movement_corrections records are append-only audit entries and cannot be updated or deleted.';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_manual_corrections_immutable
BEFORE UPDATE OR DELETE ON "manual_movement_corrections"
FOR EACH ROW EXECUTE FUNCTION protect_manual_corrections_immutability();

-- 3. CHECK CONSTRAINT ON GATE DEVICE KEY PERIODS
-- Ensure that if valid_to is specified, valid_to is strictly greater than valid_from
ALTER TABLE "gate_device_keys"
ADD CONSTRAINT "chk_device_key_validity_period"
CHECK ("valid_to" IS NULL OR "valid_to" > "valid_from");

-- 4. CHECK CONSTRAINT ON MANUAL CORRECTION JUSTIFICATION LENGTH
-- Require minimum explanation length (at least 10 chars) for auditability
ALTER TABLE "manual_movement_corrections"
ADD CONSTRAINT "chk_correction_justification_min_length"
CHECK (char_length(trim("justification_reason")) >= 10);
