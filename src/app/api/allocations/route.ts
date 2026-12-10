import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireRole } from '@/lib/authorization/guards';
import { AllocationService } from '@/modules/allocations/allocation.service';
import { formatErrorResponse } from '@/lib/errors';

const allocateSchema = z.object({
  studentId: z.string().uuid(),
  bedId: z.string().uuid(),
  checkInDate: z.string().datetime().optional(),
  expectedCheckOutDate: z.string().datetime().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const user = await requireRole(request, [
      'SUPER_ADMIN',
      'HOSTEL_ADMIN',
      'WARDEN',
    ]);
    const body = await request.json();
    const parsed = allocateSchema.parse(body);

    const allocation = await AllocationService.allocateBed({
      studentId: parsed.studentId,
      bedId: parsed.bedId,
      checkInDate: parsed.checkInDate
        ? new Date(parsed.checkInDate)
        : new Date(),
      expectedCheckOutDate: parsed.expectedCheckOutDate
        ? new Date(parsed.expectedCheckOutDate)
        : undefined,
      actorUserId: user.id,
    });

    return NextResponse.json(
      { success: true, data: allocation },
      { status: 201 }
    );
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
