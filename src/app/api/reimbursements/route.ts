import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/authorization/guards';
import { resolveAuthorizedMessScope } from '@/lib/authorization/mess-scope';
import { prisma } from '@/lib/prisma';
import { formatErrorResponse } from '@/lib/errors';
import {
  buildPaginatedResponse,
  parsePagination,
} from '@/lib/validation/common';
import { Prisma, ReimbursementStatus } from '@prisma/client';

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
    const statusParam = url.searchParams.get(
      'status'
    ) as ReimbursementStatus | null;

    const scope = await resolveAuthorizedMessScope(user, hostelIdParam);
    const where: Prisma.MessReimbursementWhereInput = {};

    if (scope.studentId) {
      where.studentId = scope.studentId;
    } else if (!scope.isSuperAdmin && scope.hostelId) {
      where.hostelId = scope.hostelId;
    } else if (hostelIdParam) {
      where.hostelId = hostelIdParam;
    }

    if (statusParam) {
      where.status = statusParam;
    }

    const [total, records, eligibleLeaves] = await Promise.all([
      prisma.messReimbursement.count({ where }),
      prisma.messReimbursement.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          student: {
            select: {
              id: true,
              rollNumber: true,
              user: { select: { fullName: true, email: true } },
            },
          },
          hostel: { select: { id: true, name: true, code: true } },
          leaveRequest: {
            select: {
              id: true,
              departureDatetime: true,
              expectedArrivalDatetime: true,
              status: true,
              destination: true,
            },
          },
        },
      }),
      scope.studentId
        ? prisma.leaveRequest.findMany({
            where: {
              studentId: scope.studentId,
              status: { in: ['APPROVED', 'COMPLETED'] },
            },
            orderBy: { departureDatetime: 'desc' },
            take: 10,
            select: {
              id: true,
              departureDatetime: true,
              expectedArrivalDatetime: true,
              destination: true,
              status: true,
            },
          })
        : Promise.resolve([]),
    ]);

    return NextResponse.json({
      success: true,
      ...buildPaginatedResponse(records, total, page, limit),
      eligibleLeaves,
      facility: scope.facility,
    });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
