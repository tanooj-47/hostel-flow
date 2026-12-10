# HostelFlow — Block 03.1 Database Design Execution Report
**Product:** HostelFlow — Smart Hostel Management Platform  
**Tagline:** Manage. Monitor. Simplify.  
**Execution Date:** 2026-11-08  
**Scope:** Block 03.1 Relational Database Architecture Design  
**Status:** Architecture Design Complete — Ready for Review & Approval  

---

## 1. Summary of Completed Work

In accordance with the Block 03.1 directive, we have designed the production-oriented relational database architecture for **HostelFlow**. 

This work was executed strictly as an architectural specification phase:
- No application source code was modified.
- No new packages or dependencies were installed.
- No database migrations or Prisma schema models were executed.
- The existing placeholder at `prisma/schema.prisma` was left untouched.
- All existing workspace files and configuration baselines were preserved.

The comprehensive design specification has been written to:
[`docs/DATABASE_DESIGN.md`](file:///C:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/docs/DATABASE_DESIGN.md)

---

## 2. Architectural Decisions & Blueprint Alignment

### 2.1 Alignment with Block 01 Decisions
| Approved Decision | Database Architecture Implementation | Status |
|---|---|---|
| **AD-01: Dynamic QR Identity** | Defined `gate_movement_events` storing unique `qr_token_jti` nonces with unique indexing. Private signing keys are isolated from the database; only public Ed25519 verification keys are stored in `gate_devices`. | **ALIGNED** |
| **AD-02: Configurable Mess Reimbursement** | Modeled `mess_policies`, `mess_reimbursements`, and `reimbursement_adjustments`. Enforces deterministic precedence (full-day dominance) and uses PostgreSQL GiST exclusion constraints to prevent double-reimbursement across overlapping meal/day intervals. | **ALIGNED** |
| **AD-03: Secure Offline Gate Scanning** | Separate `device_reported_at` and `server_authoritative_at` timestamps. Explicit 4-tier event lifecycle (`LOCALLY_VERIFIED`, `PENDING_SYNC`, `SERVER_CONFIRMED`, `CONFLICT_REJECTED`). Client-generated UUIDv4 idempotency keys for upload retries. | **ALIGNED** |
| **AD-04: Responsive Web App / PWA** | Structured unified user and role tables supporting all 6 personas (`STUDENT`, `SECURITY_GUARD`, `WARDEN`, `MESS_ADMIN`, `HOSTEL_ADMIN`, `SUPER_ADMIN`) mapped to responsive PWA capabilities. | **ALIGNED** |

### 2.2 Core Database Architecture Foundations
1. **Primary Key Strategy:** Universal **UUIDv4** represented as PostgreSQL `UUID`. Eliminates distributed collision risks and enables offline event creation on disconnected devices.
2. **Referential Integrity:** Enforced at the engine level via foreign keys (`ON DELETE RESTRICT` for financial, audit, and movement tables; `ON DELETE CASCADE` only for tightly bound rule conditions).
3. **Timestamp Standardization:** Strictly stored in **UTC** as `TIMESTAMPTZ`. Dual timestamps on gate movements detect device clock manipulation.
4. **Soft-Delete vs. Append-Only:**
   - Operational entities (students, rooms, policies) utilize `deleted_at` soft deletion.
   - Financial transactions, gate movements, and audit logs are **strictly append-only** with engine-level update/delete blocks.
5. **Precision & Money:** Monetary balances and fine amounts utilize `NUMERIC(12, 2)` / Prisma `Decimal(12, 2)` to eliminate floating-point rounding errors.

---

## 3. Subsystem Entity Inventory (41 Entities)

The schema spans 9 cohesive functional domains:

1. **Identity & Access Management (5 entities):**  
   `users`, `roles`, `user_roles`, `students`, `staff_profiles`.
2. **Hostel & Room Management (6 entities):**  
   `hostels`, `hostel_blocks`, `floors`, `rooms`, `beds`, `student_allocations`.
3. **Gate Movement & Offline Sync (6 entities):**  
   `gates`, `gate_devices`, `sync_batches`, `gate_movement_events`, `movement_verifications`, `manual_movement_corrections`.
4. **Leave & Permission Management (4 entities):**  
   `leave_types`, `leave_requests`, `leave_approvals`, `permission_passes`.
5. **Dynamic Rule Engine (6 entities):**  
   `hostel_rules`, `rule_versions`, `rule_conditions`, `rule_schedules`, `rule_violations`, `violation_resolutions`.
6. **Mess Management & Reimbursement (6 entities):**  
   `mess_facilities`, `meal_schedules`, `mess_attendance`, `mess_policies`, `mess_reimbursements`, `reimbursement_adjustments`.
7. **Financial Ledger & Accounts (6 entities):**  
   `student_financial_accounts`, `ledger_entries`, `fines`, `fine_waivers`, `payments`, `payment_allocations`.
8. **Notifications (3 entities):**  
   `notifications`, `notification_deliveries`, `notification_preferences`.
9. **Auditing & Reporting (2 entities):**  
   `audit_logs`, `report_jobs`.

---

## 4. Concurrency & Integrity Safeguards

- **No Overlapping Bed Allocations:** Enforced via PostgreSQL GiST exclusion constraint on `(bed_id, daterange(check_in_date, check_out_date))`.
- **No Overlapping Active Leaves:** Enforced via GiST exclusion constraint on `(student_id, tstzrange(departure_datetime, expected_arrival_datetime))`.
- **No Overlapping Mess Reimbursements:** Enforced via GiST exclusion constraint on `(student_id, tstzrange(period_start, period_end))` preventing simultaneous meal-wise and full-day payouts.
- **Race-Condition Defense in Financials:** Row-level locking (`SELECT ... FOR UPDATE`) on `student_financial_accounts` ensures atomic updates to cached balances when appending ledger records.
- **Dynamic QR Replay Defense:** Unique partial index on `gate_movement_events(qr_token_jti)` prevents duplicate ingestion of rotating nonces.

---

## 5. Potential Conflicts & Recommended Resolutions

During the architectural analysis of Block 03.1, one technical requirement was identified:

### Requirement for PostgreSQL `btree_gist` Extension
- **The Issue:** PostgreSQL core supports GiST range indexing on `daterange` and `tstzrange`, but combining them with equality checks on standard UUID columns (e.g., `student_id WITH =` and `bed_id WITH =`) requires the `btree_gist` extension.
- **Recommendation:** In Block 03.2, the first PostgreSQL migration must include:
  ```sql
  CREATE EXTENSION IF NOT EXISTS btree_gist;
  ```
  This is supported natively by PostgreSQL, AWS RDS, Supabase, and containerized dev environments.

---

## 6. Decision Register for Architecture Approval

### Confirmed Architectural Decisions
- [x] Universal UUIDv4 primary keys across all domain entities.
- [x] Dual timestamp tracking on gate events (`device_reported_at` vs `server_authoritative_at`).
- [x] Four-tier gate event status model (`LOCALLY_VERIFIED`, `PENDING_SYNC`, `SERVER_CONFIRMED`, `CONFLICT_REJECTED`).
- [x] Append-only financial ledger with reversal adjustments instead of row mutations.
- [x] Exclusion constraints to eliminate concurrency races for beds, leaves, and rebates.

### Unresolved Operational Questions
1. **Parent Authentication Workflow:** Should parents/guardians receive dedicated user accounts in `users`, or should leave approval requests be confirmed via signed, expiring SMS/WhatsApp magic links? (Recommended: Magic links for V1 to streamline onboarding).
2. **Mess Rebate Credit Disbursement:** Should approved mess rebates automatically deduct from the subsequent month's hostel accommodation invoice, or accumulate in a withdrawable wallet? (Recommended: Invoiced credit offset for V1).

---

## 7. Next Steps

With Block 03.1 completed, all relational structures, foreign keys, concurrency mechanisms, and indexes are formally specified. 

**Awaiting approval of `docs/DATABASE_DESIGN.md` before proceeding to Block 03.2 (Prisma Schema Implementation & Migrations).**
