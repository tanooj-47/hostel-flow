import crypto from 'crypto';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Prisma } from '@prisma/client';
import {
  RazorpayPaymentGatewayProvider,
  decimalInrToPaise,
  paiseToInrString,
  setPaymentGatewayProvider,
  PaymentGatewayProvider,
} from '@/modules/finance/gateway/payment-gateway.provider';
import { PaymentGatewayService } from '@/modules/finance/gateway/payment-gateway.service';
import { PaymentVerificationService } from '@/modules/finance/gateway/payment-verification.service';
import { RefundService } from '@/modules/finance/gateway/refund.service';
import { PaymentWebhookService } from '@/modules/finance/gateway/payment-webhook.service';
import { FinanceService } from '@/modules/finance/finance.service';
import { prisma } from '@/lib/prisma';

vi.mock('@/lib/events/event-bus', () => ({
  EventBus: {
    publish: vi.fn().mockResolvedValue(undefined),
  },
}));

describe('Block 07.6 — Payment Gateway, Webhooks & Refund Management', () => {
  const testSecret = 'rzp_test_secret_1234567890abcdef';
  const testWebhookSecret = 'whsec_test_secret_1234567890';

  function signCheckout(
    orderId: string,
    paymentId: string,
    secret = testSecret
  ) {
    return crypto
      .createHmac('sha256', secret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');
  }

  function signWebhook(body: string, secret = testWebhookSecret) {
    return crypto.createHmac('sha256', secret).update(body).digest('hex');
  }

  beforeEach(() => {
    vi.restoreAllMocks();
    process.env.RAZORPAY_KEY_ID = 'rzp_test_key_001';
    process.env.RAZORPAY_KEY_SECRET = testSecret;
    process.env.RAZORPAY_WEBHOOK_SECRET = testWebhookSecret;
    process.env.PAYMENT_GATEWAY_MODE = 'test';
    setPaymentGatewayProvider(new RazorpayPaymentGatewayProvider());
  });

  it('1 & 2. Converts INR to integer paise accurately and rejects invalid amounts', () => {
    expect(decimalInrToPaise('1500.50')).toBe(150050);
    expect(decimalInrToPaise(250)).toBe(25000);
    expect(paiseToInrString(150050)).toBe('1500.50');
    expect(() => decimalInrToPaise('-100.00')).toThrow();
    expect(() => decimalInrToPaise('abc')).toThrow();
  });

  it('3 & 4. Verifies Razorpay checkout signature (valid vs tampered)', () => {
    const provider = new RazorpayPaymentGatewayProvider();
    const validSig = signCheckout('order_123', 'pay_456');

    expect(
      provider.verifyCheckoutSignature({
        gatewayOrderId: 'order_123',
        gatewayPaymentId: 'pay_456',
        gatewaySignature: validSig,
      })
    ).toBe(true);

    expect(
      provider.verifyCheckoutSignature({
        gatewayOrderId: 'order_123',
        gatewayPaymentId: 'pay_456',
        gatewaySignature: '0'.repeat(64),
      })
    ).toBe(false);
  });

  it('1b. Creates Razorpay order using authoritative server-side dues', async () => {
    const mockProvider: PaymentGatewayProvider = {
      providerName: 'RAZORPAY',
      isConfigured: () => true,
      getMode: () => 'test',
      getPublicKeyId: () => 'rzp_test_key_001',
      getSupportedMethods: () => ['UPI', 'DEBIT_CARD'],
      createOrder: vi.fn().mockResolvedValue({
        gatewayOrderId: 'order_rzp_001',
        amountPaise: 50000,
        currency: 'INR',
        status: 'created',
        raw: {},
      }),
      verifyCheckoutSignature: vi.fn().mockReturnValue(true),
      fetchPayment: vi.fn(),
      createRefund: vi.fn(),
      fetchRefund: vi.fn(),
      verifyWebhookSignature: vi.fn(),
    };
    setPaymentGatewayProvider(mockProvider);

    vi.spyOn(prisma.student, 'findUnique').mockResolvedValue({
      id: 'std-1',
      userId: 'usr-1',
      rollNumber: 'CS2026-001',
      user: { fullName: 'Aarav Sharma', email: 'a@b.com', phoneNumber: null },
      financialAccount: {
        id: 'sfa-1',
        generalAccountId: 'ga-1',
        generalAccount: { currentBalance: new Prisma.Decimal('500.00') },
      },
      allocations: [],
    } as any);

    vi.spyOn(prisma.fine, 'findMany').mockResolvedValue([
      { id: 'fine-1', remainingPayable: new Prisma.Decimal('500.00') } as any,
    ]);

    vi.spyOn(prisma.payment, 'create').mockResolvedValue({
      id: 'pay-local-1',
      paymentReference: 'PAY-RZP-1',
    } as any);

    vi.spyOn(prisma.payment, 'update').mockResolvedValue({
      id: 'pay-local-1',
      paymentReference: 'PAY-RZP-1',
      gatewayOrderId: 'order_rzp_001',
      status: 'PENDING',
    } as any);

    const order = await PaymentGatewayService.createPaymentOrder({
      studentId: 'std-1',
      actorUserId: 'usr-1',
    });

    expect(order.orderId).toBe('order_rzp_001');
    expect(order.amountPaise).toBe(50000);
    expect(mockProvider.createOrder).toHaveBeenCalledWith(
      expect.objectContaining({ amountPaise: 50000, currency: 'INR' })
    );
  });

  it('5, 6, 7, 8, 9 & 10. Validates orderId, amount, currency, captured state, and idempotent callback', async () => {
    const basePayment = {
      id: 'pay-1',
      paymentReference: 'PAY-1',
      studentId: 'std-1',
      amount: new Prisma.Decimal('500.00'),
      currency: 'INR',
      gatewayOrderId: 'order_valid',
      status: 'PENDING',
      metadata: { intendedFineIds: [] },
      student: {
        id: 'std-1',
        userId: 'usr-1',
        rollNumber: 'CS2026-001',
        user: { fullName: 'Aarav' },
        financialAccount: { id: 'sfa-1', generalAccountId: 'ga-student' },
        allocations: [],
      },
    };

    vi.spyOn(prisma.payment, 'findUnique').mockResolvedValue(
      basePayment as any
    );
    vi.spyOn(prisma.payment, 'update').mockResolvedValue({
      ...basePayment,
      status: 'FAILED',
    } as any);

    // 5. Wrong order ID
    await expect(
      PaymentVerificationService.verifyAndCapturePayment({
        paymentId: 'pay-1',
        gatewayOrderId: 'order_wrong',
        gatewayPaymentId: 'pay_rzp_1',
        gatewaySignature: signCheckout('order_wrong', 'pay_rzp_1'),
        actorUserId: 'usr-1',
      })
    ).rejects.toThrow(/order ID does not match/i);

    // 6. Wrong amount from gateway
    const mockProvider: PaymentGatewayProvider = {
      providerName: 'RAZORPAY',
      isConfigured: () => true,
      getMode: () => 'test',
      getPublicKeyId: () => 'rzp_test_key_001',
      getSupportedMethods: () => ['UPI'],
      createOrder: vi.fn(),
      verifyCheckoutSignature: () => true,
      fetchPayment: vi.fn().mockResolvedValue({
        gatewayPaymentId: 'pay_rzp_1',
        gatewayOrderId: 'order_valid',
        amountPaise: 10000, // Mismatch: expected 50000
        currency: 'INR',
        status: 'captured',
        method: 'upi',
        raw: {},
      }),
      createRefund: vi.fn(),
      fetchRefund: vi.fn(),
      verifyWebhookSignature: vi.fn(),
    };
    setPaymentGatewayProvider(mockProvider);

    await expect(
      PaymentVerificationService.verifyAndCapturePayment({
        paymentId: 'pay-1',
        gatewayOrderId: 'order_valid',
        gatewayPaymentId: 'pay_rzp_1',
        gatewaySignature: signCheckout('order_valid', 'pay_rzp_1'),
        actorUserId: 'usr-1',
      })
    ).rejects.toThrow(/amount mismatch/i);

    // 7. Wrong currency
    (mockProvider.fetchPayment as any).mockResolvedValueOnce({
      gatewayPaymentId: 'pay_rzp_1',
      gatewayOrderId: 'order_valid',
      amountPaise: 50000,
      currency: 'USD',
      status: 'captured',
      method: 'upi',
      raw: {},
    });

    await expect(
      PaymentVerificationService.verifyAndCapturePayment({
        paymentId: 'pay-1',
        gatewayOrderId: 'order_valid',
        gatewayPaymentId: 'pay_rzp_1',
        gatewaySignature: signCheckout('order_valid', 'pay_rzp_1'),
        actorUserId: 'usr-1',
      })
    ).rejects.toThrow(/currency mismatch/i);

    // 9. Failed payment state
    (mockProvider.fetchPayment as any).mockResolvedValueOnce({
      gatewayPaymentId: 'pay_rzp_1',
      gatewayOrderId: 'order_valid',
      amountPaise: 50000,
      currency: 'INR',
      status: 'failed',
      method: 'upi',
      raw: {},
    });

    await expect(
      PaymentVerificationService.verifyAndCapturePayment({
        paymentId: 'pay-1',
        gatewayOrderId: 'order_valid',
        gatewayPaymentId: 'pay_rzp_1',
        gatewaySignature: signCheckout('order_valid', 'pay_rzp_1'),
        actorUserId: 'usr-1',
      })
    ).rejects.toThrow(/not captured/i);

    // 10. Duplicate callback when already CAPTURED returns idempotently
    vi.spyOn(prisma.payment, 'findUnique').mockResolvedValueOnce({
      ...basePayment,
      status: 'CAPTURED',
    } as any);
    const dupRes = await PaymentVerificationService.verifyAndCapturePayment({
      paymentId: 'pay-1',
      gatewayOrderId: 'order_valid',
      gatewayPaymentId: 'pay_rzp_1',
      gatewaySignature: signCheckout('order_valid', 'pay_rzp_1'),
      actorUserId: 'usr-1',
    });
    expect(dupRes.alreadyCaptured).toBe(true);
  });

  it('8 & 23. Finalizes captured payment with balanced double-entry ledger legs', async () => {
    vi.spyOn(prisma.generalAccount, 'findFirst').mockResolvedValue({
      id: 'ga-bank',
    } as any);
    const postSpy = vi
      .spyOn(FinanceService, 'postTransaction')
      .mockResolvedValue({ id: 'tx-cap-1' } as any);

    vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => {
      const tx = {
        payment: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'pay-1',
            paymentReference: 'PAY-1',
            studentId: 'std-1',
            amount: new Prisma.Decimal('500.00'),
            status: 'PENDING',
            financialTransactionId: null,
            metadata: {},
            student: {
              id: 'std-1',
              userId: 'usr-1',
              rollNumber: 'CS2026-001',
              user: { fullName: 'Aarav' },
              financialAccount: { id: 'sfa-1', generalAccountId: 'ga-student' },
              allocations: [],
            },
          }),
          update: vi.fn().mockResolvedValue({
            id: 'pay-1',
            status: 'CAPTURED',
          }),
        },
        fine: {
          findMany: vi.fn().mockResolvedValue([]),
        },
      };
      return cb(tx);
    });

    const result = await PaymentVerificationService.finalizeCapturedPayment({
      paymentId: 'pay-1',
      gatewayPaymentId: 'pay_rzp_1',
      actorUserId: 'usr-1',
    });

    expect(result.alreadyCaptured).toBe(false);
    expect(postSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        legs: [
          expect.objectContaining({ accountId: 'ga-bank', direction: 'DEBIT' }),
          expect.objectContaining({
            accountId: 'ga-student',
            direction: 'CREDIT',
          }),
        ],
      }),
      expect.anything()
    );
  });

  it('11 & 12. Deduplicates webhooks and prevents out-of-order state regression', async () => {
    const rawBody = JSON.stringify({
      id: 'evt_dup_001',
      event: 'payment.failed',
      payload: { payment: { entity: { id: 'pay_rzp_1', order_id: 'ord_1' } } },
    });
    const sig = signWebhook(rawBody);

    // 11. Duplicate webhook already PROCESSED
    vi.spyOn(prisma.paymentWebhookEvent, 'findUnique').mockResolvedValueOnce({
      id: 'wh-1',
      processingStatus: 'PROCESSED',
    } as any);

    const dup = await PaymentWebhookService.handleRazorpayWebhook({
      rawBody,
      signature: sig,
      headerEventId: 'evt_dup_001',
    });
    expect(dup.deduplicated).toBe(true);

    // 12. Out-of-order payment.failed when payment is already CAPTURED
    vi.spyOn(prisma.paymentWebhookEvent, 'findUnique').mockResolvedValueOnce(
      null
    );
    vi.spyOn(prisma.paymentWebhookEvent, 'create').mockResolvedValueOnce({
      id: 'wh-2',
    } as any);
    vi.spyOn(prisma.paymentWebhookEvent, 'update').mockResolvedValue({
      id: 'wh-2',
      processingStatus: 'PROCESSED',
    } as any);

    const payUpdateSpy = vi.spyOn(prisma.payment, 'update');
    vi.spyOn(prisma.payment, 'findFirst').mockResolvedValueOnce({
      id: 'pay-1',
      status: 'CAPTURED',
      student: { userId: 'usr-1' },
    } as any);

    await PaymentWebhookService.handleRazorpayWebhook({
      rawBody,
      signature: sig,
      headerEventId: 'evt_out_of_order',
    });
    expect(payUpdateSpy).not.toHaveBeenCalled();
  });

  it('13, 14, 15, 16, 17, 18, 19, 20, 21, 22 & 24. Enforces full/partial refund rules, scope RBAC, reconciliation & idempotency', async () => {
    const capturedPayment = {
      id: 'pay-1',
      paymentReference: 'PAY-1',
      amount: new Prisma.Decimal('1000.00'),
      refundedAmount: new Prisma.Decimal('400.00'),
      currency: 'INR',
      status: 'PARTIALLY_REFUNDED',
      gatewayPaymentId: null, // offline/manual or mocked
      refunds: [
        {
          id: 'r-old',
          amount: new Prisma.Decimal('400.00'),
          status: 'PROCESSED',
        },
      ],
      allocations: [],
      student: {
        id: 'std-1',
        userId: 'usr-1',
        rollNumber: 'CS2026-001',
        financialAccount: { id: 'sfa-1', generalAccountId: 'ga-student' },
        user: { fullName: 'Aarav' },
        allocations: [
          {
            bed: { room: { floor: { block: { hostelId: 'hostel-A' } } } },
          },
        ],
      },
    };

    // 22. Cross-hostel refund rejection for Hostel Admin of Hostel B
    vi.spyOn(prisma.payment, 'findUnique').mockResolvedValueOnce(
      capturedPayment as any
    );
    await expect(
      RefundService.initiateRefund({
        paymentId: 'pay-1',
        refundAmount: '200.00',
        reason: 'Cross hostel test',
        actorUserId: 'admin-B',
        actorHostelId: 'hostel-B',
        isGlobalScope: false,
      })
    ).rejects.toThrow(/Cross-hostel refund denied/i);

    // 15. Refund greater than remaining refundable balance (1000 - 400 = 600 max)
    vi.spyOn(prisma.payment, 'findUnique').mockResolvedValueOnce(
      capturedPayment as any
    );
    await expect(
      RefundService.initiateRefund({
        paymentId: 'pay-1',
        refundAmount: '700.00',
        reason: 'Over refund',
        actorUserId: 'admin-A',
        actorHostelId: 'hostel-A',
        isGlobalScope: false,
      })
    ).rejects.toThrow(/exceeds remaining refundable balance/i);

    // 16. Refund on uncaptured payment
    vi.spyOn(prisma.payment, 'findUnique').mockResolvedValueOnce({
      ...capturedPayment,
      status: 'PENDING',
    } as any);
    await expect(
      RefundService.initiateRefund({
        paymentId: 'pay-1',
        refundAmount: '100.00',
        reason: 'Uncaptured test',
        actorUserId: 'super-admin',
        isGlobalScope: true,
      })
    ).rejects.toThrow(/not eligible for refund/i);

    // 17. Duplicate refund request via idempotencyKey
    vi.spyOn(prisma.paymentRefund, 'findUnique').mockResolvedValueOnce({
      id: 'rfd-existing',
      payment: capturedPayment,
    } as any);
    const idemp = await RefundService.initiateRefund({
      paymentId: 'pay-1',
      refundAmount: '200.00',
      reason: 'Idempotent retry',
      actorUserId: 'super-admin',
      isGlobalScope: true,
      idempotencyKey: 'KEY-123456',
    });
    expect(idemp).toHaveProperty('idempotentHit', true);

    // 14 & 20 & 21 & 24. Partial refund by Hostel Admin A & duplicate ledger guard
    vi.spyOn(prisma.payment, 'findUnique').mockResolvedValueOnce(
      capturedPayment as any
    );
    vi.spyOn(prisma.paymentRefund, 'create').mockResolvedValueOnce({
      id: 'rfd-new',
      refundReference: 'RFD-NEW',
      amount: new Prisma.Decimal('600.00'),
    } as any);
    vi.spyOn(prisma.generalAccount, 'findFirst').mockResolvedValue({
      id: 'ga-bank',
    } as any);
    const postTxSpy = vi
      .spyOn(FinanceService, 'postTransaction')
      .mockResolvedValue({ id: 'tx-rfd-1' } as any);

    vi.spyOn(prisma, '$transaction').mockImplementationOnce(async (cb: any) => {
      const tx = {
        paymentRefund: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'rfd-new',
            amount: new Prisma.Decimal('600.00'),
            reason: 'Remaining refund',
            status: 'INITIATED',
            financialTransactionId: null,
            initiatedByUserId: 'admin-A',
            payment: capturedPayment,
          }),
          update: vi.fn().mockResolvedValue({
            id: 'rfd-new',
            status: 'PROCESSED',
          }),
        },
        payment: {
          update: vi.fn().mockResolvedValue({
            id: 'pay-1',
            status: 'REFUNDED',
            refundedAmount: new Prisma.Decimal('1000.00'),
          }),
        },
      };
      return cb(tx);
    });

    const res = await RefundService.initiateRefund({
      paymentId: 'pay-1',
      refundAmount: '600.00',
      reason: 'Remaining refund',
      actorUserId: 'admin-A',
      actorHostelId: 'hostel-A',
      isGlobalScope: false,
    });
    expect(res.payment?.status).toBe('REFUNDED');
    expect(postTxSpy).toHaveBeenCalledTimes(1);

    // 24. Duplicate ledger posting prevention if already PROCESSED
    vi.spyOn(prisma, '$transaction').mockImplementationOnce(async (cb: any) => {
      const tx = {
        paymentRefund: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'rfd-new',
            status: 'PROCESSED',
            financialTransactionId: 'tx-rfd-1',
            payment: capturedPayment,
          }),
        },
      };
      return cb(tx);
    });
    const dupLedger = await RefundService.finalizeProcessedRefund({
      refundId: 'rfd-new',
      actorUserId: 'admin-A',
    });
    expect(dupLedger.alreadyProcessed).toBe(true);
    expect(postTxSpy).toHaveBeenCalledTimes(1);

    // 18 & 19. Pending refund reconciliation (failed state from gateway)
    const mockProv: PaymentGatewayProvider = {
      providerName: 'RAZORPAY',
      isConfigured: () => true,
      getMode: () => 'test',
      getPublicKeyId: () => 'rzp_test_key_001',
      getSupportedMethods: () => ['UPI'],
      createOrder: vi.fn(),
      verifyCheckoutSignature: vi.fn(),
      fetchPayment: vi.fn(),
      createRefund: vi.fn(),
      fetchRefund: vi.fn().mockResolvedValue({
        gatewayRefundId: 'rfnd_gw_1',
        gatewayPaymentId: 'pay_gw_1',
        amountPaise: 20000,
        currency: 'INR',
        status: 'failed',
        raw: {},
      }),
      verifyWebhookSignature: vi.fn(),
    };
    setPaymentGatewayProvider(mockProv);

    vi.spyOn(prisma.paymentRefund, 'findUnique').mockResolvedValueOnce({
      id: 'rfd-pend',
      status: 'PENDING',
      gatewayRefundId: 'rfnd_gw_1',
      paymentId: 'pay-1',
      payment: { id: 'pay-1', refundedAmount: new Prisma.Decimal('0.00') },
    } as any);
    vi.spyOn(prisma.paymentRefund, 'update').mockResolvedValueOnce({
      id: 'rfd-pend',
      status: 'FAILED',
    } as any);
    vi.spyOn(prisma.payment, 'update').mockResolvedValueOnce({
      id: 'pay-1',
      status: 'CAPTURED',
    } as any);
    vi.spyOn(prisma, '$transaction').mockResolvedValueOnce([
      { id: 'rfd-pend', status: 'FAILED' },
      { id: 'pay-1', status: 'CAPTURED' },
    ] as any);

    const recon = await RefundService.reconcilePendingRefund(
      'rfd-pend',
      'super-admin'
    );
    expect(recon.refund.status).toBe('FAILED');
  });
});
