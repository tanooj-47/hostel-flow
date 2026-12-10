import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireRole } from '@/lib/authorization/guards';
import { resolveAuthorizedRuleHostelId } from '@/lib/authorization/rule-scope';
import { prisma } from '@/lib/prisma';
import { RuleEngineService } from '@/modules/rules/rule-engine.service';
import { AppError, formatErrorResponse } from '@/lib/errors';

const emergencyOverrideSchema = z.object({
  hostelId: z.string().uuid().optional(),
  curfewTime: z.string().regex(/^\d{2}:\d{2}$/, 'curfewTime must be HH:mm'),
  gracePeriodMinutes: z.number().int().min(0).max(180).optional().default(0),
  effectiveFrom: z.string().optional(),
  effectiveTo: z.string(),
  reason: z.string().min(5),
});

export async function POST(request: NextRequest) {
  try {
    const user = await requireRole(request, [
      'SUPER_ADMIN',
      'HOSTEL_ADMIN',
      'WARDEN',
    ]);
    const body = await request.json();
    const parsed = emergencyOverrideSchema.parse(body);

    let hostelId = resolveAuthorizedRuleHostelId(user, parsed.hostelId);
    if (!hostelId) {
      const firstHostel = await prisma.hostel.findFirst({
        where: { isActive: true },
      });
      if (!firstHostel) throw AppError.notFound('No active hostel found');
      hostelId = firstHostel.id;
    }

    const version = await RuleEngineService.createEmergencyOverride({
      hostelId,
      curfewTime: parsed.curfewTime,
      gracePeriodMinutes: parsed.gracePeriodMinutes,
      effectiveFrom: parsed.effectiveFrom
        ? new Date(parsed.effectiveFrom)
        : new Date(),
      effectiveTo: new Date(parsed.effectiveTo),
      reason: parsed.reason,
      authorUserId: user.id,
    });

    return NextResponse.json({ success: true, data: version }, { status: 201 });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
