import {
  DayOfWeek,
  Prisma,
  ScheduleType,
  ViolationSeverity,
} from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { AppError } from '@/lib/errors';
import { EventBus } from '@/lib/events/event-bus';
import {
  getLocalDateString,
  getLocalDayOfWeek,
  getLocalTimeString,
  INSTITUTION_TIMEZONE,
  isTimeInWindow,
} from '@/lib/time/timezone';

export interface CreateRuleInput {
  hostelId?: string | null;
  code: string;
  name: string;
  description?: string;
  category:
    | 'CURFEW'
    | 'ENTRY_RESTRICTION'
    | 'EXIT_RESTRICTION'
    | 'VISITOR'
    | 'DISCIPLINARY';
  authorUserId: string;
}

export interface RuleScheduleInput {
  scheduleType?:
    'WEEKDAY' | 'WEEKEND' | 'HOLIDAY' | 'EXAM_PERIOD' | 'EMERGENCY_OVERRIDE';
  dayOfWeek?: DayOfWeek | null;
  priorityPrecedence: number; // 100=Emergency, 80=Exam, 50=Holiday, 20=Weekend, 10=Weekday
  curfewTime: string; // HH:mm
  timezone?: string;
  gracePeriodMinutes?: number;
  effectiveStartDate?: string | Date | null;
  effectiveEndDate?: string | Date | null;
  severity?: ViolationSeverity;
}

export interface LateEntryPolicyConfig {
  gracePeriodMinutes?: number;
  targetGroup?: string;
  exemptApprovedLeave?: boolean;
  exemptApprovedPermission?: boolean;
  exemptEmergency?: boolean;
  firstViolationWarning?: boolean;
  severity?: ViolationSeverity;
  repeatedThreshold?: number;
  escalationAction?:
    'WARNING' | 'FINE_REFERRAL' | 'PARENT_ESCALATION' | 'DISCIPLINARY_HEARING';
  requiresWardenReview?: boolean;
  fineEnabled?: boolean;
  fineAmount?: number;
}

export interface PublishRuleVersionInput {
  ruleId: string;
  versionNumber: number;
  effectiveFrom: Date;
  effectiveTo?: Date | null;
  changeReason?: string;
  authorUserId: string;
  policyConfig?: LateEntryPolicyConfig;
  schedules: RuleScheduleInput[];
}

export interface EvaluateCurfewInput {
  studentId: string;
  movementEventId?: string;
  scanTime?: Date;
  isEmergencyEntry?: boolean;
}

export const SCHEDULE_PRIORITY_MAP: Record<ScheduleType, number> = {
  EMERGENCY_OVERRIDE: 100,
  EXAM_PERIOD: 80,
  HOLIDAY: 50,
  WEEKEND: 20,
  WEEKDAY: 10,
};

export function getDefaultPriorityForScheduleType(
  type: ScheduleType = 'WEEKDAY'
): number {
  return SCHEDULE_PRIORITY_MAP[type] ?? 10;
}

function parsePolicyConfig(snapshot: unknown): Required<LateEntryPolicyConfig> {
  const raw =
    snapshot && typeof snapshot === 'object'
      ? (snapshot as Record<string, unknown>)
      : {};
  return {
    gracePeriodMinutes:
      typeof raw.gracePeriodMinutes === 'number' ? raw.gracePeriodMinutes : 0,
    targetGroup:
      typeof raw.targetGroup === 'string' ? raw.targetGroup : 'ALL_RESIDENTS',
    exemptApprovedLeave:
      typeof raw.exemptApprovedLeave === 'boolean'
        ? raw.exemptApprovedLeave
        : true,
    exemptApprovedPermission:
      typeof raw.exemptApprovedPermission === 'boolean'
        ? raw.exemptApprovedPermission
        : true,
    exemptEmergency:
      typeof raw.exemptEmergency === 'boolean' ? raw.exemptEmergency : true,
    firstViolationWarning:
      typeof raw.firstViolationWarning === 'boolean'
        ? raw.firstViolationWarning
        : true,
    severity: (['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(
      String(raw.severity)
    )
      ? String(raw.severity)
      : 'MEDIUM') as ViolationSeverity,
    repeatedThreshold:
      typeof raw.repeatedThreshold === 'number' && raw.repeatedThreshold > 0
        ? raw.repeatedThreshold
        : 3,
    escalationAction: ([
      'WARNING',
      'FINE_REFERRAL',
      'PARENT_ESCALATION',
      'DISCIPLINARY_HEARING',
    ].includes(String(raw.escalationAction))
      ? String(raw.escalationAction)
      : 'DISCIPLINARY_HEARING') as Required<LateEntryPolicyConfig>['escalationAction'],
    requiresWardenReview:
      typeof raw.requiresWardenReview === 'boolean'
        ? raw.requiresWardenReview
        : true,
    fineEnabled: typeof raw.fineEnabled === 'boolean' ? raw.fineEnabled : false,
    fineAmount:
      typeof raw.fineAmount === 'number' && raw.fineAmount > 0
        ? raw.fineAmount
        : 0,
  };
}

