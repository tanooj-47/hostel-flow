import crypto from 'crypto';
import { env } from '@/config/env';
import { AppError } from '@/lib/errors';

export interface CreateGatewayOrderInput {
  amountPaise: number;
  currency: 'INR';
  receipt: string;
  notes?: Record<string, string>;
}

export interface CreateGatewayOrderResult {
  gatewayOrderId: string;
  amountPaise: number;
  currency: string;
  status: string;
  raw: Record<string, unknown>;
}

export interface VerifyCheckoutSignatureInput {
  gatewayOrderId: string;
  gatewayPaymentId: string;
  gatewaySignature: string;
}

export interface GatewayPaymentDetails {
  gatewayPaymentId: string;
  gatewayOrderId: string | null;
  amountPaise: number;
  currency: string;
  status: 'created' | 'authorized' | 'captured' | 'refunded' | 'failed';
  method: string | null;
  raw: Record<string, unknown>;
}

export interface CreateGatewayRefundInput {
  gatewayPaymentId: string;
  amountPaise: number;
  notes?: Record<string, string>;
  receipt: string;
  idempotencyKey: string;
}

export interface GatewayRefundResult {
  gatewayRefundId: string;
  gatewayPaymentId: string;
  amountPaise: number;
  currency: string;
  status: 'pending' | 'processed' | 'failed';
  raw: Record<string, unknown>;
}

export interface PaymentGatewayProvider {
  readonly providerName: string;
  isConfigured(): boolean;
  getMode(): 'test' | 'live';
  getPublicKeyId(): string;
  getSupportedMethods(): string[];
  createOrder(
    input: CreateGatewayOrderInput
  ): Promise<CreateGatewayOrderResult>;
  verifyCheckoutSignature(input: VerifyCheckoutSignatureInput): boolean;
  fetchPayment(gatewayPaymentId: string): Promise<GatewayPaymentDetails>;
  createRefund(input: CreateGatewayRefundInput): Promise<GatewayRefundResult>;
  fetchRefund(gatewayRefundId: string): Promise<GatewayRefundResult>;
  verifyWebhookSignature(rawBody: string | Buffer, signature: string): boolean;
}

/**
 * Converts a decimal INR amount (string or number) to integer paise without floating-point drift.
 */
export function decimalInrToPaise(amount: string | number): number {
  const str =
    typeof amount === 'number' ? amount.toFixed(2) : String(amount).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(str)) {
    throw AppError.badRequest('Invalid INR monetary amount format');
  }
  const [whole, frac = ''] = str.split('.');
  const paddedFrac = (frac + '00').slice(0, 2);
  return Number(whole) * 100 + Number(paddedFrac);
}

/**
 * Converts integer paise to a canonical 2-decimal INR string for Prisma Decimal.
 */
export function paiseToInrString(paise: number): string {
  if (!Number.isInteger(paise) || paise < 0) {
    throw AppError.badRequest('Invalid integer paise value');
  }
  const whole = Math.floor(paise / 100);
  const rem = paise % 100;
  return `${whole}.${String(rem).padStart(2, '0')}`;
}

export class RazorpayPaymentGatewayProvider implements PaymentGatewayProvider {
  readonly providerName = 'RAZORPAY';
  private readonly baseUrl = 'https://api.razorpay.com/v1';

  private getKeyId(): string {
    return env.RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID || '';
  }

  private getKeySecret(): string {
    return env.RAZORPAY_KEY_SECRET || process.env.RAZORPAY_KEY_SECRET || '';
  }

  private getWebhookSecret(): string {
    return (
      env.RAZORPAY_WEBHOOK_SECRET || process.env.RAZORPAY_WEBHOOK_SECRET || ''
    );
  }

  getMode(): 'test' | 'live' {
    const mode = process.env.PAYMENT_GATEWAY_MODE || env.PAYMENT_GATEWAY_MODE;
    return mode === 'live' ? 'live' : 'test';
  }

  isConfigured(): boolean {
    const keyId = this.getKeyId();
    const keySecret = this.getKeySecret();
    if (!keyId || !keySecret) return false;
    if (this.getMode() === 'live' && keyId.startsWith('rzp_test_')) {
      return false;
    }
    return true;
  }

  getPublicKeyId(): string {
    return this.getKeyId();
  }

  getSupportedMethods(): string[] {
    return ['UPI', 'DEBIT_CARD', 'CREDIT_CARD', 'NET_BANKING', 'WALLET'];
  }

  private assertConfigured(): void {
    if (!this.isConfigured()) {
      throw new AppError(
        'Razorpay gateway credentials are not configured for the active mode. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.',
        'PAYMENT_GATEWAY_NOT_CONFIGURED',
        503
      );
    }
  }

