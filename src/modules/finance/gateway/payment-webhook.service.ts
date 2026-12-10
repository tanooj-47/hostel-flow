import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { AppError } from '@/lib/errors';
import { EventBus } from '@/lib/events/event-bus';
import { getPaymentGatewayProvider } from './payment-gateway.provider';
import { PaymentVerificationService } from './payment-verification.service';
import { RefundService } from './refund.service';

export class PaymentWebhookService {
  /**
   * Verifies Razorpay webhook signature against raw request bytes,
   * persists event durably, deduplicates on providerEventId, and handles
   * out-of-order / repeated deliveries idempotently without state regression.
   */
  static async handleRazorpayWebhook(params: {
    rawBody: string | Buffer;
    signature: string;
    headerEventId?: string | null;
  }) {
    const provider = getPaymentGatewayProvider();

    const isSignatureValid = provider.verifyWebhookSignature(
      params.rawBody,
      params.signature
    );

    if (!isSignatureValid) {
      throw AppError.unauthorized('Invalid Razorpay webhook signature');
    }

    let payload: Record<string, any>;
    try {
      const text =
        typeof params.rawBody === 'string'
          ? params.rawBody
          : params.rawBody.toString('utf8');
      payload = JSON.parse(text);
    } catch {
      throw AppError.badRequest('Malformed webhook JSON payload');
    }

    const eventType = String(payload.event || 'unknown');
    const providerEventId =
      params.headerEventId ||
      String(
        payload.id ||
          `${eventType}-${payload.created_at || Date.now()}-${
            payload.payload?.payment?.entity?.id ||
            payload.payload?.refund?.entity?.id ||
            payload.payload?.order?.entity?.id ||
            'evt'
          }`
      );

    // Durable deduplication check
    const existingEvent = await prisma.paymentWebhookEvent.findUnique({
      where: { providerEventId },
    });

    if (existingEvent && existingEvent.processingStatus === 'PROCESSED') {
      return {
        deduplicated: true,
        eventId: existingEvent.id,
        providerEventId,
        eventType,
        status: 'PROCESSED',
      };
    }

    const webhookEvent = existingEvent
      ? await prisma.paymentWebhookEvent.update({
          where: { id: existingEvent.id },
          data: {
            attempts: { increment: 1 },
            processingStatus: 'PROCESSING',
          },
        })
      : await prisma.paymentWebhookEvent.create({
          data: {
            provider: 'RAZORPAY',
            providerEventId,
            eventType,
            signatureVerified: true,
            payload: payload as Prisma.InputJsonValue,
            processingStatus: 'PROCESSING',
            attempts: 1,
          },
        });

    try {
      await this.dispatchEvent(eventType, payload);

      await prisma.paymentWebhookEvent.update({
        where: { id: webhookEvent.id },
        data: {
          processingStatus: 'PROCESSED',
          processedAt: new Date(),
          errorMessage: null,
        },
      });

      return {
        deduplicated: false,
        eventId: webhookEvent.id,
        providerEventId,
        eventType,
        status: 'PROCESSED',
      };
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Webhook processing error';
      await prisma.paymentWebhookEvent.update({
        where: { id: webhookEvent.id },
        data: {
          processingStatus: 'FAILED',
          errorMessage: msg,
        },
      });
      throw err;
    }
  }