export class RuleEngineService {
  /**
   * Creates a new hostel rule container.
   */
  static async createRule(input: CreateRuleInput) {
    const code = input.code.trim().toUpperCase();

    const existing = await prisma.hostelRule.findUnique({
      where: { code },
    });

    if (existing) {
      throw AppError.conflict(`Rule with code ${code} already exists`);
    }

    const rule = await prisma.hostelRule.create({
      data: {
        hostelId: input.hostelId ?? null,
        code,
        name: input.name.trim(),
        description: input.description,
        category: input.category,
        isActive: true,
      },
    });

    await EventBus.publish(
      {
        name: 'HOSTEL_RULE_CREATED',
        timestamp: new Date(),
        actorUserId: input.authorUserId,
        actorIdentitySnapshot: 'RuleAuthor',
        targetEntityType: 'HostelRule',
        targetEntityId: rule.id,
        hostelId: rule.hostelId,
        payload: {
          ruleId: rule.id,
          code: rule.code,
          category: rule.category,
        },
      },
      { auditCategory: 'LEAVE_RULE' }
    );

    return rule;
  }

  /**
   * Creates a mutable DRAFT RuleVersion with schedules and late-entry policy conditions.
   */
  static async createRuleVersionDraft(
    input: Omit<PublishRuleVersionInput, 'versionNumber'> & {
      versionNumber?: number;
    }
  ) {
    const rule = await prisma.hostelRule.findUnique({
      where: { id: input.ruleId },
      include: {
        ruleVersions: {
          orderBy: { versionNumber: 'desc' },
          take: 1,
        },
      },
    });

    if (!rule) throw AppError.notFound('Hostel rule not found');

    const nextVersion =
      input.versionNumber ?? (rule.ruleVersions[0]?.versionNumber ?? 0) + 1;

    return await prisma.$transaction(async (tx) => {
      const version = await tx.ruleVersion.create({
        data: {
          ruleId: input.ruleId,
          versionNumber: nextVersion,
          status: 'DRAFT',
          effectiveFrom: input.effectiveFrom,
          effectiveTo: input.effectiveTo ?? null,
          changeReason: input.changeReason,
          configSnapshot: (input.policyConfig ?? {}) as Prisma.InputJsonValue,
          createdByUserId: input.authorUserId,
        },
      });

      for (const s of input.schedules) {
        const schedType = s.scheduleType || 'WEEKDAY';
        await tx.ruleSchedule.create({
          data: {
            ruleVersionId: version.id,
            scheduleType: schedType,
            dayOfWeek: s.dayOfWeek ?? null,
            priorityPrecedence:
              s.priorityPrecedence ??
              getDefaultPriorityForScheduleType(schedType),
            curfewTime: s.curfewTime,
            timezone: s.timezone || INSTITUTION_TIMEZONE,
            gracePeriodMinutes:
              s.gracePeriodMinutes ??
              input.policyConfig?.gracePeriodMinutes ??
              0,
            effectiveStartDate: s.effectiveStartDate
              ? new Date(s.effectiveStartDate)
              : null,
            effectiveEndDate: s.effectiveEndDate
              ? new Date(s.effectiveEndDate)
              : null,
          },
        });
      }

      if (input.policyConfig) {
        await tx.ruleCondition.create({
          data: {
            ruleVersionId: version.id,
            targetGroup: input.policyConfig.targetGroup || 'ALL_RESIDENTS',
            metric: 'LATE_ENTRY_MINUTES',
            operator: 'GT',
            thresholdValue: String(input.policyConfig.gracePeriodMinutes ?? 0),
            gracePeriodMinutes: input.policyConfig.gracePeriodMinutes ?? 0,
          },
        });
      }

      await EventBus.publish(
        {
          name: 'RULE_DRAFT_CREATED',
          timestamp: new Date(),
          actorUserId: input.authorUserId,
          actorIdentitySnapshot: 'RuleAuthor',
          targetEntityType: 'RuleVersion',
          targetEntityId: version.id,
          hostelId: rule.hostelId,
          payload: {
            ruleId: rule.id,
            ruleCode: rule.code,
            versionNumber: nextVersion,
          },
        },
        { tx, auditCategory: 'LEAVE_RULE' }
      );

      return tx.ruleVersion.findUnique({
        where: { id: version.id },
        include: { schedules: true, conditions: true },
      });
    });
  }

