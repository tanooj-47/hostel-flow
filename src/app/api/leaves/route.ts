import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/authorization/guards';
import { hasRole } from '@/lib/authorization/rbac';
import { LeaveService } from '@/modules/leave/leave.service';
import { prisma } from '@/lib/prisma';
import { formatErrorResponse } from '@/lib/errors';
import { buildPaginatedResponse } from '@/lib/validation/common';

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    const body = await request.json();

    let studentId = body.studentId;
    if (!studentId && hasRole(user, ['STUDENT'])) {
      const student = await prisma.student.findUnique({
        where: { userId: user.id },
      });
      studentId = student?.id;
    }

    if (!studentId) {
      return NextResponse.json(
        {
          success: false,
          error: { code: 'BAD_REQUEST', message: 'Student ID is required' },
        },
        { status: 400 }
      );
    }

    // If student role, ensure they are requesting for themselves
    if (
      hasRole(user, ['STUDENT']) &&
      !hasRole(user, ['SUPER_ADMIN', 'HOSTEL_ADMIN', 'WARDEN'])
    ) {
      const student = await prisma.student.findUnique({
        where: { userId: user.id },
      });
      if (!student || student.id !== studentId) {
        return NextResponse.json(
          {
            success: false,
            error: {
              code: 'FORBIDDEN',
              message: 'You can only apply for your own leave',
            },
          },
          { status: 403 }
        );
      }
    }

    let leaveTypeId = body.leaveTypeId;
    if (!leaveTypeId && body.leaveType) {
      const lt = await prisma.leaveType.findFirst({
        where: {
          OR: [
            { code: body.leaveType },
            { name: { contains: body.leaveType, mode: 'insensitive' } },
          ],
        },
      });
      leaveTypeId = lt?.id;
    }

    if (!leaveTypeId) {
      const defaultLt = await prisma.leaveType.findFirst({
        where: { isActive: true },
      });
      leaveTypeId = defaultLt?.id;
    }

    if (!leaveTypeId) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'BAD_REQUEST',
            message: 'No valid leave type configured',
          },
        },
        { status: 400 }
      );
    }

    const departureDateTime = body.departureDateTime || body.startDate;
    const expectedArrivalDateTime =
      body.expectedArrivalDateTime || body.endDate;
    const destination = body.destination || 'Home';
    const reason = body.reason;

    if (!departureDateTime || !expectedArrivalDateTime || !reason) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'BAD_REQUEST',
            message:
              'Departure datetime, arrival datetime, and reason are required',
          },
        },
        { status: 400 }
      );
    }

    const depDate = new Date(departureDateTime);
    const arrDate = new Date(expectedArrivalDateTime);

    if (isNaN(depDate.getTime()) || isNaN(arrDate.getTime())) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'BAD_REQUEST',
            message: 'Invalid departure or arrival date format',
          },
        },
        { status: 400 }
      );
    }

    if (depDate.getFullYear() > 2100 || arrDate.getFullYear() > 2100) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'BAD_REQUEST',
            message: 'Date out of valid institutional range (max year 2100)',
          },
        },
        { status: 400 }
      );
    }

    const leave = await LeaveService.applyLeave({
      studentId,
      leaveTypeId,
      departureDateTime: depDate,
      expectedArrivalDateTime: arrDate,
      destination,
      reason,
      contactPhoneDuringLeave: body.contactPhoneDuringLeave,
    });

    return NextResponse.json({ success: true, data: leave }, { status: 201 });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    const searchParams = request.nextUrl.searchParams;
    const page = Math.max(1, parseInt(searchParams.get('page') ?? '1', 10));
    const limit = Math.min(
      100,
      Math.max(1, parseInt(searchParams.get('limit') ?? '20', 10))
    );
    const status = searchParams.get('status') as any;
    const hostelId = searchParams.get('hostelId');

    const where: any = {};
    if (
      hasRole(user, ['STUDENT']) &&
      !hasRole(user, ['SUPER_ADMIN', 'HOSTEL_ADMIN', 'WARDEN'])
    ) {
      const student = await prisma.student.findUnique({
        where: { userId: user.id },
      });
      if (!student) {
        return NextResponse.json(buildPaginatedResponse([], 0, page, limit));
      }
      where.studentId = student.id;
    } else if (hostelId) {
      where.student = {
        allocations: {
          some: {
            allocationStatus: 'ACTIVE',
            bed: { room: { floor: { block: { hostelId } } } },
          },
        },
      };
    }

    if (status) {
      if (status === 'PENDING') {
        where.status = { in: ['PENDING_WARDEN', 'PENDING_PARENT_CONSENT'] };
      } else {
        where.status = status;
      }
    }

    const [total, items] = await Promise.all([
      prisma.leaveRequest.count({ where }),
      prisma.leaveRequest.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          leaveType: true,
          student: {
            include: { user: { select: { fullName: true, email: true } } },
          },
          approvals: true,
        },
      }),
    ]);

    const mapped = items.map((item) => ({
      id: item.id,
      studentId: item.studentId,
      leaveType: item.leaveType?.name || item.leaveType?.code || 'LEAVE',
      leaveTypeId: item.leaveTypeId,
      startDate: item.departureDatetime.toISOString(),
      endDate: item.expectedArrivalDatetime.toISOString(),
      departureDateTime: item.departureDatetime.toISOString(),
      expectedArrivalDateTime: item.expectedArrivalDatetime.toISOString(),
      destination: item.destination,
      reason: item.reason,
      status:
        (item.status as string) === 'PENDING_WARDEN' ||
        (item.status as string) === 'PENDING_PARENT_CONSENT'
          ? 'PENDING'
          : item.status,
      rawStatus: item.status,
      rejectionReason: null,
      createdAt: item.createdAt.toISOString(),
      student: item.student
        ? {
            rollNumber: item.student.rollNumber,
            user: { fullName: item.student.user.fullName },
          }
        : undefined,
    }));

    return NextResponse.json(
      buildPaginatedResponse(mapped, total, page, limit)
    );
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