  private static async dispatchEvent(
    eventType: string,
    payload: Record<string, any>
  ) {
    const paymentEntity = payload?.payload?.payment?.entity;
    const orderEntity = payload?.payload?.order?.entity;
    const refundEntity = payload?.payload?.refund?.entity;

    switch (eventType) {
      case 'payment.captured':
      case 'order.paid': {
        const gatewayOrderId =
          paymentEntity?.order_id || orderEntity?.id || null;
        const gatewayPaymentId = paymentEntity?.id || null;
        if (!gatewayOrderId && !gatewayPaymentId) return;

        const payment = await prisma.payment.findFirst({
          where: gatewayOrderId
            ? { gatewayOrderId }
            : { gatewayPaymentId: gatewayPaymentId! },
        });
        if (!payment) return;

        // Prevent regression if already captured/refunded
        if (
          payment.status === 'CAPTURED' ||
          payment.status === 'SUCCESS' ||
          payment.status === 'PARTIALLY_REFUNDED' ||
          payment.status === 'REFUNDED' ||
          payment.status === 'REFUND_PENDING'
        ) {
          return;
        }

        await PaymentVerificationService.finalizeCapturedPayment({
          paymentId: payment.id,
          gatewayPaymentId:
            gatewayPaymentId || payment.gatewayPaymentId || 'rzp_webhook',
          gatewayMethod: paymentEntity?.method || null,
          actorUserId: null,
        });
        break;
      }

      case 'payment.failed': {
        const gatewayOrderId = paymentEntity?.order_id || null;
        const gatewayPaymentId = paymentEntity?.id || null;
        if (!gatewayOrderId && !gatewayPaymentId) return;

        const payment = await prisma.payment.findFirst({
          where: gatewayOrderId
            ? { gatewayOrderId }
            : { gatewayPaymentId: gatewayPaymentId! },
          include: { student: { include: { user: true } } },
        });
        if (!payment) return;

        // Never regress a captured/refunded payment to FAILED (out-of-order protection)
        if (
          payment.status === 'CAPTURED' ||
          payment.status === 'SUCCESS' ||
          payment.status === 'PARTIALLY_REFUNDED' ||
          payment.status === 'REFUNDED' ||
          payment.status === 'REFUND_PENDING'
        ) {
          return;
        }

        await prisma.payment.update({
          where: { id: payment.id },
          data: {
            status: 'FAILED',
            gatewayPaymentId: gatewayPaymentId ?? payment.gatewayPaymentId,
          },
        });

        await EventBus.publish(
          {
            name: 'PAYMENT_FAILED',
            timestamp: new Date(),
            actorUserId: null,
            actorIdentitySnapshot: 'Webhook:Razorpay',
            targetEntityType: 'Payment',
            targetEntityId: payment.id,
            payload: {
              paymentId: payment.id,
              gatewayPaymentId,
              reason: paymentEntity?.error_description || 'Payment failed',
            },
          },
          {
            auditCategory: 'FINANCIAL',
            notifyRecipientUserId: payment.student.userId,
            notificationCategory: 'FINANCIAL',
            notificationTitle: 'Payment Failed',
            notificationMessage: `Your online payment (${payment.paymentReference}) failed. Please retry from your financial ledger.`,
          }
        );
        break;
      }

      case 'refund.created': {
        const gatewayRefundId = refundEntity?.id;
        const gatewayPaymentId = refundEntity?.payment_id;
        if (!gatewayRefundId) return;

        const refund = await prisma.paymentRefund.findFirst({
          where: {
            OR: [
              { gatewayRefundId },
              ...(gatewayPaymentId
                ? [
                    {
                      payment: { gatewayPaymentId },
                      status: 'INITIATED' as const,
                    },
                  ]
                : []),
            ],
          },
        });
        if (!refund || refund.status === 'PROCESSED') return;

        await prisma.paymentRefund.update({
          where: { id: refund.id },
          data: {
            status: 'PENDING',
            gatewayRefundId,
            gatewayPayload: refundEntity as Prisma.InputJsonValue,
          },
        });
        break;
      }

      case 'refund.processed': {
        const gatewayRefundId = refundEntity?.id;
        const gatewayPaymentId = refundEntity?.payment_id;
        if (!gatewayRefundId) return;

        const refund = await prisma.paymentRefund.findFirst({
          where: {
            OR: [
              { gatewayRefundId },
              ...(gatewayPaymentId
                ? [
                    {
                      payment: { gatewayPaymentId },
                      status: {
                        in: ['INITIATED' as const, 'PENDING' as const],
                      },
                    },
                  ]
                : []),
            ],
          },
        });
        if (!refund) return;

        await RefundService.finalizeProcessedRefund({
          refundId: refund.id,
          gatewayRefundId,
          gatewayPayload: refundEntity,
          actorUserId: null,
        });
        break;
      }

      case 'refund.failed': {
        const gatewayRefundId = refundEntity?.id;
        if (!gatewayRefundId) return;

        const refund = await prisma.paymentRefund.findUnique({
          where: { gatewayRefundId },
          include: { payment: { include: { student: true } } },
        });
        if (!refund || refund.status === 'PROCESSED') return;

        await prisma.$transaction([
          prisma.paymentRefund.update({
            where: { id: refund.id },
            data: {
              status: 'FAILED',
              failureReason:
                refundEntity?.failure_reason ||
                'Gateway reported refund failure',
              gatewayPayload: refundEntity as Prisma.InputJsonValue,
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

        await EventBus.publish(
          {
            name: 'REFUND_FAILED',
            timestamp: new Date(),
            actorUserId: null,
            actorIdentitySnapshot: 'Webhook:Razorpay',
            targetEntityType: 'PaymentRefund',
            targetEntityId: refund.id,
            payload: {
              refundId: refund.id,
              paymentId: refund.paymentId,
              gatewayRefundId,
            },
          },
          {
            auditCategory: 'FINANCIAL',
            notifyRecipientUserId: refund.payment.student.userId,
            notificationCategory: 'FINANCIAL',
            notificationTitle: 'Refund Failed',
            notificationMessage: `Refund ${refund.refundReference} could not be processed by the payment gateway.`,
          }
        );
        break;
      }

      default:
        // Unhandled event types are safely recorded as PROCESSED
        break;
    }
  }
}
