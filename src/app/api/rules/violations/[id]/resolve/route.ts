import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireRole } from '@/lib/authorization/guards';
import { resolveAuthorizedRuleHostelId } from '@/lib/authorization/rule-scope';
import { prisma } from '@/lib/prisma';
import { RuleEngineService } from '@/modules/rules/rule-engine.service';
import { AppError, formatErrorResponse } from '@/lib/errors';

const resolveSchema = z.object({
  action: z.enum([
    'WARNING',
    'FINE_REFERRAL',
    'PARENT_ESCALATION',
    'DISCIPLINARY_HEARING',
    'WAIVER',
    'DISMISSAL',
  ]),
  actionNotes: z.string().min(1),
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

    const violation = await prisma.ruleViolation.findUnique({
      where: { id },
      include: {
        ruleVersion: { include: { rule: true } },
        student: {
          include: {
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

    if (!violation) {
      throw AppError.notFound('Rule violation not found');
    }

    const violationHostelId =
      violation.ruleVersion?.rule?.hostelId ??
      violation.student.allocations[0]?.bed?.room?.floor?.block?.hostelId ??
      null;

    resolveAuthorizedRuleHostelId(user, violationHostelId);

    const body = await request.json();
    const parsed = resolveSchema.parse(body);

    const result = await RuleEngineService.resolveViolation({
      violationId: id,
      resolutionAction: parsed.action,
      justification: parsed.actionNotes,
      wardenUserId: user.id,
    });

    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
