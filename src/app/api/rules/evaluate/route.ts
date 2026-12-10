import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireRole } from '@/lib/authorization/guards';
import { RuleEngineService } from '@/modules/rules/rule-engine.service';
import { formatErrorResponse } from '@/lib/errors';

const evaluateCurfewSchema = z.object({
  studentId: z.string().uuid(),
  movementEventId: z.string().uuid().optional(),
  scanTime: z.string().datetime().optional(),
});

export async function POST(request: NextRequest) {
  try {
    await requireRole(request, ['SUPER_ADMIN', 'SECURITY_GUARD', 'WARDEN']);
    const body = await request.json();
    const parsed = evaluateCurfewSchema.parse(body);

    const result = await RuleEngineService.evaluateCurfew({
      studentId: parsed.studentId,
      movementEventId: parsed.movementEventId,
      scanTime: parsed.scanTime ? new Date(parsed.scanTime) : undefined,
    });

    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
