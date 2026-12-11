import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireRole } from '@/lib/authorization/guards';
import { resolveAuthorizedRuleHostelId } from '@/lib/authorization/rule-scope';
import { prisma } from '@/lib/prisma';
import { RuleEngineService } from '@/modules/rules/rule-engine.service';
import { AppError, formatErrorResponse } from '@/lib/errors';

const scheduleSchema = z.object({
  scheduleType: z
    .enum([
      'WEEKDAY',
      'WEEKEND',
      'HOLIDAY',
      'EXAM_PERIOD',
      'EMERGENCY_OVERRIDE',
    ])
    .optional(),
  dayOfWeek: z
    .enum([
      'MONDAY',
      'TUESDAY',
      'WEDNESDAY',
      'THURSDAY',
      'FRIDAY',
      'SATURDAY',
      'SUNDAY',
    ])
    .nullable()
    .optional(),
  priorityPrecedence: z.number().int().min(1).max(100),
  curfewTime: z.string().regex(/^\d{2}:\d{2}$/, 'Format must be HH:mm'),
  timezone: z.string().optional(),
  gracePeriodMinutes: z.number().int().min(0).max(180).optional(),
  effectiveStartDate: z.string().nullable().optional(),
  effectiveEndDate: z.string().nullable().optional(),
});

const policyConfigSchema = z
  .object({
    gracePeriodMinutes: z.number().int().min(0).max(180).optional(),
    targetGroup: z.string().optional(),
    exemptApprovedLeave: z.boolean().optional(),
    exemptApprovedPermission: z.boolean().optional(),
    exemptEmergency: z.boolean().optional(),
    firstViolationWarning: z.boolean().optional(),
    severity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional(),
    repeatedThreshold: z.number().int().min(1).max(20).optional(),
    escalationAction: z
      .enum([
        'WARNING',
        'FINE_REFERRAL',
        'PARENT_ESCALATION',
        'DISCIPLINARY_HEARING',
      ])
      .optional(),
    requiresWardenReview: z.boolean().optional(),
    fineEnabled: z.boolean().optional(),
    fineAmount: z.number().min(0).optional(),
  })
  .optional();

const createVersionSchema = z.object({
  publishImmediately: z.boolean().optional().default(false),
  effectiveFrom: z.string(),
  effectiveTo: z.string().nullable().optional(),
  changeReason: z.string().optional(),
  policyConfig: policyConfigSchema,
  schedules: z.array(scheduleSchema).min(1).max(50),
});

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireRole(request, [
      'SUPER_ADMIN',
      'HOSTEL_ADMIN',
      'WARDEN',
    ]);
    const { id } = await params;
    const rule = await prisma.hostelRule.findUnique({
      where: { id },
      include: {
        ruleVersions: { orderBy: { versionNumber: 'desc' }, take: 1 },
      },
    });
    if (!rule) throw AppError.notFound('Hostel rule not found');

    resolveAuthorizedRuleHostelId(user, rule.hostelId);

    const body = await request.json();
    const parsed = createVersionSchema.parse(body);
    const nextVersion = (rule.ruleVersions[0]?.versionNumber ?? 0) + 1;

    if (parsed.publishImmediately) {
      const version = await RuleEngineService.publishRuleVersion({
        ruleId: id,
        versionNumber: nextVersion,
        effectiveFrom: new Date(parsed.effectiveFrom),
        effectiveTo: parsed.effectiveTo ? new Date(parsed.effectiveTo) : null,
        changeReason: parsed.changeReason,
        authorUserId: user.id,
        policyConfig: parsed.policyConfig,
        schedules: parsed.schedules,
      });
      return NextResponse.json(
        { success: true, data: version },
        { status: 201 }
      );
    }

    const draft = await RuleEngineService.createRuleVersionDraft({
      ruleId: id,
      versionNumber: nextVersion,
      effectiveFrom: new Date(parsed.effectiveFrom),
      effectiveTo: parsed.effectiveTo ? new Date(parsed.effectiveTo) : null,
      changeReason: parsed.changeReason,
      authorUserId: user.id,
      policyConfig: parsed.policyConfig,
      schedules: parsed.schedules,
    });

    return NextResponse.json({ success: true, data: draft }, { status: 201 });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
