-- ==============================================================================
-- HostelFlow — Additive Migration: Gate Movement & Offline Sync (Block 03.2.2)
-- Models: Gate, GateDevice, GateDeviceKey, SyncBatch, GateMovementEvent,
--         MovementVerification, ManualMovementCorrection
-- Target Database: PostgreSQL 16+
-- ==============================================================================

-- 1. ENUMS FOR GATE & MOVEMENT DOMAIN
CREATE TYPE "GateType" AS ENUM ('MAIN_ENTRANCE', 'PEDESTRIAN_TURNSTILE', 'VEHICULAR_GATE', 'EMERGENCY_EXIT', 'HOSTEL_BLOCK_GATE');
CREATE TYPE "GateDeviceStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'MAINTENANCE', 'QUARANTINED', 'DECOMMISSIONED');
CREATE TYPE "SyncStatus" AS ENUM ('RECEIVED', 'PROCESSING', 'RECONCILED', 'PARTIALLY_RECONCILED', 'FAILED');
CREATE TYPE "MovementType" AS ENUM ('ENTRY', 'EXIT');
CREATE TYPE "EventVerificationStatus" AS ENUM ('LOCALLY_VERIFIED', 'PENDING_SYNC', 'SERVER_CONFIRMED', 'CONFLICT_REJECTED', 'FLAGGED_MANUAL');
CREATE TYPE "VerificationMethod" AS ENUM ('ED25519_QR_ONLINE', 'ED25519_QR_OFFLINE', 'GUARD_MANUAL_OVERRIDE', 'BIOMETRIC_FALLBACK');

-- 2. CREATE TABLES
CREATE TABLE "gates" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "hostel_id" UUID,
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(128) NOT NULL,
    "gate_type" "GateType" NOT NULL DEFAULT 'PEDESTRIAN_TURNSTILE',
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "gates_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "gate_devices" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "gate_id" UUID NOT NULL,
    "device_identifier" VARCHAR(64) NOT NULL,
    "device_name" VARCHAR(128) NOT NULL,
    "device_model" VARCHAR(64),
    "operating_system" VARCHAR(64),
    "status" "GateDeviceStatus" NOT NULL DEFAULT 'ACTIVE',
    "last_heartbeat_at" TIMESTAMPTZ,
    "registered_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "registered_by_user_id" UUID,
    "deleted_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "gate_devices_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "gate_device_keys" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "device_id" UUID NOT NULL,
    "public_key_ed25519" TEXT NOT NULL,
    "key_version" INTEGER NOT NULL DEFAULT 1,
    "valid_from" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "valid_to" TIMESTAMPTZ,
    "is_revoked" BOOLEAN NOT NULL DEFAULT false,
    "revoked_at" TIMESTAMPTZ,
    "revocation_reason" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "gate_device_keys_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "sync_batches" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "device_id" UUID NOT NULL,
    "batch_idempotency_key" VARCHAR(128) NOT NULL,
    "batch_sequence_number" INTEGER,
    "event_count" INTEGER NOT NULL DEFAULT 0,
    "device_sync_timestamp" TIMESTAMPTZ NOT NULL,
    "server_received_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sync_status" "SyncStatus" NOT NULL DEFAULT 'RECEIVED',
    "reconciliation_notes" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "sync_batches_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "gate_movement_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "gate_id" UUID NOT NULL,
    "device_id" UUID NOT NULL,
    "sync_batch_id" UUID,
    "student_id" UUID NOT NULL,
    "device_event_id" VARCHAR(64) NOT NULL,
    "movement_type" "MovementType" NOT NULL,
    "qr_token_jti" UUID NOT NULL,
    "device_reported_at" TIMESTAMPTZ NOT NULL,
    "server_authoritative_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "is_offline_capture" BOOLEAN NOT NULL DEFAULT false,
    "verification_status" "EventVerificationStatus" NOT NULL DEFAULT 'LOCALLY_VERIFIED',
    "failure_reason" VARCHAR(255),
    "device_metadata" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "gate_movement_events_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "movement_verifications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "movement_event_id" UUID NOT NULL,
    "verified_by_guard_id" UUID,
    "verification_method" "VerificationMethod" NOT NULL,
    "is_successful" BOOLEAN NOT NULL DEFAULT true,
    "signature_hash" VARCHAR(128),
    "remarks" TEXT,
    "verified_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "movement_verifications_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "manual_movement_corrections" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "original_event_id" UUID NOT NULL,
    "corrected_by_warden_id" UUID NOT NULL,
    "original_movement_type" "MovementType" NOT NULL,
    "corrected_movement_type" "MovementType" NOT NULL,
    "justification_reason" TEXT NOT NULL,
    "correction_timestamp" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "manual_movement_corrections_pkey" PRIMARY KEY ("id")
);

-- 3. UNIQUE INDEXES & PERFORMANCE INDEXES
CREATE UNIQUE INDEX "gates_code_key" ON "gates"("code");
CREATE INDEX "gates_hostel_id_idx" ON "gates"("hostel_id");
CREATE INDEX "gates_code_idx" ON "gates"("code");

