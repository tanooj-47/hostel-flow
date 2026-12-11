import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireRole } from '@/lib/authorization/guards';
import { AllocationService } from '@/modules/allocations/allocation.service';
import { formatErrorResponse } from '@/lib/errors';

const transferSchema = z.object({
  newBedId: z.string().uuid(),
  transferDate: z.string().datetime().optional(),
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
    const parsed = transferSchema.parse(body);

    const newAllocation = await AllocationService.transferAllocation({
      currentAllocationId: id,
      newBedId: parsed.newBedId,
      transferDate: parsed.transferDate
        ? new Date(parsed.transferDate)
        : new Date(),
      actorUserId: user.id,
    });

    return NextResponse.json({ success: true, data: newAllocation });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
