import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireRole } from '@/lib/authorization/guards';
import { resolveAuthorizedRuleHostelId } from '@/lib/authorization/rule-scope';
import { prisma } from '@/lib/prisma';
import { RuleEngineService } from '@/modules/rules/rule-engine.service';
import { AppError, formatErrorResponse } from '@/lib/errors';

const updateDraftSchema = z.object({
  expectedUpdatedAt: z.string().optional(),
  effectiveFrom: z.string().optional(),
  effectiveTo: z.string().nullable().optional(),
  changeReason: z.string().optional(),
  policyConfig: z.record(z.string(), z.unknown()).optional(),
  schedules: z
    .array(
      z.object({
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
        curfewTime: z.string().regex(/^\d{2}:\d{2}$/),
        timezone: z.string().optional(),
        gracePeriodMinutes: z.number().int().min(0).max(180).optional(),
        effectiveStartDate: z.string().nullable().optional(),
        effectiveEndDate: z.string().nullable().optional(),
      })
    )
    .optional(),
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ versionId: string }> }
) {
  try {
    const user = await requireRole(request, [
      'SUPER_ADMIN',
      'HOSTEL_ADMIN',
      'WARDEN',
    ]);
    const { versionId } = await params;

    const existing = await prisma.ruleVersion.findUnique({
      where: { id: versionId },
      include: { rule: true },
    });
    if (!existing) throw AppError.notFound('Rule version not found');

    resolveAuthorizedRuleHostelId(user, existing.rule.hostelId);

    const body = await request.json();
    const parsed = updateDraftSchema.parse(body);

    const updated = await RuleEngineService.updateRuleVersionDraft({
      versionId,
      authorUserId: user.id,
      expectedUpdatedAt: parsed.expectedUpdatedAt,
      effectiveFrom: parsed.effectiveFrom
        ? new Date(parsed.effectiveFrom)
        : undefined,
      effectiveTo:
        parsed.effectiveTo !== undefined
          ? parsed.effectiveTo
            ? new Date(parsed.effectiveTo)
            : null
          : undefined,
      changeReason: parsed.changeReason,
      policyConfig: parsed.policyConfig as any,
      schedules: parsed.schedules,
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
