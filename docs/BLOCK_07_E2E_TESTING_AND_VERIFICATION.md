# HOSTELFLOW — BLOCK 07 E2E TESTING AND VERIFICATION
## Comprehensive End-to-End Workflow Testing & Security Verification Report
### Manage. Monitor. Simplify.

**Product:** HostelFlow — Smart Hostel Management Platform  
**Descriptor:** Smart Hostel Management Platform  
**Target Repository:** `c:/Users/TANOOJ/OneDrive/Desktop/Smart Hostel`  
**Execution Timestamp:** 2026-11-22T15:21:00+05:30 (Asia/Kolkata / IST)  
**Deliverable Document:** [BLOCK_07_E2E_TESTING_AND_VERIFICATION.md](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/docs/BLOCK_07_E2E_TESTING_AND_VERIFICATION.md)  
**Machine-Readable Evidence:** [block_07_results.json](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/docs/qa_evidence/block_07_results.json)  
**Automated Test Suite:** [block-07-e2e-workflows.test.ts](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/tests/block-07-e2e-workflows.test.ts)  
**Live DB Runner:** [run-block-07-live-e2e-tests.js](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/scripts/run-block-07-live-e2e-tests.js)  

---

## 1. Executive Testing Summary

Block 07 verification was conducted through a two-tiered testing strategy:
1. **Vitest Automated End-to-End Suite (`block-07-e2e-workflows.test.ts`):** 32 automated tests verifying the 12 canonical user journeys, cryptographic edge cases, replay attacks, financial allocations, and RBAC guards. Cumulative tests across the repository now stand at **253 passing tests across 17 test suites (100% pass rate)**.
2. **Live PostgreSQL Integration Runner (`run-block-07-live-e2e-tests.js`):** Executed directly against the live `hostelflow` database running on container `scout-postgis` (PostgreSQL 16.4). Verified **12/12 canonical live database journeys (100% pass rate)**.
3. **Database Invariants Regression Run (`run-block-06-live-db-tests.js`):** Confirmed all 11 core database invariants (GiST exclusions, immutability triggers, zero-sum ledger balancing, truncate protection) remain **100% intact with zero regressions**.

```
================================================================
HOSTELFLOW — BLOCK 07 VERIFICATION SCORECARD
================================================================
Total Automated Test Suites  : 17 Passed / 17 Total (100%)
Total Automated Tests        : 253 Passed / 253 Total (100%)
Live Database Journeys       : 12 Passed / 12 Total (100%)
Live Database Invariants     : 11 Passed / 11 Total (100%)
Quality Gates Passed         : 6 Passed / 6 Total (100%)
Overall Defect Count         : 0 Known Unresolved Defects
Acceptance Decision          : BLOCK 07 COMPLETE
================================================================
```

---

## 2. Canonical User Journeys Verification

### Journey 1: Student Registration, Authentication & Profile Lifecycle
- **Objective:** Verify student registration, credential verification, JWT session issuance, profile retrieval, and profile update persistence.
- **Test Executions:**
  - Automated: `tests/block-07-e2e-workflows.test.ts` (Tests 1.1–1.4)
  - Live Database: `scripts/run-block-07-live-e2e-tests.js` (Journey 1)
- **Observations & Evidence:**
  - Password hashing with PBKDF2-SHA512 (100,000 iterations) verified.
  - JWT token signed and verified with `STUDENT` role claim.
  - Profile update verified: phone number and blood group updated; roll number immutability strictly preserved.
  - Public registration API route `POST /api/auth/register` validated with live Prisma transaction.
  - Student profile linked to active User account (`bc34bf27-14f9-4c5c-b018-ebb1c54ba9eb`) and financial account `SFA-CS2026-001`.
- **Status:** **PASS**

### Journey 2: Leave & Permission Pass Lifecycle
- **Objective:** Verify student leave submission in `PENDING_WARDEN`, warden approval transition to `APPROVED`, permission pass issuance, and student cancellation rules.
- **Test Executions:**
  - Automated: `tests/block-07-e2e-workflows.test.ts` (Tests 2.1–2.4)
  - Live Database: `scripts/run-block-07-live-e2e-tests.js` (Journey 2)
- **Observations & Evidence:**
  - Student submitted leave request with future departure and arrival datetime.
  - Warden reviewed and approved leave request.
  - `PermissionPass` generated with unique pass number (`PASS-E2E-40052567`), pass type `OUTING`, status `ISSUED`, and valid window.
  - Student cancellation rule verified: cancellation permitted while `PENDING`; disallowed after approval.
