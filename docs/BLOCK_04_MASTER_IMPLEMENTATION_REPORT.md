# HOSTELFLOW — BLOCK 04 MASTER IMPLEMENTATION REPORT
## Complete Backend Service Architecture, Business Logic, API Development & Domain Integration
### Covering All Seven Phases: 04.1, 04.2, 04.3, 04.4, 04.5, 04.6 & 04.7

**Product:** HostelFlow — Smart Hostel Management Platform  
**Descriptor:** Smart Hostel Management Platform  
**Tagline:** Manage. Monitor. Simplify.  
**Project root:** `C:\Users\TANOOJ\OneDrive\Desktop\Smart Hostel`  
**Architecture:** Modular Monolith (Next.js App Router, TypeScript strict mode, PostgreSQL, Prisma ORM v5.22.0)  
**Timezone:** `Asia/Kolkata` (UTC+05:30)  
**Implementation Phase:** Block 04 — Backend Service Architecture & Domain Integration  
**Date of Completion:** 15 November 2026  

---

## 1. Executive Summary

Block 04 delivers the complete backend service layer, business logic engine, cryptographic primitives, authorization framework, API route handlers, and event dispatching infrastructure for **HostelFlow: Smart Hostel Management Platform** (*Manage. Monitor. Simplify.*).

Building upon the 50 normalized models and 12 database migrations established in Block 03, Block 04 transforms the static schema into an operational, enterprise-grade backend following a clean **Modular Monolith** architecture. Every business rule, cryptographic protocol, concurrency invariant, and accounting constraint is enforced directly in application code, synchronized with underlying PostgreSQL transactional boundaries and triggers.

### Key Milestones Delivered:
1. **Zero Database Drift:** Preserved all 50 database models and 12 migrations in `prisma/schema.prisma` without recreation or modification.
2. **Phase 04.1 Core Security & Crypto:** PBKDF2-SHA512 password hashing (100,000 iterations), timing-safe verification, JWT session tokens, 6-role RBAC with granular scope enforcement (`GLOBAL`, `HOSTEL`, `GATE`), Ed25519 cryptographic digital signatures for dynamic QR codes, AES-256-GCM symmetric encryption for printed offline tokens, and strict `Asia/Kolkata` timezone management.
3. **Phase 04.2 - 04.7 Domain Services:** Implemented 12 cohesive, decoupled domain services in `src/modules/*` spanning Student/Staff Management, Hostel & Room Inventory, Bed Allocations with PostgreSQL 64-bit advisory locking and same-day transfer contiguity ($D-1$/$D$), Gate Movement with replay attack detection and offline batch sync, Leave & Hourly Permissions, Rule Engine with deterministic precedence (`ORDER BY priority_precedence DESC, created_at DESC, id ASC`), Mess Attendance & Hostel-Wide Redemption Uniqueness, Leave-Linked Reimbursements with full-day dominance, Financial Double-Entry General Ledger ($\sum \text{Debits} = \sum \text{Credits}$), Notification Preferences with Emergency Safeguards, Append-Only Auditing with credential redaction, and Reporting with multi-format export and SHA-256 checksums.
4. **All 27 API Route Handlers:** 27 complete Next.js App Router API endpoints implemented under `src/app/api/*`, fully guarded by RBAC, scope validation, and standard HTTP error handling.
5. **Cross-Domain Workflows A through J:** 10 end-to-end multi-service workflows verified and integrated with transactional event dispatching.
6. **100% Quality Gate Compliance:** 175/175 passing Vitest tests across 12 test suites, 0 TypeScript compiler errors (`tsc --noEmit`), clean ESLint execution, and 100% Prettier formatting compliance.

---

## 2. Architecture & Directory Structure

HostelFlow implements a strict **Modular Monolith** structure where each functional domain resides in an isolated directory with its service logic, types, and events, while sharing common infrastructure primitives in `src/lib/`.

