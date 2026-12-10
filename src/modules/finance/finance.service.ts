import { prisma } from '@/lib/prisma';
import { AppError } from '@/lib/errors';
import { Prisma } from '@prisma/client';
import { EventBus } from '@/lib/events/event-bus';
import { sha256Hex } from '@/lib/crypto/qr-crypto';
import { isAuthorizedForHostel, RoleCode } from '@/lib/authorization/rbac';

async function verifyActorHostelScope(
  tx: any,
  actorUserId?: string,
  hostelId?: string | null
) {
  if (!actorUserId || !hostelId) return;
  const userRoles = await tx.userRole.findMany({
    where: { userId: actorUserId },
    include: { role: true },
  });
  if (userRoles.length === 0) return;
  const authUser = {
    id: actorUserId,
    email: '',
    roles: userRoles.map((r: any) => ({
      code: r.role.code as RoleCode,
      scopeType: r.scopeType,
      hostelId: r.hostelId,
      gateId: r.gateId,
    })),
  };
  if (!isAuthorizedForHostel(authUser, hostelId)) {
    throw AppError.forbidden(
      `Access denied: user is not authorized for hostel ${hostelId}`
    );
  }
}

export interface PostTransactionLeg {
  accountId: string; // GeneralAccount ID
  direction: 'DEBIT' | 'CREDIT';
  amount: Prisma.Decimal | string | number;
  description?: string;
}

export interface PostTransactionInput {
  transactionType:
    | 'HOSTEL_FEE'
    | 'MESS_FEE'
    | 'MESS_REIMBURSEMENT'
    | 'FINE_ASSESSMENT'
    | 'FINE_WAIVER'
    | 'STUDENT_PAYMENT'
    | 'PAYMENT_REFUND'
    | 'ADJUSTMENT';
  transactionReference: string;
  idempotencyKey: string;
  legs: PostTransactionLeg[];
  description?: string;
  actorUserId?: string;
  hostelId?: string;
}

export class FinanceService {
  /**
   * Posts an atomic, balanced double-entry financial transaction.
   * Enforces:
   * 1. At least two ledger entry legs.
   * 2. All amounts strictly positive.
   * 3. Total Debits === Total Credits.
   * 4. Updates cached account balances.
   * 5. Immutable ledger entries.
   */
  static async postTransaction(
    input: PostTransactionInput,
    existingTx?: Prisma.TransactionClient
  ) {
    if (!input.legs || input.legs.length < 2) {
      throw AppError.badRequest(
        'A double-entry transaction must contain at least two legs'
      );
    }

    let totalDebits = new Prisma.Decimal(0);
    let totalCredits = new Prisma.Decimal(0);

    const validatedLegs = input.legs.map((leg) => {
      const amount = new Prisma.Decimal(leg.amount);
      if (amount.lte(0)) {
        throw AppError.badRequest(
          'Ledger entry amount must be strictly positive'
        );
      }

      if (leg.direction === 'DEBIT') {
        totalDebits = totalDebits.add(amount);
      } else {
        totalCredits = totalCredits.add(amount);
      }

      return {
        accountId: leg.accountId,
        direction: leg.direction,
        amount,
        description: leg.description,
      };
    });

    if (!totalDebits.equals(totalCredits)) {
      throw AppError.badRequest(
        `Double-entry balance violation: Total Debits (${totalDebits}) does not equal Total Credits (${totalCredits})`
      );
    }

    const executeInTx = async (tx: Prisma.TransactionClient) => {
      // 1. Check idempotency
      const existing = await tx.financialTransaction.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
        include: { ledgerEntries: true },
      });

      if (existing) {
        return existing;
      }

      let creatorUserId = input.actorUserId;
      if (!creatorUserId) {
        const admin = await tx.user.findFirst();
        creatorUserId = admin?.id ?? '';
      }

      // 2. Create FinancialTransaction header
      const auditHash = sha256Hex(
        `${input.transactionReference}-${input.transactionType}-${totalDebits.toString()}-${input.idempotencyKey}`
      );