- **Status:** **PASS**

### Journey 3: Dynamic QR Code Generation & Gate Movement Confirmation
- **Objective:** Verify asymmetric cryptographic signing (Ed25519) and encryption (AES-256-GCM) of dynamic QR codes and authorized guard scan recording.
- **Test Executions:**
  - Automated: `tests/block-07-e2e-workflows.test.ts` (Tests 3.1–3.2)
  - Live Database: `scripts/run-block-07-live-e2e-tests.js` (Journey 3)
- **Observations & Evidence:**
  - Dynamic QR generated with 96-bit GCM IV, authentication tag, and Base64Url-encoded Ed25519 signature.
  - Guard scan verified signature using institutional public key and decrypted payload with AES secret.
  - Gate `EXIT` movement event created with `verificationStatus: 'SERVER_CONFIRMED'` and UUID JTI (`47711181-1bba-4908-b4ba-3dab3f6d06f5`).
  - Student location state transitioned from `INSIDE` to `OUTSIDE`.
- **Status:** **PASS**

### Journey 4: Gate Movement Replay Attack & Tampered QR Rejection (Negative Tests)
- **Objective:** Verify that replayed, tampered, or expired QR tokens are rejected by the security engine.
- **Test Executions:**
  - Automated: `tests/block-07-e2e-workflows.test.ts` (Tests 4.1–4.3)
  - Live Database: `scripts/run-block-07-live-e2e-tests.js` (Journey 4)
- **Observations & Evidence:**
  - Replay attack with previously scanned JTI rejected by PostgreSQL unique index `idx_gate_events_unique_jti` on `qr_token_jti`.
  - Signature tampering test: modified ciphertext payload failed Ed25519 verification (`verifyEd25519` returned `false`).
  - Key mismatch test: valid signature verified against incorrect public key failed immediately.
  - Expired token test: token with timestamp older than 60-second TTL rejected.
- **Status:** **PASS**

### Journey 5: Student Mess ID Credential & Meal Redemption
- **Objective:** Verify active Mess ID credential verification and meal redemption recording.
- **Test Executions:**
  - Automated: `tests/block-07-e2e-workflows.test.ts` (Tests 5.1–5.2)
  - Live Database: `scripts/run-block-07-live-e2e-tests.js` (Journey 5)
- **Observations & Evidence:**
  - Student Mess ID credential verified active and unexpired.
  - Meal redemption recorded with `mealType: 'LUNCH'`, `verificationMethod: 'PRINTED_QR'`, and unique idempotency key.
  - Record linked to student, hostel, facility, and meal schedule.
- **Status:** **PASS**

### Journey 6: Duplicate Meal Redemption Prevention (Negative Tests)
- **Objective:** Verify that duplicate meal redemption within the same meal slot and date is prevented.
- **Test Executions:**
  - Automated: `tests/block-07-e2e-workflows.test.ts` (Tests 6.1–6.2)
  - Live Database: `scripts/run-block-07-live-e2e-tests.js` (Journey 6)
- **Observations & Evidence:**
  - Second redemption attempt for the same student, hostel, meal date, and meal type strictly rejected by PostgreSQL unique constraint `unique_student_hostel_scoped_meal_redemption`.
  - Different meal slots on the same day (e.g. Lunch vs Dinner) permitted without collision.
- **Status:** **PASS**

### Journey 7: Fine Assessment, Student Visibility & Authorized Waiver
- **Objective:** Verify fine assessment by warden, student account debiting, and partial/full fine waiver.
- **Test Executions:**
  - Automated: `tests/block-07-e2e-workflows.test.ts` (Tests 7.1–7.3)
  - Live Database: `scripts/run-block-07-live-e2e-tests.js` (Journey 7)
- **Observations & Evidence:**
  - Warden assessed disciplinary fine of INR 500.00 (`FN-E2E-40052567`).
  - Fine record created with `remainingPayable: 500.00` and `paymentStatus: 'PENDING'`.
  - Warden granted partial waiver of INR 200.00 with documented justification.
  - Remaining payable updated accurately to INR 300.00 with status `PARTIALLY_PAID`.
  - Negative test: waiver amount exceeding total remaining fine strictly rejected.
- **Status:** **PASS**

