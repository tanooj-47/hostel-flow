# HostelFlow — Block 03.1.1 Database Architecture Review & Finalization Report
**Product:** HostelFlow — Smart Hostel Management Platform  
**Tagline:** Manage. Monitor. Simplify.  
**Execution Date:** 2026-11-08  
**Scope:** Architectural Review, Concurrency Hardening & Finalization of Relational Database Design  
**Status:** Complete — Reconciled and Aligned with Block 03.1.2 Audit  

---

## 1. Executive Summary & Review Scope

This review was conducted to rigorously assess the initial relational schema in `docs/DATABASE_DESIGN.md` against the master blueprint (`HOSTELFLOW_ARCHITECTURE_BLUEPRINT.md`), financial accounting standards, offline distributed systems realities, and real-world hostel operational policies.

### Core Review Objectives Achieved
1. **Transitioned to True Double-Entry General Ledger:** Replaced the initial single-table ledger log with a two-tier transaction envelope pattern ensuring mathematically verified balanced debits and credits ($\sum \text{Debits} = \sum \text{Credits} \equiv 0$).
2. **Eliminated Flawed Reimbursement Constraints:** Fixed coarse exclusion constraints that previously blocked multiple legitimate meal reimbursements on the same calendar day.
3. **Introduced Organizational Role-Scoping:** Hardened RBAC so Warden, Guard, and Hostel Admin permissions are strictly scoped to specific hostels or gates.
4. **Hardened Offline Gate Device Key Lifecycle:** Formalized public key rotation and device revocation tables to prevent unauthorized device submissions.
5. **Reconciled Entity Count:** Standardized across exactly 48 relational entities in 9 functional domains.
6. **Maintained Strict Execution Boundaries:** Zero application source code, Prisma files, or migrations were modified during this review.

---

## 2. Issues Identified in the Original Design & Architectural Remedies

| Subsystem | Identified Defect / Limitation | Architectural Remedy Applied |
|---|---|---|
| **Financial Ledger** | The original `ledger_entries` table was an append-only transaction log with debits and credits on a single row, lacking true double-entry balance verification across accounts. | Introduced `chart_of_accounts`, `general_accounts`, `student_financial_accounts`, `financial_transactions`, and `ledger_entries`. Implemented a deferred constraint trigger that mathematically asserts $\sum \text{Debits} - \sum \text{Credits} = 0.00$ prior to transaction commit. |
| **Mess Reimbursement** | The GiST exclusion constraint on `mess_reimbursements(student_id, tstzrange(period_start, period_end))` accidentally blocked a student from claiming both breakfast and dinner on the same day. | Decoupled constraints: unique partial index on `(student_id, meal_date, meal_type)` for `MEAL_WISE` claims, and a GiST exclusion constraint strictly on `FULL_DAY` claims with an engine trigger suppressing child meal claims. Added 6-scenario lifecycle support. |
| **Role Permissions** | The `user_roles` entity was unscoped, meaning assigning a Warden role gave that user global authority across all hostels in the university. | Added `scope_type` (`GLOBAL`, `HOSTEL`, `GATE`) along with foreign keys `hostel_id` and `gate_id` validated by a check constraint. |
| **Device Trust & Offline Keys** | `gate_devices` stored a single public key string without historical versioning or revocation records, preventing zero-downtime key rotation. | Introduced `gate_device_keys` with `key_version`, `valid_from`, `valid_to`, and `is_revoked` lifecycle states. |
| **Batch Synchronization** | Ingestion lacked an explicit batch-level idempotency key to protect against partial network timeouts during offline queue transmission. | Added `batch_idempotency_key` unique constraint to `sync_batches`. |

---

## 3. Detailed Architectural Integrity Strategies

