import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuth, requireRole } from '@/lib/authorization/guards';
import { hasRole } from '@/lib/authorization/rbac';
import { FinanceService } from '@/modules/finance/finance.service';
import { prisma } from '@/lib/prisma';
import { formatErrorResponse } from '@/lib/errors';
import { buildPaginatedResponse } from '@/lib/validation/common';

const assessFineSchema = z.object({
  studentId: z.string().uuid(),
  fineType: z.enum([
    'CURFEW_VIOLATION',
    'DISCIPLINARY',
    'PROPERTY_DAMAGE',
    'UNAUTHORIZED_ABSENCE',
    'MESS_VIOLATION',
    'OTHER',
  ]),
  amount: z.union([z.number().positive(), z.string()]),
  reason: z.string().min(3),
  dueDate: z.string().datetime().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const user = await requireRole(request, [
      'SUPER_ADMIN',
      'HOSTEL_ADMIN',
      'WARDEN',
    ]);
    const body = await request.json();
    const parsed = assessFineSchema.parse(body);

    const result = await FinanceService.assessFine({
      studentId: parsed.studentId,
      fineType: parsed.fineType,
      amount: parsed.amount,
      reason: parsed.reason,
      dueDate: parsed.dueDate ? new Date(parsed.dueDate) : undefined,
      actorUserId: user.id,
    });

    return NextResponse.json({ success: true, data: result }, { status: 201 });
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
    const paymentStatus = searchParams.get('status') as any;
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
    } else {
      const userHostelRole = user.roles.find(
        (r) => r.scopeType === 'HOSTEL' && r.hostelId
      );
      if (userHostelRole) {
        where.hostelId = userHostelRole.hostelId;
      } else if (hostelId) {
        where.hostelId = hostelId;
      }
    }

    if (paymentStatus) {
      where.paymentStatus = paymentStatus;
    }

    const [total, items] = await Promise.all([
      prisma.fine.count({ where }),
      prisma.fine.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          student: {
            include: { user: { select: { fullName: true, email: true } } },
          },
          waivers: true,
          allocations: true,
        },
      }),
    ]);

    return NextResponse.json(buildPaginatedResponse(items, total, page, limit));
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