CREATE UNIQUE INDEX "gate_devices_device_identifier_key" ON "gate_devices"("device_identifier");
CREATE INDEX "gate_devices_gate_id_idx" ON "gate_devices"("gate_id");
CREATE INDEX "gate_devices_device_identifier_idx" ON "gate_devices"("device_identifier");
CREATE INDEX "gate_devices_status_idx" ON "gate_devices"("status");

CREATE UNIQUE INDEX "gate_device_keys_device_id_key_version_key" ON "gate_device_keys"("device_id", "key_version");
CREATE INDEX "gate_device_keys_device_id_idx" ON "gate_device_keys"("device_id");
CREATE INDEX "gate_device_keys_is_revoked_idx" ON "gate_device_keys"("is_revoked");

CREATE UNIQUE INDEX "sync_batches_batch_idempotency_key_key" ON "sync_batches"("batch_idempotency_key");
CREATE INDEX "sync_batches_device_id_idx" ON "sync_batches"("device_id");
CREATE INDEX "sync_batches_batch_idempotency_key_idx" ON "sync_batches"("batch_idempotency_key");
CREATE INDEX "sync_batches_sync_status_idx" ON "sync_batches"("sync_status");

-- Unique constraint ensuring device-generated event ID is strictly unique per device
CREATE UNIQUE INDEX "gate_movement_events_device_id_device_event_id_key" ON "gate_movement_events"("device_id", "device_event_id");

-- Single-use replay protection for server-confirmed dynamic QR tokens
CREATE UNIQUE INDEX "idx_gate_events_unique_jti" 
ON "gate_movement_events"("qr_token_jti") 
WHERE "verification_status" = 'SERVER_CONFIRMED';

CREATE INDEX "gate_movement_events_student_id_device_reported_at_idx" ON "gate_movement_events"("student_id", "device_reported_at" DESC);
CREATE INDEX "gate_movement_events_device_id_idx" ON "gate_movement_events"("device_id");
CREATE INDEX "gate_movement_events_gate_id_idx" ON "gate_movement_events"("gate_id");
CREATE INDEX "gate_movement_events_sync_batch_id_idx" ON "gate_movement_events"("sync_batch_id");
CREATE INDEX "gate_movement_events_qr_token_jti_idx" ON "gate_movement_events"("qr_token_jti");
CREATE INDEX "gate_movement_events_verification_status_idx" ON "gate_movement_events"("verification_status");

CREATE INDEX "movement_verifications_movement_event_id_idx" ON "movement_verifications"("movement_event_id");
CREATE INDEX "movement_verifications_verified_by_guard_id_idx" ON "movement_verifications"("verified_by_guard_id");

CREATE INDEX "manual_movement_corrections_original_event_id_idx" ON "manual_movement_corrections"("original_event_id");
CREATE INDEX "manual_movement_corrections_corrected_by_warden_id_idx" ON "manual_movement_corrections"("corrected_by_warden_id");

-- 4. FOREIGN KEY CONSTRAINTS
-- Link existing user_roles.gate_id to the new gates table
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_gate_id_fkey" FOREIGN KEY ("gate_id") REFERENCES "gates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "gates" ADD CONSTRAINT "gates_hostel_id_fkey" FOREIGN KEY ("hostel_id") REFERENCES "hostels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "gate_devices" ADD CONSTRAINT "gate_devices_gate_id_fkey" FOREIGN KEY ("gate_id") REFERENCES "gates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "gate_devices" ADD CONSTRAINT "gate_devices_registered_by_user_id_fkey" FOREIGN KEY ("registered_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "gate_device_keys" ADD CONSTRAINT "gate_device_keys_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "gate_devices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "sync_batches" ADD CONSTRAINT "sync_batches_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "gate_devices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "gate_movement_events" ADD CONSTRAINT "gate_movement_events_gate_id_fkey" FOREIGN KEY ("gate_id") REFERENCES "gates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "gate_movement_events" ADD CONSTRAINT "gate_movement_events_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "gate_devices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "gate_movement_events" ADD CONSTRAINT "gate_movement_events_sync_batch_id_fkey" FOREIGN KEY ("sync_batch_id") REFERENCES "sync_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "gate_movement_events" ADD CONSTRAINT "gate_movement_events_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "movement_verifications" ADD CONSTRAINT "movement_verifications_movement_event_id_fkey" FOREIGN KEY ("movement_event_id") REFERENCES "gate_movement_events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "movement_verifications" ADD CONSTRAINT "movement_verifications_verified_by_guard_id_fkey" FOREIGN KEY ("verified_by_guard_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "manual_movement_corrections" ADD CONSTRAINT "manual_movement_corrections_original_event_id_fkey" FOREIGN KEY ("original_event_id") REFERENCES "gate_movement_events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "manual_movement_corrections" ADD CONSTRAINT "manual_movement_corrections_corrected_by_warden_id_fkey" FOREIGN KEY ("corrected_by_warden_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
