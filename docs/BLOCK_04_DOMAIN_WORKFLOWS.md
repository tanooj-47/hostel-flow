# HostelFlow — Block 04 Domain Workflows & Lifecycle Architecture

**Product:** HostelFlow — Smart Hostel Management Platform  
**Descriptor:** Smart Hostel Management Platform  
**Tagline:** Manage. Monitor. Simplify.  
**Scope:** Cross-Domain Workflows A through J  
**Timezone:** Asia/Kolkata  

---

## Overview

HostelFlow implements ten critical cross-domain workflows orchestrating student life, gate movement, academic leaves, meal allocations, financial ledger accounting, and administrative compliance.

```mermaid
flowchart TD
    A["Student Registration (Workflow A)"] --> B["Room & Bed Allocation"]
    B --> C["Dynamic QR Gate Movement (Workflow B)"]
    C --> D["Curfew Rule Engine Evaluation"]
    D -->|"Violation Detected"| E["Fine Assessment (Workflow F)"]
    D -->|"Compliant"| F["Normal Residency"]
    F --> G["Leave Application (Workflow C)"]
    G -->|"Approved"| H["Mess Reimbursement Claim (Workflow E)"]
    F --> I["Mess Meal Redemption (Workflow D)"]
    E --> J["Student Payment & Allocation (Workflow G/H)"]
    C -->|"Turnstile Offline"| K["Edge Sync Reconciliation (Workflow I)"]
    C -->|"Emergency Alert"| L["Real-Time Roll-Call (Workflow J)"]
```

---

## 1. Workflow A — Student Admission to Bed Allocation & Same-Day Transfer

### 1.1 Objective & Policy
Enrolls a student, creates their user credentials, student profile, student financial account, and allocates a bed. When transferring between beds or hostels, strictly enforces the non-negotiable institutional same-day transfer convention:
- **Old Allocation:** Check-out date is set to `transferDate - 1 day` ($D - 1$). Status set to `TRANSFERRED`.
- **Old Bed:** Released immediately to `isAvailable = true`.
- **New Allocation:** Check-in date is set to `transferDate` ($D$). Status set to `ACTIVE`.
- **New Bed:** Updated to `isAvailable = false`.
- **Concurrency Protection:** PostgreSQL 64-bit advisory locking on `student_id` prevents duplicate simultaneous allocations.

### 1.2 Sequence of Operations
1. `StudentService.registerStudent`:
   - Validates unique email and roll number.
   - Creates User with PBKDF2 hashed password.
   - Assigns `STUDENT` role with `GLOBAL` scope.
   - Creates Student profile with `INSIDE` or `OUTSIDE` default location state.
   - Upserts `StudentFinancialAccount` linked to Accounts Receivable general account.
   - Publishes `STUDENT_REGISTERED` domain event, audit log, and welcome notification.
2. `AllocationService.allocateBed`:
   - Acquires `StudentLockManager.acquireStudentLock(tx, studentId)`.
   - Checks that student has no current `ACTIVE` allocation.
   - Verifies target bed `isAvailable === true`.
   - Creates `StudentAllocation` in `ACTIVE` status.
   - Updates `Bed.isAvailable = false` and increments room occupancy.
   - Publishes `ALLOCATION_CREATED` domain event.
3. `AllocationService.transferAllocation`:
   - Closes current allocation with `checkOutDate = D - 1`, status `TRANSFERRED`.
   - Releases old bed (`isAvailable = true`).
   - Creates new allocation starting on $D$, status `ACTIVE`.
   - Marks new bed occupied (`isAvailable = false`).
   - Publishes `ALLOCATION_TRANSFERRED` event.

---

## 2. Workflow B — Dynamic QR Gate Movement & Curfew Evaluation

### 2.1 Objective & Policy
Authorizes student egress and ingress at campus gates using short-lived (45s), Ed25519-signed dynamic QR codes. On entry scans, automatically evaluates curfew rules against active schedules and publishes violation records if past curfew.

### 2.2 Sequence of Operations
1. Student calls `POST /api/movements/qr/generate`.
   - Server mints Ed25519-signed QR token with unique JTI, 45s validity.
2. Security guard/turnstile calls `POST /api/movements/scan`.
   - Server verifies Ed25519 signature.
   - Checks expiration (`exp > now`).
   - Checks `qr_token_jti` replay.
   - Creates `GateMovementEvent` in `SERVER_CONFIRMED` status.
   - Creates `MovementVerification` with `ED25519_QR_ONLINE`.
   - Updates student `currentLocationState` to `INSIDE` or `OUTSIDE`.
   - Publishes `GATE_MOVEMENT_CONFIRMED` domain event.
