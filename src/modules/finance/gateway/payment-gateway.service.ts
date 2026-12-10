import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { AppError } from '@/lib/errors';
import { EventBus } from '@/lib/events/event-bus';
import {
  decimalInrToPaise,
  getPaymentGatewayProvider,
} from './payment-gateway.provider';

export interface CreatePaymentOrderInput {
  studentId: string;
  fineIds?: string[];
  obligationTransactionIds?: string[];
  actorUserId: string;
}

export class PaymentGatewayService {
  static getCheckoutCapabilities() {
    const provider = getPaymentGatewayProvider();
    return {
      provider: provider.providerName,
      configured: provider.isConfigured(),
      mode: provider.getMode(),
      keyId: provider.isConfigured() ? provider.getPublicKeyId() : null,
      currency: 'INR',
      supportedMethods: provider.isConfigured()
        ? provider.getSupportedMethods()
        : [],
    };
  }

  /**
   * Authoritatively calculates outstanding balance from database records,
   * creates a local Payment attempt (CREATED -> PENDING), and creates a Razorpay Order.
   * Client never chooses or modifies the authoritative amount.
   */
  static async createPaymentOrder(input: CreatePaymentOrderInput) {
    const provider = getPaymentGatewayProvider();

    const student = await prisma.student.findUnique({
      where: { id: input.studentId },
      include: {
        user: true,
        financialAccount: {
          include: { generalAccount: true },
        },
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
    });

    if (!student) {
      throw AppError.notFound('Student profile not found');
    }

    if (!student.financialAccount) {
      throw AppError.notFound('Student financial account not found');
    }

    // Authoritative amount calculation from Fines or StudentFinancialAccount balance
    let totalDue = new Prisma.Decimal(0);
    const targetFineIds: string[] = [];

    if (input.fineIds && input.fineIds.length > 0) {
      const fines = await prisma.fine.findMany({
        where: {
          id: { in: input.fineIds },
          studentId: student.id,
          remainingPayable: { gt: 0 },
          paymentStatus: { in: ['PENDING', 'PARTIALLY_PAID'] },
        },
      });

      if (fines.length === 0) {
        throw AppError.badRequest(
          'No payable outstanding fines found for the selected obligations'
        );
      }

      for (const fine of fines) {
        totalDue = totalDue.add(fine.remainingPayable);
        targetFineIds.push(fine.id);
      }
    } else {
      // Fall back to total outstanding account balance + active unpaid fines
      const unpaidFines = await prisma.fine.findMany({
        where: {
          studentId: student.id,
          remainingPayable: { gt: 0 },
          paymentStatus: { in: ['PENDING', 'PARTIALLY_PAID'] },
        },
      });

      for (const fine of unpaidFines) {
        totalDue = totalDue.add(fine.remainingPayable);
        targetFineIds.push(fine.id);
      }

      const accountBalance =
        student.financialAccount.generalAccount.currentBalance;
      if (accountBalance.gt(totalDue)) {
        totalDue = accountBalance;
      }
    }

    if (totalDue.lte(0)) {
      throw AppError.badRequest(
        'No outstanding financial dues require payment at this time'
      );
    }

    const amountPaise = decimalInrToPaise(totalDue.toFixed(2));
    const paymentReference = `PAY-RZP-${Date.now()}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    const idempotencyKey = `RZP-ORD-${student.id}-${crypto.randomUUID()}`;
    const hostelId =
      student.allocations[0]?.bed?.room?.floor?.block?.hostelId ?? null;

    // Create local payment attempt in CREATED state first
    const localPayment = await prisma.payment.create({
      data: {
        paymentReference,
        studentId: student.id,
        studentFinancialAccountId: student.financialAccount.id,
        amount: totalDue,
        currency: 'INR',
        paymentMethod: 'UPI',
        gatewayProvider: provider.providerName,
        status: 'CREATED',
        idempotencyKey,
        verifiedByUserId: input.actorUserId,
        metadata: {
          intendedFineIds: targetFineIds,
          intendedObligationIds: input.obligationTransactionIds || [],
          gatewayMode: provider.getMode(),
        },
      },
    });

    try {
      const order = await provider.createOrder({
        amountPaise,
        currency: 'INR',
        receipt: paymentReference,
        notes: {
          paymentId: localPayment.id,
          studentId: student.id,
          rollNumber: student.rollNumber,
        },
      });

      const updatedPayment = await prisma.payment.update({
        where: { id: localPayment.id },
        data: {
          gatewayOrderId: order.gatewayOrderId,
          status: 'PENDING',
        },
      });

      await EventBus.publish(
        {
          name: 'PAYMENT_ORDER_CREATED',
          timestamp: new Date(),
          actorUserId: input.actorUserId,
          actorIdentitySnapshot: student.user.fullName,
          targetEntityType: 'Payment',
          targetEntityId: updatedPayment.id,
          hostelId,
          payload: {
            paymentId: updatedPayment.id,
            paymentReference,
            gatewayOrderId: order.gatewayOrderId,
            amount: totalDue.toFixed(2),
            mode: provider.getMode(),
          },
        },
        { auditCategory: 'FINANCIAL' }
      );

      return {
        paymentId: updatedPayment.id,
        paymentReference: updatedPayment.paymentReference,
        orderId: order.gatewayOrderId,
        amountPaise: order.amountPaise,
        amountInr: totalDue.toFixed(2),
        currency: 'INR',
        keyId: provider.getPublicKeyId(),
        mode: provider.getMode(),
        supportedMethods: provider.getSupportedMethods(),
        prefill: {
          name: student.user.fullName,
          email: student.user.email,
          contact: student.user.phoneNumber || undefined,
        },
      };
    } catch (err) {
      await prisma.payment.update({
        where: { id: localPayment.id },
        data: {
          status: 'FAILED',
          metadata: {
            ...(localPayment.metadata as Record<string, unknown>),
            failureReason:
              err instanceof Error ? err.message : 'Order creation failed',
          },
        },
      });
      throw err;
    }
  }
}
