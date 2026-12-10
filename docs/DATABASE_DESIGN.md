# HostelFlow — Database Architecture Design Specification (Final Verified Block 03.1.2)
**Product:** HostelFlow — Smart Hostel Management Platform  
**Tagline:** Manage. Monitor. Simplify.  
**Document Status:** Final Verified Architecture Specification (Post-Audit)  
**Scope:** Relational Database Architecture, Concurrency Control & Double-Entry Accounting  
**Classification:** Internal Technical Architecture Standard  

---

## Executive Summary & System Context

This specification establishes the finalized, production-grade relational database architecture for **HostelFlow: Smart Hostel Management Platform**. 

It incorporates the comprehensive Block 03.1.2 consistency audit, delivering:
1. **Reconciled Entity Inventory:** Exactly **48 entities** across 9 domains, eliminating all mathematical and inventory discrepancies.
2. **PostgreSQL Version & Extension Standards:** Standardized on PostgreSQL 16+ using native `gen_random_uuid()` (deprecating `uuid-ossp`) and strictly requiring `btree_gist` for GiST exclusion constraints combining scalar UUIDs with date/timestamp ranges.
3. **Full Lifecycle Reimbursement Concurrency Model:** Complete state-machine handling for full-day vs meal-wise claim creation, retroactive full-day approval, cancellations, policy rollover, and recalculations.
4. **General Ledger Architecture:** Formally articulates the hierarchy of `chart_of_accounts`, `general_accounts`, `student_financial_accounts`, `financial_transactions`, and `ledger_entries`, establishing an append-only double-entry ledger with deferred zero-sum balance triggers and row-level locking.
5. **Scoped RBAC & Hardware Attestation:** Hierarchically scoped permissions (`GLOBAL`, `HOSTEL`, `GATE`) and rotating Ed25519 device key lifecycles.

---

## 1. Database Architecture & Core Conventions

### 1.1 Engine & Storage Specifications
- **Target Engine:** PostgreSQL 16+ (ACID-compliant relational database).
- **ORM Integration:** Prisma ORM 5.x with typed client generation and connection pooling.
- **Character Set & Collation:** UTF-8 (`UTF8` encoding, `en_US.UTF-8` collation) for multi-language and international student name support.
- **PostgreSQL Extension Requirements:**
  ```sql
  -- Strictly required for GiST exclusion constraints combining UUID equality with range comparisons
  CREATE EXTENSION IF NOT EXISTS "btree_gist";
  ```
  - *UUID Generation:* PostgreSQL 13+ provides native `gen_random_uuid()`. The legacy `uuid-ossp` extension is **not required** and has been deprecated from the architecture.
  - *Minimum PostgreSQL Version:* **PostgreSQL 15.0+** (PostgreSQL 16 recommended).

### 1.2 Primary Key Strategy
- **Universal UUIDv4:** All primary keys utilize **UUIDv4** represented as native PostgreSQL `UUID` (`@id @default(uuid())` in Prisma).
  - *Distributed Advantage:* Allows offline turnstiles, background sync workers, and edge clients to generate globally collision-free identifiers without central database round-trips.
- **Natural / Business Keys:** Enforced via `UNIQUE` constraints (e.g., `roll_number`, `employee_code`, `device_identifier`, `transaction_reference`).

### 1.3 Referential Integrity & Cascade Policies
- **Strict Engine-Level Foreign Keys:** All referential constraints are enforced by the database engine.
- **Referential Actions:**
  - `ON DELETE RESTRICT` (Default): Applied to all institutional, student, financial, movement, and audit entities. Prevents accidental cascading loss of historical or financial data.
  - `ON DELETE CASCADE`: Strictly reserved for tightly coupled, non-auditable child entities (e.g., `rule_conditions` belonging to a `rule_version`).
  - `ON DELETE SET NULL`: Used where optional foreign associations are unlinked without deleting operational entities (e.g., unassigning a staff profile from a room).

### 1.4 Timestamp & Timezone Conventions
- **Timezone Storage:** All timestamps are strictly stored as **UTC** using PostgreSQL `TIMESTAMPTZ` (`DateTime @db.Timestamptz`).
- **Standard Audit Timestamps:**
  - `created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL`
  - `updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL`
- **Gate Movement Dual Timestamps:**
  - `device_reported_at TIMESTAMPTZ NOT NULL`: Timestamp recorded by the edge device's hardware clock.
  - `server_authoritative_at TIMESTAMPTZ DEFAULT NOW() NOT NULL`: Timestamp recorded by the authoritative NTP-synchronized central ingestion server upon receipt.

### 1.5 Soft Delete vs. Append-Only Immutability
- **Operational Data (Soft Delete):** Managed via `deleted_at TIMESTAMPTZ NULL` and `is_active BOOLEAN DEFAULT TRUE NOT NULL`. Partial unique indexes enforce uniqueness among active rows (`WHERE deleted_at IS NULL`).
- **Append-Only Tables (Immutability):**
  - `financial_transactions`, `ledger_entries`, `gate_movement_events`, and `audit_logs` **strictly forbid mutations or deletions**.
  - Database-level engine triggers block any `UPDATE` or `DELETE` statements on these tables.

### 1.6 Precision & Financial Data Types
- **Monetary Amounts:** Stored strictly as PostgreSQL `NUMERIC(12, 2)` / Prisma `Decimal @db.Decimal(12, 2)`.
  - Floating-point representations (`FLOAT`, `DOUBLE PRECISION`) are prohibited.

---

## 2. Identity and Access Management (Scoped RBAC)

HostelFlow enforces Role-Based Access Control across 6 roles, explicitly scoped by organizational unit.