  private getAuthHeader(): string {
    const token = Buffer.from(
      `${this.getKeyId()}:${this.getKeySecret()}`
    ).toString('base64');
    return `Basic ${token}`;
  }

  private async request<T>(
    path: string,
    init: RequestInit & { headers?: Record<string, string> }
  ): Promise<T> {
    this.assertConfigured();
    const response = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        Authorization: this.getAuthHeader(),
        'Content-Type': 'application/json',
        ...(init.headers || {}),
      },
    });

    const data = (await response.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    if (!response.ok) {
      const errObj = (data.error as Record<string, unknown> | undefined) || {};
      const desc =
        typeof errObj.description === 'string'
          ? errObj.description
          : `Razorpay API error (${response.status})`;
      throw new AppError(
        desc,
        'GATEWAY_API_ERROR',
        response.status >= 500 ? 502 : 400
      );
    }
    return data as T;
  }

  async createOrder(
    input: CreateGatewayOrderInput
  ): Promise<CreateGatewayOrderResult> {
    if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0) {
      throw AppError.badRequest(
        'Order amount in paise must be a positive integer'
      );
    }

    const res = await this.request<Record<string, unknown>>('/orders', {
      method: 'POST',
      body: JSON.stringify({
        amount: input.amountPaise,
        currency: input.currency,
        receipt: input.receipt,
        notes: input.notes || {},
      }),
    });

    return {
      gatewayOrderId: String(res.id),
      amountPaise: Number(res.amount),
      currency: String(res.currency || 'INR'),
      status: String(res.status || 'created'),
      raw: res,
    };
  }

  verifyCheckoutSignature(input: VerifyCheckoutSignatureInput): boolean {
    const secret = this.getKeySecret();
    if (
      !secret ||
      !input.gatewayOrderId ||
      !input.gatewayPaymentId ||
      !input.gatewaySignature
    ) {
      return false;
    }
    const expected = crypto
      .createHmac('sha256', secret)
      .update(`${input.gatewayOrderId}|${input.gatewayPaymentId}`)
      .digest('hex');

    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(input.gatewaySignature, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  async fetchPayment(gatewayPaymentId: string): Promise<GatewayPaymentDetails> {
    const res = await this.request<Record<string, unknown>>(
      `/payments/${encodeURIComponent(gatewayPaymentId)}`,
      { method: 'GET' }
    );

    return {
      gatewayPaymentId: String(res.id),
      gatewayOrderId: res.order_id ? String(res.order_id) : null,
      amountPaise: Number(res.amount),
      currency: String(res.currency || 'INR'),
      status: String(
        res.status || 'created'
      ) as GatewayPaymentDetails['status'],
      method: res.method ? String(res.method) : null,
      raw: res,
    };
  }

  async createRefund(
    input: CreateGatewayRefundInput
  ): Promise<GatewayRefundResult> {
    if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0) {
      throw AppError.badRequest(
        'Refund amount in paise must be a positive integer'
      );
    }

    const res = await this.request<Record<string, unknown>>(
      `/payments/${encodeURIComponent(input.gatewayPaymentId)}/refund`,
      {
        method: 'POST',
        headers: {
          'X-Razorpay-Idempotency-Key': input.idempotencyKey,
        },
        body: JSON.stringify({
          amount: input.amountPaise,
          speed: 'normal',
          receipt: input.receipt,
          notes: input.notes || {},
        }),
      }
    );

    return {
      gatewayRefundId: String(res.id),
      gatewayPaymentId: String(res.payment_id || input.gatewayPaymentId),
      amountPaise: Number(res.amount),
      currency: String(res.currency || 'INR'),
      status: String(res.status || 'pending') as GatewayRefundResult['status'],
      raw: res,
    };
  }

  async fetchRefund(gatewayRefundId: string): Promise<GatewayRefundResult> {
    const res = await this.request<Record<string, unknown>>(
      `/refunds/${encodeURIComponent(gatewayRefundId)}`,
      { method: 'GET' }
    );

    return {
      gatewayRefundId: String(res.id),
      gatewayPaymentId: String(res.payment_id || ''),
      amountPaise: Number(res.amount),
      currency: String(res.currency || 'INR'),
      status: String(res.status || 'pending') as GatewayRefundResult['status'],
      raw: res,
    };
  }

  verifyWebhookSignature(rawBody: string | Buffer, signature: string): boolean {
    const secret = this.getWebhookSecret();
    if (!secret || !signature) return false;

    const expected = crypto
      .createHmac('sha256', secret)
      .update(rawBody)
      .digest('hex');

    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(signature, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }
}

let activeProvider: PaymentGatewayProvider =
  new RazorpayPaymentGatewayProvider();

export function getPaymentGatewayProvider(): PaymentGatewayProvider {
  return activeProvider;
}

export function setPaymentGatewayProvider(
  provider: PaymentGatewayProvider
): void {
  activeProvider = provider;
}
