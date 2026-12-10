import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireRole } from '@/lib/authorization/guards';
import { FinanceService } from '@/modules/finance/finance.service';
import { formatErrorResponse } from '@/lib/errors';

const waiveFineSchema = z.object({
  amountToWaive: z.union([z.number().positive(), z.string()]),
  reason: z.string().min(3),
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
    const body = await request.json();
    const parsed = waiveFineSchema.parse(body);

    const result = await FinanceService.waiveFine({
      fineId: id,
      amountToWaive: parsed.amountToWaive,
      reason: parsed.reason,
      approverUserId: user.id,
    });

    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
