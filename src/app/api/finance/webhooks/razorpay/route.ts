import { NextRequest, NextResponse } from 'next/server';
import { PaymentWebhookService } from '@/modules/finance/gateway/payment-webhook.service';
import { formatErrorResponse } from '@/lib/errors';

export async function POST(request: NextRequest) {
  try {
    const rawBody = Buffer.from(await request.arrayBuffer());
    const signature = request.headers.get('x-razorpay-signature') || '';
    const headerEventId = request.headers.get('x-razorpay-event-id');

    const result = await PaymentWebhookService.handleRazorpayWebhook({
      rawBody,
      signature,
      headerEventId,
    });

    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
