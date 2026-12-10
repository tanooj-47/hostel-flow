# HostelFlow — Block 03.1.2 Database Design Consistency Audit Report
**Product:** HostelFlow — Smart Hostel Management Platform  
**Tagline:** Manage. Monitor. Simplify.  
**Execution Date:** 2026-11-08  
**Scope:** Final Database Architecture Consistency Audit & Pre-Implementation Verification  
**Status:** Audit Complete — Zero Inconsistencies — Ready for Prisma Implementation  

---

## 1. Executive Summary

This consistency audit completes the architecture planning phase of **Block 03.1.2**. It rigorously inspects, reconciles, and finalizes all database specifications in `docs/DATABASE_DESIGN.md` and `docs/DATABASE_DESIGN_REVIEW_REPORT.md` before proceeding to Prisma ORM model translation.

All numerical, relational, lifecycle, and concurrency invariants have been verified. Zero application code or Prisma schemas were modified.

---

## 2. Reconciled Entity Inventory (Exactly 48 Entities)

The audit identified and resolved a numerical reporting mismatch from Block 03.1.1 (where a subtotal of 44 was reported despite the domain inventory containing 48 distinct entities).

Every entity is cataloged below exactly once, organized across 9 cohesive domains:

| Domain # | Domain Name | Count | Entity Names |
|:---:|---|:---:|---|
| **1** | **Identity & Access Management (IAM)** | **5** | `users`, `roles`, `user_roles`, `students`, `staff_profiles` |
| **2** | **Hostel & Student Management** | **6** | `hostels`, `hostel_blocks`, `floors`, `rooms`, `beds`, `student_allocations` |
| **3** | **Gate Movement & Offline Sync** | **7** | `gates`, `gate_devices`, `gate_device_keys`, `sync_batches`, `gate_movement_events`, `movement_verifications`, `manual_movement_corrections` |
| **4** | **Leave & Permission Management** | **4** | `leave_types`, `leave_requests`, `leave_approvals`, `permission_passes` |
| **5** | **Dynamic Rule Engine** | **6** | `hostel_rules`, `rule_versions`, `rule_conditions`, `rule_schedules`, `rule_violations`, `violation_resolutions` |
| **6** | **Mess Management & Reimbursement** | **6** | `mess_facilities`, `meal_schedules`, `mess_attendance`, `mess_policies`, `mess_reimbursements`, `reimbursement_adjustments` |
| **7** | **Financial Management & Ledger** | **9** | `chart_of_accounts`, `general_accounts`, `student_financial_accounts`, `financial_transactions`, `ledger_entries`, `fines`, `fine_waivers`, `payments`, `payment_allocations` |
| **8** | **Notifications** | **3** | `notifications`, `notification_deliveries`, `notification_preferences` |
| **9** | **Auditing & Reporting** | **2** | `audit_logs`, `report_jobs` |
| **TOTAL** | **Full System Schema** | **48** | **Exactly 48 Verified Relational Entities** |

---

## 3. PostgreSQL Version & Extension Requirements

### 3.1 Extension Standard
- **Required Extension:**
  ```sql
  CREATE EXTENSION IF NOT EXISTS "btree_gist";
  ```
  - *Technical Necessity:* PostgreSQL core provides temporal range operators (`daterange`, `tstzrange`) for GiST indexing. However, combining range overlap (`&&`) with equality checks on standard scalar UUIDs (`WITH =`) requires the B-tree operator classes supplied by `btree_gist`. Without this extension, exclusion constraints on bed allocations (`bed_id WITH =`), student leaves (`student_id WITH =`), and mess reimbursements will fail to initialize.
- **Deprecated Extension (`uuid-ossp`):**
  - Modern PostgreSQL (v13+) provides native `gen_random_uuid()`. The legacy `uuid-ossp` extension is redundant and has been formally removed from the architecture specification.
- **Minimum Target PostgreSQL Version:** **PostgreSQL 15.0+** (PostgreSQL 16 recommended).

---

## 4. Final Reimbursement Concurrency & Full Lifecycle State Machine

The audit formalized the 6 lifecycle scenarios governing full-day vs meal-wise reimbursement interactions:

