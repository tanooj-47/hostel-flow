import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/authorization/guards';
import { canAccessStudentResource } from '@/lib/authorization/rbac';
import { StudentService } from '@/modules/students/student.service';
import { AppError, formatErrorResponse } from '@/lib/errors';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(request);
    const { id } = await params;
    const student = await StudentService.getStudentById(id);

    const activeAlloc = student.allocations[0];
    const hostelId = activeAlloc?.bed?.room?.floor?.block?.hostelId;

    if (!canAccessStudentResource(user, student.userId, hostelId)) {
      throw AppError.forbidden('Access denied to this student profile');
    }

    return NextResponse.json({ success: true, data: student });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(request);
    const { id } = await params;
    const student = await StudentService.getStudentById(id);

    const isSelf = user.id === student.userId;
    const activeAlloc = student.allocations[0];
    const hostelId = activeAlloc?.bed?.room?.floor?.block?.hostelId;

    if (!canAccessStudentResource(user, student.userId, hostelId)) {
      throw AppError.forbidden('Access denied to modify this student profile');
    }

    const body = await request.json();

    // Prevent student from mutating administrative fields
    if (isSelf && (body.studentStatus || body.accountStatus)) {
      throw AppError.forbidden(
        'Students cannot modify their own status or account standing'
      );
    }

    const updated = await StudentService.updateStudent(id, {
      ...body,
      actorUserId: user.id,
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