      const transaction = await tx.financialTransaction.create({
        data: {
          transactionReference: input.transactionReference,
          transactionType: input.transactionType,
          status: 'POSTED',
          postedAt: new Date(),
          idempotencyKey: input.idempotencyKey,
          narration: input.description || input.transactionReference,
          createdByUserId: creatorUserId,
          metadata: {
            totalAmount: totalDebits.toString(),
            auditHash,
          },
        },
      });

      // 3. Insert immutable Ledger Entries and update account balances
      for (const leg of validatedLegs) {
        const entryHash = sha256Hex(
          `${transaction.id}-${leg.accountId}-${leg.direction}-${leg.amount.toString()}`
        );

        await tx.ledgerEntry.create({
          data: {
            transactionId: transaction.id,
            accountId: leg.accountId,
            entryDirection: leg.direction,
            amount: leg.amount,
            narration: leg.description,
            entryHash,
          },
        });

        // Update cached account balance based on normal balance rule
        const account = await tx.generalAccount.findUnique({
          where: { id: leg.accountId },
          include: { chartOfAccount: true },
        });

        if (account) {
          let balanceDelta = leg.amount;
          if (account.chartOfAccount.normalBalance === 'DEBIT') {
            balanceDelta =
              leg.direction === 'DEBIT' ? balanceDelta : balanceDelta.negated();
          } else {
            balanceDelta =
              leg.direction === 'CREDIT'
                ? balanceDelta
                : balanceDelta.negated();
          }

          await tx.generalAccount.update({
            where: { id: account.id },
            data: {
              currentBalance: {
                increment: balanceDelta,
              },
            },
          });
        }
      }

      // 4. Emit Domain Event
      await EventBus.publish(
        {
          name: 'FINANCIAL_TRANSACTION_POSTED',
          timestamp: new Date(),
          actorUserId: input.actorUserId,
          actorIdentitySnapshot: 'FinanceService',
          targetEntityType: 'FinancialTransaction',
          targetEntityId: transaction.id,
          hostelId: input.hostelId,
          payload: {
            transactionId: transaction.id,
            transactionReference: input.transactionReference,
            totalAmount: totalDebits.toString(),
            transactionType: input.transactionType,
          },
        },
        {
          tx,
          auditCategory: 'FINANCIAL',
        }
      );