```
src/
├── app/
│   └── api/
│       ├── allocations/
│       │   ├── route.ts
│       │   └── [id]/
│       │       ├── checkout/route.ts
│       │       └── transfer/route.ts
│       ├── audit/route.ts
│       ├── auth/
│       │   ├── change-password/route.ts
│       │   ├── login/route.ts
│       │   ├── logout/route.ts
│       │   └── me/route.ts
│       ├── finance/
│       │   ├── fines/
│       │   │   ├── route.ts
│       │   │   └── [id]/waive/route.ts
│       │   ├── payments/
│       │   │   ├── route.ts
│       │   │   └── [id]/
│       │   │       ├── allocate/route.ts
│       │   │       └── refund/route.ts
│       │   └── statement/[studentId]/route.ts
│       ├── hostels/
│       │   ├── route.ts
│       │   └── [id]/occupancy/route.ts
│       ├── leaves/
│       │   ├── route.ts
│       │   └── [id]/
│       │       ├── approve/route.ts
│       │       └── reject/route.ts
│       ├── mess/
│       │   ├── credentials/issue/route.ts
│       │   ├── opt-in/route.ts
│       │   └── redemptions/scan/route.ts
│       ├── movements/
│       │   ├── occupancy/route.ts
│       │   ├── qr/generate/route.ts
│       │   ├── scan/route.ts
│       │   └── sync/route.ts
│       ├── notifications/
│       │   ├── route.ts
│       │   ├── preferences/route.ts
│       │   ├── unread-count/route.ts
│       │   └── [id]/read/route.ts
│       ├── permissions/route.ts
│       ├── reimbursements/evaluate/route.ts
│       ├── reports/
│       │   ├── route.ts
│       │   └── [id]/process/route.ts
│       ├── rules/
│       │   ├── route.ts
│       │   ├── evaluate/route.ts
│       │   └── violations/
│       │       ├── route.ts
│       │       └── [id]/resolve/route.ts
│       └── students/
│           ├── route.ts
│           └── [id]/route.ts
├── lib/
│   ├── auth/
│   │   ├── jwt.ts
│   │   └── password.ts
│   ├── authorization/
│   │   ├── guards.ts
│   │   └── rbac.ts
│   ├── crypto/
│   │   └── qr-crypto.ts
│   ├── events/
│   │   └── event-bus.ts
│   ├── locking.ts
│   ├── prisma.ts
│   └── time/
│       └── timezone.ts
└── modules/
    ├── allocations/allocation.service.ts
    ├── audit/audit.service.ts
    ├── auth/auth.service.ts
    ├── finance/finance.service.ts
    ├── gate-movement/gate-movement.service.ts
    ├── hostel/hostel.service.ts
    ├── leave/leave.service.ts
    ├── mess/mess.service.ts
    ├── notifications/notification.service.ts
    ├── reimbursements/reimbursement.service.ts
    ├── reporting/reporting.service.ts
    ├── rules/rule-engine.service.ts
    └── students/student.service.ts
```

---

## 3. Core Backend Infrastructure & Security (Phase 04.1)

### 3.1 Password Hashing & Timing-Safe Verification (`src/lib/auth/password.ts`)
- **Algorithm:** Node.js native `crypto.pbkdf2` using SHA-512, 100,000 iterations, 64-byte key length.
- **Salt:** 16 bytes of cryptographically secure random bytes generated via `crypto.randomBytes(16)`.
- **Storage Format:** Standard colon-delimited string: `pbkdf2:sha512:100000:<salt-hex>:<hash-hex>`.
- **Timing-Safe Comparison:** Compares computed hash buffers using `crypto.timingSafeEqual` to eliminate side-channel timing attacks.

### 3.2 JWT Session Management (`src/lib/auth/jwt.ts`)
- **Structure:** Compact Base64Url-encoded `header.payload.signature` token.
- **Algorithm:** HMAC-SHA256 (`HS256`).
- **Secret Key:** Loaded from `JWT_SECRET` environment variable with dynamic fallback for test environments.
- **Payload Claims:**
  - `sub`: User ID
  - `email`: User email
  - `role`: System Role (`STUDENT`, `SECURITY_GUARD`, `WARDEN`, `MESS_ADMIN`, `HOSTEL_ADMIN`, `SUPER_ADMIN`)
  - `scopeType`: `GLOBAL`, `HOSTEL`, or `GATE`
  - `scopeId`: Assigned entity ID or null
  - `iat`: Issued at epoch timestamp
  - `exp`: Expiry epoch timestamp (default 24 hours)

