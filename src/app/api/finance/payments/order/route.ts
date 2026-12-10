import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuth, requireRole } from '@/lib/authorization/guards';
import { hasRole } from '@/lib/authorization/rbac';
import { prisma } from '@/lib/prisma';
import { PaymentGatewayService } from '@/modules/finance/gateway/payment-gateway.service';
import { AppError, formatErrorResponse } from '@/lib/errors';

const createOrderSchema = z.object({
  studentId: z.string().uuid().optional(),
  fineIds: z.array(z.string().uuid()).optional(),
  obligationTransactionIds: z.array(z.string().uuid()).optional(),
});

export async function GET(request: NextRequest) {
  try {
    await requireAuth(request);
    const capabilities = PaymentGatewayService.getCheckoutCapabilities();
    return NextResponse.json({ success: true, data: capabilities });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireRole(request, [
      'STUDENT',
      'SUPER_ADMIN',
      'HOSTEL_ADMIN',
    ]);
    const body = await request.json();
    const parsed = createOrderSchema.parse(body);

    let targetStudentId = parsed.studentId;
    const isAdmin = hasRole(user, ['SUPER_ADMIN', 'HOSTEL_ADMIN']);

    if (!isAdmin) {
      const student = await prisma.student.findUnique({
        where: { userId: user.id },
      });
      if (!student) {
        throw AppError.notFound('Student profile not found for current user');
      }
      if (targetStudentId && targetStudentId !== student.id) {
        throw AppError.forbidden(
          'Students may only initiate payments for their own account'
        );
      }
      targetStudentId = student.id;
    } else if (!targetStudentId) {
      throw AppError.badRequest('studentId is required');
    }

    const order = await PaymentGatewayService.createPaymentOrder({
      studentId: targetStudentId,
      fineIds: parsed.fineIds,
      obligationTransactionIds: parsed.obligationTransactionIds,
      actorUserId: user.id,
    });

    return NextResponse.json({ success: true, data: order }, { status: 201 });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
