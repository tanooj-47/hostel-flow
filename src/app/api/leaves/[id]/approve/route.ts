import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireRole } from '@/lib/authorization/guards';
import { LeaveService } from '@/modules/leave/leave.service';
import { formatErrorResponse } from '@/lib/errors';

const reviewSchema = z.object({
  remarks: z.string().optional(),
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
    const parsed = reviewSchema.parse(body);

    const result = await LeaveService.reviewLeave({
      leaveRequestId: id,
      approverUserId: user.id,
      decision: 'APPROVE',
      remarks: parsed.remarks,
    });

    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