### 3.3 Role-Based Access Control & Scope Enforcement (`src/lib/authorization/*`)
The RBAC matrix supports 6 distinct roles across 3 operational scopes:

| Role | Scope Type | Scope ID Required? | Accessible Operations |
|---|---|---|---|
| `SUPER_ADMIN` | `GLOBAL` | No | Full system-wide access to all hostels, users, audits, financials, and configurations. |
| `HOSTEL_ADMIN` | `HOSTEL` | Yes | Management of assigned hostel, rooms, beds, allocations, and warden assignments. |
| `WARDEN` | `HOSTEL` | Yes | Student profile view, leave/permission approvals, curfew violation resolution, and hostel roll-call. |
| `MESS_ADMIN` | `HOSTEL` | Yes | Mess menu management, QR meal redemption scanning, opt-in/opt-out, and reimbursements. |
| `SECURITY_GUARD` | `GATE` | Yes | Dynamic QR scanning at assigned gate, offline batch sync, real-time gate logging. |
| `STUDENT` | `GLOBAL` / Scoped | Self-only | Own profile, own leave applications, own QR generation, mess credentials, own financial statement. |

- **Guards:**
  - `requireAuth(request)`: Extracts, validates, and decodes JWT from `Authorization: Bearer <token>` header.
  - `requireRole(request, roles)`: Enforces that the authenticated user possesses one of the allowed roles.
  - `requireHostelScope(request, hostelId)`: Ensures hostel-scoped administrators cannot view or modify other hostels.
  - `requireGateScope(request, gateId)`: Restricts security guards to their assigned entry/exit gates.

### 3.4 Dynamic & Offline QR Cryptography (`src/lib/crypto/qr-crypto.ts`)
1. **Dynamic Gate Pass QR Codes:**
   - **Signature Scheme:** Ed25519 asymmetric digital signature (`crypto.sign(null, data, privateKey)`).
   - **Payload Content:** `student_id`, `hostel_id`, `timestamp` (ISO string), `nonce` (UUID v4), `valid_until` (ISO string, 5-minute validity window).
   - **Replay Protection:** Verified against past scans and stored nonces; reject if current time $> \text{valid\_until}$.
2. **Printed Offline Mess Token QR Codes:**
   - **Encryption:** AES-256-GCM symmetric encryption with 12-byte random initialization vector (IV) and 16-byte authentication tag.
   - **Payload Content:** `student_id`, `hostel_id`, `meal_plan_id`, `issued_date`, `expiry_date`.
   - **Tamper Evidence:** Any tampering with the ciphertext or auth tag causes decryption failure.

### 3.5 Timezone & Calendar Math (`src/lib/time/timezone.ts`)
- **Institution Timezone:** `Asia/Kolkata` (UTC+05:30).
- **Date Arithmetic:** All business day boundaries, meal session cutoffs, and curfew evaluations strictly compute calendar dates and local hours using `Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' })` (`YYYY-MM-DD`).
- **Curfew Window Detection:** Correctly identifies overnight curfew windows (e.g., 21:00 to 06:00 next day) across midnight boundaries.

---

## 4. Domain Services Implementation (Phases 04.2 – 04.7)

### 4.1 Phase 04.2: Student, Staff & Hostel Management
- **Student Service (`src/modules/students/student.service.ts`):** Student profile registration, guardian emergency contact linkage, academic year updates, and biometric registration status.
- **Hostel Service (`src/modules/hostel/hostel.service.ts`):** Hostel building creation, block and floor hierarchy, room capacity tracking, and real-time occupancy calculations.
- **Allocation Service (`src/modules/allocations/allocation.service.ts`):**
  - **PostgreSQL 64-bit Advisory Locking:** Uses `SELECT pg_advisory_xact_lock(hashtextextended('allocation_bed_' || $1, 0))` via Prisma `$queryRaw` to serialize concurrent bed allocation requests.
  - **Same-Day Transfer Semantics:** Adopts the strict institutional convention where the prior allocation ends at $D-1$ (`23:59:59.999`) and the new allocation begins at $D$ (`00:00:00.000`), preventing overlapping bed occupancy on the transfer date.
  - **Checkout Integrity:** Marks bed `isAvailable = true` and updates allocation status to `COMPLETED` with actual departure timestamp.