  /**
   * Edits a DRAFT RuleVersion. Rejects mutation of PUBLISHED or DEPRECATED versions.
   */
  static async updateRuleVersionDraft(params: {
    versionId: string;
    authorUserId: string;
    expectedUpdatedAt?: Date | string;
    effectiveFrom?: Date;
    effectiveTo?: Date | null;
    changeReason?: string;
    policyConfig?: LateEntryPolicyConfig;
    schedules?: RuleScheduleInput[];
  }) {
    const existing = await prisma.ruleVersion.findUnique({
      where: { id: params.versionId },
      include: { rule: true },
    });

    if (!existing) throw AppError.notFound('Rule version not found');
    if (existing.status !== 'DRAFT') {
      throw AppError.forbidden(
        `Rule version v${existing.versionNumber} is ${existing.status} and immutable. Create a new draft version instead.`
      );
    }

    if (params.expectedUpdatedAt) {
      const expectedMs = new Date(params.expectedUpdatedAt).getTime();
      const actualMs = existing.updatedAt.getTime();
      if (
        Number.isFinite(expectedMs) &&
        Math.abs(expectedMs - actualMs) > 500
      ) {
        throw AppError.conflict(
          'This draft was modified by another administrator. Refresh to view the latest changes before saving.'
        );
      }
    }

    return await prisma.$transaction(async (tx) => {
      await tx.ruleVersion.update({
        where: { id: existing.id },
        data: {
          effectiveFrom: params.effectiveFrom ?? existing.effectiveFrom,
          effectiveTo:
            params.effectiveTo !== undefined
              ? params.effectiveTo
              : existing.effectiveTo,
          changeReason: params.changeReason ?? existing.changeReason,
          configSnapshot:
            params.policyConfig !== undefined
              ? (params.policyConfig as Prisma.InputJsonValue)
              : (existing.configSnapshot ?? undefined),
        },
      });

      if (params.schedules) {
        await tx.ruleSchedule.deleteMany({
          where: { ruleVersionId: existing.id },
        });
        for (const s of params.schedules) {
          const schedType = s.scheduleType || 'WEEKDAY';
          await tx.ruleSchedule.create({
            data: {
              ruleVersionId: existing.id,
              scheduleType: schedType,
              dayOfWeek: s.dayOfWeek ?? null,
              priorityPrecedence:
                s.priorityPrecedence ??
                getDefaultPriorityForScheduleType(schedType),
              curfewTime: s.curfewTime,
              timezone: s.timezone || INSTITUTION_TIMEZONE,
              gracePeriodMinutes:
                s.gracePeriodMinutes ??
                params.policyConfig?.gracePeriodMinutes ??
                0,
              effectiveStartDate: s.effectiveStartDate
                ? new Date(s.effectiveStartDate)
                : null,
              effectiveEndDate: s.effectiveEndDate
                ? new Date(s.effectiveEndDate)
                : null,
            },
          });
        }
      }

      if (params.policyConfig) {
        await tx.ruleCondition.deleteMany({
          where: { ruleVersionId: existing.id },
        });
        await tx.ruleCondition.create({
          data: {
            ruleVersionId: existing.id,
            targetGroup: params.policyConfig.targetGroup || 'ALL_RESIDENTS',
            metric: 'LATE_ENTRY_MINUTES',
            operator: 'GT',
            thresholdValue: String(params.policyConfig.gracePeriodMinutes ?? 0),
            gracePeriodMinutes: params.policyConfig.gracePeriodMinutes ?? 0,
          },
        });
      }

      return tx.ruleVersion.findUnique({
        where: { id: existing.id },
        include: { schedules: true, conditions: true },
      });
    });
  }

  /**
   * Publishes an existing DRAFT RuleVersion (validates emergency expiry) and
   * deprecates prior published versions of the same rule if requested.
   */
  static async publishDraftVersion(params: {
    versionId: string;
    authorUserId: string;
    deprecatePrevious?: boolean;
  }) {
    const version = await prisma.ruleVersion.findUnique({
      where: { id: params.versionId },
      include: { rule: true, schedules: true },
    });

    if (!version) throw AppError.notFound('Rule version not found');
    if (version.status !== 'DRAFT') {
      throw AppError.badRequest(
        `Only DRAFT versions can be published (current status: ${version.status})`
      );
    }

    const hasEmergency = version.schedules.some(
      (s) => s.scheduleType === 'EMERGENCY_OVERRIDE'
    );
    if (hasEmergency && !version.effectiveTo) {
      throw AppError.badRequest(
        'Emergency overrides must specify a mandatory expiration date/time (effectiveTo)'
      );
    }

    return await prisma.$transaction(async (tx) => {
      if (params.deprecatePrevious !== false) {
        await tx.ruleVersion.updateMany({
          where: {
            ruleId: version.ruleId,
            status: 'PUBLISHED',
            id: { not: version.id },
          },
          data: { status: 'DEPRECATED' },
        });
      }

      const published = await tx.ruleVersion.update({
        where: { id: version.id },
        data: {
          status: 'PUBLISHED',
          publishedByUserId: params.authorUserId,
        },
        include: { schedules: true, conditions: true },
      });

      await EventBus.publish(
        {
          name: hasEmergency
            ? 'EMERGENCY_CURFEW_OVERRIDE_PUBLISHED'
            : 'RULE_VERSION_PUBLISHED',
          timestamp: new Date(),
          actorUserId: params.authorUserId,
          actorIdentitySnapshot: 'Admin/Warden',
          targetEntityType: 'RuleVersion',
          targetEntityId: published.id,
          hostelId: version.rule.hostelId,
          payload: {
            ruleId: version.ruleId,
            ruleCode: version.rule.code,
            versionNumber: published.versionNumber,
            effectiveFrom: published.effectiveFrom.toISOString(),
            effectiveTo: published.effectiveTo?.toISOString() ?? null,
          },
        },
        { tx, auditCategory: 'LEAVE_RULE' }
      );

      return published;
    });
  }

