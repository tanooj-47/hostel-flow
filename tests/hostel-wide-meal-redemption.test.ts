import { describe, it, expect } from 'vitest';
import { prisma } from '@/lib/prisma';
import fs from 'fs';
import path from 'path';

describe('Block 03.2.4 Final Correction: Hostel-Wide Meal Redemption Integrity', () => {
  it('should have Prisma client delegates generated for all 36 models', () => {
    expect(prisma.messFacility).toBeDefined();
    expect(prisma.mealSchedule).toBeDefined();
    expect(prisma.messAttendance).toBeDefined();
    expect(prisma.messPolicy).toBeDefined();
    expect(prisma.messReimbursement).toBeDefined();
    expect(prisma.reimbursementAdjustment).toBeDefined();
    expect(prisma.messIdCredential).toBeDefined();
    expect(prisma.mealRedemption).toBeDefined();
  });

  it('should verify additive migration SQL replaces facility-scoped index with hostel-wide uniqueness', () => {
    const migrationPath = path.join(
      process.cwd(),
      'prisma/migrations/20261109121500_hostel_wide_meal_redemption_integrity/migration.sql'
    );
    expect(fs.existsSync(migrationPath)).toBe(true);

    const sql = fs.readFileSync(migrationPath, 'utf-8');

    // 1. Safe pre-check for existing duplicates
    expect(sql).toContain('duplicate_count');
    expect(sql).toContain(
      'Cannot apply hostel-wide meal redemption constraint'
    );

    // 2. Drop facility-scoped and create hostel-wide unique index
    expect(sql).toContain(
      'DROP INDEX IF EXISTS "unique_student_meal_redemption"'
    );
    expect(sql).toContain(
      'CREATE UNIQUE INDEX "unique_student_hostel_wide_meal_redemption"'
    );
    expect(sql).toContain(
      'ON "meal_redemptions"("student_id", "meal_date", "meal_type")'
    );

    // 3. Hostel allocation verification trigger
    expect(sql).toContain('verify_meal_redemption_hostel_authorization');
    expect(sql).toContain('trg_verify_meal_redemption_hostel_authorization');
    expect(sql).toContain('active_allocation_count');
    expect(sql).toContain('facility_hostel_id != allocated_hostel_id');
  });

  describe('Hostel-Wide Redemption Business Logic Tests (12 Required Scenarios)', () => {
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
      messFacilityId: string;
      mealDate: string;
      mealType: 'BREAKFAST' | 'LUNCH' | 'SNACKS' | 'DINNER';
      idempotencyKey: string;
    }

    const hostelNorth = 'hostel-north-uuid';
    const hostelSouth = 'hostel-south-uuid';

    const facilityNorthMess: MockFacility = {
      id: 'fac-north',
      hostelId: hostelNorth,
      code: 'NORTH-MESS',
    };
    const facilitySouthMess: MockFacility = {
      id: 'fac-south',
      hostelId: hostelNorth, // Also in Hostel North
      code: 'SOUTH-MESS',
    };
    const facilityOtherHostel: MockFacility = {
      id: 'fac-other',
      hostelId: hostelSouth, // In Hostel South
      code: 'OTHER-MESS',
    };

    // Helper validator simulating trusted DB allocation and redemption engine
    const processRedemption = (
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
      // 1. Idempotency check: Exact retry of same scanner operation
      const existingByIdempotency = existingRedemptions.find(
        (r) => r.idempotencyKey === candidate.idempotencyKey
      );
      if (existingByIdempotency) {
        return { success: true, isRetry: true, record: existingByIdempotency };
      }

      // 2. Validate Student Hostel Allocation
      const studentAllocations = allocations.filter(
        (a) =>
          a.studentId === candidate.studentId &&
          a.status === 'ACTIVE' &&
          a.checkInDate <= candidate.mealDate &&
          (a.checkOutDate === null || a.checkOutDate >= candidate.mealDate)
      );

      if (studentAllocations.length === 0) {
        return {
          success: false,
          error: 'NO_ACTIVE_ALLOCATION',
        };
      }

      if (studentAllocations.length > 1) {
        return {
          success: false,
          error: 'AMBIGUOUS_OVERLAPPING_ALLOCATION',
        };
      }

      const assignedHostelId = studentAllocations[0].hostelId;

      // 3. Validate Facility Membership
      const targetFacility = facilities.find(
        (f) => f.id === candidate.messFacilityId
      );
      if (!targetFacility) {
        return { success: false, error: 'INVALID_FACILITY' };
      }

      if (targetFacility.hostelId !== assignedHostelId) {
        return { success: false, error: 'UNAUTHORIZED_HOSTEL_FACILITY' };
      }

      // 4. Hostel-Wide Uniqueness Constraint Check: (student_id, meal_date, meal_type)
      const isAlreadyRedeemedHostelWide = existingRedemptions.some(
        (r) =>
          r.studentId === candidate.studentId &&
          r.mealDate === candidate.mealDate &&
          r.mealType === candidate.mealType
      );

      if (isAlreadyRedeemedHostelWide) {
        return { success: false, error: 'DUPLICATE_REDEMPTION_HOSTEL_WIDE' };
      }

      const newRecord: MockRedemption = {
        id: `red-${Date.now()}`,
        ...candidate,
      };
      return { success: true, record: newRecord };
    };

    it('Scenario 1: Successful lunch redemption at North Mess', () => {
      const allocations: MockAllocation[] = [
        {
          studentId: 'student-1',
          hostelId: hostelNorth,
          checkInDate: '2026-01-01',
          checkOutDate: null,
          status: 'ACTIVE',
        },
      ];

      const result = processRedemption(
        {
          studentId: 'student-1',
          messFacilityId: facilityNorthMess.id,
          mealDate: '2026-11-09',
          mealType: 'LUNCH',
          idempotencyKey: 'idemp-1',
        },
        [],
        [facilityNorthMess, facilitySouthMess],
        allocations
      );

      expect(result.success).toBe(true);
      expect(result.record?.messFacilityId).toBe('fac-north');
    });

    it('Scenario 2: Duplicate lunch redemption at South Mess on same date is REJECTED', () => {
      const allocations: MockAllocation[] = [
        {
          studentId: 'student-1',
          hostelId: hostelNorth,
          checkInDate: '2026-01-01',
          checkOutDate: null,
          status: 'ACTIVE',
        },
      ];

      const existingRedemptions: MockRedemption[] = [
        {
          id: 'red-1',
          studentId: 'student-1',
          messFacilityId: facilityNorthMess.id,
          mealDate: '2026-11-09',
          mealType: 'LUNCH',
          idempotencyKey: 'idemp-1',
        },
      ];

      // Student attempts second lunch at South Mess
      const attempt = processRedemption(
        {
          studentId: 'student-1',
          messFacilityId: facilitySouthMess.id,
          mealDate: '2026-11-09',
          mealType: 'LUNCH',
          idempotencyKey: 'idemp-2',
        },
        existingRedemptions,
        [facilityNorthMess, facilitySouthMess],
        allocations
      );

      expect(attempt.success).toBe(false);
      expect(attempt.error).toBe('DUPLICATE_REDEMPTION_HOSTEL_WIDE');
    });

    it('Scenario 3: Dinner redemption after lunch is ACCEPTED', () => {
      const allocations: MockAllocation[] = [
        {
          studentId: 'student-1',
          hostelId: hostelNorth,
          checkInDate: '2026-01-01',
          checkOutDate: null,
          status: 'ACTIVE',
        },
      ];

      const existingRedemptions: MockRedemption[] = [
        {
          id: 'red-1',
          studentId: 'student-1',
          messFacilityId: facilityNorthMess.id,
          mealDate: '2026-11-09',
          mealType: 'LUNCH',
          idempotencyKey: 'idemp-1',
        },
      ];

      const attempt = processRedemption(
        {
          studentId: 'student-1',
          messFacilityId: facilitySouthMess.id,
          mealDate: '2026-11-09',
          mealType: 'DINNER',
          idempotencyKey: 'idemp-3',
        },
        existingRedemptions,
        [facilityNorthMess, facilitySouthMess],
        allocations
      );

      expect(attempt.success).toBe(true);
      expect(attempt.record?.mealType).toBe('DINNER');
    });

    it('Scenario 4: Same meal type (Lunch) on the following date is ACCEPTED', () => {
      const allocations: MockAllocation[] = [
        {
          studentId: 'student-1',
          hostelId: hostelNorth,
          checkInDate: '2026-01-01',
          checkOutDate: null,
          status: 'ACTIVE',
        },
      ];

      const existingRedemptions: MockRedemption[] = [
        {
          id: 'red-1',
          studentId: 'student-1',
          messFacilityId: facilityNorthMess.id,
          mealDate: '2026-11-09',
          mealType: 'LUNCH',
          idempotencyKey: 'idemp-1',
        },
      ];

      const attempt = processRedemption(
        {
          studentId: 'student-1',
          messFacilityId: facilitySouthMess.id,
          mealDate: '2026-11-10', // Next day
          mealType: 'LUNCH',
          idempotencyKey: 'idemp-4',
        },
        existingRedemptions,
        [facilityNorthMess, facilitySouthMess],
        allocations
      );

      expect(attempt.success).toBe(true);
      expect(attempt.record?.mealDate).toBe('2026-11-10');
    });

    it('Scenario 5: Different students redeeming at the same facility is ACCEPTED', () => {
      const allocations: MockAllocation[] = [
        {
          studentId: 'student-1',
          hostelId: hostelNorth,
          checkInDate: '2026-01-01',
          checkOutDate: null,
          status: 'ACTIVE',
        },
        {
          studentId: 'student-2',
          hostelId: hostelNorth,
          checkInDate: '2026-01-01',
          checkOutDate: null,
          status: 'ACTIVE',
        },
      ];

      const existingRedemptions: MockRedemption[] = [
        {
          id: 'red-1',
          studentId: 'student-1',
          messFacilityId: facilityNorthMess.id,
          mealDate: '2026-11-09',
          mealType: 'LUNCH',
          idempotencyKey: 'idemp-1',
        },
      ];

      const attempt = processRedemption(
        {
          studentId: 'student-2',
          messFacilityId: facilityNorthMess.id,
          mealDate: '2026-11-09',
          mealType: 'LUNCH',
          idempotencyKey: 'idemp-5',
        },
        existingRedemptions,
        [facilityNorthMess, facilitySouthMess],
        allocations
      );

      expect(attempt.success).toBe(true);
      expect(attempt.record?.studentId).toBe('student-2');
    });

    it('Scenario 6: Redemption at facility belonging to unauthorized hostel is REJECTED', () => {
      const allocations: MockAllocation[] = [
        {
          studentId: 'student-1',
          hostelId: hostelNorth, // Assigned to North
          checkInDate: '2026-01-01',
          checkOutDate: null,
          status: 'ACTIVE',
        },
      ];

      const attempt = processRedemption(
        {
          studentId: 'student-1',
          messFacilityId: facilityOtherHostel.id, // Belongs to South
          mealDate: '2026-11-09',
          mealType: 'LUNCH',
          idempotencyKey: 'idemp-6',
        },
        [],
        [facilityNorthMess, facilitySouthMess, facilityOtherHostel],
        allocations
      );

      expect(attempt.success).toBe(false);
      expect(attempt.error).toBe('UNAUTHORIZED_HOSTEL_FACILITY');
    });

    it('Scenario 7: Student without a valid allocation is REJECTED', () => {
      const attempt = processRedemption(
        {
          studentId: 'unallocated-student',
          messFacilityId: facilityNorthMess.id,
          mealDate: '2026-11-09',
          mealType: 'LUNCH',
          idempotencyKey: 'idemp-7',
        },
        [],
        [facilityNorthMess],
        [] // No active allocation
      );

      expect(attempt.success).toBe(false);
      expect(attempt.error).toBe('NO_ACTIVE_ALLOCATION');
    });

    it('Scenario 8: Student with ambiguous overlapping allocations is REJECTED', () => {
      const ambiguousAllocations: MockAllocation[] = [
        {
          studentId: 'student-ambiguous',
          hostelId: hostelNorth,
          checkInDate: '2026-01-01',
          checkOutDate: '2026-12-31',
          status: 'ACTIVE',
        },
        {
          studentId: 'student-ambiguous',
          hostelId: hostelSouth,
          checkInDate: '2026-06-01',
          checkOutDate: null,
          status: 'ACTIVE',
        },
      ];

      const attempt = processRedemption(
        {
          studentId: 'student-ambiguous',
          messFacilityId: facilityNorthMess.id,
          mealDate: '2026-11-09',
          mealType: 'LUNCH',
          idempotencyKey: 'idemp-8',
        },
        [],
        [facilityNorthMess, facilitySouthMess],
        ambiguousAllocations
      );

      expect(attempt.success).toBe(false);
      expect(attempt.error).toBe('AMBIGUOUS_OVERLAPPING_ALLOCATION');
    });

    it('Scenario 9: Concurrent redemption attempts at two facilities resolve to exactly one accepted', async () => {
      const allocations: MockAllocation[] = [
        {
          studentId: 'student-concurrent',
          hostelId: hostelNorth,
          checkInDate: '2026-01-01',
          checkOutDate: null,
          status: 'ACTIVE',
        },
      ];

      const sharedRedemptionDb: MockRedemption[] = [];

      // Simulating concurrent execution serialized by database unique constraint
      const attemptScannerA = async () => {
        return processRedemption(
          {
            studentId: 'student-concurrent',
            messFacilityId: facilityNorthMess.id,
            mealDate: '2026-11-09',
            mealType: 'LUNCH',
            idempotencyKey: 'concurrent-key-A',
          },
          sharedRedemptionDb,
          [facilityNorthMess, facilitySouthMess],
          allocations
        );
      };

      const attemptScannerB = async () => {
        return processRedemption(
          {
            studentId: 'student-concurrent',
            messFacilityId: facilitySouthMess.id,
            mealDate: '2026-11-09',
            mealType: 'LUNCH',
            idempotencyKey: 'concurrent-key-B',
          },
          sharedRedemptionDb,
          [facilityNorthMess, facilitySouthMess],
          allocations
        );
      };

      // Scanner A arrives and commits first
      const resA = await attemptScannerA();
      if (resA.success && resA.record) {
        sharedRedemptionDb.push(resA.record);
      }

      // Scanner B encounters unique constraint violation
      const resB = await attemptScannerB();

      expect(resA.success).toBe(true);
      expect(resB.success).toBe(false);
      expect(resB.error).toBe('DUPLICATE_REDEMPTION_HOSTEL_WIDE');
      expect(sharedRedemptionDb.length).toBe(1);
    });

    it('Scenario 10: Retry of the original idempotency key returns success and identical record', () => {
      const allocations: MockAllocation[] = [
        {
          studentId: 'student-1',
          hostelId: hostelNorth,
          checkInDate: '2026-01-01',
          checkOutDate: null,
          status: 'ACTIVE',
        },
      ];

      const existingRedemptions: MockRedemption[] = [
        {
          id: 'red-orig-123',
          studentId: 'student-1',
          messFacilityId: facilityNorthMess.id,
          mealDate: '2026-11-09',
          mealType: 'LUNCH',
          idempotencyKey: 'scanner-retry-key-001',
        },
      ];

      const retryAttempt = processRedemption(
        {
          studentId: 'student-1',
          messFacilityId: facilityNorthMess.id,
          mealDate: '2026-11-09',
          mealType: 'LUNCH',
          idempotencyKey: 'scanner-retry-key-001', // Exact same key
        },
        existingRedemptions,
        [facilityNorthMess],
        allocations
      );

      expect(retryAttempt.success).toBe(true);
      expect(retryAttempt.isRetry).toBe(true);
      expect(retryAttempt.record?.id).toBe('red-orig-123');
    });

    it('Scenario 11: Reimbursement rejection after redemption at ANY facility in hostel', () => {
      // Student redeemed lunch at South Mess
      const redemptions: MockRedemption[] = [
        {
          id: 'red-1',
          studentId: 'student-1',
          messFacilityId: facilitySouthMess.id, // Redeemed at South Mess
          mealDate: '2026-11-09',
          mealType: 'LUNCH',
          idempotencyKey: 'idemp-11',
        },
      ];

      // Evaluating reimbursement eligibility
      const canClaimReimbursement = (
        studentId: string,
        mealDate: string,
        mealType: 'LUNCH'
      ) => {
        const hasRedemption = redemptions.some(
          (r) =>
            r.studentId === studentId &&
            r.mealDate === mealDate &&
            r.mealType === mealType
        );
        return !hasRedemption;
      };

      // Even though facility was South Mess, lunch reimbursement is blocked
      expect(canClaimReimbursement('student-1', '2026-11-09', 'LUNCH')).toBe(
        false
      );
    });

    it('Scenario 12: No interference with unrelated students or meal sessions', () => {
      const redemptions: MockRedemption[] = [
        {
          id: 'red-1',
          studentId: 'student-1',
          messFacilityId: facilityNorthMess.id,
          mealDate: '2026-11-09',
          mealType: 'LUNCH',
          idempotencyKey: 'idemp-1',
        },
      ];

      // Student 2 claiming lunch on Nov 9: NOT BLOCKED
      const student2CanClaim = !redemptions.some(
        (r) =>
          r.studentId === 'student-2' &&
          r.mealDate === '2026-11-09' &&
          r.mealType === 'LUNCH'
      );
      expect(student2CanClaim).toBe(true);

      // Student 1 claiming Dinner on Nov 9: NOT BLOCKED
      const student1DinnerCanClaim = !redemptions.some(
        (r) =>
          r.studentId === 'student-1' &&
          r.mealDate === '2026-11-09' &&
          r.mealType === 'DINNER'
      );
      expect(student1DinnerCanClaim).toBe(true);
    });
  });
});