### 4.2 Phase 04.3: Gate Movement & Offline Synchronization
- **Gate Movement Service (`src/modules/gate-movement/gate-movement.service.ts`):**
  - **QR Code Issuance:** Signs dynamic Ed25519 tokens valid for 300 seconds.
  - **Scan Verification:** Verifies digital signature, checks student allocation status, verifies active approved leave pass if movement is `EXIT`, and logs scan to `qr_scan_logs`.
  - **Replay Attack Prevention:** Database lookup on `nonce` ensuring no token can be scanned more than once.
  - **Offline Batch Sync:** Idempotently reconciles offline scans using `sync_batch_id` and scan UUIDs.
  - **Emergency Roll-Call:** Instant aggregation of all students currently marked `INSIDE` vs `OUTSIDE` hostel boundaries.

### 4.3 Phase 04.4: Leave, Permission & Rule Engine Services
- **Leave Service (`src/modules/leave/leave.service.ts`):**
  - Applications for home leave, medical leave, or emergency exit with date ranges and guardian consent flags.
  - Multi-stage warden review (`APPROVED`, `REJECTED`) with rejection reasoning.
  - Short-duration hourly permissions (e.g., library/market pass for 2-4 hours).
- **Rule Engine Service (`src/modules/rules/rule-engine.service.ts`):**
  - **Deterministic Precedence Ordering:** Evaluates active rules using:
    $$\text{ORDER BY } priority\_precedence \text{ DESC, } created\_at \text{ DESC, } id \text{ ASC}$$
  - **Curfew Violation Detection:** Compares gate return timestamps against active hostel curfew times; automatically records `RuleViolation` and assesses fines.

### 4.4 Phase 04.5: Mess Management & Reimbursement Services
- **Mess Service (`src/modules/mess/mess.service.ts`):**
  - Mess facility sessions (Breakfast, Lunch, Snacks, Dinner) with cutoff times.
  - Attendance recording (`PRESENT`, `OPTED_OUT`, `EXPECTED`, `ABSENT`).
  - **Hostel-Wide Redemption Integrity:** Enforces that a student can only redeem a specific `meal_type` once per `meal_date` across all mess facilities within their assigned hostel (`student_id + hostel_id + meal_date + meal_type`).
- **Reimbursement Service (`src/modules/reimbursements/reimbursement.service.ts`):**
  - Requires approved leave covering the meal session.
  - Verifies that no meal redemption occurred for the claimed session.
  - **Full-Day Dominance:** When a full-day reimbursement claim is approved, individual meal claims for that date are automatically marked `SUPERSEDED_BY_FULL_DAY`.

### 4.5 Phase 04.6: Financial Management & Double-Entry Ledger Services
- **Finance Service (`src/modules/finance/finance.service.ts`):**
  - **Balanced General Ledger:** Enforces that in every `FinancialTransaction`, the sum of debits strictly equals the sum of credits ($\sum \text{Debits} - \sum \text{Credits} = 0$).
  - **Fine Assessment & Waivers:** Assesses fines for curfew violations or property damage; supports warden waivers with formal justification.
  - **Payment Allocations:** Allocates student payments against outstanding fines, mess charges, or hostel fees without allowing over-allocation.
  - **Reversal & Refund Integrity:** Handles transaction reversals and student refunds by creating balanced offsetting journal entries and marking allocation records `REVERSED`.