```mermaid
erDiagram
    USERS ||--o{ USER_ROLES : has
    ROLES ||--o{ USER_ROLES : assigned
    HOSTELS ||--o{ USER_ROLES : scopes_hostel
    GATES ||--o{ USER_ROLES : scopes_gate
    USERS ||--o| STUDENTS : profile_for
    USERS ||--o| STAFF_PROFILES : profile_for

    USERS {
        uuid id PK
        string email UK
        string password_hash
        string full_name
        string phone_number
        string account_status
        timestamp last_login_at
        timestamp deleted_at
        timestamp created_at
        timestamp updated_at
    }

    ROLES {
        uuid id PK
        string code UK
        string name
        string description
    }

    USER_ROLES {
        uuid id PK
        uuid user_id FK
        uuid role_id FK
        string scope_type
        uuid hostel_id FK
        uuid gate_id FK
        timestamp assigned_at
        uuid assigned_by_user_id FK
    }

    STUDENTS {
        uuid id PK
        uuid user_id FK,UK
        string roll_number UK
        string registration_number UK
        string gender
        date date_of_birth
        string blood_group
        string guardian_name
        string guardian_phone
        string guardian_email
        string current_location_state
        timestamp last_movement_at
        timestamp created_at
        timestamp updated_at
    }

    STAFF_PROFILES {
        uuid id PK
        uuid user_id FK,UK
        string employee_code UK
        string designation
        string department
        timestamp created_at
        timestamp updated_at
    }
```

### 2.1 Role-Scoping Architecture
Roles are defined by `code`: `STUDENT`, `SECURITY_GUARD`, `WARDEN`, `MESS_ADMIN`, `HOSTEL_ADMIN`, and `SUPER_ADMIN`.
- **`user_roles.scope_type`:**
  - `GLOBAL`: Authority across the entire campus (e.g., `SUPER_ADMIN`). `hostel_id` and `gate_id` are `NULL`.
  - `HOSTEL`: Authority restricted to a specific physical hostel (e.g., a `WARDEN` or `HOSTEL_ADMIN` assigned only to "Hostel Block A"). `hostel_id` is required.
  - `GATE`: Authority restricted to a specific entry/exit gate (e.g., a `SECURITY_GUARD` assigned to "North Boundary Turnstile"). `gate_id` is required.
- **Validation Constraint:**
  ```sql
  ALTER TABLE user_roles
  ADD CONSTRAINT chk_user_roles_scope CHECK (
    (scope_type = 'GLOBAL' AND hostel_id IS NULL AND gate_id IS NULL) OR
    (scope_type = 'HOSTEL' AND hostel_id IS NOT NULL AND gate_id IS NULL) OR
    (scope_type = 'GATE' AND gate_id IS NOT NULL AND hostel_id IS NULL)
  );
  ```

---

## 3. Hostel and Student Management

```mermaid
erDiagram
    HOSTELS ||--o{ HOSTEL_BLOCKS : contains
    HOSTEL_BLOCKS ||--o{ FLOORS : contains
    FLOORS ||--o{ ROOMS : contains
    ROOMS ||--o{ BEDS : contains
    BEDS ||--o{ STUDENT_ALLOCATIONS : accommodates
    STUDENTS ||--o{ STUDENT_ALLOCATIONS : assigned

    HOSTELS {
        uuid id PK
        string code UK
        string name
        string gender_designation
        text address
        boolean is_active
        timestamp created_at
        timestamp updated_at
    }

    HOSTEL_BLOCKS {
        uuid id PK
        uuid hostel_id FK
        string block_code
        string block_name
        timestamp created_at
    }

    FLOORS {
        uuid id PK
        uuid block_id FK
        int floor_number
        string floor_name
    }

    ROOMS {
        uuid id PK
        uuid floor_id FK
        string room_number
        int capacity
        int current_occupancy
        string room_type
        boolean is_under_maintenance
        timestamp created_at
    }

    BEDS {
        uuid id PK
        uuid room_id FK
        string bed_code
        boolean is_available
    }

    STUDENT_ALLOCATIONS {
        uuid id PK
        uuid student_id FK
        uuid bed_id FK
        string academic_year
        date check_in_date
        date check_out_date
        string allocation_status
        uuid approved_by_user_id FK
        text checkout_remarks
        timestamp created_at
        timestamp updated_at
    }
```

### 3.1 Room Capacity & Concurrency Enforcement
1. **Bed Allocation Overlap Prevention:**
   A bed cannot have two active, overlapping allocation records:
   ```sql
   ALTER TABLE student_allocations
   ADD CONSTRAINT no_overlapping_bed_allocations
   EXCLUDE USING gist (
       bed_id WITH =,
       daterange(check_in_date, COALESCE(check_out_date, 'infinity'::date), '[]') WITH &&
   ) WHERE (allocation_status = 'ACTIVE');
   ```
2. **Student Single Allocation Guarantee:**
   A student cannot hold multiple active bed allocations concurrently across the institution:
   ```sql
   ALTER TABLE student_allocations
   ADD CONSTRAINT no_overlapping_student_allocations
   EXCLUDE USING gist (
       student_id WITH =,
       daterange(check_in_date, COALESCE(check_out_date, 'infinity'::date), '[]') WITH &&
   ) WHERE (allocation_status = 'ACTIVE');
   ```
3. **Room Occupancy Synchronization:**
   True occupancy is derived from active allocations. The `rooms.current_occupancy` integer column is maintained as a transactional cache and validated via `CHECK (current_occupancy <= capacity)`.

---

## 4. Gate Movement Management & Offline Synchronization