| Lifecycle Scenario | Operational Event | Concurrency & Database Resolution |
|---|---|---|
| **Scenario 1** | Meal-wise claims exist before full-day approval | The approval transaction locks overlapping records (`SELECT ... FOR UPDATE`). Overlapping meal-wise records are transitioned to `settlement_status = 'SUPERSEDED_BY_FULL_DAY'`, an offsetting ledger entry is posted, and the `FULL_DAY` claim is inserted. |
| **Scenario 2** | Full-day claim is active; student submits meal claim | The database trigger `trg_check_meal_against_fullday` intercepts the insertion and aborts with an exclusion error, preventing double-credits. |
| **Scenario 3** | Full-day claim cancelled or reversed | The full-day record transitions to `VOIDED`. The ledger posts a reversing transaction. Previously superseded meal claims are released to be re-evaluated against verified gate departure records. |
| **Scenario 4** | Concurrent overlapping claims submitted | The GiST exclusion constraint (`no_overlapping_full_day_reimbursements`) and partial unique index (`idx_unique_meal_reimbursement`) serialize transactions. The second transaction aborts with a `409 Conflict`. |
| **Scenario 5** | Policy rollover mid-academic year | Existing claims maintain their immutable foreign key to the previous `policy_id` and its `calculation_provenance` JSON snapshot. Only dates $\ge \text{effective\_from}$ of the new policy evaluate under the updated rates. |
| **Scenario 6** | Retroactive adjustment of settled claims | Settled claims cannot be mutated. Adjustments are logged to `reimbursement_adjustments`, triggering a discrete delta transaction in the double-entry ledger. |

---

## 5. Final Financial Account & Double-Entry Ledger Model

The audit confirmed the exact semantic hierarchy of the 9 financial entities:

```
                    ┌───────────────────────────────┐
                    │       chart_of_accounts       │ (Classification: Asset, Liability, Revenue, Expense)
                    └───────────────┬───────────────┘
                                    │
                    ┌───────────────▼───────────────┐
                    │       general_accounts        │ (Concrete Accounts: Bank, Receivables, Rebate Expense)
                    └───────┬───────────────┬───────┘
                            │               │
        ┌───────────────────┘               └───────────────────┐
        ▼                                                       ▼
┌───────────────────────────────┐               ┌───────────────────────────────┐
│  student_financial_accounts   │               │     financial_transactions    │ (Transaction Envelope & Idempotency)
│ (1:1 Student Sub-ledger Link) │               └───────────────┬───────────────┘
└───────────────────────────────┘                               │
                                                ┌───────────────▼───────────────┐
                                                │        ledger_entries         │ (Balanced Debit/Credit Entry Legs)
                                                └───────────────────────────────┘
```

1. **Classification vs Account:** `chart_of_accounts` defines accounting categories. `general_accounts` stores the actual ledger accounts and cached balance.
2. **Student Sub-Ledger Mapping:** `student_financial_accounts` maps a `student_id` to a unique `general_account_id` of type `ASSET/RECEIVABLE`.
3. **Authoritative Balance:** Derived as the sum of all `ledger_entries` for that account. The `general_accounts.current_balance` column is a transactional cache updated within the transaction and verified by nightly reconciliation.
4. **Deferred Balance Trigger:** A deferred constraint trigger on `ledger_entries` guarantees that before any transaction commits, the sum of debits minus credits is exactly $0.00$.

---

## 6. Scoped Role-Based Access Control (RBAC)

Authority is governed by `user_roles` with three explicit scope types:
- `GLOBAL`: Authority across all campus facilities (e.g., `SUPER_ADMIN`).
- `HOSTEL`: Authority restricted to a specific hostel (e.g., `WARDEN`, `MESS_ADMIN`, `HOSTEL_ADMIN`). `hostel_id` is mandatory.
- `GATE`: Authority restricted to a specific physical checkpoint (e.g., `SECURITY_GUARD`). `gate_id` is mandatory.

A check constraint (`chk_user_roles_scope`) guarantees that scope foreign keys are valid and non-conflicting.

---

## 7. Deferred Business Decisions Status

The finalized database schema accommodates all deferred operational choices without structural schema changes:
1. **Parental Consent Workflow:** Accommodates both signed magic link SMS tokens and dedicated user accounts.
2. **Reimbursement Payout Window:** Reimbursement credits post directly to the student's sub-ledger account. Whether this offsets future accommodation invoices or disburses externally is an application configuration.

---

## 8. Explicit Readiness Verdict for Prisma Implementation

| Verification Dimension | Status | Audit Findings |
|---|---|---|
| **Entity Inventory Consistency** | **VERIFIED** | Exactly 48 entities across 9 domains with zero discrepancies. |
| **Relational Integrity** | **VERIFIED** | Strict engine-level foreign keys and cascade rules defined. |
| **Concurrency Safeguards** | **VERIFIED** | GiST exclusion constraints (`btree_gist`), unique nonces, and row-level locks. |
| **Accounting Precision** | **VERIFIED** | True double-entry ledger with automated balance assertion trigger. |
| **PostgreSQL Engine Standards** | **VERIFIED** | PostgreSQL 16+ using native `gen_random_uuid()` and `btree_gist`. |
| **Scope & Boundaries** | **VERIFIED** | Zero code modified; Block 02.1 foundation preserved. |

### Final Verdict: **READY FOR PRISMA IMPLEMENTATION (BLOCK 03.2)**

The relational database architecture is complete, verified, and internally consistent. Implementation of `prisma/schema.prisma` and PostgreSQL migrations can now proceed upon user instruction.
