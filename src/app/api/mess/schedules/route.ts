import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireRole } from '@/lib/authorization/guards';
import { resolveAuthorizedMessScope } from '@/lib/authorization/mess-scope';
import { prisma } from '@/lib/prisma';
import { AppError, formatErrorResponse } from '@/lib/errors';
import { getLocalDateString } from '@/lib/time/timezone';

const createScheduleSchema = z.object({
  mealType: z.enum(['BREAKFAST', 'LUNCH', 'SNACKS', 'DINNER']),
  displayName: z.string().trim().min(2).max(64),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM 24-hour format'),
  endTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM 24-hour format'),
  lateComerGraceMinutes: z.number().int().min(0).max(120).optional(),
  optOutDeadlineHours: z.number().int().min(0).max(48).optional(),
  effectiveStartDate: z.string().optional(),
  effectiveEndDate: z.string().optional(),
  hostelId: z.string().uuid().optional(),
});

export async function GET(request: NextRequest) {
  try {
    const user = await requireRole(request, [
      'STUDENT',
      'MESS_ADMIN',
      'WARDEN',
      'HOSTEL_ADMIN',
      'SUPER_ADMIN',
    ]);
    const hostelIdParam = request.nextUrl.searchParams.get('hostelId');
    const scope = await resolveAuthorizedMessScope(user, hostelIdParam);

    if (!scope.facility) {
      return NextResponse.json({
        success: true,
        data: { facility: null, schedules: [] },
      });
    }

    const schedules = await prisma.mealSchedule.findMany({
      where: { messFacilityId: scope.facility.id },
      orderBy: [{ isActive: 'desc' }, { startTime: 'asc' }],
    });

    let attendanceMap: Record<
      string,
      { isOptedOut: boolean; attendanceState: string }
    > = {};
    let redemptionMap: Record<string, boolean> = {};

    if (scope.studentId) {
      const todayDate = new Date(
        `${getLocalDateString(new Date())}T00:00:00.000Z`
      );
      const [attRows, redRows] = await Promise.all([
        prisma.messAttendance.findMany({
          where: {
            studentId: scope.studentId,
            messFacilityId: scope.facility.id,
            mealDate: todayDate,
          },
        }),
        prisma.mealRedemption.findMany({
          where: {
            studentId: scope.studentId,
            hostelId: scope.facility.hostelId,
            mealDate: todayDate,
          },
        }),
      ]);
      for (const a of attRows) {
        attendanceMap[a.mealType] = {
          isOptedOut: a.isOptedOut,
          attendanceState: a.attendanceState,
        };
      }
      for (const r of redRows) {
        redemptionMap[r.mealType] = true;
      }
    }

    const enriched = schedules.map((s) => ({
      ...s,
      isOptedIn: attendanceMap[s.mealType]
        ? !attendanceMap[s.mealType].isOptedOut
        : true,
      attendanceState: attendanceMap[s.mealType]?.attendanceState ?? 'EXPECTED',
      redeemedToday: Boolean(redemptionMap[s.mealType]),
    }));

    return NextResponse.json({
      success: true,
      data: {
        facility: scope.facility,
        schedules: enriched,
      },
    });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireRole(request, ['MESS_ADMIN', 'SUPER_ADMIN']);
    const body = await request.json();
    const parsed = createScheduleSchema.parse(body);

    if (parsed.startTime >= parsed.endTime) {
      throw AppError.badRequest('End time must be after start time');
    }

    const scope = await resolveAuthorizedMessScope(user, parsed.hostelId);
    if (!scope.facility) {
      throw AppError.badRequest(
        'No active mess facility found for target hostel'
      );
    }

    const effStart = parsed.effectiveStartDate
      ? new Date(parsed.effectiveStartDate)
      : new Date(`${getLocalDateString(new Date())}T00:00:00.000Z`);
    const effEnd = parsed.effectiveEndDate
      ? new Date(parsed.effectiveEndDate)
      : null;
    if (effEnd && effEnd < effStart) {
      throw AppError.badRequest('Effective end date cannot precede start date');
    }

    // Check overlapping active schedules for same facility & mealType
    const existing = await prisma.mealSchedule.findFirst({
      where: {
        messFacilityId: scope.facility.id,
        mealType: parsed.mealType,
        isActive: true,
      },
    });
    if (existing) {
      throw AppError.conflict(
        `An active ${parsed.mealType} schedule already exists for ${scope.facility.name}. Edit or deactivate it first.`
      );
    }

    const created = await prisma.mealSchedule.create({
      data: {
        messFacilityId: scope.facility.id,
        mealType: parsed.mealType,
        displayName: parsed.displayName,
        startTime: parsed.startTime,
        endTime: parsed.endTime,
        lateComerGraceMinutes: parsed.lateComerGraceMinutes ?? 15,
        optOutDeadlineHours: parsed.optOutDeadlineHours ?? 4,
        effectiveStartDate: effStart,
        effectiveEndDate: effEnd,
        isActive: true,
      },
    });

    return NextResponse.json({ success: true, data: created }, { status: 201 });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