### 4.6 Phase 04.7: Notification, Auditing & Reporting Services
- **Notification Service (`src/modules/notifications/notification.service.ts`):**
  - Multi-channel delivery tracking (`IN_APP`, `EMAIL`, `SMS`, `WHATSAPP`).
  - **Emergency Safeguard Override:** System emergency alerts (`EMERGENCY_ALERT`) strictly bypass user opt-out preferences, guaranteeing delivery.
- **Audit Service (`src/modules/audit/audit.service.ts`):**
  - Append-only logging of all administrative actions and security events.
  - **Automatic Credential Redaction:** Masks `password`, `token`, `secret`, and `authorization` keys in logged payloads.
- **Reporting Service (`src/modules/reporting/reporting.service.ts`):**
  - Supports 13 comprehensive institutional report types.
  - Multi-format generation (`JSON`, `CSV`, `PDF_METADATA`).
  - Computes and records SHA-256 integrity checksums for generated reports.

---

## 5. Cross-Domain Workflows (Workflows A through J)

| Workflow | Description | Primary Services Involved | Database & Invariant Guarantees |
|---|---|---|---|
| **Workflow A** | **Student Admission to Room Allocation** | `StudentService`, `HostelService`, `AllocationService`, `FinanceService` | Advisory lock on bed; bed capacity decremented; hostel fee debited to student ledger. |
| **Workflow B** | **Hostel-to-Hostel Transfer** | `AllocationService`, `HostelService`, `GateMovementService` | Old allocation ends at $D-1$ `23:59:59`; new allocation begins at $D$ `00:00:00`; zero overlapping dates. |
| **Workflow C** | **Leave Request to Gate Exit Verification** | `LeaveService`, `GateMovementService`, `NotificationService` | Warden approves leave $\rightarrow$ QR pass signed $\rightarrow$ gate scan checks active leave within validity window. |
| **Workflow D** | **Late Return Curfew Violation to Fine Assessment** | `GateMovementService`, `RuleEngineService`, `FinanceService` | Gate return after curfew triggers rule engine $\rightarrow$ violation logged $\rightarrow$ fine posted to general ledger. |
| **Workflow E** | **Leave-Linked Mess Reimbursement** | `LeaveService`, `MessService`, `ReimbursementService`, `FinanceService` | Verifies approved leave + zero redemptions $\rightarrow$ full-day dominance applied $\rightarrow$ credit posted to student account. |
| **Workflow F** | **Hostel-Wide Meal Redemption Concurrency** | `MessService`, `HostelService` | Rejects duplicate meal scan at different mess facilities within the same hostel on the same date. |
| **Workflow G** | **Offline Gate Sync Reconciliation** | `GateMovementService`, `RuleEngineService` | Validates Ed25519 signatures; idempotency via batch ID; retroactively evaluates curfews for late arrivals. |
| **Workflow H** | **Payment Ingestion to Obligation Allocation** | `FinanceService` | Payment logged $\rightarrow$ double-entry cash receipt $\rightarrow$ allocated across fines/charges up to balance due. |
| **Workflow I** | **Emergency Roll-Call & Notification Broadcast** | `GateMovementService`, `NotificationService` | Aggregates inside/outside headcounts $\rightarrow$ broadcasts emergency alert overriding user opt-out preferences. |
| **Workflow J** | **Audit Trail Logging & Multi-Format Reporting** | `AuditService`, `ReportingService` | Immutable append-only audit log $\rightarrow$ generates operational report $\rightarrow$ stores SHA-256 checksum. |

---

## 6. Complete API Route Handlers Reference (27 Handlers)

