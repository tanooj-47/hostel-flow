# Block 04 — Known Limitations & Architectural Non-Goals

**Product:** HostelFlow — Smart Hostel Management Platform  
**Descriptor:** Smart Hostel Management Platform  
**Tagline:** Manage. Monitor. Simplify.  
**Repository:** `C:\Users\TANOOJ\OneDrive\Desktop\Smart Hostel`  
**Phase:** Block 04 — Backend Service Architecture, Business Logic & Domain Integration  

---

## 1. Executive Overview

Block 04 delivers the complete backend service architecture, domain logic, cryptographic security, authorization guards, API route handlers, and transaction-safe domain event dispatching for the HostelFlow modular monolith.

This document explicitly defines the boundaries, architectural non-goals, hardware simulation models, and future production scaling considerations for Block 04.

---

## 2. Explicit Non-Goals of Block 04

The following capabilities are deliberately excluded from Block 04 and are scheduled for subsequent implementation blocks or production infrastructure provisioning:

| Capability | Current Status in Block 04 | Target Milestone / Resolution |
|---|---|---|
| **Frontend UI Pages & Component Views** | Fully decoupled; API Route Handlers and backend services are complete with JSON contracts. | Block 05 (Frontend Application, Student/Staff Portals, Mobile Responsive Views). |
| **Physical Biometric & Turnstile Drivers** | Simulated via authenticated REST scan endpoints (`/api/movements/scan`, `/api/movements/sync`). | Edge Device Integration Phase / Hardware Turnstile Firmware integration. |
| **Live Bank Payment Gateway Webhooks** | Financial ledger and payment allocation logic accept standard payment payloads; live gateway webhooks (Razorpay / PayU / Stripe) are stubbed with secure signature hooks. | Block 06 (Payment Gateway Integration & Webhook Verification). |
| **Third-Party SMS & WhatsApp Gateways** | Notification system queues messages and enforces emergency safeguards; actual delivery channels mock outbound Twilio/Gupshup SMS delivery. | Production Notification Worker Deployment. |
| **Email SMTP Connection Pools** | Templates and rendered HTML/text payloads are generated; direct SMTP socket pooling is abstracted via delivery job status. | Cloud SMTP Service (AWS SES / SendGrid / Resend) provisioning. |
| **Native Mobile App Push (APNs / FCM)** | Notification records include device token schemas, ready for FCM/APNs push triggers. | Native Mobile App Development Milestone. |

---

## 3. Edge Device Synchronization: Simulation vs. Production Architecture

### 3.1 Block 04 Implementation (Edge Simulation)
- The gate movement module provides `/api/movements/sync` accepting batches of offline scans recorded by gate devices during network interruptions.
- Offline scans are validated against cryptographic token signatures (Ed25519) and checked for idempotency using `sync_batch_id` and scan record identifiers.
- Clocks on offline devices are tracked via `device_timestamp` with server reconciliation against `Asia/Kolkata` bounds.

### 3.2 Production Deployment Requirements for Physical Gate Edge Terminals
For production deployments on physical gate Raspberry Pi / Android terminals or smart turnstiles:
1. **Local SQLite / Embedded Storage:** Edge terminals must maintain an encrypted local SQLite database storing public keys and revokable student credentials.
2. **Local Cryptographic Verification:** Offline terminals must verify Ed25519 digital signatures and AES-GCM payloads locally without requiring a database query to the central server.
3. **Local Replay Cache:** Edge hardware must maintain a rolling local Bloom filter or fast SQLite index of scanned nonces/JTI identifiers within the credential lifetime (e.g., 5 minutes) to prevent replay attacks during offline operation.
4. **Hardware Tamper Resistance:** The terminal's device signing key must be stored in a Hardware Security Module (HSM) or secure enclave (TPM 2.0).

---

## 4. Scalability & Architectural Evolution Considerations

### 4.1 In-Memory Event Dispatching vs. Distributed Message Broker
- **Current State:** Block 04 implements a transaction-aware `EventBus` (`src/lib/events/event-bus.ts`) that executes listeners in-process within the Next.js runtime.
- **Production Scale Consideration:** In multi-instance or serverless container deployments, cross-service events should be published to a durable message broker (such as Apache Kafka, RabbitMQ, or AWS SQS) to decouple long-running reporting or heavy batch notification tasks from user-facing HTTP request-response cycles.

### 4.2 Distributed Caching for Dynamic QR Code Replay Prevention
- **Current State:** Active nonces and token replay validation rely on database unique constraints and indexed lookups on `gate_movements` and `qr_scan_logs`.
- **Production Scale Consideration:** For high-throughput gate movement (e.g., 5,000 students exiting during evening roll-call in a 15-minute window), an in-memory Redis cluster should be deployed as a high-speed write-ahead cache for QR nonce tracking with TTL matching the 5-minute QR validity window.

### 4.3 Database Partitioning & Archival
- **High-Volume Tables:**
  - `gate_movements`
  - `qr_scan_logs`
  - `meal_redemptions`
  - `audit_logs`
- **Future Production Strategy:** Implement PostgreSQL native range partitioning by month (`created_at`) on `gate_movements` and `audit_logs` to maintain query performance as historical records exceed millions of rows.

---

## 5. Security Invariant Boundaries

The system strictly enforces the following non-negotiable boundaries implemented in Block 04:
1. **Append-Only Immutability:** Audit logs and double-entry ledger journals cannot be updated or deleted via services or APIs.
2. **Hostel-Wide Mess Redemption:** A student is strictly prevented from redeeming duplicate meals of the same type on the same date across any mess within the assigned hostel.
3. **Balanced General Ledger:** Every financial posting must sum debits and credits to exactly zero before persistence.
4. **Same-Day Allocation Contiguity:** Hostel transfers cleanly end on day $D-1$ and start on day $D$, maintaining uninterrupted, non-overlapping occupancy records.
