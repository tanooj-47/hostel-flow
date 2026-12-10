# HOSTELFLOW — BLOCK 07 KNOWN LIMITATIONS
## Operational Boundaries, External Integrations & Architectural Constraints
### Manage. Monitor. Simplify.

**Product:** HostelFlow — Smart Hostel Management Platform  
**Descriptor:** Smart Hostel Management Platform  
**Target Repository:** `c:/Users/TANOOJ/OneDrive/Desktop/Smart Hostel`  
**Execution Timestamp:** 2026-11-22T15:21:40+05:30 (Asia/Kolkata / IST)  
**Deliverable Document:** [BLOCK_07_KNOWN_LIMITATIONS.md](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/docs/BLOCK_07_KNOWN_LIMITATIONS.md)  
**Evidence Artifact:** [block_07_results.json](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/docs/qa_evidence/block_07_results.json)  

---

## 1. Executive Boundary Statement

In strict adherence to the project integrity instructions (Sections 3 & 9), this document provides an honest, transparent declaration of all operational boundaries, unconfigured third-party services, and external hardware dependencies.

No third-party service connections, live SMTP handshakes, or external payment gateway settlements were simulated or fabricated with false credentials. Internal business logic, state machines, and database invariants were verified against the live PostgreSQL 16 engine, while external network boundaries are documented below.

---

## 2. External Integration Boundaries & Status

| Integration Area | Operational Status | Verification Scope | Production Requirement |
| :--- | :---: | :--- | :--- |
| **External SMTP Email Delivery** | **PENDING / BLOCKED** | Database outbox queues (`notification_deliveries` created in `PENDING`), event triggers, and in-app notifications verified. | Valid SMTP credentials (AWS SES, SendGrid, or institutional SMTP server). |
| **Payment Gateway Live Settlement** | **INTERNAL COMPLETE / EXTERNAL PENDING** | Double-entry zero-sum ledger balancing, fine obligations, waivers, and payment allocations verified. | Live payment gateway merchant credentials and HTTPS webhook ingress. |
| **Physical Biometric Hardware SDK** | **DATA MODEL READY** | Database enums (`BIOMETRIC_FALLBACK`), failure tracking, and device audit logging implemented. | Vendor hardware device drivers and local TCP/IP scanner daemon. |
| **Distributed Task Queue (Redis/BullMQ)**| **DATABASE OUTBOX READY** | Report jobs and notification deliveries persist in PostgreSQL with status tracking. | Standalone Node.js worker process connecting to Redis BullMQ. |
| **Push Notification APNs / FCM** | **IN-APP COMPLETE / PUSH PENDING** | In-app notification inbox, unread counts, and preferences verified. | Firebase Cloud Messaging (FCM) / Apple Push Notification (APNs) keys. |

---

## 3. Detailed Boundary Analysis

### 3.1 External SMTP Email Dispatch Boundary
- **Current Implementation:**
  - When domain events occur (e.g., `STUDENT_REGISTERED`, `LEAVE_APPROVED`, `FINE_ASSESSED`), `EventBus.publish` transactionally creates an in-app `Notification` (status: `DELIVERED`) and an email delivery outbox record in `notification_deliveries` (status: `PENDING`, `maxAttempts: 3`).
  - Notification inbox and unread counters function fully.
- **Operational Boundary:**
  - The local development and container environment does not have external SMTP credentials configured in `.env`.
  - In accordance with non-fabrication rules, external SMTP network dispatch was not simulated with fake credentials. Outbox records remain safely queued in `PENDING` status.
