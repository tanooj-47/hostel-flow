# HostelFlow — Block 04 Database Integration & Integrity Architecture

**Product:** HostelFlow — Smart Hostel Management Platform  
**Descriptor:** Smart Hostel Management Platform  
**Tagline:** Manage. Monitor. Simplify.  
**Scope:** Concurrency, Advisory Locking, PostgreSQL Integrity, Triggers, Constraints & Double-Entry Accounting  
**Schema Inventory:** 50 Models across 9 Domains, 12 PostgreSQL Migrations  
**Timezone:** Asia/Kolkata  

---

## 1. Concurrency Control & Advisory Locking

### 1.1 64-bit PostgreSQL Advisory Locks (`src/lib/locking.ts`)
To protect against concurrent race conditions during critical allocations, hostel transfers, and meal redemptions, HostelFlow implements transaction-scoped PostgreSQL advisory locks (`pg_advisory_xact_lock`):

```sql
SELECT pg_advisory_xact_lock(hashtextextended($1, 0))
```

- **Namespace Strategy:**
  - Student Lock Key: `student_lock:<student_id>`
  - Meal Redemption Key: `meal_lock:<student_id>:<meal_date>:<meal_type>`
- **Lock Scope:** Transaction-scoped (`pg_advisory_xact_lock`), automatically released upon `COMMIT` or `ROLLBACK` of the Prisma interactive transaction (`prisma.$transaction`).
- **Hash Function:** Uses PostgreSQL 64-bit `hashtextextended(text, bigint)` to ensure negligible collision probability across millions of student records.
- **Execution API:** Executed via Prisma `$queryRaw` to properly support row-returning `SELECT` statements without ORM driver exceptions.

### 1.2 Isolation Levels
- All sensitive financial, allocation, and redemption mutations run inside `prisma.$transaction` ensuring strict ACID transaction isolation.

---

## 2. Double-Entry Accounting Foundation

### 2.1 Balanced Zero-Sum Rule
Every transaction recorded by `FinanceService.postTransaction` guarantees that:

$$\sum \text{Debits} = \sum \text{Credits}$$

- At least two ledger entry legs are required per transaction.
- Leg amounts must be strictly positive ($amount > 0.00$). Negative leg amounts are rejected by application validation and database check constraint `chk_ledger_entries_amount_positive`.
- Balances are computed with exact precision using `Prisma.Decimal` (12 digits, 2 decimal places).
- Cached account balances in `general_accounts.current_balance` are atomically updated based on account normal balance rules:
  - **Asset / Expense:** Normal Balance = `DEBIT`. Debit increments balance; Credit decrements balance.
  - **Liability / Equity / Revenue:** Normal Balance = `CREDIT`. Credit increments balance; Debit decrements balance.

### 2.2 Standard Chart of Accounts
| Code | Account Name | Type | Normal Balance | Description |
|---|---|---|---|---|
| `1100` | Accounts Receivable (Student Control) | `ASSET` | `DEBIT` | Aggregates all outstanding student financial obligations. |
| `1200` | Cash and Bank Balances | `ASSET` | `DEBIT` | Primary operating bank account for payment deposits and refunds. |
| `4100` | Hostel Fee Revenue | `REVENUE` | `CREDIT` | Recognized room and board fee income. |
| `4200` | Fine and Disciplinary Revenue | `REVENUE` | `CREDIT` | Revenue from assessed disciplinary fines and curfew penalties. |
| `5100` | Fine Waiver Expense | `EXPENSE` | `DEBIT` | Institutional expense recognized upon approval of fine waivers. |
| `5200` | Mess Rebate Expense | `EXPENSE` | `DEBIT` | Expense incurred for verified student mess reimbursements. |

---

## 3. Database Triggers & Immutability Protections

### 3.1 Immutable Ledger & Audit Log Protection
- `audit_logs`: Protected by `BEFORE UPDATE` and `BEFORE DELETE` PostgreSQL triggers that unconditionally raise exceptions if an update or delete is attempted (`raise_audit_log_immutable_violation()`).
- `financial_transactions` & `ledger_entries`: Append-only architecture. Historical entries cannot be modified. Adjustments and reversals must be posted as new offsetting transactions referencing `reversal_of_transaction_id`.

### 3.2 Check Constraints & Invariant Enforcement
- `chk_mandatory_emergency_notifications_enabled`: Prevents users from disabling `EMERGENCY` notification channels (`is_enabled = true` is enforced at DB level).
- `chk_payment_allocations_amount_positive`: Enforces `allocated_amount > 0.00` on payment allocations.
- `chk_fines_amount_positive`: Enforces `original_amount > 0.00` and `remaining_payable >= 0.00`.
- `chk_ledger_entries_amount_positive`: Enforces `amount > 0.00` on ledger legs.
- `unique_student_hostel_scoped_meal_redemption`: Composite unique index on `(student_id, hostel_id, meal_date, meal_type)`. Prevents duplicate meal redemptions across all facilities in a student's assigned hostel.

---

## 4. Multi-Domain Entity Relationships & Indexes

### 4.1 Index Coverage
- `students`: `roll_number`, `user_id`, `current_location_state`.
- `student_allocations`: `student_id`, `bed_id`, `allocation_status`, `academic_year`.
- `gate_movement_events`: `student_id, device_reported_at DESC`, `device_id`, `gate_id`, `sync_batch_id`, `qr_token_jti`, `verification_status`.
- `leave_requests`: `student_id, departure_datetime DESC`, `leave_type_id`, `status`.
- `rule_schedules`: `priority_precedence DESC, created_at DESC`.
- `meal_redemptions`: `student_id, redemption_timestamp DESC`, `hostel_id`, `mess_facility_id`, `meal_schedule_id`, `meal_date, meal_type`.
- `financial_transactions`: `transaction_reference`, `transaction_type`, `status`, `idempotency_key`, `posted_at`.
- `audit_logs`: `actor_user_id, performed_at DESC`, `target_entity_type, target_entity_id`, `action_category, action_name`, `hostel_id, performed_at DESC`.