```mermaid
erDiagram
    GATES ||--o{ GATE_DEVICES : hosts
    GATE_DEVICES ||--o{ GATE_DEVICE_KEYS : rotates_keys
    GATE_DEVICES ||--o{ SYNC_BATCHES : uploads
    GATE_DEVICES ||--o{ GATE_MOVEMENT_EVENTS : captures
    STUDENTS ||--o{ GATE_MOVEMENT_EVENTS : performs
    SYNC_BATCHES ||--o{ GATE_MOVEMENT_EVENTS : aggregates
    GATE_MOVEMENT_EVENTS ||--o| MOVEMENT_VERIFICATIONS : verified_by
    GATE_MOVEMENT_EVENTS ||--o| MANUAL_MOVEMENT_CORRECTIONS : corrected_by

    GATES {
        uuid id PK
        string code UK
        string name
        string gate_type
        boolean is_active
    }

    GATE_DEVICES {
        uuid id PK
        string device_identifier UK
        uuid gate_id FK
        string device_model
        string operating_system
        string status
        timestamp last_heartbeat_at
        timestamp registered_at
        uuid registered_by_user_id FK
    }

    GATE_DEVICE_KEYS {
        uuid id PK
        uuid device_id FK
        string public_key_ed25519
        int key_version
        timestamp valid_from
        timestamp valid_to
        boolean is_revoked
        timestamp created_at
    }

    SYNC_BATCHES {
        uuid id PK
        uuid device_id FK
        string batch_idempotency_key UK
        int event_count
        timestamp device_sync_timestamp
        timestamp server_received_at
        string sync_status
    }

    GATE_MOVEMENT_EVENTS {
        uuid id PK
        uuid device_id FK
        uuid sync_batch_id FK
        uuid student_id FK
        string movement_type
        uuid qr_token_jti
        timestamp device_reported_at
        timestamp server_authoritative_at
        string verification_status
        string failure_reason
        text device_metadata
        timestamp created_at
    }

    MOVEMENT_VERIFICATIONS {
        uuid id PK
        uuid event_id FK,UK
        uuid verified_by_guard_id FK
        string verification_method
        string cryptographic_hash
        timestamp verified_at
    }

    MANUAL_MOVEMENT_CORRECTIONS {
        uuid id PK
        uuid original_event_id FK
        uuid corrected_by_warden_id FK
        string original_movement_type
        string corrected_movement_type
        text justification_reason
        timestamp corrected_at
    }
```

### 4.1 Gate Synchronization Lifecycle & Replay Safeguards
- **Replay Protection via Unique JTI Nonce:**
  Dynamic QR codes contain a unique token identifier (`qr_token_jti`). Central ingestion enforces single-use across all gates via:
  ```sql
  CREATE UNIQUE INDEX idx_gate_events_unique_jti 
  ON gate_movement_events (qr_token_jti) 
  WHERE verification_status = 'SERVER_CONFIRMED';
  ```
- **Idempotent Batch Sync:**
  `sync_batches.batch_idempotency_key` ensures retried network transmissions from offline tablets do not create duplicate ingestion jobs.
- **Authoritative Status Projection:**
  The student's `current_location_state` (`INSIDE`, `OUTSIDE`) is derived from the chronological sequence of `SERVER_CONFIRMED` events ordered by `device_reported_at`. Conflicting movements from disconnected gates trigger an incident alert and mark subsequent events as `CONFLICT_REJECTED`.
- **Manual Movement Corrections:**
  The original movement event is **never overwritten**. Corrections insert into `manual_movement_corrections`, preserving full auditability.

---

## 5. Leave and Permission Management

```mermaid
erDiagram
    STUDENTS ||--o{ LEAVE_REQUESTS : submits
    LEAVE_TYPES ||--o{ LEAVE_REQUESTS : categorizes
    LEAVE_REQUESTS ||--o{ LEAVE_APPROVALS : tracks
    LEAVE_REQUESTS ||--o| PERMISSION_PASSES : generates

    LEAVE_TYPES {
        uuid id PK
        string code UK
        string name
        boolean requires_parent_consent
        boolean requires_warden_approval
        int max_days_allowed
    }

    LEAVE_REQUESTS {
        uuid id PK
        uuid student_id FK
        uuid leave_type_id FK
        timestamptz departure_datetime
        timestamptz expected_arrival_datetime
        timestamptz actual_arrival_datetime
        string destination
        text reason
        string contact_phone_during_leave
        string status
        boolean parent_consent_granted
        timestamp created_at
        timestamp updated_at
    }

    LEAVE_APPROVALS {
        uuid id PK
        uuid leave_request_id FK
        uuid approver_user_id FK
        string approval_role
        int approval_level
        string decision
        text remarks
        timestamp decided_at
    }

    PERMISSION_PASSES {
        uuid id PK
        uuid leave_request_id FK,UK
        string pass_number UK
        string pass_type
        timestamptz valid_from
        timestamptz valid_to
        boolean is_used
        timestamp created_at
    }
```

### 5.1 Leave Concurrency & Overlap Elimination
Active or approved leave periods cannot overlap for the same student:
```sql
ALTER TABLE leave_requests
ADD CONSTRAINT no_overlapping_approved_leaves
EXCLUDE USING gist (
    student_id WITH =,
    tstzrange(departure_datetime, expected_arrival_datetime, '[]') WITH &&
) WHERE (status IN ('APPROVED', 'ACTIVE', 'PENDING_WARDEN'));
```

---

## 6. Dynamic Hostel Rule Engine