  /**
   * Deprecates an active PUBLISHED RuleVersion.
   */
  static async deprecateRuleVersion(params: {
    versionId: string;
    authorUserId: string;
    reason?: string;
  }) {
    const version = await prisma.ruleVersion.findUnique({
      where: { id: params.versionId },
      include: { rule: true },
    });

    if (!version) throw AppError.notFound('Rule version not found');
    if (version.status !== 'PUBLISHED') {
      throw AppError.badRequest('Only PUBLISHED versions can be deprecated');
    }

    const updated = await prisma.ruleVersion.update({
      where: { id: version.id },
      data: {
        status: 'DEPRECATED',
        changeReason: params.reason || version.changeReason,
      },
    });

    await EventBus.publish(
      {
        name: 'RULE_VERSION_DEPRECATED',
        timestamp: new Date(),
        actorUserId: params.authorUserId,
        actorIdentitySnapshot: 'Admin/Warden',
        targetEntityType: 'RuleVersion',
        targetEntityId: updated.id,
        hostelId: version.rule.hostelId,
        payload: {
          ruleId: version.ruleId,
          versionNumber: updated.versionNumber,
          reason: params.reason,
        },
      },
      { auditCategory: 'LEAVE_RULE' }
    );

    return updated;
  }

  /**
   * Publishes an immutable rule version directly with its conditions and schedules.
   * Preserved for backwards compatibility with existing callers and tests.
   */
  static async publishRuleVersion(input: PublishRuleVersionInput) {
    const rule = await prisma.hostelRule.findUnique({
      where: { id: input.ruleId },
    });

    if (!rule) throw AppError.notFound('Hostel rule not found');

    const hasEmergency = input.schedules.some(
      (s) => s.scheduleType === 'EMERGENCY_OVERRIDE'
    );
    if (
      hasEmergency &&
      (!input.effectiveTo || input.effectiveTo <= input.effectiveFrom)
    ) {
      throw AppError.badRequest(
        'Emergency overrides must specify a valid expiration timestamp (effectiveTo > effectiveFrom)'
      );
    }

    return await prisma.$transaction(async (tx) => {
      const version = await tx.ruleVersion.create({
        data: {
          ruleId: input.ruleId,
          versionNumber: input.versionNumber,
          status: 'PUBLISHED',
          effectiveFrom: input.effectiveFrom,
          effectiveTo: input.effectiveTo ?? null,
          changeReason: input.changeReason,
          configSnapshot: (input.policyConfig ?? {}) as Prisma.InputJsonValue,
          createdByUserId: input.authorUserId,
          publishedByUserId: input.authorUserId,
        },
      });

      for (const s of input.schedules) {
        const schedType =
          s.scheduleType ||
          (s.priorityPrecedence >= 100
            ? 'EMERGENCY_OVERRIDE'
            : s.priorityPrecedence >= 80
              ? 'EXAM_PERIOD'
              : s.priorityPrecedence >= 50
                ? 'HOLIDAY'
                : s.priorityPrecedence >= 20
                  ? 'WEEKEND'
                  : 'WEEKDAY');
        await tx.ruleSchedule.create({
          data: {
            ruleVersionId: version.id,
            scheduleType: schedType,
            dayOfWeek: s.dayOfWeek ?? null,
            priorityPrecedence: s.priorityPrecedence,
            curfewTime: s.curfewTime,
            timezone: s.timezone || INSTITUTION_TIMEZONE,
            gracePeriodMinutes:
              s.gracePeriodMinutes ??
              input.policyConfig?.gracePeriodMinutes ??
              0,
            effectiveStartDate: s.effectiveStartDate
              ? new Date(s.effectiveStartDate)
              : null,
            effectiveEndDate: s.effectiveEndDate
              ? new Date(s.effectiveEndDate)
              : null,
          },
        });
      }

      if (input.policyConfig) {
        await tx.ruleCondition.create({
          data: {
            ruleVersionId: version.id,
            targetGroup: input.policyConfig.targetGroup || 'ALL_RESIDENTS',
            metric: 'LATE_ENTRY_MINUTES',
            operator: 'GT',
            thresholdValue: String(input.policyConfig.gracePeriodMinutes ?? 0),
            gracePeriodMinutes: input.policyConfig.gracePeriodMinutes ?? 0,
          },
        });
      }

      await EventBus.publish(
        {
          name: 'RULE_VERSION_PUBLISHED',
          timestamp: new Date(),
          actorUserId: input.authorUserId,
          actorIdentitySnapshot: 'Admin/Warden',
          targetEntityType: 'RuleVersion',
          targetEntityId: version.id,
          hostelId: rule.hostelId,
          payload: {
            ruleId: rule.id,
            ruleCode: rule.code,
            versionNumber: input.versionNumber,
          },
        },
        { tx, auditCategory: 'LEAVE_RULE' }
      );

      return version;
    });
  }

