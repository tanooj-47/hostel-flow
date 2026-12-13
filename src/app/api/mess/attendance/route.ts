import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/authorization/guards';
import { resolveAuthorizedMessScope } from '@/lib/authorization/mess-scope';
import { prisma } from '@/lib/prisma';
import { formatErrorResponse } from '@/lib/errors';
import {
  buildPaginatedResponse,
  parsePagination,
} from '@/lib/validation/common';
import { MealType, Prisma } from '@prisma/client';

export async function GET(request: NextRequest) {
  try {
    const user = await requireRole(request, [
      'STUDENT',
      'MESS_ADMIN',
      'WARDEN',
      'HOSTEL_ADMIN',
      'SUPER_ADMIN',
    ]);
    const url = new URL(request.url);
    const { page, limit } = parsePagination(url);
    const skip = (page - 1) * limit;

    const hostelIdParam = url.searchParams.get('hostelId');
    const mealTypeParam = url.searchParams.get('mealType') as MealType | null;
    const mealDateParam = url.searchParams.get('mealDate');
    const search = url.searchParams.get('search')?.trim();

    const scope = await resolveAuthorizedMessScope(user, hostelIdParam);
    if (!scope.facility) {
      return NextResponse.json({
        success: true,
        ...buildPaginatedResponse([], 0, page, limit),
        summary: { total: 0, present: 0, optedOut: 0, absent: 0, expected: 0 },
      });
    }

    const where: Prisma.MessAttendanceWhereInput = {
      messFacilityId: scope.facility.id,
    };

    if (scope.studentId) {
      where.studentId = scope.studentId;
    }
    if (mealTypeParam) {
      where.mealType = mealTypeParam;
    }
    if (mealDateParam) {
      where.mealDate = new Date(`${mealDateParam}T00:00:00.000Z`);
    }
    if (search && !scope.studentId) {
      where.OR = [
        { student: { rollNumber: { contains: search, mode: 'insensitive' } } },
        {
          student: {
            user: { fullName: { contains: search, mode: 'insensitive' } },
          },
        },
      ];
    }

    const [
      total,
      records,
      presentCount,
      optedOutCount,
      absentCount,
      expectedCount,
    ] = await Promise.all([
      prisma.messAttendance.count({ where }),
      prisma.messAttendance.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ mealDate: 'desc' }, { createdAt: 'desc' }],
        include: {
          student: {
            select: {
              id: true,
              rollNumber: true,
              user: { select: { fullName: true, email: true } },
            },
          },
          mealSchedule: {
            select: { displayName: true, startTime: true, endTime: true },
          },
        },
      }),
      prisma.messAttendance.count({
        where: { ...where, attendanceState: 'PRESENT' },
      }),
      prisma.messAttendance.count({ where: { ...where, isOptedOut: true } }),
      prisma.messAttendance.count({
        where: { ...where, attendanceState: 'ABSENT' },
      }),
      prisma.messAttendance.count({
        where: { ...where, attendanceState: 'EXPECTED' },
      }),
    ]);

    return NextResponse.json({
      success: true,
      ...buildPaginatedResponse(records, total, page, limit),
      summary: {
        total,
        present: presentCount,
        optedOut: optedOutCount,
        absent: absentCount,
        expected: expectedCount,
      },
      facility: scope.facility,
    });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
