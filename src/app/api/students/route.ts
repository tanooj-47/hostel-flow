import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireRole } from '@/lib/authorization/guards';
import { StudentService } from '@/modules/students/student.service';
import { formatErrorResponse } from '@/lib/errors';
import { parsePagination } from '@/lib/validation/common';

const createStudentSchema = z.object({
  email: z.string().email(),
  fullName: z.string().min(1),
  rollNumber: z.string().min(1),
  phoneNumber: z.string().optional(),
  guardianName: z.string().optional(),
  guardianPhone: z.string().optional(),
  emergencyContact: z.string().optional(),
  bloodGroup: z.string().optional(),
});

export async function GET(request: NextRequest) {
  try {
    await requireRole(request, [
      'SUPER_ADMIN',
      'HOSTEL_ADMIN',
      'WARDEN',
      'MESS_ADMIN',
      'SECURITY_GUARD',
    ]);
    const url = new URL(request.url);
    const { page, limit } = parsePagination(url);

    const search = url.searchParams.get('search') || undefined;
    const hostelId = url.searchParams.get('hostelId') || undefined;
    const status = url.searchParams.get('status') || undefined;

    const result = await StudentService.listStudents({
      page,
      limit,
      search,
      hostelId,
      status,
    });

    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireRole(request, ['SUPER_ADMIN', 'HOSTEL_ADMIN']);
    const body = await request.json();
    const parsed = createStudentSchema.parse(body);

    const result = await StudentService.registerStudent({
      ...parsed,
      actorUserId: user.id,
    });

    return NextResponse.json({ success: true, data: result }, { status: 201 });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