  /**
   * Creates and immediately publishes a temporary Emergency Override with mandatory expiry.
   */
  static async createEmergencyOverride(params: {
    hostelId: string;
    curfewTime: string;
    gracePeriodMinutes?: number;
    effectiveFrom?: Date;
    effectiveTo: Date;
    reason: string;
    authorUserId: string;
  }) {
    const effectiveFrom = params.effectiveFrom ?? new Date();
    if (!params.effectiveTo || params.effectiveTo <= effectiveFrom) {
      throw AppError.badRequest(
        'Emergency override requires an explicit expiration date/time after effectiveFrom'
      );
    }

    const code = `EMG-CURFEW-${params.hostelId.slice(0, 6).toUpperCase()}`;
    let rule = await prisma.hostelRule.findUnique({
      where: { code },
      include: {
        ruleVersions: { orderBy: { versionNumber: 'desc' }, take: 1 },
      },
    });

    if (!rule) {
      await this.createRule({
        hostelId: params.hostelId,
        code,
        name: 'Emergency Curfew Override',
        description: 'Temporary emergency curfew override policy',
        category: 'CURFEW',
        authorUserId: params.authorUserId,
      });
      rule = await prisma.hostelRule.findUnique({
        where: { code },
        include: {
          ruleVersions: { orderBy: { versionNumber: 'desc' }, take: 1 },
        },
      });
    }

    const nextVersion = (rule?.ruleVersions[0]?.versionNumber ?? 0) + 1;

    return await this.publishRuleVersion({
      ruleId: rule!.id,
      versionNumber: nextVersion,
      effectiveFrom,
      effectiveTo: params.effectiveTo,
      changeReason: params.reason,
      authorUserId: params.authorUserId,
      policyConfig: {
        gracePeriodMinutes: params.gracePeriodMinutes ?? 0,
        exemptEmergency: true,
        firstViolationWarning: false,
        severity: 'HIGH',
        requiresWardenReview: true,
        fineEnabled: false,
      },
      schedules: [
        {
          scheduleType: 'EMERGENCY_OVERRIDE',
          priorityPrecedence: 100,
          curfewTime: params.curfewTime,
          timezone: INSTITUTION_TIMEZONE,
          gracePeriodMinutes: params.gracePeriodMinutes ?? 0,
        },
      ],
    });
  }

  /**
   * Compares two versions of a rule side-by-side.
   */
  static async compareRuleVersions(versionAId: string, versionBId: string) {
    const [a, b] = await Promise.all([
      prisma.ruleVersion.findUnique({
        where: { id: versionAId },
        include: { schedules: true, conditions: true, rule: true },
      }),
      prisma.ruleVersion.findUnique({
        where: { id: versionBId },
        include: { schedules: true, conditions: true, rule: true },
      }),
    ]);

    if (!a || !b)
      throw AppError.notFound('Rule version not found for comparison');

    return {
      versionA: a,
      versionB: b,
      scheduleCountDelta: b.schedules.length - a.schedules.length,
      policyDiff: {
        before: parsePolicyConfig(a.configSnapshot),
        after: parsePolicyConfig(b.configSnapshot),
      },
    };
  }

