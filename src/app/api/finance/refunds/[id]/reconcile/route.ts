import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/authorization/guards';
import { RefundService } from '@/modules/finance/gateway/refund.service';
import { formatErrorResponse } from '@/lib/errors';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireRole(request, ['SUPER_ADMIN', 'HOSTEL_ADMIN']);
    const { id } = await params;

    const result = await RefundService.reconcilePendingRefund(id, user.id);
    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