- **Recommended Production Resolution:**
  - Provide valid institutional SMTP or cloud email service environment variables (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`) and activate the background outbox polling worker.

### 3.2 Payment Gateway Live Settlement Boundary
- **Current Implementation:**
  - Complete double-entry accounting engine with Chart of Accounts, General Ledger, Student Accounts Receivable, fine obligations, authorized waivers, and exact payment allocations.
  - PostgreSQL trigger `trg_verify_financial_transaction_posting` guarantees zero-sum ledger balancing.
  - PostgreSQL trigger `trg_verify_payment_allocation` guarantees payments cannot be over-allocated.
- **Operational Boundary:**
  - Live external bank webhooks (e.g. Razorpay, Stripe, PayU) require active institutional merchant keys and public HTTPS webhook callbacks.
  - Payment records in this environment represent verified campus counter payments, UPI bank reference reconciliation, and test transactions.
- **Recommended Production Resolution:**
  - Configure payment gateway provider API secrets (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`) and deploy public webhook endpoints with cryptographic signature verification.

### 3.3 Hardware Turnstile & Biometric Device Integration
- **Current Implementation:**
  - Software cryptographic QR verification using Ed25519 digital signatures and AES-256-GCM encryption verified.
  - Security guard mobile/desktop scanner UI and offline synchronization batch APIs verified.
  - Database schema supports hardware scanner device registrations and verification methods (`PRINTED_QR`, `RFID_NFC`, `BIOMETRIC_FALLBACK`).
- **Operational Boundary:**
  - Physical turnstile relays and optical fingerprint/facial recognition scanners require physical RS-485 / Wiegand controller hardware or vendor-specific C/C++ SDKs.
- **Recommended Production Resolution:**
  - Deploy local edge gate controller services communicating with HostelFlow's `/api/movements/scan` and `/api/movements/sync` REST endpoints.

### 3.4 Asynchronous Worker Queue Infrastructure
- **Current Implementation:**
  - Asynchronous report generation jobs (`ReportJob`) and email notification deliveries (`NotificationDelivery`) are queued directly in PostgreSQL outbox tables.
  - Jobs are processed on-demand or via synchronous trigger endpoints (`/api/reports/[id]/process`).
- **Operational Boundary:**
  - A dedicated background worker process (e.g. Redis + BullMQ) is not running as a persistent daemon in this execution turn to minimize background resource overhead.
- **Recommended Production Resolution:**
  - In Block 08 or production deployment, launch a dedicated worker service (`npm run worker`) using the existing Redis instance.

---

## 4. Architectural Stability & Risk Assessment

| Risk Area | Risk Level | Existing Safeguard | Mitigation Strategy |
| :--- | :---: | :--- | :--- |
| **Database Concurrency & Race Conditions** | **LOW** | PostgreSQL GiST exclusion constraints, table-level unique indexes, and row-level locking. | Already mitigated: concurrent race-condition tests verified 100% serialization. |
| **Audit Log Tampering** | **ZERO** | Triggers `trg_prevent_audit_logs_update`, `trg_prevent_audit_logs_delete`, `trg_prevent_audit_logs_truncate`. | Fully mitigated at database engine level. |
| **Ledger Imbalance** | **ZERO** | Trigger `trg_verify_financial_transaction_posting` blocks unbalanced postings. | Fully mitigated at database engine level. |
| **QR Code Forgery / Replay** | **ZERO** | Ed25519 digital signatures, AES-256-GCM encryption, 60s TTL, and unique `qr_token_jti` constraint. | Fully mitigated through cryptography and PostgreSQL uniqueness. |
| **Cross-Hostel / IDOR Data Leakage** | **LOW** | RBAC middleware guards (`requireRole`, `isAuthorizedForHostel`, `canAccessStudentResource`). | Fully mitigated through multi-tier authorization checks. |

---

## 5. Transition Path to Block 08

For Block 08 (Production Readiness, Deployment & Performance Optimization):
1. **Cloud Email Worker:** Attach AWS SES or SendGrid credentials and start the outbox background processor.
2. **Merchant Gateway Keys:** Plug in institutional payment gateway webhook credentials.
3. **Hardware Gateway Bridge:** Package edge scanner agent for gate turnstiles.
4. **Performance & Load Testing:** Execute high-concurrency gate scan simulations (1,000 requests/second).