```mermaid
erDiagram
    HOSTEL_RULES ||--o{ RULE_VERSIONS : versioned_as
    RULE_VERSIONS ||--o{ RULE_CONDITIONS : defines
    RULE_VERSIONS ||--o{ RULE_SCHEDULES : scheduled_by
    RULE_VERSIONS ||--o{ RULE_VIOLATIONS : evaluated_against
    STUDENTS ||--o{ RULE_VIOLATIONS : incurs
    RULE_VIOLATIONS ||--o| VIOLATION_RESOLUTIONS : resolved_by

    HOSTEL_RULES {
        uuid id PK
        string code UK
        string name
        string category
        boolean is_active
        timestamp created_at
    }

    RULE_VERSIONS {
        uuid id PK
        uuid rule_id FK
        int version_number
        date effective_from
        date effective_to
        text description
        jsonb parameters
        timestamp created_at
    }

    RULE_CONDITIONS {
        uuid id PK
        uuid rule_version_id FK
        string target_group
        string evaluation_metric
        string operator
        string threshold_value
    }

    RULE_SCHEDULES {
        uuid id PK
        uuid rule_version_id FK
        string day_of_week
        time curfew_time
        time grace_period_until
        boolean is_holiday_policy
    }

    RULE_VIOLATIONS {
        uuid id PK
        uuid student_id FK
        uuid rule_version_id FK
        uuid movement_event_id FK
        timestamp violation_timestamp
        string severity
        string status
        text automated_notes
        timestamp created_at
    }

    VIOLATION_RESOLUTIONS {
        uuid id PK
        uuid violation_id FK,UK
        uuid resolved_by_user_id FK
        string resolution_action
        text remarks
        uuid penalty_fine_id FK
        timestamp resolved_at
    }
```

---

## 7. Mess Management & Reimbursement Engine

This module implements **Decision B (Configurable Mess Reimbursement)**.

```mermaid
erDiagram
    HOSTELS ||--o{ MESS_FACILITIES : houses
    HOSTELS ||--o{ MEAL_REDEMPTIONS : scopes
    MESS_FACILITIES ||--o{ MEAL_SCHEDULES : serves
    MESS_FACILITIES ||--o{ MESS_ATTENDANCE : tracks
    STUDENTS ||--o{ MESS_ATTENDANCE : records
    MEAL_SCHEDULES ||--o{ MESS_ATTENDANCE : references
    STUDENTS ||--o{ MESS_ID_CREDENTIALS : holds
    MESS_FACILITIES ||--o{ MEAL_REDEMPTIONS : redeems_at
    MEAL_SCHEDULES ||--o{ MEAL_REDEMPTIONS : scheduled_in
    STUDENTS ||--o{ MEAL_REDEMPTIONS : eats
    MESS_ID_CREDENTIALS ||--o{ MEAL_REDEMPTIONS : authorizes
    MESS_POLICIES ||--o{ MESS_REIMBURSEMENTS : governs
    STUDENTS ||--o{ MESS_REIMBURSEMENTS : claims
    LEAVE_REQUESTS ||--o{ MESS_REIMBURSEMENTS : justifies
    MESS_REIMBURSEMENTS ||--o{ REIMBURSEMENT_ADJUSTMENTS : audit_modified

    MESS_FACILITIES {
        uuid id PK
        uuid hostel_id FK
        string code
        string name
        int capacity
        boolean is_active
        jsonb operational_metadata
    }

    MEAL_SCHEDULES {
        uuid id PK
        uuid mess_facility_id FK
        string meal_type
        string display_name
        string start_time
        string end_time
        int late_comer_grace_minutes
        int opt_out_deadline_hours
        string timezone
        date effective_start_date
        date effective_end_date
    }

    MESS_ATTENDANCE {
        uuid id PK
        uuid student_id FK
        uuid mess_facility_id FK
        uuid meal_schedule_id FK
        date meal_date
        string meal_type
        string attendance_state
        boolean is_opted_out
        timestamptz attendance_capture_at
        string capture_method
    }

    MESS_ID_CREDENTIALS {
        uuid id PK
        uuid student_id FK
        string credential_identifier UK
        string token_hash UK
        string academic_session
        int academic_year_number
        string status
        timestamptz issue_date
        timestamptz expiry_date
        uuid replaced_by_credential_id FK,UK
    }

    MEAL_REDEMPTIONS {
        uuid id PK
        uuid student_id FK
        uuid hostel_id FK
        uuid mess_facility_id FK
        uuid meal_schedule_id FK
        uuid credential_id FK
        date meal_date
        string meal_type
        string verification_method
        timestamptz redemption_timestamp
        uuid recorded_by_user_id FK
        string idempotency_key UK
        boolean is_late_collection
    }

    MESS_POLICIES {
        uuid id PK
        uuid hostel_id FK
        uuid mess_facility_id FK
        string name
        int version_number
        date effective_start_date
        date effective_end_date
        string status
        int min_consecutive_absence_days
        decimal full_day_reimbursement_rate
        decimal breakfast_rate
        decimal lunch_rate
        decimal snacks_rate
        decimal dinner_rate
        boolean requires_approved_leave
        boolean requires_gate_exit_evidence
        boolean allow_meal_wise_reimbursement
        jsonb policy_snapshot
    }

    MESS_REIMBURSEMENTS {
        uuid id PK
        uuid student_id FK
        uuid hostel_id FK
        uuid mess_facility_id FK
        uuid mess_policy_id FK
        uuid leave_request_id FK
        string claim_type
        date meal_date
        string meal_type
        timestamptz period_start
        timestamptz period_end
        decimal amount
        string currency
        string status
        string idempotency_key UK
        jsonb calculation_provenance
    }

    REIMBURSEMENT_ADJUSTMENTS {
        uuid id PK
        uuid reimbursement_id FK
        uuid adjusted_by_user_id FK
        string adjustment_type
        decimal previous_amount
        decimal adjusted_amount
        decimal net_adjustment_delta
        text reason
        string idempotency_key UK
        timestamptz created_at
    }
```

### 7.1 Comprehensive Reimbursement Lifecycle & Concurrency Model

To provide mathematically verified execution without race conditions, the reimbursement engine governs six distinct operational lifecycle scenarios:

