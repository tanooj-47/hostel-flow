import { describe, it, expect, beforeEach, vi } from 'vitest';
import { RuleEngineService } from '@/modules/rules/rule-engine.service';
import { resolveAuthorizedRuleHostelId } from '@/lib/authorization/rule-scope';
import { GateMovementService } from '@/modules/gate-movement/gate-movement.service';
import { prisma } from '@/lib/prisma';

vi.mock('@/lib/events/event-bus', () => ({
  EventBus: {
    publish: vi.fn().mockResolvedValue(undefined),
  },
}));

describe('Block 07.6 — Dynamic Curfew, Rule Engine & Gate Integration', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  const makeMockRule = (
    name: string,
    scheduleType: string,
    priorityPrecedence: number,
    curfewTime: string,
    options: {
      id?: string;
      ruleVersionId?: string;
      gracePeriodMinutes?: number;
      createdAt?: Date;
      timezone?: string;
      effectiveStartDate?: Date | null;
      effectiveEndDate?: Date | null;
      configSnapshot?: Record<string, unknown>;
    } = {}
  ) => ({
    id: `rule-${scheduleType}`,
    code: `CODE-${scheduleType}`,
    name,
    category: 'CURFEW',
    isActive: true,
    ruleVersions: [
      {
        id: options.ruleVersionId || `ver-${scheduleType}`,
        versionNumber: 1,
        status: 'PUBLISHED',
        effectiveFrom: new Date('2026-01-01T00:00:00Z'),
        effectiveTo: null,
        configSnapshot: options.configSnapshot || {},
        conditions: [],
        schedules: [
          {
            id: options.id || `sched-${scheduleType}`,
            ruleVersionId: options.ruleVersionId || `ver-${scheduleType}`,
            scheduleType,
            dayOfWeek: null,
            curfewTime,
            timezone: options.timezone || 'Asia/Kolkata',
            gracePeriodMinutes: options.gracePeriodMinutes ?? 0,
            effectiveStartDate: options.effectiveStartDate ?? null,
            effectiveEndDate: options.effectiveEndDate ?? null,
            priorityPrecedence,
            createdAt: options.createdAt || new Date('2026-06-01T00:00:00Z'),
          },
        ],
      },
    ],
  });

  it('1, 2, 3, 4, 5, 6, 7 & 8. Resolves priority ordering (100 > 80 > 50 > 20 > 10) and deterministic tie-breaking', async () => {
    const weekday = makeMockRule('Weekday Curfew', 'WEEKDAY', 10, '22:00');
    const weekend = makeMockRule('Weekend Curfew', 'WEEKEND', 20, '22:30');
    const holiday = makeMockRule('Diwali Holiday', 'HOLIDAY', 50, '23:30');
    const exam = makeMockRule('Exam Period', 'EXAM_PERIOD', 80, '23:00');
    const emergency = makeMockRule(
      'Storm Emergency',
      'EMERGENCY_OVERRIDE',
      100,
      '20:00'
    );

    vi.spyOn(prisma.hostelRule, 'findMany').mockResolvedValueOnce([
      weekday,
      weekend,
      holiday,
      exam,
      emergency,
    ] as any);

    const res1 = await RuleEngineService.getEffectiveCurfewPolicy(
      'hostel-1',
      new Date('2026-12-06T12:00:00Z')
    );
    expect(res1.effectiveSchedule?.scheduleType).toBe('EMERGENCY_OVERRIDE');
    expect(res1.effectiveSchedule?.curfewTime).toBe('20:00');
    expect(res1.explanation).toContain('priority (100)');

    // Without emergency, Exam (80) beats Holiday (50), Weekend (20), Weekday (10)
    vi.spyOn(prisma.hostelRule, 'findMany').mockResolvedValueOnce([
      weekday,
      weekend,
      holiday,
      exam,
    ] as any);
    const res2 = await RuleEngineService.getEffectiveCurfewPolicy(
      'hostel-1',
      new Date('2026-12-06T12:00:00Z')
    );
    expect(res2.effectiveSchedule?.scheduleType).toBe('EXAM_PERIOD');

    // Equal priority deterministic tie-breaking: createdAt DESC, id ASC
    const older = makeMockRule('Older Rule', 'WEEKDAY', 10, '21:30', {
      id: 'aaa',
      createdAt: new Date('2026-01-01T00:00:00Z'),
    });
    const newer = makeMockRule('Newer Rule', 'WEEKDAY', 10, '22:00', {
      id: 'bbb',
      createdAt: new Date('2026-06-01T00:00:00Z'),
    });
    vi.spyOn(prisma.hostelRule, 'findMany').mockResolvedValueOnce([
      older,
      newer,
    ] as any);
    const res3 = await RuleEngineService.getEffectiveCurfewPolicy(
      'hostel-1',
      new Date('2026-12-06T12:00:00Z')
    );
    expect(res3.effectiveSchedule?.curfewTime).toBe('22:00');
  });

  it('5b. Rejects emergency override without mandatory effectiveTo expiry', async () => {
    await expect(
      RuleEngineService.createEmergencyOverride({
        hostelId: 'hostel-1',
        curfewTime: '20:00',
        effectiveFrom: new Date('2026-12-06T10:00:00Z'),
        effectiveTo: new Date('2026-12-06T09:00:00Z'),
        reason: 'Invalid expiry',
        authorUserId: 'warden-1',
      })
    ).rejects.toThrow(/expiration/i);
  });

  it('9, 10, 11, 12, 13, 14, 15, 16 & 20. Evaluates timezone, grace period, exemptions, warning, escalation, and optional fines', async () => {
    const mockStudent = {
      id: 'std-1',
      userId: 'usr-1',
      rollNumber: 'CS2026-001',
      user: { fullName: 'Aarav Sharma' },
      allocations: [
        { bed: { room: { floor: { block: { hostelId: 'hostel-1' } } } } },
      ],
    };
    vi.spyOn(prisma.student, 'findUnique').mockResolvedValue(
      mockStudent as any
    );

    const rule = makeMockRule('Weekday Curfew', 'WEEKDAY', 10, '22:00', {
      ruleVersionId: 'ver-curfew-99',
      gracePeriodMinutes: 15,
      configSnapshot: {
        gracePeriodMinutes: 15,
        exemptApprovedLeave: true,
        exemptApprovedPermission: true,
        exemptEmergency: true,
        firstViolationWarning: true,
        severity: 'MEDIUM',
        repeatedThreshold: 2,
        fineEnabled: false,
      },
    });
    vi.spyOn(prisma.hostelRule, 'findMany').mockResolvedValue([rule] as any);

    // 10. Within grace period (22:10 IST = 16:40 UTC) -> ENTRY_PERMITTED
    vi.spyOn(prisma.leaveRequest, 'findFirst').mockResolvedValue(null);
    vi.spyOn(prisma.permissionPass, 'findFirst').mockResolvedValue(null);
    const withinGrace = await RuleEngineService.evaluateCurfew({
      studentId: 'std-1',
      scanTime: new Date('2026-12-06T16:40:00Z'), // 22:10 IST
    });
    expect(withinGrace.isViolation).toBe(false);
    expect(withinGrace.outcome).toBe('ENTRY_PERMITTED');

    // 12. Approved leave exemption
    vi.spyOn(prisma.leaveRequest, 'findFirst').mockResolvedValueOnce({
      id: 'leave-1',
    } as any);
    const leaveEx = await RuleEngineService.evaluateCurfew({
      studentId: 'std-1',
      scanTime: new Date('2026-12-06T17:30:00Z'), // 23:00 IST
    });
    expect(leaveEx.isViolation).toBe(false);
    expect(leaveEx.outcome).toBe('EXEMPT_LEAVE');

    // 13. Approved permission exemption
    vi.spyOn(prisma.permissionPass, 'findFirst').mockResolvedValueOnce({
      id: 'pass-1',
    } as any);
    const passEx = await RuleEngineService.evaluateCurfew({
      studentId: 'std-1',
      scanTime: new Date('2026-12-06T17:30:00Z'), // 23:00 IST
    });
    expect(passEx.isViolation).toBe(false);
    expect(passEx.outcome).toBe('EXEMPT_PERMISSION');

    // 14 & 20. First violation -> Warning (LOW severity) and records ruleVersionId
    vi.spyOn(prisma.ruleViolation, 'count').mockResolvedValueOnce(0);
    const createViolSpy = vi
      .spyOn(prisma.ruleViolation, 'create')
      .mockResolvedValue({ id: 'viol-1' } as any);

    const firstLate = await RuleEngineService.evaluateCurfew({
      studentId: 'std-1',
      scanTime: new Date('2026-12-06T17:30:00Z'), // 23:00 IST
    });
    expect(firstLate.isViolation).toBe(true);
    expect(firstLate.outcome).toBe('ENTRY_WARNING');
    expect(createViolSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          ruleVersionId: 'ver-curfew-99',
          severity: 'LOW',
          violationMetadata: expect.objectContaining({
            fineEnabled: false,
            configuredFineAmount: 0,
          }),
        }),
      })
    );

    // 15. Repeated violation escalation (priorViolations = 2 >= threshold 2 -> HIGH)
    vi.spyOn(prisma.ruleViolation, 'count').mockResolvedValueOnce(2);
    const repeatLate = await RuleEngineService.evaluateCurfew({
      studentId: 'std-1',
      scanTime: new Date('2026-12-06T17:30:00Z'),
    });
    expect(repeatLate.isViolation).toBe(true);
    expect(repeatLate.outcome).toBe('LATE_ENTRY_VIOLATION');
    expect(repeatLate.severity).toBe('HIGH');

    // 26. Emergency entry behavior
    const emgEntry = await RuleEngineService.evaluateCurfew({
      studentId: 'std-1',
      scanTime: new Date('2026-12-06T17:30:00Z'),
      isEmergencyEntry: true,
    });
    expect(emgEntry.isViolation).toBe(false);
    expect(emgEntry.outcome).toBe('EMERGENCY_OVERRIDE');
  });

  it('17, 18 & 19. Enforces Draft editing and Published version immutability', async () => {
    vi.spyOn(prisma.ruleVersion, 'findUnique').mockResolvedValueOnce({
      id: 'ver-pub',
      versionNumber: 1,
      status: 'PUBLISHED',
      rule: { hostelId: 'hostel-1' },
    } as any);

    await expect(
      RuleEngineService.updateRuleVersionDraft({
        versionId: 'ver-pub',
        authorUserId: 'warden-1',
        changeReason: 'Attempted tamper',
      })
    ).rejects.toThrow(/immutable/i);
  });

  it('21, 22, 23 & 24. Enforces Warden, Hostel Admin, and Super Admin hostel scope matrix', () => {
    const wardenA: any = {
      id: 'w-1',
      roles: [{ code: 'WARDEN', scopeType: 'HOSTEL', hostelId: 'hostel-A' }],
    };
    const hostelAdminA: any = {
      id: 'ha-1',
      roles: [
        {
          code: 'HOSTEL_ADMIN',
          scopeType: 'HOSTEL',
          hostelId: 'hostel-A',
        },
      ],
    };
    const superAdmin: any = {
      id: 'sa-1',
      roles: [{ code: 'SUPER_ADMIN', scopeType: 'GLOBAL', hostelId: null }],
    };

    expect(resolveAuthorizedRuleHostelId(wardenA, 'hostel-A')).toBe('hostel-A');
    expect(resolveAuthorizedRuleHostelId(hostelAdminA, 'hostel-A')).toBe(
      'hostel-A'
    );
    expect(resolveAuthorizedRuleHostelId(superAdmin, 'hostel-B')).toBe(
      'hostel-B'
    );
    expect(() => resolveAuthorizedRuleHostelId(wardenA, 'hostel-B')).toThrow(
      /Cross-hostel rule management denied/i
    );
    expect(() =>
      resolveAuthorizedRuleHostelId(hostelAdminA, 'hostel-B')
    ).toThrow(/Cross-hostel rule management denied/i);
  });

  it('25. Integrates RuleEngineService.evaluateCurfew into GateMovementService.processScan on ENTRY', async () => {
    vi.spyOn(prisma.student, 'findUnique').mockResolvedValueOnce({
      id: 'std-1',
      rollNumber: 'CS2026-001',
      user: { fullName: 'Aarav', accountStatus: 'ACTIVE' },
    } as any);
    const { qrToken } = await GateMovementService.generateDynamicQr({
      studentId: 'std-1',
    });

    vi.spyOn(prisma.gateDevice, 'findUnique').mockResolvedValueOnce({
      id: 'dev-1',
      gateId: 'gate-1',
      status: 'ACTIVE',
      gate: {
        id: 'gate-1',
        name: 'Main Gate',
        isActive: true,
        hostelId: 'h-1',
      },
    } as any);
    vi.spyOn(prisma.student, 'findUnique').mockResolvedValueOnce({
      id: 'std-1',
      userId: 'usr-1',
      rollNumber: 'CS2026-001',
      user: { fullName: 'Aarav', accountStatus: 'ACTIVE' },
    } as any);

    vi.spyOn(prisma, '$transaction').mockImplementationOnce(async (cb: any) => {
      const tx = {
        $queryRaw: vi.fn().mockResolvedValue([]),
        gateMovementEvent: {
          findFirst: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue({
            id: 'evt-1',
            movementType: 'ENTRY',
            serverAuthoritativeAt: new Date(),
          }),
        },
        movementVerification: { create: vi.fn().mockResolvedValue({}) },
        student: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'std-1',
            currentLocationState: 'OUTSIDE',
            allocations: [
              {
                bed: {
                  room: {
                    floor: {
                      block: { hostelId: 'h-1' },
                    },
                  },
                },
              },
            ],
          }),
          update: vi.fn().mockResolvedValue({}),
        },
      };
      return cb(tx);
    });

    const evalSpy = vi
      .spyOn(RuleEngineService, 'evaluateCurfew')
      .mockResolvedValueOnce({
        isViolation: false,
        outcome: 'ENTRY_PERMITTED',
        reason: 'Within curfew hours',
      } as any);

    const scanResult = await GateMovementService.processScan({
      qrToken,
      gateDeviceId: 'dev-1',
      direction: 'ENTRY',
      guardUserId: 'guard-1',
    });

    expect(evalSpy).toHaveBeenCalledTimes(1);
    expect(scanResult.curfewEvaluation?.outcome).toBe('ENTRY_PERMITTED');
  });
});