  /**
   * Resolves the winning curfew schedule for a hostel at a timestamp using:
   * ORDER BY priority_precedence DESC, created_at DESC, id ASC
   * and returns a clear human-readable explanation of why it is active.
   */
  static async getEffectiveCurfewPolicy(
    hostelId: string,
    atDate: Date = new Date()
  ) {
    const publishedRules = await prisma.hostelRule.findMany({
      where: {
        OR: [{ hostelId }, { hostelId: null }],
        category: 'CURFEW',
        isActive: true,
        ruleVersions: {
          some: {
            status: 'PUBLISHED',
            effectiveFrom: { lte: atDate },
            OR: [{ effectiveTo: null }, { effectiveTo: { gte: atDate } }],
          },
        },
      },
      include: {
        ruleVersions: {
          where: {
            status: 'PUBLISHED',
            effectiveFrom: { lte: atDate },
            OR: [{ effectiveTo: null }, { effectiveTo: { gte: atDate } }],
          },
          include: {
            schedules: true,
            conditions: true,
          },
        },
      },
    });

    interface CandidateSchedule {
      id: string;
      ruleId: string;
      ruleCode: string;
      ruleName: string;
      ruleVersionId: string;
      versionNumber: number;
      scheduleType: ScheduleType;
      dayOfWeek: DayOfWeek | null;
      curfewTime: string;
      timezone: string;
      gracePeriodMinutes: number;
      priorityPrecedence: number;
      createdAt: Date;
      effectiveTo: Date | null;
      policyConfig: Required<LateEntryPolicyConfig>;
    }

    const candidates: CandidateSchedule[] = [];

    for (const r of publishedRules) {
      for (const v of r.ruleVersions) {
        const policyConfig = parsePolicyConfig(v.configSnapshot);
        for (const s of v.schedules) {
          const tz = s.timezone || INSTITUTION_TIMEZONE;
          const localDay = getLocalDayOfWeek(atDate, tz) as DayOfWeek;
          const localDateStr = getLocalDateString(atDate, tz);

          if (s.dayOfWeek && s.dayOfWeek !== localDay) continue;

          if (s.effectiveStartDate) {
            const startStr = s.effectiveStartDate.toISOString().slice(0, 10);
            if (localDateStr < startStr) continue;
          }
          if (s.effectiveEndDate) {
            const endStr = s.effectiveEndDate.toISOString().slice(0, 10);
            if (localDateStr > endStr) continue;
          }

          candidates.push({
            id: s.id,
            ruleId: r.id,
            ruleCode: r.code,
            ruleName: r.name,
            ruleVersionId: v.id,
            versionNumber: v.versionNumber,
            scheduleType: s.scheduleType,
            dayOfWeek: s.dayOfWeek,
            curfewTime: s.curfewTime,
            timezone: tz,
            gracePeriodMinutes: s.gracePeriodMinutes,
            priorityPrecedence: s.priorityPrecedence,
            createdAt: s.createdAt,
            effectiveTo: v.effectiveTo,
            policyConfig,
          });
        }
      }
    }

    // NON-NEGOTIABLE DETERMINISTIC SELECTION:
    // ORDER BY priority_precedence DESC, created_at DESC, id ASC
    candidates.sort((a, b) => {
      if (b.priorityPrecedence !== a.priorityPrecedence) {
        return b.priorityPrecedence - a.priorityPrecedence;
      }
      const timeDiff = b.createdAt.getTime() - a.createdAt.getTime();
      if (timeDiff !== 0) return timeDiff;
      return a.id.localeCompare(b.id);
    });

    const winning = candidates[0] ?? null;
    if (!winning) {
      return {
        effectiveSchedule: null,
        candidates: [],
        explanation:
          'No published curfew schedule is currently active for this hostel.',
      };
    }

    const overridden = candidates.slice(1);
    const explanation =
      overridden.length > 0
        ? `${winning.ruleName} (${winning.scheduleType}, v${winning.versionNumber}) is active because its priority (${winning.priorityPrecedence}) takes precedence over ${overridden[0].ruleName} (${overridden[0].scheduleType}, priority ${overridden[0].priorityPrecedence}).`
        : `${winning.ruleName} (${winning.scheduleType}, v${winning.versionNumber}) is the active published curfew policy (priority ${winning.priorityPrecedence}).`;

    return {
      effectiveSchedule: winning,
      candidates,
      explanation,
    };
  }