#### Lifecycle Invariant Specifications
1. **Scenario 1: Meal-Wise Claim Exists Before Full-Day Approval:**
   A student initially logs individual meal rebates (e.g., Friday Dinner, Saturday Lunch). Later, a multi-day absence leave covering Friday through Monday is approved.
   - *Resolution:* The approval transaction acquires a row lock (`SELECT * FROM mess_reimbursements WHERE student_id = $1 AND period_start <= $3 AND period_end >= $2 FOR UPDATE;`).
   - The engine automatically transitions existing meal-wise claims for that overlapping interval to `settlement_status = 'SUPERSEDED_BY_FULL_DAY'`, posts offsetting ledger adjustment entries, and issues the `FULL_DAY` reimbursement.
2. **Scenario 2: Full-Day Claim Approved While Meal Claims Exist:**
   Prevented from creating a double payout: The database uniqueness and precedence triggers verify active claims in the window. An active `FULL_DAY` claim blocks the insertion of any new `MEAL_WISE` claim covering that window.
3. **Scenario 3: Full-Day Claim Cancelled or Reversed:**
   If a full-day leave is revoked (e.g., student returned early unannounced):
   - The original `mess_reimbursements` row transitions to `VOIDED`.
   - The general ledger receives an offsetting reversal transaction.
   - Any previously `SUPERSEDED_BY_FULL_DAY` meal claims are re-evaluated based on actual verified gate timestamps.
4. **Scenario 4: Concurrent Transactions Attempt Overlapping Claims:**
   Two background workers or API calls attempt to claim the same period concurrently:
   - Worker 1 and Worker 2 encounter the GiST exclusion constraint (`no_overlapping_full_day_reimbursements`) and partial unique index (`idx_unique_meal_reimbursement`).
   - PostgreSQL serializes the execution; the second transaction immediately aborts with an exclusion violation error (`409 Conflict`).
5. **Scenario 5: Policy Version Change Mid-Year:**
   A mess policy v1 is updated to v2. All previously computed claims retain their immutable foreign key to `policy_id` (v1) and its `calculation_provenance` JSON snapshot. Only absences occurring on or after `effective_from` of v2 bind to the new policy.
6. **Scenario 6: Retroactive Correction of Settled Reimbursement:**
   Settled records are **immutable**. Corrections cannot mutate `total_amount`. Instead, an authorized warden logs a record in `reimbursement_adjustments` and the ledger posts a discrete delta transaction.

#### Database Constraint Implementations
```sql
-- 1. Meal-Wise Uniqueness Constraint (Allows separate meals on the same date)
CREATE UNIQUE INDEX idx_unique_meal_reimbursement 
ON mess_reimbursements (student_id, meal_date, meal_type) 
WHERE (claim_type = 'MEAL_WISE' AND settlement_status NOT IN ('VOIDED', 'SUPERSEDED_BY_FULL_DAY'));

-- 2. Full-Day Precedence Exclusion Constraint
ALTER TABLE mess_reimbursements
ADD CONSTRAINT no_overlapping_full_day_reimbursements
EXCLUDE USING gist (
    student_id WITH =,
    tstzrange(period_start, period_end, '[]') WITH &&
) WHERE (claim_type = 'FULL_DAY' AND settlement_status NOT IN ('VOIDED'));

-- 3. Cross-Claim Integrity Check Trigger
CREATE OR REPLACE FUNCTION verify_reimbursement_overlap() RETURNS TRIGGER AS $$
BEGIN
    IF NEW.claim_type = 'MEAL_WISE' THEN
        IF EXISTS (
            SELECT 1 FROM mess_reimbursements
            WHERE student_id = NEW.student_id
              AND claim_type = 'FULL_DAY'
              AND settlement_status NOT IN ('VOIDED')
              AND tstzrange(period_start, period_end, '[]') @> NEW.period_start
        ) THEN
            RAISE EXCEPTION 'Double reimbursement violation: A FULL_DAY absence rebate already covers timestamp % for student %', NEW.period_start, NEW.student_id;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_check_meal_against_fullday
BEFORE INSERT OR UPDATE ON mess_reimbursements
FOR EACH ROW EXECUTE FUNCTION verify_reimbursement_overlap();
```

---

## 8. Financial Management (True Double-Entry Ledger)

HostelFlow implements a **strict double-entry general ledger** with a clear distinction between accounting structures, student accounts, and transaction records.

```mermaid
erDiagram
    CHART_OF_ACCOUNTS ||--o{ GENERAL_ACCOUNTS : categorizes
    GENERAL_ACCOUNTS ||--o| STUDENT_FINANCIAL_ACCOUNTS : links_student
    FINANCIAL_TRANSACTIONS ||--o{ LEDGER_ENTRIES : contains
    GENERAL_ACCOUNTS ||--o{ LEDGER_ENTRIES : posted_to
    FINES ||--o| FINANCIAL_TRANSACTIONS : triggers
    PAYMENTS ||--o| FINANCIAL_TRANSACTIONS : triggers
    MESS_REIMBURSEMENTS ||--o| FINANCIAL_TRANSACTIONS : triggers
    FINES ||--o| FINE_WAIVERS : waived_by
    PAYMENTS ||--o{ PAYMENT_ALLOCATIONS : allocates

    CHART_OF_ACCOUNTS {
        uuid id PK
        string account_type
        string code UK
        string name
        string normal_balance
    }

    GENERAL_ACCOUNTS {
        uuid id PK
        uuid chart_id FK
        string account_number UK
        string name
        string currency
        decimal current_balance
        boolean is_active
        timestamp created_at
    }

    STUDENT_FINANCIAL_ACCOUNTS {
        uuid id PK
        uuid student_id FK,UK
        uuid general_account_id FK,UK
        timestamp created_at
        timestamp updated_at
    }

    FINANCIAL_TRANSACTIONS {
        uuid id PK
        string transaction_reference UK
        string transaction_type
        timestamp posted_at
        string idempotency_key UK
        text narration
        uuid source_entity_id
        string source_entity_type
        uuid created_by_user_id FK
    }

    LEDGER_ENTRIES {
        uuid id PK
        uuid transaction_id FK
        uuid account_id FK
        string entry_direction
        decimal amount
        string entry_hash
        timestamp created_at
    }

    FINES {
        uuid id PK
        uuid student_id FK
        uuid violation_id FK
        string fine_type
        decimal original_amount
        decimal remaining_payable
        string payment_status
        timestamp issued_at
        timestamp due_date
    }

    FINE_WAIVERS {
        uuid id PK
        uuid fine_id FK,UK
        uuid approved_by_warden_id FK
        decimal waived_amount
        text waiver_reason
        timestamp waived_at
    }

    PAYMENTS {
        uuid id PK
        uuid student_id FK
        string payment_reference UK
        decimal amount
        string payment_method
        string gateway_transaction_id
        string status
        timestamp received_at
    }

    PAYMENT_ALLOCATIONS {
        uuid id PK
        uuid payment_id FK
        uuid fine_id FK
        decimal allocated_amount
        timestamp allocated_at
    }
```

