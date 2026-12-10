import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuth, requireRole } from '@/lib/authorization/guards';
import { hasRole } from '@/lib/authorization/rbac';
import { FinanceService } from '@/modules/finance/finance.service';
import { prisma } from '@/lib/prisma';
import { formatErrorResponse } from '@/lib/errors';
import { buildPaginatedResponse } from '@/lib/validation/common';

const recordPaymentSchema = z.object({
  studentId: z.string().uuid(),
  amount: z.union([z.number().positive(), z.string()]),
  paymentMethod: z.enum([
    'UPI',
    'NET_BANKING',
    'DEBIT_CARD',
    'CREDIT_CARD',
    'CASH',
    'BANK_TRANSFER',
    'OTHER',
  ]),
  paymentReference: z.string().min(3),
});

export async function POST(request: NextRequest) {
  try {
    const user = await requireRole(request, [
      'SUPER_ADMIN',
      'HOSTEL_ADMIN',
      'WARDEN',
    ]);
    const body = await request.json();
    const parsed = recordPaymentSchema.parse(body);

    const result = await FinanceService.recordPayment({
      studentId: parsed.studentId,
      amount: parsed.amount,
      paymentMethod: parsed.paymentMethod,
      paymentReference: parsed.paymentReference,
      verifiedByUserId: user.id,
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
    const studentIdParam = searchParams.get('studentId');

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
        where.student = {
          allocations: {
            some: {
              allocationStatus: 'ACTIVE',
              bed: {
                room: {
                  floor: {
                    block: {
                      hostelId: userHostelRole.hostelId,
                    },
                  },
                },
              },
            },
          },
        };
      }
      if (studentIdParam) {
        where.studentId = studentIdParam;
      }
    }

    const [total, items] = await Promise.all([
      prisma.payment.count({ where }),
      prisma.payment.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          student: {
            include: { user: { select: { fullName: true, email: true } } },
          },
          allocations: true,
          refunds: { orderBy: { createdAt: 'desc' } },
        },
      }),
    ]);

    return NextResponse.json(buildPaginatedResponse(items, total, page, limit));
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