### 3.1 Financial Ledger Integrity Strategy
HostelFlow enforces enterprise-grade accounting via a strict two-tier general ledger:
1. **Transaction Envelope (`financial_transactions`):** Contains the external idempotency key, transaction reference, narration, posting timestamp, and source entity reference (`FINE`, `PAYMENT`, `MESS_REIMBURSEMENT`).
2. **Ledger Entries (`ledger_entries`):** Contains the balanced debit and credit legs mapped to specific `general_accounts` (e.g., Student Receivables, Cash/Bank, Mess Rebate Expense, Fine Income).
3. **Automated Zero-Sum Constraint:** A PostgreSQL deferred constraint trigger validates that the net balance of all entries under the transaction is exactly zero. Any unbalanced posting aborts the transaction.
4. **Append-Only Immutability:** Engine-level database rules block `UPDATE` and `DELETE` queries on `financial_transactions` and `ledger_entries`. Reversals create an offsetting transaction with swapped debit and credit legs.
5. **Concurrency Safety:** Operations perform `SELECT ... FOR UPDATE` row locks on the affected `general_accounts` to prevent race conditions during concurrent payments or fine postings.

### 3.2 Gate Movement & Offline Synchronization Strategy
1. **Universal Distributed Identifiers:** Turnstile tablets generate UUIDv4 identifiers for each scan event locally. Retransmissions from flaky Wi-Fi networks are naturally deduplicated by primary key.
2. **Replay Defense:** The ephemeral dynamic QR token's JTI nonce is indexed via a partial unique index (`qr_token_jti WHERE verification_status = 'SERVER_CONFIRMED'`), ensuring no token can be consumed twice.
3. **Four-Tier Event State Lifecycle:**
   - `LOCALLY_VERIFIED`: Verified offline on tablet using cached Ed25519 public key.
   - `PENDING_SYNC`: Queued in device local storage awaiting upload.
   - `SERVER_CONFIRMED`: Ingested by central server, JTI validated, committed to PostgreSQL.
   - `CONFLICT_REJECTED`: Detected as replayed token or directional collision across disconnected gates.
4. **Separation of Clocks:** Timestamps record both `device_reported_at` and `server_authoritative_at`. Monotonic browser timer checks detect client clock rollback.
5. **Auditable Manual Overrides:** If a student enters unrecorded, wardens log corrective entries into `manual_movement_corrections` without mutating original raw scan logs.

### 3.3 Mess Reimbursement Integrity Strategy
1. **Full-Day Precedence:** If an approved absence window meets the minimum consecutive days threshold (e.g., $\ge 2$ days), the full-day policy supersedes meal-wise deductions. All meal slots within those dates are suppressed.
2. **Multi-Meal Eligibility on Single Days:** On partial absence days (e.g., departure or return days), a student can legitimately claim breakfast and dinner without database conflict. The unique index `(student_id, meal_date, meal_type)` guarantees no single meal is credited twice.
3. **Physical Gate Movement Cross-Verification:** Reimbursement claims require linked gate movement events proving physical departure. Approved leaves without physical departure are flagged and denied.
4. **Immutable Provenance:** Each claim stores a signed JSON calculation provenance tree capturing the exact policy version, gate event IDs, and calculation formulas.

### 3.4 Scoped RBAC Strategy
Roles are granted via `user_roles` with explicit organizational scoping:
- `SUPER_ADMIN`: `scope_type = 'GLOBAL'` (campus-wide).
- `HOSTEL_ADMIN` / `WARDEN` / `MESS_ADMIN`: `scope_type = 'HOSTEL'` with mandatory `hostel_id`. Authority is strictly evaluated against the target hostel.
- `SECURITY_GUARD`: `scope_type = 'GATE'` with mandatory `gate_id`. Authority is restricted to the physical turnstile terminal.

---

## 4. Reconciled Entity Inventory (Exactly 48 Entities)

The finalized schema spans 9 cohesive functional domains:

1. **Identity & Access Management (5 entities):**  
   `users`, `roles`, `user_roles`, `students`, `staff_profiles`.
2. **Hostel & Room Management (6 entities):**  
   `hostels`, `hostel_blocks`, `floors`, `rooms`, `beds`, `student_allocations`.