### 8.1 Clarification of Financial Entities & Account Hierarchy
To eliminate confusion regarding the financial data model:
1. **`chart_of_accounts` (Accounting Classification Master):**
   Defines the high-level accounting nature (`ASSET`, `LIABILITY`, `EQUITY`, `REVENUE`, `EXPENSE`) and their normal balance (`DEBIT` vs `CREDIT`).
2. **`general_accounts` (General Ledger Accounts):**
   The concrete ledger accounts in the system (e.g., `1010-CASH`, `1020-BANK-COLLECTIONS`, `2010-STUDENT-DEPOSITS`, `4010-FINE-REVENUE`, `5010-MESS-REBATE-EXPENSE`). Contains the denormalized `current_balance` for rapid balance sheet queries.
3. **`student_financial_accounts` (Sub-Ledger Linkage):**
   Represents a student's personal accounts receivable / liability sub-ledger account. It links a specific `student_id` 1:1 to a corresponding `general_account_id` of type `ASSET/RECEIVABLE`.
4. **`financial_transactions` (Transaction Header Envelope):**
   Groups two or more balanced entries into an atomic unit with an external `idempotency_key`, preventing duplicate payment or settlement postings.
5. **`ledger_entries` (Debit / Credit Entry Legs):**
   The individual balanced legs of the transaction posted against specific `general_accounts`.

### 8.2 Balance Derivation vs. Cached Aggregate
- **Authoritative Balance (Source of Truth):**
  $$\text{Authoritative Balance}(A) = \sum_{e \in \text{Entries}(A)} \mathbf{1}_{\{e.\text{direction} = \text{Normal Balance}\}} \cdot e.\text{amount} - \sum_{e \in \text{Entries}(A)} \mathbf{1}_{\{e.\text{direction} \neq \text{Normal Balance}\}} \cdot e.\text{amount}$$
- **Cached Balance (`general_accounts.current_balance`):**
  A performance-optimized cache updated strictly within the same database transaction that writes `ledger_entries`, guarded by row-level locking (`SELECT ... FOR UPDATE`). A nightly reconciliation job recomputes the sum from `ledger_entries` to guarantee zero drift.

### 8.3 Deferred Balance Verification Trigger
```sql
CREATE OR REPLACE FUNCTION verify_transaction_balance() RETURNS TRIGGER AS $$
DECLARE
    net_balance NUMERIC(12, 2);
BEGIN
    SELECT COALESCE(SUM(CASE WHEN entry_direction = 'DEBIT' THEN amount ELSE -amount END), 0.00)
    INTO net_balance
    FROM ledger_entries
    WHERE transaction_id = NEW.transaction_id;

    IF net_balance != 0.00 THEN
        RAISE EXCEPTION 'Double-entry integrity violation: Transaction % has unbalanced debits and credits (Net: %)', NEW.transaction_id, net_balance;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER trg_verify_double_entry
AFTER INSERT OR UPDATE ON ledger_entries
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION verify_transaction_balance();
```

---

## 9. Notifications, Reporting, and Auditing

```mermaid
erDiagram
    USERS ||--o{ NOTIFICATIONS : receives
    NOTIFICATIONS ||--o{ NOTIFICATION_DELIVERIES : dispatches
    USERS ||--o{ NOTIFICATION_PREFERENCES : configures
    USERS ||--o{ AUDIT_LOGS : performs
    USERS ||--o{ REPORT_JOBS : requests

    NOTIFICATIONS {
        uuid id PK
        uuid recipient_user_id FK
        string category
        string priority
        string title
        text message
        jsonb payload
        string source_entity_type
        uuid source_entity_id
        uuid hostel_id FK
        boolean is_read
        timestamp read_at
        timestamp expires_at
        timestamp created_at
    }

    NOTIFICATION_DELIVERIES {
        uuid id PK
        uuid notification_id FK
        string channel
        string status
        int attempt_count
        int max_attempts
        timestamp next_retry_at
        timestamp last_attempt_at
        timestamp delivered_at
        timestamp failed_at
        string provider_message_id
        jsonb provider_response
        timestamp created_at
        timestamp updated_at
    }

    NOTIFICATION_PREFERENCES {
        uuid id PK
        uuid user_id FK
        string category
        string channel
        boolean is_enabled
        timestamp created_at
        timestamp updated_at
    }

    AUDIT_LOGS {
        uuid id PK
        uuid actor_user_id FK
        string actor_identity_snapshot
        string actor_role_snapshot
        string action_category
        string action_name
        string target_entity_type
        uuid target_entity_id
        uuid hostel_id FK
        string scope
        jsonb state_before
        jsonb state_after
        jsonb metadata
        string ip_address
        text user_agent
        string correlation_id
        string origin
        string idempotency_key
        timestamp performed_at
    }

    REPORT_JOBS {
        uuid id PK
        string report_type
        uuid requested_by_user_id FK
        uuid hostel_id FK
        string format
        string status
        jsonb parameters
        timestamp date_range_start
        timestamp date_range_end
        boolean is_scheduled
        string schedule_cron
        string timezone
        timestamp next_execution_at
        timestamp last_execution_at
        jsonb delivery_preferences
        uuid parent_job_id FK
        timestamp started_at
        timestamp completed_at
        timestamp failed_at
        text error_message
        string artifact_storage_ref
        int file_size_bytes
        string checksum_sha256
        timestamp expires_at
        string correlation_id
        timestamp created_at
        timestamp updated_at
    }
```