### Journey 8: Payment Recording & Obligation Allocation Mechanics
- **Objective:** Verify student payment recording, unallocated balance tracking, and exact obligation allocation.
- **Test Executions:**
  - Automated: `tests/block-07-e2e-workflows.test.ts` (Tests 8.1–8.2)
  - Live Database: `scripts/run-block-07-live-e2e-tests.js` (Journey 8)
- **Observations & Evidence:**
  - Payment of INR 300.00 recorded with `paymentMethod: 'UPI'` and status `SUCCESS`.
  - `PaymentAllocation` created against fine obligation for exact amount (INR 300.00).
  - Fine remaining payable reduced to 0.00 and marked `PAID`.
  - Negative test: attempting to allocate more than the unallocated payment balance rejected by trigger `trg_verify_payment_allocation`.
- **Status:** **PASS**

### Journey 9: Business Operation Audit Trail Verification
- **Objective:** Verify immutable audit logging across all business operations and sensitive data redaction.
- **Test Executions:**
  - Automated: `tests/block-07-e2e-workflows.test.ts` (Tests 9.1–9.2)
  - Live Database: `scripts/run-block-07-live-e2e-tests.js` (Journey 9)
- **Observations & Evidence:**
  - Audit log row created with `actionCategory: 'LEAVE_RULE'`, `actionName: 'LEAVE_APPROVED'`, actor snapshot `warden@hostelflow.local`, and state payload.
  - Sensitive data redaction verified: passwords, tokens, API keys, and private keys replaced with `[REDACTED]`.
  - Row immutability verified: triggers `trg_prevent_audit_logs_update` and `trg_prevent_audit_logs_delete` block mutation.
- **Status:** **PASS**

### Journey 10: Multi-Channel Notification Ingestion & Read Status
- **Objective:** Verify multi-channel notification creation (`IN_APP` DELIVERED, `EMAIL` PENDING), unread count calculation, and mark-as-read transitions.
- **Test Executions:**
  - Automated: `tests/block-07-e2e-workflows.test.ts` (Tests 10.1–10.3)
  - Live Database: `scripts/run-block-07-live-e2e-tests.js` (Journey 10)
- **Observations & Evidence:**
  - Notification created with both `IN_APP` (status `DELIVERED`) and `EMAIL` (status `PENDING`) deliveries.
  - Read status transition verified: `isRead` set to `true`, `readAt` timestamp populated, unread badge count decremented.
  - Safety constraint verified: check constraint `chk_mandatory_emergency_notifications_enabled` strictly rejects disabling `EMERGENCY` notifications.
- **Status:** **PASS**

### Journey 11: Authorized Report Request, Processing & Execution
- **Objective:** Verify asynchronous report job submission, processing, SHA-256 checksum calculation, and artifact completion.
- **Test Executions:**
  - Automated: `tests/block-07-e2e-workflows.test.ts` (Tests 11.1–11.2)
  - Live Database: `scripts/run-block-07-live-e2e-tests.js` (Journey 11)
- **Observations & Evidence:**
  - Report job created in `PENDING` status for report type `STUDENT_ROSTER` and format `CSV`.
  - Processed to `COMPLETED` with SHA-256 checksum (`c9b8be4b264173d9...`) and file byte count (42 bytes).
  - Audit log entry `REPORT_REQUESTED` recorded in category `REPORTING`.
- **Status:** **PASS**

### Journey 12: RBAC Guards, Cross-Hostel Isolation & IDOR Rejection
- **Objective:** Verify role-based access control, cross-student IDOR protection, and cross-hostel data boundaries.
- **Test Executions:**
  - Automated: `tests/block-07-e2e-workflows.test.ts` (Tests 12.1–12.3)
  - Live Database: `scripts/run-block-07-live-e2e-tests.js` (Journey 12)
- **Observations & Evidence:**
  - Role hierarchy verified: 6 canonical roles (`SUPER_ADMIN`, `HOSTEL_ADMIN`, `WARDEN`, `MESS_ADMIN`, `SECURITY_GUARD`, `STUDENT`) verified in PostgreSQL.
  - Student attempting to perform administrative actions rejected by `requireRole` guard.
  - IDOR protection verified: student attempting to access another student's notifications or leaves rejected (`canAccessStudentResource` returned `false`).
  - Cross-hostel isolation verified: Warden of Hostel A rejected when attempting operations in Hostel B (`isAuthorizedForHostel` returned `false`).
- **Status:** **PASS**

---

## 3. Negative Security & Boundary Verification Matrix

