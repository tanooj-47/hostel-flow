import { describe, it, expect, vi } from 'vitest';
import { Prisma } from '@prisma/client';
import { StudentLockManager, STUDENT_LOCK_DOMAINS } from '../src/lib/locking';
import fs from 'fs';
import path from 'path';

interface AllocationRecord {
  id: string;
  studentId: string;
  hostelId: string;
  checkInDate: string; // YYYY-MM-DD
  checkOutDate: string | null; // YYYY-MM-DD
  status: 'ACTIVE' | 'TERMINATED' | 'CANCELLED';
}

interface MealRedemptionRecord {
  id: string;
  studentId: string;
  hostelId: string;
  messFacilityId: string;
  mealDate: string; // YYYY-MM-DD
  mealType: 'BREAKFAST' | 'LUNCH' | 'SNACKS' | 'DINNER';
  redemptionTimestamp: string;
}

/**
 * Domain Service mimicking transactional allocation and redemption handling
 * with the exact PostgreSQL GiST and Trigger rules.
 *
 * NOTE: These are simulated domain-level unit tests.
 * They are NOT live multi-client PostgreSQL concurrency tests.
 */
class AllocationAndRedemptionService {
  private allocations: AllocationRecord[] = [];
  private redemptions: MealRedemptionRecord[] = [];

  // Active locks per student (mimicking transaction-scoped advisory locks)
  private activeLocks: Map<string, string> = new Map();

  // Acquire transaction lock
  acquireLock(studentId: string, txId: string): boolean {
    if (
      this.activeLocks.has(studentId) &&
      this.activeLocks.get(studentId) !== txId
    ) {
      return false; // Lock collision: wait or reject
    }
    this.activeLocks.set(studentId, txId);
    return true;
  }

  releaseLock(studentId: string, txId: string) {
    if (this.activeLocks.get(studentId) === txId) {
      this.activeLocks.delete(studentId);
    }
  }

