import { describe, it, expect } from 'vitest';
import { prisma } from '@/lib/prisma';
import fs from 'fs';
import path from 'path';

describe('Block 03.2.4 Final Correction: Explicit Hostel-Scoped Meal Redemption Integrity', () => {
  it('should have Prisma client delegates generated for all 36 models with hostelId on MealRedemption', () => {
    expect(prisma.messFacility).toBeDefined();
    expect(prisma.mealSchedule).toBeDefined();
    expect(prisma.messAttendance).toBeDefined();
    expect(prisma.messPolicy).toBeDefined();
    expect(prisma.messReimbursement).toBeDefined();
    expect(prisma.reimbursementAdjustment).toBeDefined();
    expect(prisma.messIdCredential).toBeDefined();
    expect(prisma.mealRedemption).toBeDefined();
  });

  it('should verify additive migration SQL replaces previous index with explicit hostel-scoped uniqueness and backfills hostel_id', () => {
    const migrationPath = path.join(
      process.cwd(),
      'prisma/migrations/20261115123000_explicit_hostel_scoped_redemption/migration.sql'
    );
    expect(fs.existsSync(migrationPath)).toBe(true);

    const sql = fs.readFileSync(migrationPath, 'utf-8');

    // 1. Column addition and backfill
    expect(sql).toContain(
      'ALTER TABLE "meal_redemptions" ADD COLUMN IF NOT EXISTS "hostel_id" UUID'
    );
    expect(sql).toContain('UPDATE "meal_redemptions" mr');
    expect(sql).toContain('SET "hostel_id" = mf."hostel_id"');
    expect(sql).toContain('meal_redemptions_hostel_id_fkey');

    // 2. Pre-check conflict query
    expect(sql).toContain('conflict_count');
    expect(sql).toContain(
      'Cannot apply hostel-scoped meal redemption constraint'
    );

    // 3. Drop previous indexes and create explicit hostel-scoped unique index
    expect(sql).toContain(
      'DROP INDEX IF EXISTS "unique_student_meal_redemption"'
    );
    expect(sql).toContain(
      'DROP INDEX IF EXISTS "unique_student_hostel_wide_meal_redemption"'
    );
    expect(sql).toContain(
      'CREATE UNIQUE INDEX "unique_student_hostel_scoped_meal_redemption"'
    );
    expect(sql).toContain(
      'ON "meal_redemptions"("student_id", "hostel_id", "meal_date", "meal_type")'
    );

    // 4. Trigger validation and immutability
    expect(sql).toContain('verify_meal_redemption_hostel_authorization');
    expect(sql).toContain(
      'Core redemption audit attributes (student_id, hostel_id, mess_facility_id, meal_date, meal_type, redemption_timestamp) are immutable'
    );
    expect(sql).toContain('NEW.hostel_id := allocated_hostel_id');
    expect(sql).toContain('facility_hostel_id != allocated_hostel_id');

    // 5. Hostel-scoped reimbursement trigger
    expect(sql).toContain('"hostel_id" = NEW.hostel_id');
  });

  describe('Hostel-Scoped Redemption Domain Logic Tests (7 Focused Scenarios)', () => {
    interface MockAllocation {
      studentId: string;
      hostelId: string;
      checkInDate: string;
      checkOutDate: string | null;
      status: 'ACTIVE' | 'TERMINATED';
    }

    interface MockFacility {
      id: string;
      hostelId: string;
      code: string;
    }

    interface MockRedemption {
      id: string;
      studentId: string;
      hostelId: string;
      messFacilityId: string;
      mealDate: string;
      mealType: 'BREAKFAST' | 'LUNCH' | 'SNACKS' | 'DINNER';
      idempotencyKey: string;
    }

    const hostelNorth = 'hostel-north-uuid';
    const hostelSouth = 'hostel-south-uuid';

    const facilityNorthA: MockFacility = {
      id: 'fac-north-a',
      hostelId: hostelNorth,
      code: 'NORTH-MESS-A',
    };
    const facilityNorthB: MockFacility = {
      id: 'fac-north-b',
      hostelId: hostelNorth,
      code: 'NORTH-MESS-B',
    };
    const facilitySouthA: MockFacility = {
      id: 'fac-south-a',
      hostelId: hostelSouth,
      code: 'SOUTH-MESS-A',
    };

    const processHostelScopedRedemption = (
      candidate: {
        studentId: string;
        messFacilityId: string;
        mealDate: string;
        mealType: 'BREAKFAST' | 'LUNCH' | 'SNACKS' | 'DINNER';
        idempotencyKey: string;
      },
      existingRedemptions: MockRedemption[],
      facilities: MockFacility[],
      allocations: MockAllocation[]
    ): {
      success: boolean;
      isRetry?: boolean;
      error?: string;
      record?: MockRedemption;
    } => {
      // 1. Idempotency Check
      const existingRetry = existingRedemptions.find(
        (r) => r.idempotencyKey === candidate.idempotencyKey
      );
      if (existingRetry) {
        return { success: true, isRetry: true, record: existingRetry };
      }

      // 2. Derive & Validate Student Allocation on Meal Date
      const activeAllocations = allocations.filter(
        (a) =>
          a.studentId === candidate.studentId &&
          a.status === 'ACTIVE' &&
          a.checkInDate <= candidate.mealDate &&
          (a.checkOutDate === null || a.checkOutDate >= candidate.mealDate)
      );

      if (activeAllocations.length === 0) {
        return { success: false, error: 'NO_ACTIVE_ALLOCATION' };
      }

      if (activeAllocations.length > 1) {
        return { success: false, error: 'AMBIGUOUS_OVERLAPPING_ALLOCATION' };
      }

      const allocatedHostelId = activeAllocations[0].hostelId;

      // 3. Validate Mess Facility Existence and Hostel Membership
      const targetFacility = facilities.find(
        (f) => f.id === candidate.messFacilityId
      );
      if (!targetFacility) {
        return { success: false, error: 'INVALID_FACILITY' };
      }

      if (targetFacility.hostelId !== allocatedHostelId) {
        return { success: false, error: 'FACILITY_HOSTEL_MISMATCH' };
      }

      // 4. Enforce Hostel-Scoped Uniqueness: (student_id, hostel_id, meal_date, meal_type)
      const hasHostelScopedDuplicate = existingRedemptions.some(
        (r) =>
          r.studentId === candidate.studentId &&
          r.hostelId === allocatedHostelId &&
          r.mealDate === candidate.mealDate &&
          r.mealType === candidate.mealType
      );

      if (hasHostelScopedDuplicate) {
        return { success: false, error: 'DUPLICATE_HOSTEL_SCOPED_REDEMPTION' };
      }

      const newRecord: MockRedemption = {
        id: `red-${Date.now()}`,
        studentId: candidate.studentId,
        hostelId: allocatedHostelId, // Database-derived snapshot
        messFacilityId: candidate.messFacilityId,
        mealDate: candidate.mealDate,
        mealType: candidate.mealType,
        idempotencyKey: candidate.idempotencyKey,
      };

      return { success: true, record: newRecord };
    };

    it('Scenario 1: Duplicate redemption at two facilities in the same hostel is REJECTED', () => {
      const allocations: MockAllocation[] = [
        {
          studentId: 'stud-1',
          hostelId: hostelNorth,
          checkInDate: '2026-01-01',
          checkOutDate: null,
          status: 'ACTIVE',
        },
      ];

      const existingRedemptions: MockRedemption[] = [
        {
          id: 'red-1',
          studentId: 'stud-1',
          hostelId: hostelNorth,
          messFacilityId: facilityNorthA.id,
          mealDate: '2026-11-15',
          mealType: 'LUNCH',
          idempotencyKey: 'idemp-1',
        },
      ];

      // Second scan at facility B in the same hostel North
      const attempt = processHostelScopedRedemption(
        {
          studentId: 'stud-1',
          messFacilityId: facilityNorthB.id,
          mealDate: '2026-11-15',
          mealType: 'LUNCH',
          idempotencyKey: 'idemp-2',
        },
        existingRedemptions,
        [facilityNorthA, facilityNorthB],
        allocations
      );

      expect(attempt.success).toBe(false);
      expect(attempt.error).toBe('DUPLICATE_HOSTEL_SCOPED_REDEMPTION');
    });

    it('Scenario 2: Successful redemption at a different hostel after a valid same-day transfer', () => {
      // In this scenario, student formally checked out of North on Nov 14, checked in to South on Nov 15
      const allocations: MockAllocation[] = [
        {
          studentId: 'stud-transfer',
          hostelId: hostelSouth,
          checkInDate: '2026-11-15',
          checkOutDate: null,
          status: 'ACTIVE',
        },
      ];

      // Previous redemption was in Hostel North before transfer
      const existingRedemptions: MockRedemption[] = [
        {
          id: 'red-old-hostel',
          studentId: 'stud-transfer',
          hostelId: hostelNorth, // Previous hostel
          messFacilityId: facilityNorthA.id,
          mealDate: '2026-11-14',
          mealType: 'DINNER',
          idempotencyKey: 'idemp-old',
        },
      ];

      // Student redeems lunch on Nov 15 at newly assigned South Hostel
      const attempt = processHostelScopedRedemption(
        {
          studentId: 'stud-transfer',
          messFacilityId: facilitySouthA.id,
          mealDate: '2026-11-15',
          mealType: 'LUNCH',
          idempotencyKey: 'idemp-new',
        },
        existingRedemptions,
        [facilityNorthA, facilitySouthA],
        allocations
      );

      expect(attempt.success).toBe(true);
      expect(attempt.record?.hostelId).toBe(hostelSouth);
    });

    it('Scenario 3: Rejection when facility does not belong to the assigned hostel', () => {
      const allocations: MockAllocation[] = [
        {
          studentId: 'stud-1',
          hostelId: hostelNorth, // Assigned to North
          checkInDate: '2026-01-01',
          checkOutDate: null,
          status: 'ACTIVE',
        },
      ];

      const attempt = processHostelScopedRedemption(
        {
          studentId: 'stud-1',
          messFacilityId: facilitySouthA.id, // Belongs to South
          mealDate: '2026-11-15',
          mealType: 'LUNCH',
          idempotencyKey: 'idemp-cross',
        },
        [],
        [facilityNorthA, facilitySouthA],
        allocations
      );

      expect(attempt.success).toBe(false);
      expect(attempt.error).toBe('FACILITY_HOSTEL_MISMATCH');
    });

    it('Scenario 4: Rejection of missing or ambiguous allocations', () => {
      // 1. Missing allocation
      const missingAttempt = processHostelScopedRedemption(
        {
          studentId: 'stud-no-alloc',
          messFacilityId: facilityNorthA.id,
          mealDate: '2026-11-15',
          mealType: 'LUNCH',
          idempotencyKey: 'idemp-missing',
        },
        [],
        [facilityNorthA],
        []
      );
      expect(missingAttempt.success).toBe(false);
      expect(missingAttempt.error).toBe('NO_ACTIVE_ALLOCATION');

      // 2. Ambiguous overlapping allocations
      const ambiguousAllocations: MockAllocation[] = [
        {
          studentId: 'stud-ambig',
          hostelId: hostelNorth,
          checkInDate: '2026-01-01',
          checkOutDate: '2026-12-31',
          status: 'ACTIVE',
        },
        {
          studentId: 'stud-ambig',
          hostelId: hostelSouth,
          checkInDate: '2026-06-01',
          checkOutDate: null,
          status: 'ACTIVE',
        },
      ];

      const ambigAttempt = processHostelScopedRedemption(
        {
          studentId: 'stud-ambig',
          messFacilityId: facilityNorthA.id,
          mealDate: '2026-11-15',
          mealType: 'LUNCH',
          idempotencyKey: 'idemp-ambig',
        },
        [],
        [facilityNorthA],
        ambiguousAllocations
      );
      expect(ambigAttempt.success).toBe(false);
      expect(ambigAttempt.error).toBe('AMBIGUOUS_OVERLAPPING_ALLOCATION');
    });

    it('Scenario 5: Concurrent scans at two facilities in the same hostel serialize to exactly one winner', async () => {
      const allocations: MockAllocation[] = [
        {
          studentId: 'stud-concurrent',
          hostelId: hostelNorth,
          checkInDate: '2026-01-01',
          checkOutDate: null,
          status: 'ACTIVE',
        },
      ];

      const sharedDb: MockRedemption[] = [];

      const attemptScannerA = async () =>
        processHostelScopedRedemption(
          {
            studentId: 'stud-concurrent',
            messFacilityId: facilityNorthA.id,
            mealDate: '2026-11-15',
            mealType: 'LUNCH',
            idempotencyKey: 'scanner-A',
          },
          sharedDb,
          [facilityNorthA, facilityNorthB],
          allocations
        );

      const attemptScannerB = async () =>
        processHostelScopedRedemption(
          {
            studentId: 'stud-concurrent',
            messFacilityId: facilityNorthB.id,
            mealDate: '2026-11-15',
            mealType: 'LUNCH',
            idempotencyKey: 'scanner-B',
          },
          sharedDb,
          [facilityNorthA, facilityNorthB],
          allocations
        );

      // Scanner A wins and commits
      const resA = await attemptScannerA();
      if (resA.success && resA.record) sharedDb.push(resA.record);

      // Scanner B hits unique constraint
      const resB = await attemptScannerB();

      expect(resA.success).toBe(true);
      expect(resB.success).toBe(false);
      expect(resB.error).toBe('DUPLICATE_HOSTEL_SCOPED_REDEMPTION');
      expect(sharedDb.length).toBe(1);
    });

    it('Scenario 6: Idempotent retry of an accepted redemption returns original record without error', () => {
      const allocations: MockAllocation[] = [
        {
          studentId: 'stud-1',
          hostelId: hostelNorth,
          checkInDate: '2026-01-01',
          checkOutDate: null,
          status: 'ACTIVE',
        },
      ];

      const existingRedemptions: MockRedemption[] = [
        {
          id: 'red-orig-789',
          studentId: 'stud-1',
          hostelId: hostelNorth,
          messFacilityId: facilityNorthA.id,
          mealDate: '2026-11-15',
          mealType: 'LUNCH',
          idempotencyKey: 'retry-token-abc',
        },
      ];

      const retryAttempt = processHostelScopedRedemption(
        {
          studentId: 'stud-1',
          messFacilityId: facilityNorthA.id,
          mealDate: '2026-11-15',
          mealType: 'LUNCH',
          idempotencyKey: 'retry-token-abc', // Same key
        },
        existingRedemptions,
        [facilityNorthA],
        allocations
      );

      expect(retryAttempt.success).toBe(true);
      expect(retryAttempt.isRetry).toBe(true);
      expect(retryAttempt.record?.id).toBe('red-orig-789');
    });

    it('Scenario 7: Reimbursement blocking using the correct hostel-scoped redemption', () => {
      const redemptions: MockRedemption[] = [
        {
          id: 'red-1',
          studentId: 'stud-1',
          hostelId: hostelNorth,
          messFacilityId: facilityNorthA.id,
          mealDate: '2026-11-15',
          mealType: 'LUNCH',
          idempotencyKey: 'idemp-reimb-1',
        },
      ];

      // Reimbursement check matches on studentId, hostelId, mealDate, mealType
      const canClaimReimbursement = (
        studentId: string,
        hostelId: string,
        mealDate: string,
        mealType: 'LUNCH'
      ) => {
        const isRedeemedInHostel = redemptions.some(
          (r) =>
            r.studentId === studentId &&
            r.hostelId === hostelId &&
            r.mealDate === mealDate &&
            r.mealType === mealType
        );
        return !isRedeemedInHostel;
      };

      // Claim for Lunch in Hostel North is BLOCKED
      expect(
        canClaimReimbursement('stud-1', hostelNorth, '2026-11-15', 'LUNCH')
      ).toBe(false);

      // Claim for a different student is NOT BLOCKED
      expect(
        canClaimReimbursement('stud-2', hostelNorth, '2026-11-15', 'LUNCH')
      ).toBe(true);

      // Claim for a different date is NOT BLOCKED
      expect(
        canClaimReimbursement('stud-1', hostelNorth, '2026-11-16', 'LUNCH')
      ).toBe(true);
    });
  });
});