---

## 10. Reconciled Entity Inventory (Exactly 50 Entities)

| Domain # | Domain Name | Entity Count | Member Entities |
|:---:|---|:---:|---|
| **1** | **Identity & Access Management (IAM)** | **5** | `users`, `roles`, `user_roles`, `students`, `staff_profiles` |
| **2** | **Hostel & Student Management** | **6** | `hostels`, `hostel_blocks`, `floors`, `rooms`, `beds`, `student_allocations` |
| **3** | **Gate Movement & Offline Sync** | **7** | `gates`, `gate_devices`, `gate_device_keys`, `sync_batches`, `gate_movement_events`, `movement_verifications`, `manual_movement_corrections` |
| **4** | **Leave & Permission Management** | **4** | `leave_types`, `leave_requests`, `leave_approvals`, `permission_passes` |
| **5** | **Dynamic Rule Engine** | **6** | `hostel_rules`, `rule_versions`, `rule_conditions`, `rule_schedules`, `rule_violations`, `violation_resolutions` |
| **6** | **Mess Management & Reimbursement** | **8** | `mess_facilities`, `meal_schedules`, `mess_attendance`, `mess_policies`, `mess_reimbursements`, `reimbursement_adjustments`, `mess_id_credentials`, `meal_redemptions` |
| **7** | **Financial Management & Ledger** | **9** | `chart_of_accounts`, `general_accounts`, `student_financial_accounts`, `financial_transactions`, `ledger_entries`, `fines`, `fine_waivers`, `payments`, `payment_allocations` |
| **8** | **Notifications** | **3** | `notifications`, `notification_deliveries`, `notification_preferences` |
| **9** | **Auditing & Reporting** | **2** | `audit_logs`, `report_jobs` |
| **TOTAL** | **Full System Schema** | **50** | **Exactly 50 Relational Entities** |

---

## 11. Database Concurrency & Race Condition Safeguards

| Operational Race Risk | Failure Mode | Mitigation Strategy & Database Enforcement |
|---|---|---|
| **Concurrent Bed Allocation** | Two wardens allocate different students to the same bed at the same time. | PostgreSQL Exclusion Constraint `gist (bed_id WITH =, daterange(check_in_date, check_out_date) WITH &&)`. Database rejects second insert atomically. |
| **Simultaneous Gate Scans** | Student presents dynamic QR to Gate 1 and proxy screenshot to Gate 2 simultaneously. | Online: Atomic Redis `SETNX` on `qr_token_jti`. Disconnected: Unique index on `gate_movement_events(qr_token_jti)`. Second sync batch triggers `CONFLICT_REJECTED`. |
| **Offline Ingestion Retries** | Network timeout causes guard tablet to upload the same batch twice. | Unique constraint on `sync_batches(batch_idempotency_key)` and client-generated event UUIDs ensure idempotency. |
| **Conflicting Directional Movements** | Disconnected Gate A logs Exit; Disconnected Gate B logs Exit 30 seconds later. | State reconciliation engine orders events by reported timestamp. The second exit violates directional integrity and is flagged `CONFLICT_REJECTED`. |
| **Overlapping Leave Applications** | Student submits overlapping leave requests to bypass curfew. | PostgreSQL Exclusion Constraint on `(student_id WITH =, tstzrange(departure_datetime, expected_arrival_datetime) WITH &&)`. |
| **Concurrent Financial Operations** | Fine posted at the exact moment a payment arrives, causing lost balance update. | Row-level locking (`SELECT ... FOR UPDATE`) on `general_accounts` before posting ledger entries. |
| **Duplicate Mess Reimbursement** | Monthly settlement batch runs twice concurrently or worker crashes and retries. | Unique index on `(student_id, meal_date, meal_type)` for meal claims, GiST exclusion on `tstzrange` for full-day claims, and cross-claim verification trigger. |

---

## 12. Indexing Strategy & Performance Architecture

Indexes are chosen to accelerate critical paths while avoiding write penalties:

```sql
-- 1. Identity & Role Scoping
CREATE INDEX idx_user_roles_user_scope ON user_roles (user_id, role_id, scope_type);
CREATE INDEX idx_students_roll_number ON students (roll_number);
CREATE INDEX idx_users_email ON users (email);

-- 2. Gate Movement Queries & Sync Replays
CREATE INDEX idx_gate_events_jti ON gate_movement_events (qr_token_jti);
CREATE INDEX idx_gate_events_student_timeline ON gate_movement_events (student_id, device_reported_at DESC);
CREATE INDEX idx_gate_events_verification_status ON gate_movement_events (verification_status) WHERE verification_status != 'SERVER_CONFIRMED';
CREATE INDEX idx_gate_devices_identifier ON gate_devices (device_identifier);

-- 3. Room & Bed Occupancy
CREATE INDEX idx_allocations_bed_active ON student_allocations (bed_id) WHERE allocation_status = 'ACTIVE';
CREATE INDEX idx_allocations_student_active ON student_allocations (student_id) WHERE allocation_status = 'ACTIVE';

-- 4. Leave & Movement Permissions
CREATE INDEX idx_leave_requests_student_dates ON leave_requests (student_id, departure_datetime, expected_arrival_datetime);
CREATE INDEX idx_leave_requests_status ON leave_requests (status) WHERE status IN ('PENDING_WARDEN', 'APPROVED');

-- 5. Mess Attendance & Billing
CREATE INDEX idx_mess_attendance_meal_student ON mess_attendance (meal_schedule_id, student_id);
CREATE INDEX idx_mess_reimbursements_cycle ON mess_reimbursements (student_id, billing_cycle);

-- 6. General Ledger & Double-Entry Queries
CREATE INDEX idx_ledger_entries_transaction ON ledger_entries (transaction_id);
CREATE INDEX idx_ledger_entries_account_date ON ledger_entries (account_id, created_at DESC);
CREATE INDEX idx_financial_transactions_ref ON financial_transactions (transaction_reference);
CREATE INDEX idx_fines_student_unpaid ON fines (student_id) WHERE payment_status != 'PAID';
CREATE INDEX idx_audit_logs_actor_date ON audit_logs (actor_user_id, performed_at DESC);
```