| # | Route Handler | Methods | Role Authorization | Scope Enforcement | Description |
|---|---|---|---|---|---|
| 1 | `/api/auth/login` | `POST` | Public | None | User authentication; issues JWT token. |
| 2 | `/api/auth/logout` | `POST` | Authenticated | None | Client session termination. |
| 3 | `/api/auth/me` | `GET` | Authenticated | None | Current user profile, role, and permissions. |
| 4 | `/api/auth/change-password` | `POST` | Authenticated | None | Password change with current password check. |
| 5 | `/api/students` | `GET`, `POST` | `SUPER_ADMIN`, `HOSTEL_ADMIN`, `WARDEN` | Hostel / Global | List students or create student record. |
| 6 | `/api/students/[id]` | `GET`, `PATCH` | `SUPER_ADMIN`, `HOSTEL_ADMIN`, `WARDEN`, `STUDENT` | Self or Hostel | View or update specific student profile. |
| 7 | `/api/hostels` | `GET`, `POST` | `SUPER_ADMIN`, `HOSTEL_ADMIN` | Global / Hostel | List all hostels or create new hostel. |
| 8 | `/api/hostels/[id]/occupancy` | `GET` | `SUPER_ADMIN`, `HOSTEL_ADMIN`, `WARDEN` | Hostel Scope | Real-time capacity and occupancy statistics. |
| 9 | `/api/allocations` | `POST` | `SUPER_ADMIN`, `HOSTEL_ADMIN` | Hostel Scope | Allocate bed to student with advisory locking. |
| 10 | `/api/allocations/[id]/transfer` | `POST` | `SUPER_ADMIN`, `HOSTEL_ADMIN` | Hostel Scope | Transfer student with $D-1$/$D$ contiguity. |
| 11 | `/api/allocations/[id]/checkout` | `POST` | `SUPER_ADMIN`, `HOSTEL_ADMIN` | Hostel Scope | Release bed and complete allocation. |
| 12 | `/api/movements/qr/generate` | `POST` | `STUDENT` | Self Only | Issues signed Ed25519 dynamic QR pass. |
| 13 | `/api/movements/scan` | `POST` | `SECURITY_GUARD`, `SUPER_ADMIN` | Gate Scope | Validates QR pass and records movement. |
| 14 | `/api/movements/sync` | `POST` | `SECURITY_GUARD`, `SUPER_ADMIN` | Gate Scope | Reconciles batch of offline gate scans. |
| 15 | `/api/movements/occupancy` | `GET` | `SUPER_ADMIN`, `HOSTEL_ADMIN`, `WARDEN` | Hostel Scope | Emergency roll-call inside/outside status. |
| 16 | `/api/leaves` | `GET`, `POST` | `STUDENT`, `WARDEN`, `SUPER_ADMIN` | Self or Hostel | Apply for leave or list pending leaves. |
| 17 | `/api/leaves/[id]/approve` | `POST` | `WARDEN`, `SUPER_ADMIN` | Hostel Scope | Approve leave application. |
| 18 | `/api/leaves/[id]/reject` | `POST` | `WARDEN`, `SUPER_ADMIN` | Hostel Scope | Reject leave application with reasoning. |
| 19 | `/api/permissions` | `GET`, `POST` | `STUDENT`, `WARDEN`, `SUPER_ADMIN` | Self or Hostel | Apply for or view hourly permission passes. |
| 20 | `/api/rules` | `GET`, `POST` | `SUPER_ADMIN`, `HOSTEL_ADMIN` | Global / Hostel | Create or list automated rules. |
| 21 | `/api/rules/evaluate` | `POST` | `SUPER_ADMIN`, `HOSTEL_ADMIN`, `WARDEN` | Hostel Scope | Manually trigger rule engine evaluation. |
| 22 | `/api/rules/violations` | `GET` | `WARDEN`, `HOSTEL_ADMIN`, `SUPER_ADMIN` | Hostel Scope | Query rule violation records. |
| 23 | `/api/rules/violations/[id]/resolve` | `POST` | `WARDEN`, `SUPER_ADMIN` | Hostel Scope | Mark curfew violation resolved. |
| 24 | `/api/mess/credentials/issue` | `POST` | `MESS_ADMIN`, `SUPER_ADMIN` | Hostel Scope | Generate encrypted AES-256-GCM mess token. |
| 25 | `/api/mess/redemptions/scan` | `POST` | `MESS_ADMIN`, `SUPER_ADMIN` | Hostel Scope | Scan meal token with hostel-wide uniqueness. |
| 26 | `/api/mess/opt-in` | `POST` | `STUDENT`, `MESS_ADMIN` | Self or Hostel | Student opt-in or opt-out for meal sessions. |
| 27 | `/api/reimbursements/evaluate` | `POST` | `MESS_ADMIN`, `SUPER_ADMIN` | Hostel Scope | Evaluate leave-linked mess reimbursement. |
| 28 | `/api/finance/fines` | `POST` | `WARDEN`, `HOSTEL_ADMIN`, `SUPER_ADMIN` | Hostel Scope | Assess fine to student account. |
| 29 | `/api/finance/fines/[id]/waive` | `POST` | `WARDEN`, `SUPER_ADMIN` | Hostel Scope | Approve fine waiver. |
| 30 | `/api/finance/payments` | `POST` | `HOSTEL_ADMIN`, `SUPER_ADMIN` | Global / Hostel | Record student payment receipt. |
| 31 | `/api/finance/payments/[id]/allocate` | `POST` | `HOSTEL_ADMIN`, `SUPER_ADMIN` | Global / Hostel | Allocate payment against charges/fines. |
| 32 | `/api/finance/payments/[id]/refund` | `POST` | `SUPER_ADMIN` | Global Scope | Issue refund with balanced journal entries. |
| 33 | `/api/finance/statement/[studentId]` | `GET` | `STUDENT`, `HOSTEL_ADMIN`, `SUPER_ADMIN` | Self or Hostel | Retrieve ledger balance and statement. |
| 34 | `/api/notifications` | `GET`, `POST` | Authenticated | User / Admin | List notifications or dispatch alert. |
| 35 | `/api/notifications/unread-count` | `GET` | Authenticated | User Scope | Unread notification count for user badge. |
| 36 | `/api/notifications/[id]/read` | `PATCH` | Authenticated | User Scope | Mark notification as read. |
| 37 | `/api/notifications/preferences` | `GET`, `PUT` | Authenticated | User Scope | Manage user delivery preferences. |
| 38 | `/api/reports` | `GET`, `POST` | `SUPER_ADMIN`, `HOSTEL_ADMIN` | Global / Hostel | Request or list institutional reports. |
| 39 | `/api/reports/[id]/process` | `POST` | `SUPER_ADMIN`, `HOSTEL_ADMIN` | Global / Hostel | Generate and sign report data. |
| 40 | `/api/audit` | `GET` | `SUPER_ADMIN` | Global Scope | Query append-only audit trail logs. |