  /**
   * Evaluates GiST constraint:
   * EXCLUDE USING gist (student_id WITH =, daterange(check_in_date, COALESCE(check_out_date, 'infinity'), '[]') WITH &&)
   * WHERE (allocation_status = 'ACTIVE')
   */
  createAllocation(
    txId: string,
    allocation: Omit<AllocationRecord, 'id'>
  ): { success: boolean; error?: string; record?: AllocationRecord } {
    if (!this.acquireLock(allocation.studentId, txId)) {
      return { success: false, error: 'LOCK_TIMEOUT_OR_CONTENTION' };
    }

    if (allocation.status === 'ACTIVE') {
      const checkIn = new Date(allocation.checkInDate).getTime();
      const checkOut = allocation.checkOutDate
        ? new Date(allocation.checkOutDate).getTime()
        : Infinity;

      for (const existing of this.allocations) {
        if (
          existing.studentId === allocation.studentId &&
          existing.status === 'ACTIVE'
        ) {
          const exCheckIn = new Date(existing.checkInDate).getTime();
          const exCheckOut = existing.checkOutDate
            ? new Date(existing.checkOutDate).getTime()
            : Infinity;

          // daterange '[]' overlap: max(start) <= min(end)
          const overlapStart = Math.max(checkIn, exCheckIn);
          const overlapEnd = Math.min(checkOut, exCheckOut);

          if (overlapStart <= overlapEnd) {
            return {
              success: false,
              error:
                'no_overlapping_student_allocations: Overlapping active allocation detected for student on same calendar date.',
            };
          }
        }
      }
    }

    const record: AllocationRecord = {
      ...allocation,
      id: `alloc-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    };
    this.allocations.push(record);
    return { success: true, record };
  }

  /**
   * Executes Hostel Transfer:
   * Closes current allocation at previous date or sets boundaries,
   * activating new allocation effective at beginning of calendar day (00:00).
   */
  executeHostelTransfer(
    txId: string,
    studentId: string,
    currentAllocId: string,
    newHostelId: string,
    transferEffectiveDate: string // YYYY-MM-DD
  ): { success: boolean; error?: string } {
    if (!this.acquireLock(studentId, txId)) {
      return { success: false, error: 'LOCK_TIMEOUT_OR_CONTENTION' };
    }

    const currentAlloc = this.allocations.find((a) => a.id === currentAllocId);
    if (!currentAlloc || currentAlloc.status !== 'ACTIVE') {
      return { success: false, error: 'CURRENT_ALLOCATION_NOT_ACTIVE' };
    }

    // Transfer boundary rule: previous allocation must end on the preceding calendar date
    const effectiveTime = new Date(transferEffectiveDate).getTime();
    const dayBefore = new Date(effectiveTime - 86400000)
      .toISOString()
      .split('T')[0];

    const previousCheckOut = currentAlloc.checkOutDate;
    currentAlloc.checkOutDate = dayBefore;

    // Create new allocation starting transferEffectiveDate
    const newAllocResult = this.createAllocation(txId, {
      studentId,
      hostelId: newHostelId,
      checkInDate: transferEffectiveDate,
      checkOutDate: null,
      status: 'ACTIVE',
    });

    if (!newAllocResult.success) {
      // Rollback current allocation modification on failure
      currentAlloc.checkOutDate = previousCheckOut;
      return { success: false, error: newAllocResult.error };
    }

    return { success: true };
  }

  /**
   * Executes Meal Redemption mimicking trigger trg_verify_meal_redemption_hostel_authorization
   */
  redeemMeal(
    txId: string,
    redemption: {
      studentId: string;
      messFacilityId: string;
      facilityHostelId: string;
      mealDate: string;
      mealType: 'BREAKFAST' | 'LUNCH' | 'SNACKS' | 'DINNER';
    }
  ): { success: boolean; error?: string; record?: MealRedemptionRecord } {
    if (!this.acquireLock(redemption.studentId, txId)) {
      return { success: false, error: 'LOCK_TIMEOUT_OR_CONTENTION' };
    }

    // 1. Resolve active allocation on mealDate
    const matchingAllocations = this.allocations.filter((a) => {
      if (a.studentId !== redemption.studentId || a.status !== 'ACTIVE')
        return false;
      const inDate = a.checkInDate;
      const outDate = a.checkOutDate;
      return (
        inDate <= redemption.mealDate &&
        (outDate === null || outDate >= redemption.mealDate)
      );
    });

    if (matchingAllocations.length === 0) {
      return {
        success: false,
        error: `Meal redemption authorization rejected: Student ${redemption.studentId} has no active hostel allocation on date ${redemption.mealDate}.`,
      };
    }

    if (matchingAllocations.length > 1) {
      return {
        success: false,
        error: `Meal redemption authorization rejected: Student ${redemption.studentId} has ${matchingAllocations.length} ambiguous overlapping active allocations on date ${redemption.mealDate}.`,
      };
    }

    const allocatedHostelId = matchingAllocations[0].hostelId;

    // 2. Validate mess facility belongs to allocated hostel
    if (redemption.facilityHostelId !== allocatedHostelId) {
      return {
        success: false,
        error: `Meal redemption authorization rejected: Facility ${redemption.messFacilityId} belongs to hostel ${redemption.facilityHostelId}, but student ${redemption.studentId} is assigned to hostel ${allocatedHostelId}.`,
      };
    }

    // 3. Check composite unique index: (student_id, hostel_id, meal_date, meal_type)
    const duplicate = this.redemptions.find(
      (r) =>
        r.studentId === redemption.studentId &&
        r.hostelId === allocatedHostelId &&
        r.mealDate === redemption.mealDate &&
        r.mealType === redemption.mealType
    );

    if (duplicate) {
      return {
        success: false,
        error:
          'unique_student_hostel_scoped_meal_redemption: Student already redeemed this meal in this hostel on this date.',
      };
    }

    const record: MealRedemptionRecord = {
      id: `redm-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      studentId: redemption.studentId,
      hostelId: allocatedHostelId,
      messFacilityId: redemption.messFacilityId,
      mealDate: redemption.mealDate,
      mealType: redemption.mealType,
      redemptionTimestamp: new Date().toISOString(),
    };

    this.redemptions.push(record);
    return { success: true, record };
  }

  getRedemptions() {
    return this.redemptions;
  }
}