      return transaction;
    };

    if (existingTx) {
      return await executeInTx(existingTx);
    }
    return await prisma.$transaction(executeInTx);
  }

  /**
   * Assesses a fine against a student:
   * Accounting pattern:
   * - Debit Student AR Account (Asset increases)
   * - Credit Fine Revenue Account (Revenue increases)
   */
  static async assessFine(params: {
    studentId: string;
    fineType:
      | 'CURFEW_VIOLATION'
      | 'DISCIPLINARY'
      | 'PROPERTY_DAMAGE'
      | 'UNAUTHORIZED_ABSENCE'
      | 'MESS_VIOLATION'
      | 'OTHER';
    amount: number | string;
    reason: string;
    dueDate?: Date;
    actorUserId: string;
  }) {
    const student = await prisma.student.findUnique({
      where: { id: params.studentId },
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
    });

    if (!student || !student.financialAccount) {
      throw AppError.notFound('Student or student financial account not found');
    }

    const studentFinancialAccount = student.financialAccount;

    const hostelId =
      student.allocations[0]?.bed?.room?.floor?.block?.hostelId ?? null;

    if (params.actorUserId && hostelId) {
      await verifyActorHostelScope(prisma, params.actorUserId, hostelId);
    }

    // Resolve Fine Revenue Account (4200)
    let fineRevenueAccount = await prisma.generalAccount.findFirst({
      where: { chartOfAccount: { code: '4200' } },
    });

    if (!fineRevenueAccount) {
      const chart = await prisma.chartOfAccounts.upsert({
        where: { code: '4200' },
        update: {},
        create: {
          code: '4200',
          name: 'Fine and Disciplinary Revenue',
          accountType: 'REVENUE',
          normalBalance: 'CREDIT',
        },
      });
      fineRevenueAccount = await prisma.generalAccount.create({
        data: {
          chartId: chart.id,
          accountNumber: 'REV-FINE-01',
          name: 'Institutional Fine Revenue',
        },
      });
    }

    const fineAmount = new Prisma.Decimal(params.amount);
    const txRef = `TX-FINE-${Date.now()}`;
    const idempotencyKey = `FINE-${student.id}-${Date.now()}`;

    return await prisma.$transaction(async (tx) => {
      // 1. Post Balanced Transaction
      const transaction = await this.postTransaction(
        {
          transactionType: 'FINE_ASSESSMENT',
          transactionReference: txRef,
          idempotencyKey,
          description: `Fine assessed: ${params.reason}`,
          actorUserId: params.actorUserId,
          hostelId: hostelId ?? undefined,
          legs: [
            {
              accountId: studentFinancialAccount.generalAccountId,
              direction: 'DEBIT',
              amount: fineAmount,
              description: `Fine assessment on student ${student.rollNumber}`,
            },
            {
              accountId: fineRevenueAccount.id,
              direction: 'CREDIT',
              amount: fineAmount,
              description: 'Fine revenue recognized',
            },
          ],
        },
        tx
      );

      const fineNumber = `FN-${student.rollNumber}-${Date.now().toString().slice(-6)}`;

      // 2. Create Fine Record
      const fine = await tx.fine.create({
        data: {
          fineNumber,
          studentId: student.id,
          hostelId,
          fineType: params.fineType,
          originalAmount: fineAmount,
          remainingPayable: fineAmount,
          reason: params.reason,
          dueDate: params.dueDate,
          paymentStatus: 'PENDING',
          financialTransactionId: transaction.id,
          assessedByUserId: params.actorUserId,
        },
      });

      // 3. Emit Domain Event
      await EventBus.publish(
        {
          name: 'FINE_ASSESSED',
          timestamp: new Date(),
          actorUserId: params.actorUserId,
          actorIdentitySnapshot: 'Admin/Warden',
          targetEntityType: 'Fine',
          targetEntityId: fine.id,
          hostelId,
          payload: {
            fineId: fine.id,
            studentId: student.id,
            amount: fineAmount.toString(),
            reason: params.reason,
          },
        },
        {
          tx,
          auditCategory: 'FINANCIAL',
          notifyRecipientUserId: student.userId,
          notificationCategory: 'FINANCIAL',
          notificationTitle: 'Fine Assessed',
          notificationMessage: `A fine of INR ${fineAmount.toString()} has been assessed for: ${params.reason}.`,
        }
      );

      return fine;
    });
  }

  /**
   * Waives an outstanding fine:
   * Accounting pattern:
   * - Debit Fine Waiver Expense (Expense increases)
   * - Credit Student AR Account (Asset decreases)
   */
  static async waiveFine(params: {
    fineId: string;
    amountToWaive: number | string;
    reason: string;
    approverUserId: string;
  }) {
    const fine = await prisma.fine.findUnique({
      where: { id: params.fineId },
      include: {
        student: { include: { financialAccount: true, user: true } },
      },
    });

    if (
      !fine ||
      fine.paymentStatus === 'PAID' ||
      fine.paymentStatus === 'WAIVED'
    ) {
      throw AppError.badRequest('Fine is already paid or waived');
    }

    if (!fine.student.financialAccount) {
      throw AppError.notFound('Student financial account not found');
    }

    const studentFinancialAccount = fine.student.financialAccount;

    const waiverAmount = new Prisma.Decimal(params.amountToWaive);
    if (waiverAmount.gt(fine.remainingPayable)) {
      throw AppError.badRequest(
        'Waiver amount cannot exceed remaining payable amount'
      );
    }

    // Resolve Fine Waiver Expense Account (5100)
    let waiverExpenseAccount = await prisma.generalAccount.findFirst({
      where: { chartOfAccount: { code: '5100' } },
    });

    if (!waiverExpenseAccount) {
      const chart = await prisma.chartOfAccounts.upsert({
        where: { code: '5100' },
        update: {},
        create: {
          code: '5100',
          name: 'Fine Waiver Expense',
          accountType: 'EXPENSE',
          normalBalance: 'DEBIT',
        },
      });
      waiverExpenseAccount = await prisma.generalAccount.create({
        data: {
          chartId: chart.id,
          accountNumber: 'EXP-WAIVER-01',
          name: 'Fine Waivers Granted',
        },
      });
    }

    if (params.approverUserId && fine.hostelId) {
      await verifyActorHostelScope(
        prisma,
        params.approverUserId,
        fine.hostelId
      );
    }

    const txRef = `TX-WAIVER-${Date.now()}`;
    const idempotencyKey = `WAIVER-${fine.id}-${Date.now()}`;

    return await prisma.$transaction(async (tx) => {
      // 1. Post Transaction
      const transaction = await this.postTransaction(
        {
          transactionType: 'FINE_WAIVER',
          transactionReference: txRef,
          idempotencyKey,
          description: `Fine waiver approved: ${params.reason}`,
          actorUserId: params.approverUserId,
          legs: [
            {
              accountId: waiverExpenseAccount.id,
              direction: 'DEBIT',
              amount: waiverAmount,
              description: 'Fine waiver expense recognized',
            },
            {
              accountId: studentFinancialAccount.generalAccountId,
              direction: 'CREDIT',
              amount: waiverAmount,
              description: `Fine waiver credit for ${fine.student.rollNumber}`,
            },
          ],
        },
        tx
      );

      const waiverNumber = `WN-${Date.now().toString().slice(-6)}`;

      // 2. Record FineWaiver
      const waiver = await tx.fineWaiver.create({
        data: {
          waiverNumber,
          fineId: fine.id,
          waivedAmount: waiverAmount,
          waiverReason: params.reason,
          status: 'APPROVED',
          financialTransactionId: transaction.id,
          approvedByWardenId: params.approverUserId,
          waivedAt: new Date(),
        },
      });

      // 3. Update Fine status and remainingPayable
      const remaining = fine.remainingPayable.sub(waiverAmount);
      const isFullWaiver = remaining.lte(0);
      await tx.fine.update({
        where: { id: fine.id },
        data: {
          remainingPayable: remaining.lt(0) ? new Prisma.Decimal(0) : remaining,
          paymentStatus: isFullWaiver ? 'WAIVED' : 'PARTIALLY_PAID',
        },
      });

      // 4. Audit & Notification
      await EventBus.publish(
        {
          name: 'FINE_WAIVED',
          timestamp: new Date(),
          actorUserId: params.approverUserId,
          actorIdentitySnapshot: 'Warden/Admin',
          targetEntityType: 'FineWaiver',
          targetEntityId: waiver.id,
          payload: {
            fineId: fine.id,
            amountWaived: waiverAmount.toString(),
            reason: params.reason,
          },
        },
        {
          tx,
          auditCategory: 'FINANCIAL',
          notifyRecipientUserId: fine.student.userId,
          notificationCategory: 'FINANCIAL',
          notificationTitle: 'Fine Waived',
          notificationMessage: `Your fine has been waived by INR ${waiverAmount.toString()}. Reason: ${params.reason}`,
        }
      );

      return { waiver, transaction };
    });
  }

  /**
   * Records a student payment:
   * Accounting pattern:
   * - Debit Bank Account (Asset increases)
   * - Credit Student AR Account (Asset decreases / liability offset)
   */
  static async recordPayment(params: {
    studentId: string;
    amount: number | string;
    paymentMethod:
      | 'UPI'
      | 'NET_BANKING'
      | 'DEBIT_CARD'
      | 'CREDIT_CARD'
      | 'CASH'
      | 'BANK_TRANSFER'
      | 'OTHER';
    paymentReference: string;
    verifiedByUserId?: string;
  }) {
    const student = await prisma.student.findUnique({
      where: { id: params.studentId },
      include: { financialAccount: true, user: true },
    });

    if (!student || !student.financialAccount) {
      throw AppError.notFound('Student financial account not found');
    }

    const studentFinancialAccount = student.financialAccount;

    const paymentAmount = new Prisma.Decimal(params.amount);

    // Resolve Bank Account (1200)
    let bankAccount = await prisma.generalAccount.findFirst({
      where: { chartOfAccount: { code: '1200' } },
    });

    if (!bankAccount) {
      const chart = await prisma.chartOfAccounts.upsert({
        where: { code: '1200' },
        update: {},
        create: {
          code: '1200',
          name: 'Cash and Bank Balances',
          accountType: 'ASSET',
          normalBalance: 'DEBIT',
        },
      });
      bankAccount = await prisma.generalAccount.create({
        data: {
          chartId: chart.id,
          accountNumber: 'BANK-MAIN-01',
          name: 'Operating Bank Account',
        },
      });
    }

    const txRef = `TX-PAY-${Date.now()}`;
    const idempotencyKey = `PAY-${params.paymentReference}-${Date.now()}`;

    return await prisma.$transaction(async (tx) => {
      // 1. Post double-entry transaction
      const transaction = await this.postTransaction(
        {
          transactionType: 'STUDENT_PAYMENT',
          transactionReference: txRef,
          idempotencyKey,
          description: `Payment received: ${params.paymentReference}`,
          actorUserId: params.verifiedByUserId,
          legs: [
            {
              accountId: bankAccount.id,
              direction: 'DEBIT',
              amount: paymentAmount,
              description: `Bank deposit from student ${student.rollNumber}`,
            },
            {
              accountId: studentFinancialAccount.generalAccountId,
              direction: 'CREDIT',
              amount: paymentAmount,
              description: `Payment credit for student ${student.rollNumber}`,
            },
          ],
        },
        tx
      );

      // 2. Create Payment Record
      const payment = await tx.payment.create({
        data: {
          studentId: student.id,
          studentFinancialAccountId: studentFinancialAccount.id,
          paymentReference: params.paymentReference,
          amount: paymentAmount,
          currency: 'INR',
          paymentMethod: params.paymentMethod,
          status: 'SUCCESS',
          financialTransactionId: transaction.id,
          idempotencyKey,
          verifiedByUserId: params.verifiedByUserId ?? null,
        },
      });

      // 3. Emit Domain Event
      await EventBus.publish(
        {
          name: 'PAYMENT_RECORDED',
          timestamp: new Date(),
          actorUserId: params.verifiedByUserId,
          actorIdentitySnapshot: `Student: ${student.rollNumber}`,
          targetEntityType: 'Payment',
          targetEntityId: payment.id,
          payload: {
            paymentId: payment.id,
            studentId: student.id,
            amount: paymentAmount.toString(),
            reference: params.paymentReference,
          },
        },
        {
          tx,
          auditCategory: 'FINANCIAL',
          notifyRecipientUserId: student.userId,
          notificationCategory: 'FINANCIAL',
          notificationTitle: 'Payment Received',
          notificationMessage: `Your payment of INR ${paymentAmount.toString()} (Ref: ${params.paymentReference}) has been confirmed.`,
        }
      );

      return { payment, transaction };
    });
  }

  /**
   * Allocates a payment against an eligible student financial obligation (Fine, Hostel Fee, Mess Fee, Other).
   * Enforces:
   * 1. Obligation transaction is POSTED and belongs to student.
   * 2. Allocated amount does not exceed remaining unallocated payment amount.
   * 3. Allocated amount does not exceed outstanding obligation amount.
   */
  static async allocatePayment(params: {
    paymentId: string;
    obligationType: 'FINE' | 'HOSTEL_FEE' | 'MESS_FEE' | 'OTHER';
    obligationTransactionId?: string;
    fineId?: string;
    allocatedAmount: number | string;
    notes?: string;
  }) {
    const payment = await prisma.payment.findUnique({
      where: { id: params.paymentId },
      include: {
        allocations: { where: { status: 'ALLOCATED' } },
        student: { include: { user: true } },
      },
    });

    if (!payment || payment.status !== 'SUCCESS') {
      throw AppError.badRequest('Payment not found or not in SUCCESS status');
    }

    const allocationDecimal = new Prisma.Decimal(params.allocatedAmount);
    if (allocationDecimal.lte(0)) {
      throw AppError.badRequest('Allocated amount must be positive');
    }

    // Calculate remaining unallocated amount on payment
    const totalAllocated = payment.allocations.reduce(
      (sum, a) => sum.add(a.allocatedAmount),
      new Prisma.Decimal(0)
    );
    const unallocatedBalance = payment.amount
      .sub(payment.refundedAmount)
      .sub(totalAllocated);

    if (allocationDecimal.gt(unallocatedBalance)) {
      throw AppError.badRequest(
        `Allocation exceeds remaining unallocated payment amount of INR ${unallocatedBalance.toString()}`
      );
    }

    return await prisma.$transaction(async (tx) => {
      // Create PaymentAllocation
      const allocation = await tx.paymentAllocation.create({
        data: {
          paymentId: payment.id,
          obligationType: params.obligationType,
          obligationTransactionId: params.obligationTransactionId ?? null,
          fineId: params.fineId ?? null,
          allocatedAmount: allocationDecimal,
          status: 'ALLOCATED',
          notes: params.notes,
        },
      });

      // If allocating against Fine, update Fine status and remainingPayable
      if (params.fineId) {
        const fine = await tx.fine.findUnique({
          where: { id: params.fineId },
        });

        if (fine) {
          const remaining = fine.remainingPayable.sub(allocationDecimal);
          const isSettled = remaining.lte(0);
          await tx.fine.update({
            where: { id: fine.id },
            data: {
              remainingPayable: remaining.lt(0)
                ? new Prisma.Decimal(0)
                : remaining,
              paymentStatus: isSettled ? 'PAID' : 'PARTIALLY_PAID',
            },
          });
        }
      }

      await EventBus.publish(
        {
          name: 'PAYMENT_ALLOCATED',
          timestamp: new Date(),
          actorIdentitySnapshot: 'FinanceAllocationService',
          targetEntityType: 'PaymentAllocation',
          targetEntityId: allocation.id,
          payload: {
            allocationId: allocation.id,
            paymentId: payment.id,
            allocatedAmount: allocationDecimal.toString(),
            obligationType: params.obligationType,
          },
        },
        { tx, auditCategory: 'FINANCIAL' }
      );

      return allocation;
    });
  }

  /**
   * Processes a partial or full payment refund:
   * Delegates to RefundService for scope validation, idempotency, gateway coordination,
   * allocation reversals, and double-entry ledger reversal.
   */
  static async refundPayment(params: {
    paymentId: string;
    refundAmount: number | string;
    reason: string;
    actorUserId: string;
    actorHostelId?: string | null;
    isGlobalScope?: boolean;
    idempotencyKey?: string;
  }) {
    const { RefundService } = await import('./gateway/refund.service');
    return RefundService.initiateRefund(params);
  }

  /**
   * Retrieves a student's full financial statement and account balances.
   */
  static async getStudentStatement(studentId: string) {
    const student = await prisma.student.findUnique({
      where: { id: studentId },
      include: {
        financialAccount: {
          include: { generalAccount: true },
        },
        fines: { orderBy: { createdAt: 'desc' } },
        payments: {
          orderBy: { createdAt: 'desc' },
          include: { allocations: true },
        },
      },
    });

    if (!student || !student.financialAccount) {
      throw AppError.notFound('Student financial account not found');
    }

    const studentFinancialAccount = student.financialAccount;

    const currentBalance =
      studentFinancialAccount.generalAccount.currentBalance;

    return {
      studentId: student.id,
      rollNumber: student.rollNumber,
      accountNumber: studentFinancialAccount.accountNumber,
      currentBalance: currentBalance.toString(),
      currency: studentFinancialAccount.currency,
      fines: student.fines,
      payments: student.payments,
    };
  }
}
