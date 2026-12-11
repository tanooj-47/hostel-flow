import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireRole } from '@/lib/authorization/guards';
import { AllocationService } from '@/modules/allocations/allocation.service';
import { formatErrorResponse } from '@/lib/errors';

const checkoutSchema = z.object({
  checkOutDate: z.string().datetime().optional(),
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
    const body = await request.json().catch(() => ({}));
    const parsed = checkoutSchema.parse(body);

    const completed = await AllocationService.checkoutAllocation(
      id,
      parsed.checkOutDate ? new Date(parsed.checkOutDate) : new Date(),
      user.id
    );

    return NextResponse.json({ success: true, data: completed });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
