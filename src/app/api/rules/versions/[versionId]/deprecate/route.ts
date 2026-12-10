import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/authorization/guards';
import { resolveAuthorizedRuleHostelId } from '@/lib/authorization/rule-scope';
import { prisma } from '@/lib/prisma';
import { RuleEngineService } from '@/modules/rules/rule-engine.service';
import { AppError, formatErrorResponse } from '@/lib/errors';

export async function POST(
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
    const body = await request.json().catch(() => ({}));

    const existing = await prisma.ruleVersion.findUnique({
      where: { id: versionId },
      include: { rule: true },
    });
    if (!existing) throw AppError.notFound('Rule version not found');

    resolveAuthorizedRuleHostelId(user, existing.rule.hostelId);

    const deprecated = await RuleEngineService.deprecateRuleVersion({
      versionId,
      authorUserId: user.id,
      reason: body?.reason,
    });

    return NextResponse.json({ success: true, data: deprecated });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