| Test ID | Security / Boundary Scenario | Guard / Mechanism | Expected Outcome | Actual Result | Status |
| :---: | :--- | :--- | :--- | :--- | :---: |
| **NEG-01** | QR Replay Attack | PostgreSQL Unique Index `idx_gate_events_unique_jti` | Rejection (23505 Unique Violation) | Rejected by unique index | **PASS** |
| **NEG-02** | Tampered QR Payload | Ed25519 Cryptographic Signature Verification | Cryptographic verification failure | `verifyEd25519` returned `false` | **PASS** |
| **NEG-03** | Expired QR Token | 60-second TTL Window Check | Token expired error | Expiry timestamp rejected | **PASS** |
| **NEG-04** | Duplicate Meal Redemption | Unique Index `unique_student_hostel_scoped_meal_redemption` | 409 Conflict / Unique Violation | Blocked by PostgreSQL index | **PASS** |
| **NEG-05** | Unauthorized Hostel Mess Redemption | Trigger `trg_verify_meal_redemption_hostel_authorization` | Transaction abort | Trigger aborted transaction | **PASS** |
| **NEG-06** | Excessive Fine Waiver | Domain Service Validation | Bad Request (waiver > remaining) | Validation rejected excess | **PASS** |
| **NEG-07** | Payment Over-Allocation | Trigger `trg_verify_payment_allocation` | Check trigger violation | Over-allocation rejected | **PASS** |
| **NEG-08** | Unbalanced Double-Entry Transaction | Trigger `trg_verify_financial_transaction_posting` | Transaction abort (debits != credits) | Unbalanced posting rejected | **PASS** |
| **NEG-09** | Mutation of Posted Ledger Entries | Trigger `trg_prevent_ledger_entry_mutation` | UPDATE and DELETE forbidden | Mutation rejected by trigger | **PASS** |
| **NEG-10** | Mutation of Audit Log Entries | Triggers `trg_prevent_audit_logs_update/delete` | UPDATE and DELETE forbidden | Mutation rejected by trigger | **PASS** |
| **NEG-11** | Audit Log Table Truncate Attempt | Statement Trigger `trg_prevent_audit_logs_truncate` | TRUNCATE statement rejected | Truncation blocked by trigger | **PASS** |
| **NEG-12** | Disabling Emergency Notifications | Check Constraint `chk_mandatory_emergency_notifications_enabled` | Check constraint violation | Disable attempt rejected | **PASS** |
| **NEG-13** | Cross-Student IDOR Access | RBAC Guard `canAccessStudentResource` | 403 Forbidden | Access denied | **PASS** |
| **NEG-14** | Cross-Hostel Staff Access | RBAC Guard `isAuthorizedForHostel` | 403 Forbidden | Access denied | **PASS** |

---

## 4. Live Quality Gate Execution Evidence

### Gate 1: Prisma Schema Validation
- **Command:** `npx prisma validate`
- **Exit Code:** `0`
- **Output:**
  ```
  Environment variables loaded from .env
  Prisma schema loaded from prisma\schema.prisma
  The schema at prisma\schema.prisma is valid 🚀
  ```

### Gate 2: TypeScript Strict Compilation
- **Command:** `npm run typecheck`
- **Exit Code:** `0`
- **Output:**
  ```
  > hostelflow@0.1.0 typecheck
  > tsc --noEmit
  ```
  *Result: 0 type errors across all 75 pages, 44 API routes, and 17 test suites.*

### Gate 3: ESLint Static Analysis
- **Command:** `npm run lint`
- **Exit Code:** `0`
- **Output:**
  ```
  > hostelflow@0.1.0 lint
  > next lint

  ✔ No ESLint warnings or errors
  ```

### Gate 4: Prettier Formatting Check
- **Command:** `npm run format:check`
- **Exit Code:** `0`
- **Output:**
  ```
  > hostelflow@0.1.0 format:check
  > prettier --check .

  Checking formatting...
  All matched files use Prettier code style!
  ```

### Gate 5: Automated Test Suite Execution
- **Command:** `npm test`
- **Exit Code:** `0`
- **Output Summary:**
  ```
   Test Files  17 passed (17)
        Tests  253 passed (253)
     Duration  6.22s
  ```

### Gate 6: Next.js Production Build
- **Command:** `npm run build`
- **Exit Code:** `0`
- **Output Summary:**
  ```
  ✓ Compiled successfully
  ✓ Generating static pages (75/75)
  ✓ All 75 static and dynamic pages compiled cleanly with zero build errors.
  ```
