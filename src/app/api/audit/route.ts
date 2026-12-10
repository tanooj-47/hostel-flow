import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/authorization/guards';
import { resolveAuthorizedRuleHostelId } from '@/lib/authorization/rule-scope';
import { AuditService } from '@/modules/audit/audit.service';
import { formatErrorResponse } from '@/lib/errors';

export async function GET(request: NextRequest) {
  try {
    const user = await requireRole(request, ['SUPER_ADMIN', 'HOSTEL_ADMIN']);
    const searchParams = request.nextUrl.searchParams;
    const page = Math.max(1, parseInt(searchParams.get('page') ?? '1', 10));
    const limit = Math.min(
      100,
      Math.max(1, parseInt(searchParams.get('limit') ?? '20', 10))
    );
    const actionCategory = searchParams.get('actionCategory') ?? undefined;
    const actorUserId = searchParams.get('actorUserId') ?? undefined;
    const targetEntityType = searchParams.get('targetEntityType') ?? undefined;
    const targetEntityId = searchParams.get('targetEntityId') ?? undefined;
    const requestedHostelId = searchParams.get('hostelId') ?? undefined;
    const startDate = searchParams.get('startDate') ?? undefined;
    const endDate = searchParams.get('endDate') ?? undefined;

    const authorizedHostelId = resolveAuthorizedRuleHostelId(
      user,
      requestedHostelId
    );

    const result = await AuditService.queryLogs({
      page,
      limit,
      actionCategory,
      actorUserId,
      targetEntityType,
      targetEntityId,
      hostelId: authorizedHostelId ?? undefined,
      startDate,
      endDate,
    });

    return NextResponse.json(result);
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