3. **Gate Movement & Offline Sync (7 entities):**  
   `gates`, `gate_devices`, `gate_device_keys`, `sync_batches`, `gate_movement_events`, `movement_verifications`, `manual_movement_corrections`.
4. **Leave & Permission Management (4 entities):**  
   `leave_types`, `leave_requests`, `leave_approvals`, `permission_passes`.
5. **Dynamic Rule Engine (6 entities):**  
   `hostel_rules`, `rule_versions`, `rule_conditions`, `rule_schedules`, `rule_violations`, `violation_resolutions`.
6. **Mess Management & Reimbursement (6 entities):**  
   `mess_facilities`, `meal_schedules`, `mess_attendance`, `mess_policies`, `mess_reimbursements`, `reimbursement_adjustments`.
7. **Financial Ledger & Accounts (9 entities):**  
   `chart_of_accounts`, `general_accounts`, `student_financial_accounts`, `financial_transactions`, `ledger_entries`, `fines`, `fine_waivers`, `payments`, `payment_allocations`.
8. **Notifications (3 entities):**  
   `notifications`, `notification_deliveries`, `notification_preferences`.
9. **Auditing & Reporting (2 entities):**  
   `audit_logs`, `report_jobs`.

---

## 5. Critical Database Constraints & Invariants

| Constraint / Index Name | Table | Type | Prevented Failure Mode |
|---|---|---|---|
| `no_overlapping_bed_allocations` | `student_allocations` | GiST Exclusion | Prevents double-booking two active students to the same bed during overlapping dates. |
| `no_overlapping_student_allocations` | `student_allocations` | GiST Exclusion | Prevents a single student from holding multiple active bed allocations concurrently. |
| `no_overlapping_approved_leaves` | `leave_requests` | GiST Exclusion | Prevents a student from creating overlapping approved leave windows to circumvent curfew. |
| `idx_unique_meal_reimbursement` | `mess_reimbursements` | Unique Partial Index | Prevents duplicate reimbursement claims for the same meal slot on the same date. |
| `no_overlapping_full_day_reimbursements` | `mess_reimbursements` | GiST Exclusion | Prevents multiple full-day absence rebate claims for overlapping calendar windows. |
| `idx_gate_events_unique_jti` | `gate_movement_events` | Unique Partial Index | Enforces single-use consumption of dynamic QR token nonces across all gates. |
| `trg_verify_double_entry` | `ledger_entries` | Deferred Constraint Trigger | Aborts commit if total debits do not equal total credits in a financial transaction. |
| `chk_user_roles_scope` | `user_roles` | Check Constraint | Guarantees role assignments are properly scoped with valid foreign keys. |

---

## 6. Deferred Business Decisions Status

The finalized database architecture accommodates unresolved operational policies without structural changes:
1. **Parental Consent Workflow:** Accommodates both signed magic link SMS tokens and dedicated user accounts.
2. **Reimbursement Payout Window:** Reimbursement credits post directly to the student's sub-ledger account. Whether this offsets future accommodation invoices or disburses externally is an application configuration.

---

## 7. Readiness Assessment for Block 03.2 (Prisma Implementation)

| Verification Dimension | Assessment | Notes |
|---|---|---|
| **Architecture Blueprint Alignment** | **100% ALIGNED** | Satisfies all 4 core approved decisions (AD-01 to AD-04) and RBAC requirements. |
| **Relational Integrity** | **PRODUCTION READY** | Foreign keys, constraints, and cascade behaviors explicitly defined for all 48 entities. |
| **Concurrency & Race Defenses** | **PRODUCTION READY** | GiST exclusion constraints, unique nonces, and row locks specified for all high-risk paths. |
| **Accounting Rigor** | **PRODUCTION READY** | True double-entry general ledger with automated balance assertion. |
| **PostgreSQL Compatibility** | **VERIFIED** | Requires standard extension `btree_gist`; native `gen_random_uuid()` on PostgreSQL 16+. |

**Conclusion:** The database architecture design is finalized, fully consistent, and ready for Prisma schema translation in **Block 03.2**.