---

## 7. Database Integration & Concurrency Management

1. **PostgreSQL Advisory Locking:**
   - Implemented in `src/lib/locking.ts` using 64-bit transactional advisory locks:
     ```sql
     SELECT pg_advisory_xact_lock(hashtextextended('allocation_bed_' || $1, 0))
     ```
   - Automatically released upon Prisma transaction commit or rollback, completely preventing race conditions on bed allocation.
2. **Double-Entry General Ledger Integrity:**
   - Every posting to `general_ledger_entries` verifies:
     $$\sum \text{Debit Amounts} = \sum \text{Credit Amounts}$$
   - Prevents un-balanced entries or silent partial allocations.
3. **Database Trigger Compatibility:**
   - Additive operations strictly comply with PostgreSQL BEFORE UPDATE and BEFORE DELETE triggers protecting `audit_logs` and `general_ledger_entries` from in-place mutation.
   - Payment allocation reversal sets `allocation_status = 'REVERSED'` rather than inserting negative amounts that would violate `chk_payment_allocations_amount_positive`.

---

## 8. Event-Driven Architecture (`src/lib/events/event-bus.ts`)

The transaction-aware `EventBus` provides loose coupling between domain modules:

```
[Domain Mutation] ──► [EventBus.publish(Event)]
                             │
            ┌────────────────┴────────────────┐
            ▼                                 ▼
   [Audit Log Subscriber]          [Notification Subscriber]
   (Redacts credentials &          (Checks user preferences,
   writes to audit_logs)            respects emergency override)
```

