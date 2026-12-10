import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireRole } from '@/lib/authorization/guards';
import { FinanceService } from '@/modules/finance/finance.service';
import { formatErrorResponse } from '@/lib/errors';

const allocateSchema = z.object({
  obligationType: z.enum(['FINE', 'HOSTEL_FEE', 'MESS_FEE', 'OTHER']),
  obligationTransactionId: z.string().uuid().optional(),
  fineId: z.string().uuid().optional(),
  allocatedAmount: z.union([z.number().positive(), z.string()]),
  notes: z.string().optional(),
});

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireRole(request, ['SUPER_ADMIN', 'HOSTEL_ADMIN', 'WARDEN']);
    const { id } = await params;
    const body = await request.json();
    const parsed = allocateSchema.parse(body);

    const result = await FinanceService.allocatePayment({
      paymentId: id,
      obligationType: parsed.obligationType,
      obligationTransactionId: parsed.obligationTransactionId,
      fineId: parsed.fineId,
      allocatedAmount: parsed.allocatedAmount,
      notes: parsed.notes,
    });

    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
