import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/authorization/guards';
import { resolveAuthorizedMessScope } from '@/lib/authorization/mess-scope';
import { prisma } from '@/lib/prisma';
import { formatErrorResponse } from '@/lib/errors';
import {
  getLocalDateString,
  getLocalTimeString,
  isTimeInWindow,
} from '@/lib/time/timezone';

export async function GET(request: NextRequest) {
  try {
    const user = await requireRole(request, [
      'MESS_ADMIN',
      'SUPER_ADMIN',
      'WARDEN',
      'HOSTEL_ADMIN',
    ]);
    const hostelIdParam = request.nextUrl.searchParams.get('hostelId');
    const scope = await resolveAuthorizedMessScope(user, hostelIdParam);

    const now = new Date();
    const todayStr = getLocalDateString(now);
    const todayDate = new Date(`${todayStr}T00:00:00.000Z`);
    const currentTime = getLocalTimeString(now);

    const facility = scope.facility;
    if (!facility) {
      return NextResponse.json({
        success: true,
        data: {
          facility: null,
          currentSession: null,
          schedules: [],
          eligibleStudents: 0,
          redemptionsToday: 0,
          expectedHeadcount: 0,
          optedOutToday: 0,
          reimbursements: { pending: 0, approved: 0, rejected: 0 },
          recentRedemptions: [],
        },
      });
    }

    const [
      schedules,
      eligibleStudents,
      redemptionsToday,
      optedOutToday,
      pendingReimb,
      approvedReimb,
      rejectedReimb,
      recentRedemptions,
    ] = await Promise.all([
      prisma.mealSchedule.findMany({
        where: { messFacilityId: facility.id, isActive: true },
        orderBy: { startTime: 'asc' },
      }),
      prisma.studentAllocation.count({
        where: {
          allocationStatus: 'ACTIVE',
          bed: { room: { floor: { block: { hostelId: facility.hostelId } } } },
        },
      }),
      prisma.mealRedemption.count({
        where: {
          messFacilityId: facility.id,
          mealDate: todayDate,
        },
      }),
      prisma.messAttendance.count({
        where: {
          messFacilityId: facility.id,
          mealDate: todayDate,
          isOptedOut: true,
        },
      }),
      prisma.messReimbursement.count({
        where: { hostelId: facility.hostelId, status: 'PENDING' },
      }),
      prisma.messReimbursement.count({
        where: {
          hostelId: facility.hostelId,
          status: { in: ['APPROVED', 'PROCESSED'] },
        },
      }),
      prisma.messReimbursement.count({
        where: { hostelId: facility.hostelId, status: 'REJECTED' },
      }),
      prisma.mealRedemption.findMany({
        where: { messFacilityId: facility.id },
        orderBy: { redemptionTimestamp: 'desc' },
        take: 8,
        include: {
          student: {
            select: {
              rollNumber: true,
              user: { select: { fullName: true } },
            },
          },
        },
      }),
    ]);

    const currentSession =
      schedules.find((s) =>
        isTimeInWindow(currentTime, s.startTime, s.endTime, 15)
      ) ||
      schedules[0] ||
      null;

    return NextResponse.json({
      success: true,
      data: {
        facility: {
          id: facility.id,
          code: facility.code,
          name: facility.name,
          capacity: facility.capacity,
          hostelId: facility.hostelId,
          hostelName: facility.hostel.name,
        },
        currentSession,
        schedules,
        eligibleStudents,
        redemptionsToday,
        optedOutToday,
        expectedHeadcount: Math.max(0, eligibleStudents - optedOutToday),
        reimbursements: {
          pending: pendingReimb,
          approved: approvedReimb,
          rejected: rejectedReimb,
        },
        recentRedemptions,
      },
    });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
