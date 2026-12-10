import { PaymentMethod, Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { AppError } from '@/lib/errors';
import { EventBus } from '@/lib/events/event-bus';
import { FinanceService } from '@/modules/finance/finance.service';
import {
  decimalInrToPaise,
  getPaymentGatewayProvider,
} from './payment-gateway.provider';

export interface VerifyGatewayPaymentInput {
  paymentId: string;
  gatewayOrderId: string;
  gatewayPaymentId: string;
  gatewaySignature: string;
  actorUserId: string;
}

function mapGatewayMethod(method: string | null): PaymentMethod {
  switch ((method || '').toLowerCase()) {
    case 'upi':
      return 'UPI';
    case 'netbanking':
      return 'NET_BANKING';
    case 'card':
      return 'DEBIT_CARD';
    default:
      return 'OTHER';
  }
}

export class PaymentVerificationService {
  /**
   * Verifies Razorpay checkout signature, confirms captured payment state,
   * validates order/amount/currency against the stored payment attempt,
   * records the double-entry ledger transaction once, and allocates to fines.
   */
  static async verifyAndCapturePayment(input: VerifyGatewayPaymentInput) {
    const provider = getPaymentGatewayProvider();

    const payment = await prisma.payment.findUnique({
      where: { id: input.paymentId },
      include: {
        student: {
          include: {
            user: true,
            financialAccount: true,
            allocations: {
              where: { allocationStatus: 'ACTIVE' },
              include: {
                bed: {
                  include: {
                    room: { include: { floor: { include: { block: true } } } },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!payment) {
      throw AppError.notFound('Payment attempt not found');
    }

    // Idempotent return if already captured/settled
    if (payment.status === 'CAPTURED' || payment.status === 'SUCCESS') {
      return { payment, alreadyCaptured: true };
    }

    if (
      !payment.gatewayOrderId ||
      payment.gatewayOrderId !== input.gatewayOrderId
    ) {
      throw AppError.badRequest(
        'Gateway order ID does not match the stored server-side payment attempt'
      );
    }

    // 1. Verify HMAC-SHA256 signature using stored server-side orderId
    const isSignatureValid = provider.verifyCheckoutSignature({
      gatewayOrderId: payment.gatewayOrderId,
      gatewayPaymentId: input.gatewayPaymentId,
      gatewaySignature: input.gatewaySignature,
    });

    if (!isSignatureValid) {
      await prisma.payment.update({
        where: { id: payment.id },
        data: {
          status: 'FAILED',
          metadata: {
            ...((payment.metadata as Record<string, unknown>) || {}),
            failureReason: 'Invalid Razorpay checkout signature',
          },
        },
      });
      throw AppError.unauthorized('Invalid payment gateway signature');
    }

    // 2. Fetch authoritative payment state from Razorpay server-side
    const gatewayPayment = await provider.fetchPayment(input.gatewayPaymentId);

    if (
      gatewayPayment.gatewayOrderId &&
      gatewayPayment.gatewayOrderId !== payment.gatewayOrderId
    ) {
      throw AppError.badRequest('Payment order mismatch detected from gateway');
    }

    const expectedPaise = decimalInrToPaise(payment.amount.toFixed(2));
    if (gatewayPayment.amountPaise !== expectedPaise) {
      throw AppError.badRequest(
        `Payment amount mismatch: expected ${expectedPaise} paise, got ${gatewayPayment.amountPaise} paise`
      );
    }

    if (
      gatewayPayment.currency.toUpperCase() !== payment.currency.toUpperCase()
    ) {
      throw AppError.badRequest(
        `Payment currency mismatch: expected ${payment.currency}, got ${gatewayPayment.currency}`
      );
    }

    if (gatewayPayment.status !== 'captured') {
      if (gatewayPayment.status === 'authorized') {
        await prisma.payment.update({
          where: { id: payment.id },
          data: {
            status: 'AUTHORIZED',
            gatewayPaymentId: gatewayPayment.gatewayPaymentId,
            gatewaySignature: input.gatewaySignature,
          },
        });
        throw AppError.badRequest(
          'Payment is authorized but not yet captured by the gateway. Confirmation pending.'
        );
      }

      await prisma.payment.update({
        where: { id: payment.id },
        data: {
          status: 'FAILED',
          gatewayPaymentId: gatewayPayment.gatewayPaymentId,
        },
      });
      throw AppError.badRequest(
        `Payment not captured (status: ${gatewayPayment.status})`
      );
    }

    return await this.finalizeCapturedPayment({
      paymentId: payment.id,
      gatewayPaymentId: gatewayPayment.gatewayPaymentId,
      gatewaySignature: input.gatewaySignature,
      gatewayMethod: gatewayPayment.method,
      actorUserId: input.actorUserId,
    });
  }

  /**
   * Idempotently finalizes a captured payment: posts balanced ledger transaction,
   * allocates against intended fines, updates student account, and emits audit + notification.
   */
  static async finalizeCapturedPayment(params: {
    paymentId: string;
    gatewayPaymentId: string;
    gatewaySignature?: string | null;
    gatewayMethod?: string | null;
    actorUserId: string | null;
  }) {
    const bankAccount = await prisma.generalAccount.findFirst({
      where: { chartOfAccount: { code: '1200' } },
    });

    if (!bankAccount) {
      throw AppError.internal(
        'Bank general ledger account (1200) not configured'
      );
    }

    return await prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({
        where: { id: params.paymentId },
        include: {
          student: {
            include: {
              user: true,
              financialAccount: true,
              allocations: {
                where: { allocationStatus: 'ACTIVE' },
                include: {
                  bed: {
                    include: {
                      room: {
                        include: { floor: { include: { block: true } } },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      });

      if (!payment || !payment.student.financialAccount) {
        throw AppError.notFound(
          'Payment or student financial account not found'
        );
      }

      // Idempotency guard inside transaction
      if (
        payment.status === 'CAPTURED' ||
        payment.status === 'SUCCESS' ||
        payment.financialTransactionId
      ) {
        return { payment, alreadyCaptured: true };
      }

      const txRef = `TX-PAY-RZP-${Date.now()}-${payment.id.slice(0, 6).toUpperCase()}`;
      const txIdempotencyKey = `PAY-CAPTURE-${payment.id}`;

      const transaction = await FinanceService.postTransaction(
        {
          transactionType: 'STUDENT_PAYMENT',
          transactionReference: txRef,
          idempotencyKey: txIdempotencyKey,
          description: `Razorpay payment captured (${payment.paymentReference})`,
          actorUserId: params.actorUserId || payment.student.userId,
          legs: [
            {
              accountId: bankAccount.id,
              direction: 'DEBIT',
              amount: payment.amount,
              description: `Online gateway receipt ${params.gatewayPaymentId}`,
            },
            {
              accountId: payment.student.financialAccount.generalAccountId,
              direction: 'CREDIT',
              amount: payment.amount,
              description: `Student settlement ${payment.student.rollNumber}`,
            },
          ],
        },
        tx
      );

      const updatedPayment = await tx.payment.update({
        where: { id: payment.id },
        data: {
          status: 'CAPTURED',
          gatewayPaymentId: params.gatewayPaymentId,
          gatewayTransactionId: params.gatewayPaymentId,
          gatewaySignature: params.gatewaySignature ?? payment.gatewaySignature,
          paymentMethod: params.gatewayMethod
            ? mapGatewayMethod(params.gatewayMethod)
            : payment.paymentMethod,
          financialTransactionId: transaction.id,
          receivedAt: new Date(),
        },
      });

      // Allocate against intended fines (if any)
      const meta = (payment.metadata as Record<string, unknown> | null) || {};
      const intendedFineIds = Array.isArray(meta.intendedFineIds)
        ? (meta.intendedFineIds as string[])
        : [];

      let remainingToAllocate = new Prisma.Decimal(payment.amount);
      const finesToSettle = await tx.fine.findMany({
        where: {
          studentId: payment.studentId,
          remainingPayable: { gt: 0 },
          ...(intendedFineIds.length > 0
            ? { id: { in: intendedFineIds } }
            : {}),
        },
        orderBy: { createdAt: 'asc' },
      });

      for (const fine of finesToSettle) {
        if (remainingToAllocate.lte(0)) break;
        const allocAmount = Prisma.Decimal.min(
          remainingToAllocate,
          fine.remainingPayable
        );

        await tx.paymentAllocation.create({
          data: {
            paymentId: payment.id,
            obligationType: 'FINE',
            fineId: fine.id,
            allocatedAmount: allocAmount,
            status: 'ALLOCATED',
            notes: `Auto-allocated from gateway payment ${payment.paymentReference}`,
          },
        });

        const newRemaining = fine.remainingPayable.sub(allocAmount);
        await tx.fine.update({
          where: { id: fine.id },
          data: {
            remainingPayable: newRemaining,
            paymentStatus: newRemaining.lte(0) ? 'PAID' : 'PARTIALLY_PAID',
          },
        });

        remainingToAllocate = remainingToAllocate.sub(allocAmount);
      }

      const hostelId =
        payment.student.allocations[0]?.bed?.room?.floor?.block?.hostelId ??
        null;

      await EventBus.publish(
        {
          name: 'PAYMENT_CAPTURED',
          timestamp: new Date(),
          actorUserId: params.actorUserId,
          actorIdentitySnapshot: payment.student.user.fullName,
          targetEntityType: 'Payment',
          targetEntityId: payment.id,
          hostelId,
          payload: {
            paymentId: payment.id,
            paymentReference: payment.paymentReference,
            gatewayPaymentId: params.gatewayPaymentId,
            amount: payment.amount.toFixed(2),
          },
        },
        {
          tx,
          auditCategory: 'FINANCIAL',
          notifyRecipientUserId: payment.student.userId,
          notificationCategory: 'FINANCIAL',
          notificationTitle: 'Payment Confirmed',
          notificationMessage: `Your payment of INR ${payment.amount.toFixed(2)} (Ref: ${payment.paymentReference}) has been verified and recorded.`,
        }
      );

      return { payment: updatedPayment, transaction, alreadyCaptured: false };
    });
  }
}
