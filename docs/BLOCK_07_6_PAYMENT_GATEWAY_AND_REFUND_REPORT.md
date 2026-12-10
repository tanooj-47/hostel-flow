# HOSTELFLOW — BLOCK 07.6 PAYMENT GATEWAY & REFUND MANAGEMENT REPORT

**Project:** HostelFlow — Smart Hostel Management Platform  
**Milestone:** Block 07.6  
**Date:** December 6, 2026  

---

## 1. Original Refund Error — Root Cause Diagnosis

Before modifying any code, the existing refund flow was traced end-to-end across frontend, API route, authorization, service layer, and database schema:

1. **Frontend Request Mismatch & Mock State ([src/app/admin/finance/page.tsx](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/admin/finance/page.tsx)):**
   - The Admin Finance page initialized a hardcoded mock payment array (`id: 'pay-001'`) rather than querying `/api/finance/payments`.
   - `handleRefund(paymentId)` sent `{ reason: 'Authorized institutional fee reversal' }` **without `refundAmount`**.
   - [src/app/api/finance/payments/[id]/refund/route.ts](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/api/finance/payments/%5Bid%5D/refund/route.ts) required `refundAmount` in `refundSchema`, causing an immediate `400 Bad Request` validation failure.
2. **Missing Hostel Scope Authorization (`route.ts`):**
   - `requireRole(request, ['SUPER_ADMIN', 'HOSTEL_ADMIN'])` verified the role but did not validate whether a `HOSTEL_ADMIN` was scoped to the payment's student's active hostel, allowing potential cross-hostel IDOR.
3. **Partial Refund State Blocking ([src/modules/finance/finance.service.ts](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/modules/finance/finance.service.ts)):**
   - `FinanceService.refundPayment()` checked `payment.status !== 'SUCCESS'`, rejecting any subsequent partial refund on a `PARTIALLY_REFUNDED` payment.
4. **Missing Durable Refund & Gateway Tracking:**
   - There was no `PaymentRefund` model, no gateway refund ID or idempotency key persistence (previously `REFUND-${payment.id}-${Date.now()}`), and `tx.fine.update` set `paymentStatus: 'PARTIALLY_PAID'` even when the entire fine allocation was reversed.

---

## 2. Fixes Implemented

- **Additive Schema ([prisma/schema.prisma](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/prisma/schema.prisma)):**
  - Extended `PaymentStatus` with `CREATED`, `AUTHORIZED`, `CAPTURED`, `REFUND_PENDING`.
  - Added `RefundStatus` (`INITIATED`, `PENDING`, `PROCESSED`, `FAILED`).
  - Added `PaymentRefund` (`payment_refunds`) and `PaymentWebhookEvent` (`payment_webhook_events`) tables plus gateway tracking columns (`gateway_provider`, `gateway_order_id`, `gateway_payment_id`, `gateway_signature`) on `payments`.
- **Service Layer ([src/modules/finance/gateway/refund.service.ts](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/modules/finance/gateway/refund.service.ts)):**
  - Enforces `HOSTEL_ADMIN` hostel scope vs `SUPER_ADMIN` global scope.
  - Allows refunds on `CAPTURED`, `SUCCESS`, `PARTIALLY_REFUNDED`, and `REFUND_PENDING` payments up to remaining refundable balance (accounting for `PROCESSED`, `PENDING`, and `INITIATED` refunds).
  - Supports idempotent retries via durable `idempotencyKey`, separates gateway initiation (`INITIATED`/`PENDING`) from finalized ledger reversal (`PROCESSED`), and restores `Fine.remainingPayable` and `Fine.paymentStatus` (`PENDING` / `PARTIALLY_PAID` / `PAID`) accurately.
  - `FinanceService.refundPayment()` delegates to `RefundService.initiateRefund()`.

---

## 3. Razorpay Gateway Architecture

Implemented under `src/modules/finance/gateway/`:

| Component | File | Responsibility |
| :--- | :--- | :--- |
| **Provider Interface & Razorpay Adapter** | [payment-gateway.provider.ts](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/modules/finance/gateway/payment-gateway.provider.ts) | Razorpay REST v1 integration, integer paise conversion, HMAC-SHA256 signature verification (`timingSafeEqual`), test/live mode enforcement. |
| **Order Service** | [payment-gateway.service.ts](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/modules/finance/gateway/payment-gateway.service.ts) | Authoritative server-side balance calculation from DB `Fine`/`StudentFinancialAccount`, local `Payment` (`CREATED` -> `PENDING`), Razorpay order creation. |
| **Verification Service** | [payment-verification.service.ts](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/modules/finance/gateway/payment-verification.service.ts) | Server-side signature, order ID, amount (paise), currency (`INR`), and captured-state verification; idempotent balanced ledger posting (`DEBIT` Bank `1200`, `CREDIT` Student AR) and `PaymentAllocation`. |
| **Refund Service** | [refund.service.ts](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/modules/finance/gateway/refund.service.ts) | Full/partial refunds, scope checks, idempotency, gateway coordination, reconciliation, and double-entry reversal (`PAYMENT_REFUND`). |
| **Webhook Service** | [payment-webhook.service.ts](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/modules/finance/gateway/payment-webhook.service.ts) | Raw-body HMAC verification, `PaymentWebhookEvent` deduplication, out-of-order protection for `payment.captured`, `payment.failed`, `order.paid`, `refund.created`, `refund.processed`, `refund.failed`. |

---

## 4. Configuration & Operational Readiness

Environment variables added to [.env.example](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/.env.example) and [src/config/env.ts](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/config/env.ts):

- `RAZORPAY_KEY_ID=`
- `RAZORPAY_KEY_SECRET=`
- `RAZORPAY_WEBHOOK_SECRET=`
- `PAYMENT_GATEWAY_MODE=test` (`test` | `live`)

### Webhook Configuration Instructions
1. In the Razorpay Dashboard, configure a webhook pointing to `POST https://<your-domain>/api/finance/webhooks/razorpay`.
2. Subscribe to `payment.captured`, `payment.failed`, `order.paid`, `refund.created`, `refund.processed`, and `refund.failed`.
3. Set `RAZORPAY_WEBHOOK_SECRET` in `.env` (server-side only).

### Implementation vs External Configuration Status
- **Implemented & Automated-Tested:** Order creation, signature verification, amount/currency validation, webhook deduplication & out-of-order protection, full/partial refunds, ledger balancing, scope RBAC (with mocked gateway provider & test-mode signatures).
- **Externally Configured (Pending Real Merchant Credentials):** Live Razorpay merchant settlement and live webhook delivery require real `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` in `.env`.
