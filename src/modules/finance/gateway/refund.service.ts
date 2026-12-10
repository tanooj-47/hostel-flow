import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { AppError } from '@/lib/errors';
import { EventBus } from '@/lib/events/event-bus';
import { FinanceService } from '@/modules/finance/finance.service';
import {
  decimalInrToPaise,
  getPaymentGatewayProvider,
} from './payment-gateway.provider';

export interface InitiateRefundInput {
  paymentId: string;
  refundAmount: number | string;
  reason: string;
  actorUserId: string;
  actorHostelId?: string | null;
  isGlobalScope?: boolean;
  idempotencyKey?: string;
}

const REFUNDABLE_PAYMENT_STATUSES = new Set([
  'CAPTURED',
  'SUCCESS',
  'PARTIALLY_REFUNDED',
  'REFUND_PENDING',
]);

export class RefundService {
  /**
   * Initiates a full or partial refund with strict authorization, hostel scope check,
   * remaining refundable balance validation, durable idempotency, gateway coordination,
   * and double-entry ledger reversal.
   */
  static async initiateRefund(input: InitiateRefundInput) {
    if (!input.reason || input.reason.trim().length < 3) {
      throw AppError.badRequest(
        'A refund reason of at least 3 characters is required'
      );
    }

    const refundDecimal = new Prisma.Decimal(input.refundAmount);
    if (refundDecimal.lte(0)) {
      throw AppError.badRequest('Refund amount must be greater than zero');
    }

    // Check idempotency first if key provided
    const idempotencyKey =
      input.idempotencyKey?.trim() ||
      `REFUND-${input.paymentId}-${crypto.randomUUID()}`;

    if (input.idempotencyKey) {
      const existingByKey = await prisma.paymentRefund.findUnique({
        where: { idempotencyKey: input.idempotencyKey.trim() },
        include: { payment: true },
      });
      if (existingByKey) {
        return {
          refund: existingByKey,
          payment: existingByKey.payment,
          idempotentHit: true,
        };
      }
    }

    const payment = await prisma.payment.findUnique({
      where: { id: input.paymentId },
      include: {
        refunds: true,
        allocations: { where: { status: 'ALLOCATED' } },
        student: {
          include: {
            financialAccount: true,
            user: true,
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
      throw AppError.notFound('Payment record not found');
    }

    if (!REFUNDABLE_PAYMENT_STATUSES.has(payment.status)) {
      throw AppError.badRequest(
        `Payment in status ${payment.status} is not eligible for refund. Only captured or settled payments can be refunded.`
      );
    }

    if (!payment.student.financialAccount) {
      throw AppError.notFound('Student financial account not found');
    }

    // Hostel scope enforcement for Hostel Admin
    const studentHostelId =
      payment.student.allocations[0]?.bed?.room?.floor?.block?.hostelId ?? null;

    if (!input.isGlobalScope && input.actorHostelId) {
      if (!studentHostelId || studentHostelId !== input.actorHostelId) {
        throw AppError.forbidden(
          'Cross-hostel refund denied: payment does not belong to your authorized hostel scope'
        );
      }
    }

    // Calculate remaining refundable balance accounting for all PROCESSED, PENDING, and INITIATED refunds
    const reservedAmount = payment.refunds
      .filter((r) => r.status !== 'FAILED')
      .reduce((acc, r) => acc.add(r.amount), new Prisma.Decimal(0));

    const effectiveRefunded = Prisma.Decimal.max(
      payment.refundedAmount,
      reservedAmount
    );
    const remainingRefundable = payment.amount.sub(effectiveRefunded);

    if (remainingRefundable.lte(0)) {
      throw AppError.badRequest(
        'This payment has already been fully refunded or has pending refunds covering the full balance'
      );
    }

    if (refundDecimal.gt(remainingRefundable)) {
      throw AppError.badRequest(
        `Refund amount INR ${refundDecimal.toFixed(2)} exceeds remaining refundable balance of INR ${remainingRefundable.toFixed(2)}`
      );
    }

    const refundReference = `RFD-${Date.now()}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;

    // Create durable PaymentRefund in INITIATED state before external call
    const refundRecord = await prisma.paymentRefund.create({
      data: {
        refundReference,
        paymentId: payment.id,
        amount: refundDecimal,
        currency: payment.currency,
        reason: input.reason.trim(),
        status: 'INITIATED',
        idempotencyKey,
        gatewayProvider:
          payment.gatewayProvider ||
          (payment.gatewayPaymentId ? 'RAZORPAY' : 'OFFLINE'),
        initiatedByUserId: input.actorUserId,
      },
    });

    await EventBus.publish(
      {
        name: 'REFUND_INITIATED',
        timestamp: new Date(),
        actorUserId: input.actorUserId,
        actorIdentitySnapshot: 'FinanceAdmin',
        targetEntityType: 'PaymentRefund',
        targetEntityId: refundRecord.id,
        hostelId: studentHostelId,
        payload: {
          refundId: refundRecord.id,
          refundReference,
          paymentId: payment.id,
          amount: refundDecimal.toFixed(2),
          reason: input.reason.trim(),
        },
      },
      {
        auditCategory: 'FINANCIAL',
        notifyRecipientUserId: payment.student.userId,
        notificationCategory: 'FINANCIAL',
        notificationTitle: 'Refund Initiated',
        notificationMessage: `A refund of INR ${refundDecimal.toFixed(2)} for payment ${payment.paymentReference} has been initiated.`,
      }
    );

    // Online gateway refund path
    if (payment.gatewayPaymentId) {
      const provider = getPaymentGatewayProvider();
      try {
        const gwResult = await provider.createRefund({
          gatewayPaymentId: payment.gatewayPaymentId,
          amountPaise: decimalInrToPaise(refundDecimal.toFixed(2)),
          receipt: refundReference,
          idempotencyKey,
          notes: {
            paymentId: payment.id,
            refundId: refundRecord.id,
            reason: input.reason.trim(),
          },
        });

        if (gwResult.status === 'processed') {
          return await this.finalizeProcessedRefund({
            refundId: refundRecord.id,
            gatewayRefundId: gwResult.gatewayRefundId,
            gatewayPayload: gwResult.raw,
            actorUserId: input.actorUserId,
          });
        }

        if (gwResult.status === 'failed') {
          const failedRefund = await prisma.paymentRefund.update({
            where: { id: refundRecord.id },
            data: {
              status: 'FAILED',
              gatewayRefundId: gwResult.gatewayRefundId,
              gatewayPayload: gwResult.raw as Prisma.InputJsonValue,
              failureReason: 'Gateway rejected refund request',
            },
          });
          throw AppError.badRequest(
            'Payment gateway rejected the refund request'
          );
          return { refund: failedRefund, payment };
        }

        // Pending at gateway: mark REFUND_PENDING and wait for webhook/reconciliation
        const [pendingRefund, updatedPayment] = await prisma.$transaction([
          prisma.paymentRefund.update({
            where: { id: refundRecord.id },
            data: {
              status: 'PENDING',
              gatewayRefundId: gwResult.gatewayRefundId,
              gatewayPayload: gwResult.raw as Prisma.InputJsonValue,
            },
          }),
          prisma.payment.update({
            where: { id: payment.id },
            data: {
              status: 'REFUND_PENDING',
            },
          }),
        ]);

        return {
          refund: pendingRefund,
          payment: updatedPayment,
          pendingGatewayConfirmation: true,
        };
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Gateway refund request failed';
        await prisma.paymentRefund.update({
          where: { id: refundRecord.id },
          data: {
            status: 'FAILED',
            failureReason: message,
          },
        });

        await EventBus.publish(
          {
            name: 'REFUND_FAILED',
            timestamp: new Date(),
            actorUserId: input.actorUserId,
            actorIdentitySnapshot: 'FinanceAdmin',
            targetEntityType: 'PaymentRefund',
            targetEntityId: refundRecord.id,
            hostelId: studentHostelId,
            payload: {
              refundId: refundRecord.id,
              paymentId: payment.id,
              error: message,
            },
          },
          {
            auditCategory: 'FINANCIAL',
            notifyRecipientUserId: payment.student.userId,
            notificationCategory: 'FINANCIAL',
            notificationTitle: 'Refund Failed',
            notificationMessage: `Refund of INR ${refundDecimal.toFixed(2)} for payment ${payment.paymentReference} failed: ${message}`,
          }
        );

        throw err;
      }
    }

    // Offline / manual payment refund path: finalize immediately in DB transaction
    return await this.finalizeProcessedRefund({
      refundId: refundRecord.id,
      gatewayRefundId: null,
      gatewayPayload: undefined,
      actorUserId: input.actorUserId,
    });
  }

  /**
   * Idempotently finalizes a PROCESSED refund: posts balanced double-entry reversal,
   * reverses allocations, restores fine remainingPayable/status, and updates Payment.
   */
  static async finalizeProcessedRefund(params: {
    refundId: string;
    gatewayRefundId?: string | null;
    gatewayPayload?: Record<string, unknown>;
    actorUserId: string | null;
  }) {
    const bankAccount = await prisma.generalAccount.findFirst({
      where: { chartOfAccount: { code: '1200' } },
    });

    if (!bankAccount) {
      throw AppError.internal('Bank account (1200) not configured for refunds');
    }

    return await prisma.$transaction(async (tx) => {
      const refund = await tx.paymentRefund.findUnique({
        where: { id: params.refundId },
        include: {
          payment: {
            include: {
              allocations: { where: { status: 'ALLOCATED' } },
              student: {
                include: {
                  financialAccount: true,
                  user: true,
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
          },
        },
      });

      const studentFinancialAccount = refund?.payment.student.financialAccount;
      if (!refund || !studentFinancialAccount) {
        throw AppError.notFound(
          'Refund or student financial account not found'
        );
      }

      // Idempotency guard: prevent duplicate ledger postings
      if (refund.status === 'PROCESSED' || refund.financialTransactionId) {
        return {
          refund,
          payment: refund.payment,
          alreadyProcessed: true,
        };
      }

      const payment = refund.payment;
      const refundDecimal = refund.amount;
      const txRef = `TX-REFUND-${Date.now()}-${refund.id.slice(0, 6).toUpperCase()}`;
      const txIdempotencyKey = `REFUND-LEDGER-${refund.id}`;

      const transaction = await FinanceService.postTransaction(
        {
          transactionType: 'PAYMENT_REFUND',
          transactionReference: txRef,
          idempotencyKey: txIdempotencyKey,
          description: `Payment refund: ${refund.reason}`,
          actorUserId: params.actorUserId || refund.initiatedByUserId,
          legs: [
            {
              accountId: studentFinancialAccount.generalAccountId,
              direction: 'DEBIT',
              amount: refundDecimal,
              description: `Refund debit against payment ${payment.paymentReference}`,
            },
            {
              accountId: bankAccount.id,
              direction: 'CREDIT',
              amount: refundDecimal,
              description: `Bank refund payout for ${payment.student.rollNumber}`,
            },
          ],
        },
        tx
      );

      // Reverse allocations and accurately restore Fine status
      let remainingRefundToOffset = refundDecimal;
      for (const alloc of payment.allocations) {
        if (remainingRefundToOffset.lte(0)) break;

        await tx.paymentAllocation.update({
          where: { id: alloc.id },
          data: {
            status: 'REVERSED',
            notes: `Reversed due to payment refund: ${refund.reason}`,
          },
        });

        if (alloc.fineId) {
          const fine = await tx.fine.findUnique({
            where: { id: alloc.fineId },
          });
          if (fine) {
            const restoredRemaining = Prisma.Decimal.min(
              fine.originalAmount,
              fine.remainingPayable.add(alloc.allocatedAmount)
            );
            const newPayStatus = restoredRemaining.gte(fine.originalAmount)
              ? 'PENDING'
              : restoredRemaining.gt(0)
                ? 'PARTIALLY_PAID'
                : 'PAID';

            await tx.fine.update({
              where: { id: fine.id },
              data: {
                remainingPayable: restoredRemaining,
                paymentStatus: newPayStatus,
              },
            });
          }
        }

        remainingRefundToOffset = remainingRefundToOffset.sub(
          alloc.allocatedAmount
        );
      }

      const updatedRefundedAmount = payment.refundedAmount.add(refundDecimal);
      const isFullRefund = updatedRefundedAmount.gte(payment.amount);

      const updatedPayment = await tx.payment.update({
        where: { id: payment.id },
        data: {
          refundedAmount: updatedRefundedAmount,
          status: isFullRefund ? 'REFUNDED' : 'PARTIALLY_REFUNDED',
        },
      });

      const updatedRefund = await tx.paymentRefund.update({
        where: { id: refund.id },
        data: {
          status: 'PROCESSED',
          gatewayRefundId: params.gatewayRefundId ?? refund.gatewayRefundId,
          gatewayPayload:
            (params.gatewayPayload as Prisma.InputJsonValue) ??
            refund.gatewayPayload ??
            undefined,
          financialTransactionId: transaction.id,
          processedAt: new Date(),
        },
      });

      const hostelId =
        payment.student.allocations[0]?.bed?.room?.floor?.block?.hostelId ??
        null;

      await EventBus.publish(
        {
          name: 'PAYMENT_REFUNDED',
          timestamp: new Date(),
          actorUserId: params.actorUserId || refund.initiatedByUserId,
          actorIdentitySnapshot: 'FinanceAdmin',
          targetEntityType: 'PaymentRefund',
          targetEntityId: updatedRefund.id,
          hostelId,
          payload: {
            refundId: updatedRefund.id,
            paymentId: payment.id,
            refundAmount: refundDecimal.toFixed(2),
            reason: refund.reason,
          },
        },
        {
          tx,
          auditCategory: 'FINANCIAL',
          notifyRecipientUserId: payment.student.userId,
          notificationCategory: 'FINANCIAL',
          notificationTitle: 'Payment Refund Processed',
          notificationMessage: `A refund of INR ${refundDecimal.toFixed(2)} has been processed for payment ref ${payment.paymentReference}.`,
        }
      );

      return {
        refund: updatedRefund,
        payment: updatedPayment,
        transaction,
        alreadyProcessed: false,
      };
    });
  }

  /**
   * Reconciles a pending gateway refund by fetching its latest status from Razorpay.
   */
  static async reconcilePendingRefund(refundId: string, actorUserId: string) {
    const refund = await prisma.paymentRefund.findUnique({
      where: { id: refundId },
      include: { payment: true },
    });

    if (!refund) throw AppError.notFound('Refund record not found');
    if (refund.status === 'PROCESSED') {
      return { refund, payment: refund.payment, alreadyProcessed: true };
    }
    if (!refund.gatewayRefundId) {
      throw AppError.badRequest(
        'Refund does not have a gateway refund ID to reconcile'
      );
    }

    const provider = getPaymentGatewayProvider();
    const gwRefund = await provider.fetchRefund(refund.gatewayRefundId);

    if (gwRefund.status === 'processed') {
      return await this.finalizeProcessedRefund({
        refundId: refund.id,
        gatewayRefundId: gwRefund.gatewayRefundId,
        gatewayPayload: gwRefund.raw,
        actorUserId,
      });
    }

    if (gwRefund.status === 'failed') {
      const [failedRefund, restoredPayment] = await prisma.$transaction([
        prisma.paymentRefund.update({
          where: { id: refund.id },
          data: {
            status: 'FAILED',
            gatewayPayload: gwRefund.raw as Prisma.InputJsonValue,
            failureReason:
              'Gateway reported refund failure during reconciliation',
          },
        }),
        prisma.payment.update({
          where: { id: refund.paymentId },
          data: {
            status: refund.payment.refundedAmount.gt(0)
              ? 'PARTIALLY_REFUNDED'
              : 'CAPTURED',
          },
        }),
      ]);
      return { refund: failedRefund, payment: restoredPayment };
    }

    return { refund, payment: refund.payment, stillPending: true };
  }
}
