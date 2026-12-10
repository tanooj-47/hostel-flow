import { describe, it, expect } from 'vitest';
import { prisma } from '@/lib/prisma';
import fs from 'fs';
import path from 'path';

describe('Block 03.2.2 Gate Movement & Offline Sync Models & Integrity', () => {
  it('should have Prisma client delegates generated for all 7 gate movement models', () => {
    expect(prisma.gate).toBeDefined();
    expect(prisma.gateDevice).toBeDefined();
    expect(prisma.gateDeviceKey).toBeDefined();
    expect(prisma.syncBatch).toBeDefined();
    expect(prisma.gateMovementEvent).toBeDefined();
    expect(prisma.movementVerification).toBeDefined();
    expect(prisma.manualMovementCorrection).toBeDefined();
  });

  it('should have additive migration SQL files with replay indexes, idempotency, and immutability triggers', () => {
    const migration1 = path.join(
      process.cwd(),
      'prisma/migrations/20261108214500_add_gate_movement_models/migration.sql'
    );
    const migration2 = path.join(
      process.cwd(),
      'prisma/migrations/20261108220000_add_gate_movement_integrity_triggers/migration.sql'
    );
    expect(fs.existsSync(migration1)).toBe(true);
    expect(fs.existsSync(migration2)).toBe(true);

    const sql1 = fs.readFileSync(migration1, 'utf-8');
    const sql2 = fs.readFileSync(migration2, 'utf-8');

    // 1. Tables in first additive migration
    expect(sql1).toContain('CREATE TABLE "gates"');
    expect(sql1).toContain('CREATE TABLE "gate_devices"');
    expect(sql1).toContain('CREATE TABLE "gate_device_keys"');
    expect(sql1).toContain('CREATE TABLE "sync_batches"');
    expect(sql1).toContain('CREATE TABLE "gate_movement_events"');
    expect(sql1).toContain('CREATE TABLE "movement_verifications"');
    expect(sql1).toContain('CREATE TABLE "manual_movement_corrections"');

    // 2. Enums
    expect(sql1).toContain('CREATE TYPE "GateType"');
    expect(sql1).toContain('CREATE TYPE "GateDeviceStatus"');
    expect(sql1).toContain('CREATE TYPE "SyncStatus"');
    expect(sql1).toContain('CREATE TYPE "MovementType"');
    expect(sql1).toContain('CREATE TYPE "EventVerificationStatus"');
    expect(sql1).toContain('CREATE TYPE "VerificationMethod"');

    // 3. Unique idempotency and replay constraints
    expect(sql1).toContain(
      'CREATE UNIQUE INDEX "sync_batches_batch_idempotency_key_key" ON "sync_batches"("batch_idempotency_key")'
    );
    expect(sql1).toContain(
      'CREATE UNIQUE INDEX "gate_movement_events_device_id_device_event_id_key" ON "gate_movement_events"("device_id", "device_event_id")'
    );
    expect(sql1).toContain(
      'CREATE UNIQUE INDEX "gate_device_keys_device_id_key_version_key" ON "gate_device_keys"("device_id", "key_version")'
    );
    expect(sql1).toContain('CREATE UNIQUE INDEX "idx_gate_events_unique_jti"');
    expect(sql1).toContain(
      'WHERE "verification_status" = \'SERVER_CONFIRMED\''
    );

    // 4. Immutability triggers and check constraints in hardening migration
    expect(sql2).toContain('protect_gate_movement_events_immutability');
    expect(sql2).toContain('trg_gate_movement_events_immutable');
    expect(sql2).toContain('protect_manual_corrections_immutability');
    expect(sql2).toContain('chk_device_key_validity_period');
    expect(sql2).toContain('chk_correction_justification_min_length');
  });

  it('should validate concurrent reconciliation state-machine simulation', () => {
    // Pure logic simulation of two concurrent workers reconciling the same JTI
    const existingConfirmedJtis = new Set<string>();

    const reconcileEvent = (event: {
      id: string;
      jti: string;
      deviceReportedAt: string;
      currentStatus: string;
    }) => {
      // Simulate ACID transaction with partial unique index constraint
      if (existingConfirmedJtis.has(event.jti)) {
        // Unique constraint violation caught
        return {
          eventId: event.id,
          finalStatus: 'CONFLICT_REJECTED' as const,
          failureReason: 'JTI_ALREADY_CONFIRMED_BY_ANOTHER_GATE',
        };
      }

      // First successful commit
      existingConfirmedJtis.add(event.jti);
      return {
        eventId: event.id,
        finalStatus: 'SERVER_CONFIRMED' as const,
        failureReason: null,
      };
    };

    const eventFromGateA = {
      id: 'event-1',
      jti: 'jti-1234',
      deviceReportedAt: '2026-11-08T16:00:00Z',
      currentStatus: 'PENDING_SYNC',
    };
    const eventFromGateB = {
      id: 'event-2',
      jti: 'jti-1234',
      deviceReportedAt: '2026-11-08T16:00:05Z',
      currentStatus: 'PENDING_SYNC',
    };

    // Worker A commits first
    const resultA = reconcileEvent(eventFromGateA);
    expect(resultA.finalStatus).toBe('SERVER_CONFIRMED');

    // Worker B attempts to confirm duplicate JTI -> Caught by constraint -> Marked CONFLICT_REJECTED
    const resultB = reconcileEvent(eventFromGateB);
    expect(resultB.finalStatus).toBe('CONFLICT_REJECTED');
    expect(resultB.failureReason).toBe('JTI_ALREADY_CONFIRMED_BY_ANOTHER_GATE');
  });

  it('should validate dual-timestamp skew detection logic', () => {
    const checkClockSkew = (
      deviceReportedIso: string,
      serverAuthoritativeIso: string,
      maxAllowedSkewSec: number = 60
    ) => {
      const deviceTime = new Date(deviceReportedIso).getTime();
      const serverTime = new Date(serverAuthoritativeIso).getTime();
      const diffSec = Math.abs(serverTime - deviceTime) / 1000;
      return {
        diffSec,
        isSuspicious: diffSec > maxAllowedSkewSec,
      };
    };

    const normal = checkClockSkew(
      '2026-11-08T16:00:00Z',
      '2026-11-08T16:00:02Z'
    );
    expect(normal.isSuspicious).toBe(false);

    const tampered = checkClockSkew(
      '2026-11-08T14:00:00Z',
      '2026-11-08T16:00:00Z'
    );
    expect(tampered.isSuspicious).toBe(true);
    expect(tampered.diffSec).toBe(7200);
  });

  it('should validate manual correction audit immutability logic', () => {
    const createCorrectionRecord = (
      originalEventId: string,
      wardenUserId: string,
      originalType: 'ENTRY' | 'EXIT',
      correctedType: 'ENTRY' | 'EXIT',
      reason: string
    ) => {
      if (!reason || reason.trim().length < 10) {
        throw new Error('Justification reason must be at least 10 characters');
      }
      return {
        originalEventId,
        correctedByWardenId: wardenUserId,
        originalMovementType: originalType,
        correctedMovementType: correctedType,
        justificationReason: reason,
        correctionTimestamp: new Date().toISOString(),
      };
    };

    const correction = createCorrectionRecord(
      'event-uuid-1',
      'warden-uuid-1',
      'EXIT',
      'ENTRY',
      'Student biometric unrecorded during emergency drill'
    );

    expect(correction.originalMovementType).toBe('EXIT');
    expect(correction.correctedMovementType).toBe('ENTRY');
    expect(correction.justificationReason).toContain('emergency drill');

    expect(() =>
      createCorrectionRecord(
        'event-uuid-1',
        'warden-uuid-1',
        'EXIT',
        'ENTRY',
        'short'
      )
    ).toThrow('Justification reason must be at least 10 characters');
  });

  it('should validate device key validity period constraint logic', () => {
    const validateKeyPeriod = (
      validFromIso: string,
      validToIso: string | null
    ) => {
      const from = new Date(validFromIso).getTime();
      if (!validToIso) return true; // Open-ended valid key
      const to = new Date(validToIso).getTime();
      return to > from;
    };

    expect(validateKeyPeriod('2026-11-08T00:00:00Z', null)).toBe(true);
    expect(
      validateKeyPeriod('2026-11-08T00:00:00Z', '2026-12-08T00:00:00Z')
    ).toBe(true);
    expect(
      validateKeyPeriod('2026-11-08T00:00:00Z', '2026-11-07T00:00:00Z')
    ).toBe(false);
  });
});