  /**
   * Evaluates curfew compliance for a student at a given timestamp.
   *
   * NON-NEGOTIABLE DETERMINISTIC SCHEDULE ORDERING:
   * ORDER BY priority_precedence DESC, created_at DESC, id ASC
   */
  static async evaluateCurfew(input: EvaluateCurfewInput) {
    const scanDate = input.scanTime ?? new Date();

    const student = await prisma.student.findUnique({
      where: { id: input.studentId },
      include: {
        user: true,
        allocations: {
          where: { allocationStatus: 'ACTIVE' },
          include: {
            bed: {
              include: {
                room: { include: { floor: { include: { block: true } } } },
              },
            },
          },
        },
      },
    });

    if (!student) throw AppError.notFound('Student not found');

    const hostelId = student.allocations[0]?.bed?.room?.floor?.block?.hostelId;
    if (!hostelId) {
      return {
        isViolation: false,
        outcome: 'ENTRY_PERMITTED' as const,
        reason: 'No active hostel allocation',
      };
    }

    const { effectiveSchedule: winningSchedule, explanation } =
      await this.getEffectiveCurfewPolicy(hostelId, scanDate);

    if (!winningSchedule) {
      return {
        isViolation: false,
        outcome: 'ENTRY_PERMITTED' as const,
        reason: 'No curfew rule schedule configured',
      };
    }

    const policy = winningSchedule.policyConfig;
    const currentTimeStr = getLocalTimeString(
      scanDate,
      winningSchedule.timezone
    );

    // 1. Emergency entry exemption
    if (input.isEmergencyEntry && policy.exemptEmergency) {
      return {
        isViolation: false,
        outcome: 'EMERGENCY_OVERRIDE' as const,
        reason: 'Emergency entry permitted per active policy',
        curfewTime: winningSchedule.curfewTime,
        currentTime: currentTimeStr,
        ruleVersionId: winningSchedule.ruleVersionId,
        explanation,
      };
    }

    // 2. Approved leave exemption
    if (policy.exemptApprovedLeave) {
      const activeLeave = await prisma.leaveRequest.findFirst({
        where: {
          studentId: student.id,
          status: { in: ['APPROVED', 'ACTIVE'] },
          departureDatetime: { lte: scanDate },
          expectedArrivalDatetime: { gte: scanDate },
        },
      });

      if (activeLeave) {
        return {
          isViolation: false,
          outcome: 'EXEMPT_LEAVE' as const,
          reason: 'Covered by approved leave',
          curfewTime: winningSchedule.curfewTime,
          currentTime: currentTimeStr,
          ruleVersionId: winningSchedule.ruleVersionId,
          explanation,
        };
      }
    }

    // 3. Valid permission pass exemption
    if (policy.exemptApprovedPermission) {
      const activePass = await prisma.permissionPass.findFirst({
        where: {
          studentId: student.id,
          status: { in: ['ISSUED', 'ACTIVE'] },
          validFrom: { lte: scanDate },
          validTo: { gte: scanDate },
        },
      });

      if (activePass) {
        return {
          isViolation: false,
          outcome: 'EXEMPT_PERMISSION' as const,
          reason: 'Covered by valid permission pass',
          curfewTime: winningSchedule.curfewTime,
          currentTime: currentTimeStr,
          ruleVersionId: winningSchedule.ruleVersionId,
          explanation,
        };
      }
    }

    const effectiveGrace =
      winningSchedule.gracePeriodMinutes || policy.gracePeriodMinutes || 0;

    // Compare scan time with curfew + grace
    const isWithinCurfew = isTimeInWindow(
      currentTimeStr,
      '05:00',
      winningSchedule.curfewTime,
      effectiveGrace
    );

    if (!isWithinCurfew) {
      // Count prior violations in last 30 days for escalation logic
      const thirtyDaysAgo = new Date(scanDate.getTime() - 30 * 86400 * 1000);
      const priorViolationsCount = await prisma.ruleViolation.count({
        where: {
          studentId: student.id,
          violationTimestamp: { gte: thirtyDaysAgo },
        },
      });

      const isFirstWarning =
        policy.firstViolationWarning && priorViolationsCount === 0;
      const isRepeatedEscalation =
        priorViolationsCount >= policy.repeatedThreshold;

      const computedSeverity: ViolationSeverity = isFirstWarning
        ? 'LOW'
        : isRepeatedEscalation
          ? 'HIGH'
          : policy.severity;

      const violation = await prisma.ruleViolation.create({
        data: {
          studentId: student.id,
          ruleVersionId: winningSchedule.ruleVersionId,
          movementEventId: input.movementEventId ?? null,
          violationTimestamp: scanDate,
          severity: computedSeverity,
          status: isFirstWarning ? 'DETECTED' : 'UNDER_REVIEW',
          notes: isFirstWarning
            ? 'First late-entry warning generated per active rule policy'
            : isRepeatedEscalation
              ? `Repeated late-entry escalation (${priorViolationsCount + 1} incidents in 30 days)`
              : null,
          violationMetadata: {
            scanTime: scanDate.toISOString(),
            currentTime: currentTimeStr,
            curfewTime: winningSchedule.curfewTime,
            timezone: winningSchedule.timezone,
            gracePeriodMinutes: effectiveGrace,
            priorityPrecedence: winningSchedule.priorityPrecedence,
            scheduleType: winningSchedule.scheduleType,
            isFirstWarning,
            isRepeatedEscalation,
            priorViolationsCount,
            requiresWardenReview: policy.requiresWardenReview,
            fineEnabled: policy.fineEnabled,
            configuredFineAmount: policy.fineEnabled ? policy.fineAmount : 0,
            explanation,
          },
        },
      });

      await EventBus.publish(
        {
          name: isRepeatedEscalation
            ? 'REPEATED_VIOLATION_ESCALATED'
            : 'RULE_VIOLATION_DETECTED',
          timestamp: new Date(),
          actorUserId: null,
          actorIdentitySnapshot: 'RuleEngine:CurfewEvaluator',
          targetEntityType: 'RuleViolation',
          targetEntityId: violation.id,
          hostelId,
          payload: {
            violationId: violation.id,
            studentId: student.id,
            studentName: student.user.fullName,
            rollNumber: student.rollNumber,
            curfewTime: winningSchedule.curfewTime,
            actualTime: currentTimeStr,
            severity: computedSeverity,
            isFirstWarning,
            isRepeatedEscalation,
          },
        },
        {
          auditCategory: 'LEAVE_RULE',
          notifyRecipientUserId: student.userId,
          notificationCategory: 'RULE_VIOLATION',
          notificationTitle: isFirstWarning
            ? 'Late-Entry Warning'
            : isRepeatedEscalation
              ? 'Repeated Curfew Violation Escalated'
              : 'Curfew Violation Detected',
          notificationMessage: isFirstWarning
            ? `Warning: You entered at ${currentTimeStr} after the ${winningSchedule.curfewTime} curfew.`
            : `A curfew violation (${computedSeverity}) was recorded at ${currentTimeStr}. Curfew is ${winningSchedule.curfewTime}.`,
        }
      );

      return {
        isViolation: true,
        outcome: isFirstWarning
          ? ('ENTRY_WARNING' as const)
          : ('LATE_ENTRY_VIOLATION' as const),
        violationId: violation.id,
        severity: computedSeverity,
        isFirstWarning,
        isRepeatedEscalation,
        curfewTime: winningSchedule.curfewTime,
        currentTime: currentTimeStr,
        gracePeriodMinutes: effectiveGrace,
        ruleVersionId: winningSchedule.ruleVersionId,
        explanation,
      };
    }

    return {
      isViolation: false,
      outcome: 'ENTRY_PERMITTED' as const,
      curfewTime: winningSchedule.curfewTime,
      currentTime: currentTimeStr,
      gracePeriodMinutes: effectiveGrace,
      ruleVersionId: winningSchedule.ruleVersionId,
      explanation,
      status: 'Within curfew hours',
    };
  }

