import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireRole } from '@/lib/authorization/guards';
import { hasRole } from '@/lib/authorization/rbac';
import { prisma } from '@/lib/prisma';
import { PaymentVerificationService } from '@/modules/finance/gateway/payment-verification.service';
import { AppError, formatErrorResponse } from '@/lib/errors';

const verifySchema = z.object({
  paymentId: z.string().uuid(),
  razorpay_order_id: z.string().min(3),
  razorpay_payment_id: z.string().min(3),
  razorpay_signature: z.string().min(10),
});

export async function POST(request: NextRequest) {
  try {
    const user = await requireRole(request, [
      'STUDENT',
      'SUPER_ADMIN',
      'HOSTEL_ADMIN',
    ]);
    const body = await request.json();
    const parsed = verifySchema.parse(body);

    const isAdmin = hasRole(user, ['SUPER_ADMIN', 'HOSTEL_ADMIN']);
    if (!isAdmin) {
      const payment = await prisma.payment.findUnique({
        where: { id: parsed.paymentId },
        include: { student: true },
      });
      if (!payment || payment.student.userId !== user.id) {
        throw AppError.forbidden(
          'You are not authorized to verify this payment attempt'
        );
      }
    }

    const result = await PaymentVerificationService.verifyAndCapturePayment({
      paymentId: parsed.paymentId,
      gatewayOrderId: parsed.razorpay_order_id,
      gatewayPaymentId: parsed.razorpay_payment_id,
      gatewaySignature: parsed.razorpay_signature,
      actorUserId: user.id,
    });

    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
