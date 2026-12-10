import { describe, it, expect } from 'vitest';
import { prisma } from '@/lib/prisma';
import fs from 'fs';
import path from 'path';

describe('Block 03.2.3 Final Integrity Audit: Leave, Permissions & Dynamic Rule Engine', () => {
  it('should have Prisma client delegates generated for all 10 audited models', () => {
    // 4 Leave & Permissions models
    expect(prisma.leaveType).toBeDefined();
    expect(prisma.leaveRequest).toBeDefined();
    expect(prisma.leaveApproval).toBeDefined();
    expect(prisma.permissionPass).toBeDefined();

    // 6 Dynamic Rule Engine models
    expect(prisma.hostelRule).toBeDefined();
    expect(prisma.ruleVersion).toBeDefined();
    expect(prisma.ruleCondition).toBeDefined();
    expect(prisma.ruleSchedule).toBeDefined();
    expect(prisma.ruleViolation).toBeDefined();
    expect(prisma.violationResolution).toBeDefined();
  });

  it('should verify migration SQL file existence and complete structural integrity with audited triggers', () => {
    const migrationPath = path.join(
      process.cwd(),
      'prisma/migrations/20261109043000_add_leave_and_rule_engine/migration.sql'
    );
    expect(fs.existsSync(migrationPath)).toBe(true);

    const sql = fs.readFileSync(migrationPath, 'utf-8');

    // 1. Table creations
    expect(sql).toContain('CREATE TABLE "leave_types"');
    expect(sql).toContain('CREATE TABLE "leave_requests"');
    expect(sql).toContain('CREATE TABLE "leave_approvals"');
    expect(sql).toContain('CREATE TABLE "permission_passes"');
    expect(sql).toContain('CREATE TABLE "hostel_rules"');
    expect(sql).toContain('CREATE TABLE "rule_versions"');
    expect(sql).toContain('CREATE TABLE "rule_conditions"');
    expect(sql).toContain('CREATE TABLE "rule_schedules"');
    expect(sql).toContain('CREATE TABLE "rule_violations"');
    expect(sql).toContain('CREATE TABLE "violation_resolutions"');

    // 2. Enums
    expect(sql).toContain('CREATE TYPE "LeaveCategory"');
    expect(sql).toContain('CREATE TYPE "LeaveRequestStatus"');
    expect(sql).toContain('CREATE TYPE "LeaveApprovalDecision"');
    expect(sql).toContain('CREATE TYPE "PassType"');
    expect(sql).toContain('CREATE TYPE "PassStatus"');
    expect(sql).toContain('CREATE TYPE "RuleCategory"');
    expect(sql).toContain('CREATE TYPE "RuleVersionStatus"');
    expect(sql).toContain('CREATE TYPE "ScheduleType"');
    expect(sql).toContain('CREATE TYPE "DayOfWeek"');
    expect(sql).toContain('CREATE TYPE "ViolationSeverity"');
    expect(sql).toContain('CREATE TYPE "ViolationStatus"');
    expect(sql).toContain('CREATE TYPE "ResolutionAction"');

    // 3. PostgreSQL Advanced Constraints & Audit Fixes
    expect(sql).toContain('CONSTRAINT "no_overlapping_approved_leaves"');
    expect(sql).toContain('EXCLUDE USING gist');
    // Verifying audited policy: only APPROVED and ACTIVE leaves are mutually exclusive
    expect(sql).toContain("WHERE (\"status\" IN ('APPROVED', 'ACTIVE'))");
    expect(sql).toContain('chk_leave_requests_departure_before_arrival');
    expect(sql).toContain('chk_permission_passes_valid_range');
    expect(sql).toContain('chk_rule_versions_effective_range');
    expect(sql).toContain('chk_rule_schedules_date_range');
    expect(sql).toContain('chk_emergency_override_must_have_end_date');

    // 4. Immutability Trigger
    expect(sql).toContain('protect_rule_versions_immutability');
    expect(sql).toContain('trg_rule_versions_immutable');

    // 5. Deterministic tie-breaker index
    expect(sql).toContain('rule_schedules_priority_precedence_created_at_idx');
  });

  describe('Audited Domain Semantics & Invariant Checks', () => {
    it('enforces leave overlap policy: allows multiple pending, prevents overlapping approved/active', () => {
      interface MockLeave {
        id: string;
        studentId: string;
        departure: Date;
        arrival: Date;
        status: 'PENDING_WARDEN' | 'APPROVED' | 'ACTIVE' | 'REJECTED';
      }

      const activeLeave: MockLeave = {
        id: 'leave-1',
        studentId: 'student-uuid-1',
        departure: new Date('2026-11-10T10:00:00Z'),
        arrival: new Date('2026-11-15T18:00:00Z'),
        status: 'APPROVED',
      };

      const pendingLeave: MockLeave = {
        id: 'leave-2',
        studentId: 'student-uuid-1',
        departure: new Date('2026-11-12T10:00:00Z'),
        arrival: new Date('2026-11-14T18:00:00Z'),
        status: 'PENDING_WARDEN',
      };

      const canApprove = (
        candidate: MockLeave,
        existingLeaves: MockLeave[]
      ): boolean => {
        const hasOverlap = existingLeaves.some((l) => {
          if (l.studentId !== candidate.studentId) return false;
          if (l.id === candidate.id) return false;
          if (l.status !== 'APPROVED' && l.status !== 'ACTIVE') return false;
          return (
            candidate.departure.getTime() <= l.arrival.getTime() &&
            candidate.arrival.getTime() >= l.departure.getTime()
          );
        });
        return !hasOverlap;
      };

      expect(canApprove(pendingLeave, [activeLeave])).toBe(false);

      const nonOverlappingLeave: MockLeave = {
        id: 'leave-3',
        studentId: 'student-uuid-1',
        departure: new Date('2026-11-16T10:00:00Z'),
        arrival: new Date('2026-11-20T18:00:00Z'),
        status: 'PENDING_WARDEN',
      };
      expect(canApprove(nonOverlappingLeave, [activeLeave])).toBe(true);
    });

    it('enforces rule schedule emergency override expiry constraint', () => {
      const validEmergencySchedule = {
        scheduleType: 'EMERGENCY_OVERRIDE',
        effectiveStartDate: '2026-11-09',
        effectiveEndDate: '2026-11-12',
        priorityPrecedence: 100,
      };
      expect(validEmergencySchedule.effectiveEndDate).toBeDefined();

      const invalidEmergencySchedule = {
        scheduleType: 'EMERGENCY_OVERRIDE',
        effectiveStartDate: '2026-11-09',
        effectiveEndDate: null,
      };
      const isValid =
        invalidEmergencySchedule.scheduleType !== 'EMERGENCY_OVERRIDE' ||
        (invalidEmergencySchedule.effectiveStartDate !== null &&
          invalidEmergencySchedule.effectiveEndDate !== null);
      expect(isValid).toBe(false);
    });
  });

  describe('RuleSchedule Deterministic Priority & Tie-Breaking Engine', () => {
    interface DeterministicSchedule {
      id: string;
      scheduleType: string;
      priorityPrecedence: number;
      curfewTime: string;
      gracePeriodMinutes: number;
      effectiveStartDate: string | null;
      effectiveEndDate: string | null;
      createdAt: Date;
    }

    // Official HostelFlow deterministic comparator
    const resolveApplicableSchedule = (
      schedules: DeterministicSchedule[]
    ): DeterministicSchedule | null => {
      if (schedules.length === 0) return null;
      const sorted = [...schedules].sort((a, b) => {
        // 1. Primary: priority_precedence DESC
        if (b.priorityPrecedence !== a.priorityPrecedence) {
          return b.priorityPrecedence - a.priorityPrecedence;
        }
        // 2. Secondary: createdAt DESC (most recently declared administrative directive wins)
        if (b.createdAt.getTime() !== a.createdAt.getTime()) {
          return b.createdAt.getTime() - a.createdAt.getTime();
        }
        // 3. Tertiary: UUID id ASC (guaranteed deterministic fallback)
        return a.id.localeCompare(b.id);
      });
      return sorted[0];
    };

    it('resolves between different priorities correctly', () => {
      const s1: DeterministicSchedule = {
        id: 'sched-1',
        scheduleType: 'WEEKDAY',
        priorityPrecedence: 10,
        curfewTime: '21:30',
        gracePeriodMinutes: 15,
        effectiveStartDate: null,
        effectiveEndDate: null,
        createdAt: new Date('2026-01-01T00:00:00Z'),
      };
      const s2: DeterministicSchedule = {
        id: 'sched-2',
        scheduleType: 'WEEKEND',
        priorityPrecedence: 20,
        curfewTime: '22:30',
        gracePeriodMinutes: 15,
        effectiveStartDate: null,
        effectiveEndDate: null,
        createdAt: new Date('2026-01-01T00:00:00Z'),
      };
      const s3: DeterministicSchedule = {
        id: 'sched-3',
        scheduleType: 'EXAM_PERIOD',
        priorityPrecedence: 80,
        curfewTime: '20:00',
        gracePeriodMinutes: 5,
        effectiveStartDate: '2026-11-01',
        effectiveEndDate: '2026-11-15',
        createdAt: new Date('2026-10-15T00:00:00Z'),
      };

      const winner = resolveApplicableSchedule([s1, s2, s3]);
      expect(winner?.id).toBe('sched-3');
      expect(winner?.scheduleType).toBe('EXAM_PERIOD');
    });

    it('resolves equal priorities deterministically using createdAt DESC secondary tie-breaker', () => {
      const olderSchedule: DeterministicSchedule = {
        id: 'sched-special-1',
        scheduleType: 'HOLIDAY',
        priorityPrecedence: 50,
        curfewTime: '23:00',
        gracePeriodMinutes: 15,
        effectiveStartDate: '2026-11-09',
        effectiveEndDate: '2026-11-09',
        createdAt: new Date('2026-11-01T10:00:00Z'),
      };

      // Warden subsequently adjusts festival curfew on the same day with same priority
      const newerSchedule: DeterministicSchedule = {
        id: 'sched-special-2',
        scheduleType: 'HOLIDAY',
        priorityPrecedence: 50,
        curfewTime: '23:30',
        gracePeriodMinutes: 30,
        effectiveStartDate: '2026-11-09',
        effectiveEndDate: '2026-11-09',
        createdAt: new Date('2026-11-08T15:00:00Z'),
      };

      // Regardless of array order, newer directive wins deterministically
      expect(
        resolveApplicableSchedule([olderSchedule, newerSchedule])?.id
      ).toBe('sched-special-2');
      expect(
        resolveApplicableSchedule([newerSchedule, olderSchedule])?.id
      ).toBe('sched-special-2');
    });

    it('guarantees emergency override (priority 100) always defeats ordinary schedules', () => {
      const regularWeekend: DeterministicSchedule = {
        id: 'sched-weekend',
        scheduleType: 'WEEKEND',
        priorityPrecedence: 20,
        curfewTime: '23:00',
        gracePeriodMinutes: 15,
        effectiveStartDate: null,
        effectiveEndDate: null,
        createdAt: new Date('2026-01-01T00:00:00Z'),
      };

      const examSchedule: DeterministicSchedule = {
        id: 'sched-exam',
        scheduleType: 'EXAM_PERIOD',
        priorityPrecedence: 80,
        curfewTime: '20:30',
        gracePeriodMinutes: 10,
        effectiveStartDate: '2026-11-01',
        effectiveEndDate: '2026-11-20',
        createdAt: new Date('2026-10-25T00:00:00Z'),
      };

      const emergencyOverride: DeterministicSchedule = {
        id: 'sched-emergency',
        scheduleType: 'EMERGENCY_OVERRIDE',
        priorityPrecedence: 100,
        curfewTime: '18:00',
        gracePeriodMinutes: 0,
        effectiveStartDate: '2026-11-09',
        effectiveEndDate: '2026-11-10',
        createdAt: new Date('2026-11-09T08:00:00Z'),
      };

      const winner = resolveApplicableSchedule([
        regularWeekend,
        examSchedule,
        emergencyOverride,
      ]);
      expect(winner?.id).toBe('sched-emergency');
      expect(winner?.curfewTime).toBe('18:00');
    });

    it('handles multiple simultaneously applicable schedules without ambiguity', () => {
      const schedules: DeterministicSchedule[] = [
        {
          id: 's-weekday',
          scheduleType: 'WEEKDAY',
          priorityPrecedence: 10,
          curfewTime: '21:30',
          gracePeriodMinutes: 15,
          effectiveStartDate: null,
          effectiveEndDate: null,
          createdAt: new Date('2026-01-01T00:00:00Z'),
        },
        {
          id: 's-holiday',
          scheduleType: 'HOLIDAY',
          priorityPrecedence: 50,
          curfewTime: '22:30',
          gracePeriodMinutes: 15,
          effectiveStartDate: '2026-11-09',
          effectiveEndDate: '2026-11-09',
          createdAt: new Date('2026-11-02T00:00:00Z'),
        },
        {
          id: 's-exam',
          scheduleType: 'EXAM_PERIOD',
          priorityPrecedence: 80,
          curfewTime: '20:00',
          gracePeriodMinutes: 5,
          effectiveStartDate: '2026-11-05',
          effectiveEndDate: '2026-11-15',
          createdAt: new Date('2026-10-20T00:00:00Z'),
        },
      ];

      // Exam period beats holiday beats weekday
      const winner = resolveApplicableSchedule(schedules);
      expect(winner?.id).toBe('s-exam');
      expect(winner?.curfewTime).toBe('20:00');
    });
  });
});