  /**
   * Resolves a rule violation with action and notes.
   */
  static async resolveViolation(params: {
    violationId: string;
    wardenUserId: string;
    resolutionAction:
      | 'WARNING'
      | 'FINE_REFERRAL'
      | 'PARENT_ESCALATION'
      | 'DISCIPLINARY_HEARING'
      | 'WAIVER'
      | 'DISMISSAL';
    justification: string;
  }) {
    const violation = await prisma.ruleViolation.findUnique({
      where: { id: params.violationId },
      include: {
        student: {
          include: {
            user: true,
            allocations: {
              where: { allocationStatus: 'ACTIVE' },
              include: {
                bed: {
                  include: {
                    room: { include: { floor: { include: { block: true } } } },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!violation || violation.status === 'RESOLVED') {
      throw AppError.badRequest('Violation not found or already resolved');
    }

    const hostelId =
      violation.student.allocations[0]?.bed?.room?.floor?.block?.hostelId ??
      null;

    return await prisma.$transaction(async (tx) => {
      const updatedViolation = await tx.ruleViolation.update({
        where: { id: violation.id },
        data: {
          status: 'RESOLVED',
          notes: params.justification,
        },
      });

      const resolution = await tx.violationResolution.create({
        data: {
          violationId: violation.id,
          resolvedByUserId: params.wardenUserId,
          action: params.resolutionAction,
          remarks: params.justification,
        },
      });

      await EventBus.publish(
        {
          name: 'RULE_VIOLATION_RESOLVED',
          timestamp: new Date(),
          actorUserId: params.wardenUserId,
          actorIdentitySnapshot: 'Warden/Admin',
          targetEntityType: 'RuleViolation',
          targetEntityId: violation.id,
          hostelId,
          payload: {
            violationId: violation.id,
            action: params.resolutionAction,
            justification: params.justification,
          },
        },
        {
          tx,
          auditCategory: 'LEAVE_RULE',
          notifyRecipientUserId: violation.student.userId,
          notificationCategory: 'RULE_VIOLATION',
          notificationTitle: 'Violation Resolved',
          notificationMessage: `Your rule violation has been resolved with action: ${params.resolutionAction}.`,
        }
      );

      return { violation: updatedViolation, resolution };
    });
  }
}