3. Asynchronous / Inline Curfew Evaluation (`RuleEngineService.evaluateCurfew`):
   - Compares scan timestamp against published schedules.
   - Evaluates active approved leaves and permission passes.
   - If not exempt and after curfew: creates `RuleViolation` in `DETECTED` status.
   - Publishes `RULE_VIOLATION_DETECTED` domain event and notification to student.

---

## 3. Workflow C — Leave Request to Warden Approval Lifecycle

### 3.1 Objective & Policy
Governs planned student absences from campus. Enforces date ordering ($arrival > departure$), checks for overlapping active requests, and records warden approvals with full auditability.

### 3.2 Sequence of Operations
1. Student calls `POST /api/leaves`.
   - Checks student active standing and existing allocations.
   - Verifies $expectedArrivalDatetime > departureDatetime$.
   - Checks for overlapping leaves in `PENDING_WARDEN`, `APPROVED`, or `ACTIVE` status.
   - Creates `LeaveRequest` in `PENDING_WARDEN` status.
   - Publishes `LEAVE_SUBMITTED` event.
2. Warden calls `POST /api/leaves/[id]/approve` or `POST /api/leaves/[id]/reject`.
   - Verifies warden scope for student's assigned hostel.
   - Updates `LeaveRequest.status` to `APPROVED` or `REJECTED`.
   - Creates `LeaveApproval` audit record with warden remarks.
   - Publishes `LEAVE_APPROVED` or `LEAVE_REJECTED` event.
   - Dispatches in-app notification to student.

---

## 4. Workflow D — Mess Meal Redemption with Hostel-Wide Uniqueness

### 4.1 Objective & Policy
A student may redeem a meal type (Breakfast, Lunch, Snacks, Dinner) **only once per meal date across all mess facilities within their assigned hostel**. Enforced via 64-bit advisory locking and composite database constraints.

### 4.2 Sequence of Operations
1. Student requests Mess ID credential (`POST /api/mess/credentials/issue`).
   - Generates unique printed token, stores `tokenHash` (SHA-256).
2. Mess staff scans student Mess ID (`POST /api/mess/redemptions/scan`).
   - Resolves credential via `tokenHash`.
   - Checks facility belongs to student's assigned hostel (cross-hostel rejection).
   - Validates active meal serving window (`MealSchedule.startTime` to `endTime` + `lateComerGraceMinutes`).
   - Acquires transaction-scoped advisory lock on student.
   - Checks existing redemption for `(student_id, hostel_id, meal_date, meal_type)`. If exists: throws `409 Conflict`.
   - Creates `MealRedemption` recording `hostel_id` snapshot.
   - Upserts `MessAttendance` to `PRESENT`.
   - Publishes `MESS_REDEMPTION_LOGGED` event.

---

## 5. Workflow E — Absence to Mess Reimbursement Claim

### 5.1 Objective & Policy
Automates daily mess rebates for legitimate absences during approved leave periods. Enforces full-day dominance over meal-wise residuals and blocks reimbursement if an actual meal redemption was logged.

### 5.2 Sequence of Operations
1. Student or System evaluates absence period (`POST /api/reimbursements/evaluate`).
2. Validates `LeaveRequest.status === 'APPROVED'`.
3. Resolves published `MessPolicy` for student's hostel.
4. Checks meal redemption block:
   - If `claimType === 'MEAL_WISE'`: verifies student did not redeem `mealType` on `mealDate`.
   - If `claimType === 'FULL_DAY'`: verifies student did not redeem any meal on `mealDate`.
5. Full-Day Dominance:
   - If claiming `FULL_DAY`: existing meal-wise claims for that date are marked `SUPERSEDED_BY_FULL_DAY`.
   - If claiming `MEAL_WISE`: rejected if a `FULL_DAY` claim already exists.
6. Creates `MessReimbursement` in `APPROVED` status.
7. Publishes `MESS_REIMBURSEMENT_POSTED` event and notification to student.

---

## 6. Workflow F — Rule Violation to Disciplinary Fine Assessment

### 6.1 Objective & Policy
Transforms unresolved disciplinary infractions (curfew breaches, damage) into enforceable financial obligations with double-entry accounting.