### Supported Event Types:
- `STUDENT_ALLOCATED`, `STUDENT_TRANSFERRED`, `STUDENT_CHECKED_OUT`
- `GATE_SCAN_RECORDED`, `GATE_BATCH_SYNCED`
- `LEAVE_REQUESTED`, `LEAVE_APPROVED`, `LEAVE_REJECTED`
- `RULE_VIOLATION_DETECTED`, `RULE_VIOLATION_RESOLVED`
- `MEAL_REDEEMED`, `REIMBURSEMENT_PROCESSED`
- `PAYMENT_RECEIVED`, `FINE_ASSESSED`, `FINE_WAIVED`
- `EMERGENCY_ALERT_DISPATCHED`

---

## 9. Automated Testing & Verification Results

All automated test suites pass cleanly with zero failures or skipped tests:

```
Test Files  12 passed (12)
     Tests  175 passed (175)
  Duration  15.64s
```

### Test Suite Breakdown:
1. `tests/block-04-services.test.ts` (31 tests): Comprehensive verification of all 12 domain services, password hashing, timing-safe checks, Ed25519 signing, AES-256-GCM encryption, same-day transfer dates, double-entry ledger balance, curfew evaluation, and emergency safeguards.
2. `tests/transfer-allocation-concurrency.test.ts` (11 tests): Advisory locking and same-day transfer contiguity.
3. `tests/hostel-wide-meal-redemption.test.ts` (14 tests): Meal redemption uniqueness across mess facilities.
4. `tests/hostel-scoped-meal-redemption.test.ts` (9 tests): Hostel-scoped meal verification.
5. `tests/financial-management-models.test.ts` (22 tests): Ledger balancing, payment allocation, and refunds.
6. `tests/notification-management-models.test.ts` (23 tests): Channels, preferences, and delivery jobs.
7. `tests/auditing-reporting-models.test.ts` (26 tests): Audit trail immutability and report metadata.
8. `tests/leave-rule-engine-models.test.ts` (8 tests): Rule precedence and leave approvals.
9. `tests/mess-management-models.test.ts` (19 tests): Mess sessions and meal plans.
10. `tests/gate-movement-models.test.ts` (6 tests): Gate movements and sync batches.
11. `tests/database-foundation.test.ts` (4 tests): Core schema integrity.
12. `tests/foundation.test.ts` (2 tests): Environment foundation.

---

## 10. Quality Gate Status Summary

| Quality Gate | Tool / Command | Result | Details |
|---|---|---|---|
| **Prisma Schema Validation** | `npx prisma validate` | **PASSED** | 50 models, 12 migrations valid. |
| **TypeScript Compilation** | `npm run typecheck` | **PASSED** | 0 type errors under `strict: true`. |
| **Unit & Integration Tests** | `npx vitest run` | **PASSED** | 12/12 suites, 175/175 tests green. |
| **Code Linting** | `npm run lint` | **PASSED** | 0 ESLint warnings or errors. |
| **Code Formatting** | `npm run format:check` | **PASSED** | 100% compliant with Prettier style. |

---

## 11. Operational Runbook & Production Readiness

### 11.1 Environment Variables Required
```env
DATABASE_URL="postgresql://user:password@localhost:5432/hostelflow?schema=public"
JWT_SECRET="<cryptographically-secure-random-256-bit-string>"
QR_PRIVATE_KEY="<base64-ed25519-private-key>"
QR_PUBLIC_KEY="<base64-ed25519-public-key>"
MESS_AES_SECRET="<32-byte-hex-string-for-aes-256-gcm>"
NEXT_PUBLIC_APP_TIMEZONE="Asia/Kolkata"
```

### 11.2 Standard Administrative CLI Commands
- `npx prisma migrate status`: Inspect migration synchronization.
- `npm run typecheck`: Verify TypeScript type consistency.
- `npx vitest run`: Run entire test suite.
- `npm run lint`: Check linting across all modules and routes.
- `npm run format`: Format all codebase files to Prettier standards.

---

## 12. Conclusion & Transition to Block 05

Block 04 is complete and fully audited. Every domain service, API route, cryptographic module, and accounting constraint functions as specified in institutional requirements.

The backend service layer is now ready for **Block 05 — Frontend Application, Student & Staff Portals, Mobile Responsive Views, and Dashboard Analytics**.
