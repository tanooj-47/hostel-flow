import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/authorization/guards';
import { hasRole } from '@/lib/authorization/rbac';
import { prisma } from '@/lib/prisma';
import { formatErrorResponse } from '@/lib/errors';

export async function GET(request: NextRequest) {
  try {
    const user = await requireRole(request, [
      'SUPER_ADMIN',
      'HOSTEL_ADMIN',
      'WARDEN',
    ]);

    const isSuperAdmin = hasRole(user, ['SUPER_ADMIN']);
    const hostelRole = user.roles.find(
      (r) => r.scopeType === 'HOSTEL' && r.hostelId
    );

    const where: any = {};
    if (!isSuperAdmin && hostelRole?.hostelId) {
      where.payment = {
        student: {
          allocations: {
            some: {
              allocationStatus: 'ACTIVE',
              bed: {
                room: {
                  floor: {
                    block: { hostelId: hostelRole.hostelId },
                  },
                },
              },
            },
          },
        },
      };
    }

    const refunds = await prisma.paymentRefund.findMany({
      where,
      include: {
        payment: {
          select: {
            id: true,
            paymentReference: true,
            amount: true,
            refundedAmount: true,
            gatewayPaymentId: true,
            paymentMethod: true,
            status: true,
            student: {
              select: {
                id: true,
                rollNumber: true,
                user: { select: { fullName: true, email: true } },
              },
            },
          },
        },
        initiatedByUser: {
          select: { id: true, fullName: true, email: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    return NextResponse.json({ success: true, data: refunds });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