describe('Block 03.2.4 Final Transfer & Allocation Concurrency Audit', () => {
  describe('1. Advisory Lock Query & Prisma API Implementation', () => {
    it('generates 64-bit hashtextextended parameterized advisory lock SQL', () => {
      const studentId = '11111111-1111-1111-1111-111111111111';
      const lockSql = StudentLockManager.getAdvisoryLockSql(studentId);

      // Must use 64-bit hashtextextended
      expect(lockSql.text).toContain(
        'SELECT pg_advisory_xact_lock(hashtextextended('
      );
      expect(lockSql.text).toContain('0::bigint');

      // Parameterized: never raw string interpolated
      expect(lockSql.values).toEqual([
        `${STUDENT_LOCK_DOMAINS.ALLOCATION_REDEMPTION}${studentId}`,
      ]);
    });

    it('executes via Prisma $queryRaw and NOT $executeRaw', async () => {
      const studentId = '22222222-2222-2222-2222-222222222222';
      const queryRawSpy = vi
        .fn()
        .mockResolvedValue([{ pg_advisory_xact_lock: '' }]);
      const executeRawSpy = vi.fn();

      const mockTx = {
        $queryRaw: queryRawSpy,
        $executeRaw: executeRawSpy,
      } as unknown as Prisma.TransactionClient;

      await StudentLockManager.acquireStudentLock(mockTx, studentId);

      expect(queryRawSpy).toHaveBeenCalledTimes(1);
      expect(executeRawSpy).not.toHaveBeenCalled();

      const calledArg = queryRawSpy.mock.calls[0][0] as Prisma.Sql;
      expect(calledArg.text).toContain(
        'SELECT pg_advisory_xact_lock(hashtextextended('
      );
      expect(calledArg.values).toEqual([
        `student_allocation_redemption_${studentId}`,
      ]);
    });
  });

  describe('2. Audit of Existing Source Files for Mutation Paths', () => {
    it('verifies src/modules contains domain boundaries only (service mutation layers are not yet implemented)', () => {
      const modulesDir = path.join(process.cwd(), 'src', 'modules');
      const moduleDirs = fs.readdirSync(modulesDir);

      expect(moduleDirs).toContain('mess');
      expect(moduleDirs).toContain('students');
      expect(moduleDirs).toContain('hostel');

      // Check each module index - must be boundary marker only
      for (const mod of moduleDirs) {
        const indexPath = path.join(modulesDir, mod, 'index.ts');
        if (fs.existsSync(indexPath)) {
          const content = fs.readFileSync(indexPath, 'utf-8');
          // No mutation functions exist yet (clean DB foundation milestone)
          expect(content).not.toContain('createAllocation');
          expect(content).not.toContain('redeemMeal');
          expect(content).not.toContain('transferStudent');
        }
      }
    });
  });

  describe('3. Same-Day Hostel Transfer & Allocation Semantics (Unit Simulation)', () => {
    it('Scenario 1: allows redemption before a scheduled future transfer', () => {
      const service = new AllocationAndRedemptionService();
      const studentId = 'student-alice';
      const hostelA = 'hostel-alpha';
      const hostelB = 'hostel-beta';

      // Alice is in Hostel A from 2026-11-01 to 2026-11-14
      service.createAllocation('tx-1', {
        studentId,
        hostelId: hostelA,
        checkInDate: '2026-11-01',
        checkOutDate: '2026-11-14',
        status: 'ACTIVE',
      });
      service.releaseLock(studentId, 'tx-1');

      // Scheduled future transfer to Hostel B starting 2026-11-15
      service.createAllocation('tx-2', {
        studentId,
        hostelId: hostelB,
        checkInDate: '2026-11-15',
        checkOutDate: null,
        status: 'ACTIVE',
      });
      service.releaseLock(studentId, 'tx-2');

      // Alice redeems lunch on 2026-11-10 (before transfer date)
      const redemptionResult = service.redeemMeal('tx-3', {
        studentId,
        messFacilityId: 'mess-alpha-dining',
        facilityHostelId: hostelA,
        mealDate: '2026-11-10',
        mealType: 'LUNCH',
      });
      service.releaseLock(studentId, 'tx-3');

      expect(redemptionResult.success).toBe(true);
      expect(redemptionResult.record?.hostelId).toBe(hostelA);
    });

    it('Scenario 2: allows redemption at new hostel after a transfer becomes effective', () => {
      const service = new AllocationAndRedemptionService();
      const studentId = 'student-alice';
      const hostelA = 'hostel-alpha';
      const hostelB = 'hostel-beta';

      service.createAllocation('tx-1', {
        studentId,
        hostelId: hostelA,
        checkInDate: '2026-11-01',
        checkOutDate: '2026-11-14',
        status: 'ACTIVE',
      });
      service.releaseLock(studentId, 'tx-1');

      service.createAllocation('tx-2', {
        studentId,
        hostelId: hostelB,
        checkInDate: '2026-11-15',
        checkOutDate: null,
        status: 'ACTIVE',
      });
      service.releaseLock(studentId, 'tx-2');

      // On 2026-11-15, Alice is in Hostel B
      const resultB = service.redeemMeal('tx-3', {
        studentId,
        messFacilityId: 'mess-beta-dining',
        facilityHostelId: hostelB,
        mealDate: '2026-11-15',
        mealType: 'LUNCH',
      });
      service.releaseLock(studentId, 'tx-3');

      expect(resultB.success).toBe(true);
      expect(resultB.record?.hostelId).toBe(hostelB);

      // Attempting to redeem at old Hostel A on 2026-11-15 is rejected
      const resultOld = service.redeemMeal('tx-4', {
        studentId,
        messFacilityId: 'mess-alpha-dining',
        facilityHostelId: hostelA,
        mealDate: '2026-11-15',
        mealType: 'DINNER',
      });
      service.releaseLock(studentId, 'tx-4');

      expect(resultOld.success).toBe(false);
      expect(resultOld.error).toContain(
        'belongs to hostel hostel-alpha, but student student-alice is assigned to hostel hostel-beta'
      );
    });

    it('Scenario 3: rejects attempted overlapping same-day hostel allocations', () => {
      const service = new AllocationAndRedemptionService();
      const studentId = 'student-bob';
      const hostelA = 'hostel-alpha';
      const hostelB = 'hostel-beta';

      // Bob has active allocation in Hostel A
      service.createAllocation('tx-1', {
        studentId,
        hostelId: hostelA,
        checkInDate: '2026-11-01',
        checkOutDate: '2026-11-20',
        status: 'ACTIVE',
      });
      service.releaseLock(studentId, 'tx-1');

      // Attempted concurrent allocation in Hostel B with overlapping dates (e.g., 2026-11-15 to 2026-11-30)
      const overlappingResult = service.createAllocation('tx-2', {
        studentId,
        hostelId: hostelB,
        checkInDate: '2026-11-15',
        checkOutDate: '2026-11-30',
        status: 'ACTIVE',
      });
      service.releaseLock(studentId, 'tx-2');

      expect(overlappingResult.success).toBe(false);
      expect(overlappingResult.error).toContain(
        'no_overlapping_student_allocations'
      );
    });

    it('Scenario 4: preserves existing redemption history after a subsequent hostel transfer without modification', () => {
      const service = new AllocationAndRedemptionService();
      const studentId = 'student-charlie';
      const hostelA = 'hostel-alpha';
      const hostelB = 'hostel-beta';

      // 1. Initial allocation in Hostel A
      const allocA = service.createAllocation('tx-1', {
        studentId,
        hostelId: hostelA,
        checkInDate: '2026-11-01',
        checkOutDate: null,
        status: 'ACTIVE',
      });
      service.releaseLock(studentId, 'tx-1');

      // 2. Charlie redeems meals in Hostel A on Nov 10
      const redmA = service.redeemMeal('tx-2', {
        studentId,
        messFacilityId: 'mess-alpha-dining',
        facilityHostelId: hostelA,
        mealDate: '2026-11-10',
        mealType: 'LUNCH',
      });
      service.releaseLock(studentId, 'tx-2');

      expect(redmA.success).toBe(true);
      expect(redmA.record?.hostelId).toBe(hostelA);

      // 3. Execute transfer to Hostel B starting 2026-11-16
      const transferResult = service.executeHostelTransfer(
        'tx-3',
        studentId,
        allocA.record!.id,
        hostelB,
        '2026-11-16'
      );
      service.releaseLock(studentId, 'tx-3');

      expect(transferResult.success).toBe(true);

      // 4. Verify historical redemption snapshot remains completely unchanged
      const redemptions = service.getRedemptions();
      expect(redemptions).toHaveLength(1);
      expect(redemptions[0].hostelId).toBe(hostelA);
      expect(redemptions[0].mealDate).toBe('2026-11-10');
      expect(redemptions[0].mealType).toBe('LUNCH');
    });

    it('Scenario 5: rejects redemption on ambiguous allocation states (e.g. unclosed overlap bypass)', () => {
      const service = new AllocationAndRedemptionService();
      const studentId = 'student-david';

      // Bypass createAllocation to simulate artificial corrupted state with 2 active allocations
      (service as any).allocations.push({
        id: 'alloc-1',
        studentId,
        hostelId: 'hostel-1',
        checkInDate: '2026-11-01',
        checkOutDate: null,
        status: 'ACTIVE',
      });
      (service as any).allocations.push({
        id: 'alloc-2',
        studentId,
        hostelId: 'hostel-2',
        checkInDate: '2026-11-05',
        checkOutDate: null,
        status: 'ACTIVE',
      });

      const result = service.redeemMeal('tx-1', {
        studentId,
        messFacilityId: 'facility-1',
        facilityHostelId: 'hostel-1',
        mealDate: '2026-11-10',
        mealType: 'LUNCH',
      });
      service.releaseLock(studentId, 'tx-1');

      expect(result.success).toBe(false);
      expect(result.error).toContain(
        'ambiguous overlapping active allocations'
      );
    });
  });

  describe('4. Allocation & Redemption Lock Synchronization (Unit Simulation)', () => {
    it('Scenario 6: prevents concurrent redemption and transfer racing for the same student', () => {
      const service = new AllocationAndRedemptionService();
      const studentId = 'student-emma';
      const hostelA = 'hostel-alpha';

      service.createAllocation('tx-0', {
        studentId,
        hostelId: hostelA,
        checkInDate: '2026-11-01',
        checkOutDate: null,
        status: 'ACTIVE',
      });
      service.releaseLock(studentId, 'tx-0');

      // Transfer tx-1 acquires student lock
      expect(service.acquireLock(studentId, 'tx-transfer')).toBe(true);

      // Concurrent redemption tx-redm attempts to acquire lock for same student
      const concurrentRedemption = service.redeemMeal('tx-redm', {
        studentId,
        messFacilityId: 'mess-alpha-dining',
        facilityHostelId: hostelA,
        mealDate: '2026-11-10',
        mealType: 'LUNCH',
      });

      expect(concurrentRedemption.success).toBe(false);
      expect(concurrentRedemption.error).toBe('LOCK_TIMEOUT_OR_CONTENTION');

      // Once transfer completes and releases lock, redemption can proceed
      service.releaseLock(studentId, 'tx-transfer');

      const subsequentRedemption = service.redeemMeal('tx-redm', {
        studentId,
        messFacilityId: 'mess-alpha-dining',
        facilityHostelId: hostelA,
        mealDate: '2026-11-10',
        mealType: 'LUNCH',
      });
      service.releaseLock(studentId, 'tx-redm');

      expect(subsequentRedemption.success).toBe(true);
    });

    it('Scenario 7: allows unrelated students to proceed independently without contention', () => {
      const service = new AllocationAndRedemptionService();
      const student1 = 'student-one';
      const student2 = 'student-two';
      const hostelA = 'hostel-alpha';

      service.createAllocation('tx-1', {
        studentId: student1,
        hostelId: hostelA,
        checkInDate: '2026-11-01',
        checkOutDate: null,
        status: 'ACTIVE',
      });
      service.releaseLock(student1, 'tx-1');

      service.createAllocation('tx-2', {
        studentId: student2,
        hostelId: hostelA,
        checkInDate: '2026-11-01',
        checkOutDate: null,
        status: 'ACTIVE',
      });
      service.releaseLock(student2, 'tx-2');

      // Student 1 acquires lock in transaction
      expect(service.acquireLock(student1, 'tx-student-1')).toBe(true);

      // Student 2 can simultaneously redeem meal without contention
      const student2Redemption = service.redeemMeal('tx-student-2', {
        studentId: student2,
        messFacilityId: 'mess-alpha-dining',
        facilityHostelId: hostelA,
        mealDate: '2026-11-10',
        mealType: 'LUNCH',
      });
      service.releaseLock(student2, 'tx-student-2');

      expect(student2Redemption.success).toBe(true);

      // Release Student 1
      service.releaseLock(student1, 'tx-student-1');
    });

    it('Scenario 8: rolls back allocation transfer and restores state if transfer fails', () => {
      const service = new AllocationAndRedemptionService();
      const studentId = 'student-frank';
      const hostelA = 'hostel-alpha';
      const hostelB = 'hostel-beta';

      // Frank in Hostel A
      const allocA = service.createAllocation('tx-1', {
        studentId,
        hostelId: hostelA,
        checkInDate: '2026-11-01',
        checkOutDate: null,
        status: 'ACTIVE',
      });
      service.releaseLock(studentId, 'tx-1');

      // Pre-existing blocking allocation that causes failure
      (service as any).allocations.push({
        id: 'blocking-alloc',
        studentId,
        hostelId: 'other-hostel',
        checkInDate: '2026-11-20',
        checkOutDate: '2026-11-25',
        status: 'ACTIVE',
      });

      // Transfer attempted to 2026-11-20 (conflicts with blocking-alloc)
      const transferResult = service.executeHostelTransfer(
        'tx-2',
        studentId,
        allocA.record!.id,
        hostelB,
        '2026-11-20'
      );
      service.releaseLock(studentId, 'tx-2');

      expect(transferResult.success).toBe(false);
      // Ensure original allocation checkOutDate was rolled back to null
      expect(allocA.record!.checkOutDate).toBeNull();
    });
  });
});