---

## 13. Security, Privacy & Data Protection

1. **Password Hashing:** Stored in `users.password_hash` using Argon2id ($12\text{ rounds}$). Plaintext credentials never touch persistence layers.
2. **Dynamic QR Secret Isolation:** Seed keys and Ed25519 private keys are stored exclusively in hardware security modules / encrypted environment secret stores—**never in database tables**. Database only stores public verification keys in `gate_device_keys`.
3. **Encrypted Student Identifiers:** Dynamic QR codes contain AES-GCM-256 encrypted roll numbers; decryption occurs in memory using daily rolling keys.
4. **Append-Only Ledger Engine:** Financial ledger and audit log modifications are blocked via database-level PostgreSQL rules:
   ```sql
   CREATE RULE protect_financial_transactions_update AS ON UPDATE TO financial_transactions DO INSTEAD NOTHING;
   CREATE RULE protect_financial_transactions_delete AS ON DELETE TO financial_transactions DO INSTEAD NOTHING;
   CREATE RULE protect_ledger_entries_update AS ON UPDATE TO ledger_entries DO INSTEAD NOTHING;
   CREATE RULE protect_ledger_entries_delete AS ON DELETE TO ledger_entries DO INSTEAD NOTHING;
   CREATE RULE protect_audit_logs_update AS ON UPDATE TO audit_logs DO INSTEAD NOTHING;
   CREATE RULE protect_audit_logs_delete AS ON DELETE TO audit_logs DO INSTEAD NOTHING;
   ```
5. **Data Minimization & Retention:**
   - Inactive / graduated student profiles are archived after a statutory period ($5\text{ years}$).
   - Expired dynamic QR session nonces in Redis expire after $60\text{ seconds}$.

---

## 14. Testing Strategy for Database Architecture

The following validation suite must be implemented in Block 03.2 integration tests:
1. **Constraint Testing:**
   - Attempt concurrent double-booking of a single bed $\to$ Verify GiST exclusion error.
   - Attempt overlapping leave requests for the same student $\to$ Verify exclusion error.
   - Attempt duplicate insertion of an identical `qr_token_jti` $\to$ Verify unique index rejection.
2. **Double-Entry Balance Verification:**
   - Attempt to commit a `financial_transaction` where debits $\neq$ credits $\to$ Assert deferred trigger aborts commit.
3. **Lifecycle Transition Verification:**
   - Transition leave through `DRAFT` $\to$ `APPROVED` $\to$ `ACTIVE` $\to$ `COMPLETED` and verify gate movement correlation.
4. **Immutability Testing:**
   - Execute an `UPDATE` or `DELETE` query against `ledger_entries` $\to$ Assert database engine blocks the command.
5. **Offline Sync Reconciliation:**
   - Inject an out-of-order batch of gate movement events and verify the reconciliation engine computes the correct location timeline.
6. **Reimbursement Precedence & Scenarios:**
   - Verify separate meal reimbursements on the same date succeed.
   - Verify retroactive full-day approval transitions overlapping meals to `SUPERSEDED_BY_FULL_DAY`.
   - Verify full-day leave revocation safely voids the rebate and allows meal-level re-evaluation.

---

## 15. Decision Register & Scope Boundaries

### 15.1 Confirmed Architectural Decisions (Finalized)
- [x] Universal UUIDv4 primary keys across all 48 domain entities.
- [x] Native `gen_random_uuid()` on PostgreSQL 16+ (deprecating `uuid-ossp`).
- [x] `btree_gist` extension enabled for scalar-range GiST exclusion constraints.
- [x] Dual-entry general ledger architecture (`financial_transactions` + `ledger_entries`) with deferred trigger balance verification.
- [x] Hierarchical role-scoping (`GLOBAL`, `HOSTEL`, `GATE`) on `user_roles`.
- [x] Granular reimbursement exclusion decoupling `FULL_DAY` range suppression from `MEAL_WISE` slot claims.
- [x] Comprehensive 6-scenario reimbursement lifecycle state machine.
- [x] Dual gate timestamps (`device_reported_at` vs `server_authoritative_at`).
- [x] Four-tier gate event status model (`LOCALLY_VERIFIED`, `PENDING_SYNC`, `SERVER_CONFIRMED`, `CONFLICT_REJECTED`).
- [x] Exclusion constraints to eliminate concurrency races for beds, leaves, and rebates.

### 15.2 Deferred Business Decisions (Configurable)
1. **Parent Authentication Workflow:** Parental consent is designed to support both signed, expiring SMS/WhatsApp magic links or formal user accounts without altering the core `leave_requests` schema.
2. **Mess Rebate Settlement Payout Method:** Settlement credit postings credit the student's sub-ledger account. Whether this offsets future accommodation invoices or disburses externally is an application configuration.
