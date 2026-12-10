import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/authorization/guards';
import { prisma } from '@/lib/prisma';
import { formatErrorResponse } from '@/lib/errors';
import { buildPaginatedResponse } from '@/lib/validation/common';

export async function GET(request: NextRequest) {
  try {
    await requireRole(request, [
      'SUPER_ADMIN',
      'WARDEN',
      'HOSTEL_ADMIN',
      'SECURITY_GUARD',
    ]);
    const searchParams = request.nextUrl.searchParams;
    const page = Math.max(1, parseInt(searchParams.get('page') ?? '1', 10));
    const limit = Math.min(
      100,
      Math.max(1, parseInt(searchParams.get('limit') ?? '20', 10))
    );
    const movementType = searchParams.get('movementType') as any;
    const studentId = searchParams.get('studentId') ?? undefined;
    const gateId = searchParams.get('gateId') ?? undefined;

    const where: any = {};
    if (movementType) where.movementType = movementType;
    if (studentId) where.studentId = studentId;
    if (gateId) where.gateId = gateId;

    const [total, events] = await Promise.all([
      prisma.gateMovementEvent.count({ where }),
      prisma.gateMovementEvent.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { serverAuthoritativeAt: 'desc' },
        include: {
          student: {
            include: {
              user: { select: { fullName: true, email: true } },
            },
          },
          gate: { select: { id: true, name: true, code: true } },
        },
      }),
    ]);

    const mapped = events.map((ev) => ({
      id: ev.id,
      studentId: ev.studentId,
      movementType: ev.movementType,
      deviceTimestamp: ev.deviceReportedAt.toISOString(),
      gateId: ev.gateId,
      gateName: ev.gate.name,
      isCurfewViolation: false,
      student: {
        rollNumber: ev.student.rollNumber,
        user: {
          fullName: ev.student.user.fullName,
        },
      },
    }));

    return NextResponse.json(
      buildPaginatedResponse(mapped, total, page, limit)
    );
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
