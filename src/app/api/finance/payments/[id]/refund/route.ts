import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireRole } from '@/lib/authorization/guards';
import { hasRole } from '@/lib/authorization/rbac';
import { RefundService } from '@/modules/finance/gateway/refund.service';
import { formatErrorResponse } from '@/lib/errors';

const refundSchema = z.object({
  refundAmount: z.union([z.number().positive(), z.string().min(1)]),
  reason: z.string().min(3),
  idempotencyKey: z.string().min(6).max(128).optional(),
});

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireRole(request, ['SUPER_ADMIN', 'HOSTEL_ADMIN']);
    const { id } = await params;
    const body = await request.json();
    const parsed = refundSchema.parse(body);

    const isSuperAdmin = hasRole(user, ['SUPER_ADMIN']);
    const hostelRole = user.roles.find(
      (r) => r.scopeType === 'HOSTEL' && r.hostelId
    );

    const result = await RefundService.initiateRefund({
      paymentId: id,
      refundAmount: parsed.refundAmount,
      reason: parsed.reason,
      actorUserId: user.id,
      actorHostelId: hostelRole?.hostelId ?? null,
      isGlobalScope: isSuperAdmin,
      idempotencyKey: parsed.idempotencyKey,
    });

    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
