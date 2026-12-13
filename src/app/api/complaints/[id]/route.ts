import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireRole } from '@/lib/authorization/guards';
import { ComplaintService } from '@/modules/complaints/complaint.service';
import { formatErrorResponse } from '@/lib/errors';

const updateComplaintSchema = z.object({
  status: z.enum([
    'PENDING',
    'ASSIGNED',
    'IN_PROGRESS',
    'RESOLVED',
    'REOPENED',
    'CLOSED',
  ]),
  resolutionNotes: z.string().trim().max(2000).optional(),
  assignedToUserId: z.string().uuid().optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireRole(request, [
      'STUDENT',
      'WARDEN',
      'HOSTEL_ADMIN',
      'SUPER_ADMIN',
    ]);
    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateComplaintSchema.parse(body);

    const updated = await ComplaintService.updateComplaintStatus(
      user,
      id,
      parsed
    );

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