### 6.2 Sequence of Operations
1. Rule violation detected (`RuleViolation` in `DETECTED` status).
2. Warden reviews violation:
   - Resolves violation with action `FINE_REFERRAL` via `POST /api/rules/violations/[id]/resolve`.
3. Warden assesses fine via `POST /api/finance/fines`:
   - Validates student financial account.
   - Posts atomic double-entry transaction:
     - **Debit:** Student Accounts Receivable (GeneralAccount `1100`)
     - **Credit:** Institutional Fine Revenue (GeneralAccount `4200`)
   - Creates `Fine` record in `PENDING` status with `originalAmount` and `remainingPayable`.
   - Publishes `FINE_ASSESSED` event and notifies student.

---

## 7. Workflow G — Student Payment Recording & Multi-Obligation Allocation

### 7.1 Objective & Policy
Records inbound student payments (UPI, Net Banking, Cash) and allocates funds against outstanding obligations (Fines, Hostel Fees, Mess Charges).

### 7.2 Sequence of Operations
1. Payment received (`POST /api/finance/payments`):
   - Posts balanced double-entry transaction:
     - **Debit:** Cash and Bank Balances (GeneralAccount `1200`)
     - **Credit:** Student Accounts Receivable (GeneralAccount `1100`)
   - Creates `Payment` record in `SUCCESS` status with unallocated balance.
   - Publishes `PAYMENT_RECORDED` event.
2. Payment allocation (`POST /api/finance/payments/[id]/allocate`):
   - Validates unallocated payment balance is sufficient.
   - Creates `PaymentAllocation` against obligation (`obligationType: 'FINE' | 'HOSTEL_FEE' | 'MESS_FEE' | 'OTHER'`).
   - If allocating against Fine: reduces `Fine.remainingPayable`. If balance reaches zero, updates status to `PAID`.
   - Publishes `PAYMENT_ALLOCATED` event.

---

## 8. Workflow H — Fine Waiver & Remainder Settlement

### 8.1 Objective & Policy
Permits authorized wardens/admins to grant full or partial fine waivers, updating accounting balances accurately.

### 8.2 Sequence of Operations
1. Warden submits waiver (`POST /api/finance/fines/[id]/waive`):
   - Validates `amountToWaive <= fine.remainingPayable`.
   - Posts balanced double-entry transaction:
     - **Debit:** Fine Waiver Expense (GeneralAccount `5100`)
     - **Credit:** Student Accounts Receivable (GeneralAccount `1100`)
   - Creates `FineWaiver` record with `waivedAmount` and `waiverReason`.
   - Decrements `Fine.remainingPayable`.
   - Updates `Fine.paymentStatus` to `WAIVED` (if zero remaining) or `PARTIALLY_PAID`.
   - Publishes `FINE_WAIVED` event and notifies student.

---

## 9. Workflow I — Edge Turnstile Offline Batch Synchronization

### 9.1 Objective & Policy
Ingests buffered offline movement scans from edge turnstiles during campus network interruptions. Reconciles events idempotently and flags replayed tokens.

### 9.2 Sequence of Operations
1. Turnstile connects and posts offline batch (`POST /api/movements/sync`).
2. Server checks `batchIdempotencyKey`. If batch already processed, returns idempotent cached response.
3. Creates `SyncBatch` in `PROCESSING` status.
4. Processes each buffered event:
   - If `qrTokenJti` was already used: flags as duplicate, logs `GateMovementEvent` in `CONFLICT_REJECTED` status.
   - If fresh: logs `GateMovementEvent` in `SERVER_CONFIRMED` status with `isOfflineCapture = true`. Updates student `currentLocationState`.
5. Updates `SyncBatch` to `RECONCILED` (all confirmed) or `PARTIALLY_RECONCILED` (some conflicts).
6. Returns reconciliation breakdown to edge device.

---

## 10. Workflow J — Real-Time Emergency Roll-Call Compilation

### 10.1 Objective & Policy
Provides campus administrators and disaster response personnel with instantaneous, authoritative headcounts of students physically inside vs outside each hostel.

### 10.2 Sequence of Operations
1. Administrator requests roll call (`GET /api/movements/occupancy?hostelId=...`).
2. Service queries all students with active allocations in the hostel.
3. Groups students by `currentLocationState` (`INSIDE`, `OUTSIDE`).
4. Joins the latest confirmed gate movement event for each student with room and block details.
5. Returns JSON structure with summary counts and detailed rosters for evacuation verification.
