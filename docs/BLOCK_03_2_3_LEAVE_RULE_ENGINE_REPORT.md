# HostelFlow — Block 03.2.3: Leave, Permissions & Dynamic Rule Engine Foundation Report

**Product:** HostelFlow — Smart Hostel Management Platform  
**Tagline:** Manage. Monitor. Simplify.  
**Milestone:** Block 03.2.3 Database Foundation  
**Target Engine:** PostgreSQL 16+ via Prisma ORM 5.22.0  
**Scope:** Leave Management, Multi-Tier Approval Workflows, Permission Passes & Dynamic Curfew Rule Engine  
**Status:** Completed & Statically Verified  

---

## 1. Executive Summary

Block 03.2.3 expands the **HostelFlow** database architecture by introducing **10 new relational models** across two interconnected domains:
1. **Leave & Permissions Management (4 models):** Configurable leave categories, temporal leave requests, multi-tier hierarchical approvals, and turnstile permission passes.
2. **Dynamic Hostel Rule Engine (6 models):** Hostel-level/institutional rules, immutable published rule versions with JSON configuration snapshots, granular condition thresholds, priority-precedence curfew schedules, rule violations linked to gate events, and disciplinary resolution tracking.

All models adhere to HostelFlow's strict database conventions:
- Native PostgreSQL `UUIDv4` primary keys (`gen_random_uuid()`).
- Strict `TIMESTAMPTZ` UTC timestamps.
- Explicit table mapping (`snake_case`) and typed Prisma field conventions (`camelCase`).
- Comprehensive performance indexing on foreign keys, temporal ranges, status flags, and compound query patterns.
- Engine-level check constraints and a PostgreSQL `EXCLUDE USING gist` constraint preventing overlapping approved leaves for the same student.

---

## 2. Implemented Database Models & Entity Details

### 2.1 Domain 4: Leave & Permissions Management (4 Models)

| Entity / Model | Table Name | Purpose & Primary Attributes | Relationships |
| :--- | :--- | :--- | :--- |
| **`LeaveType`** | `leave_types` | Configurable leave policy categories (`HOME`, `MEDICAL`, `EMERGENCY`, `OUTING`, `SPECIAL`). Defines `requires_parent_consent`, `requires_warden_approval`, `max_days_allowed`, and `is_active`. | Has many `LeaveRequest` records. |
| **`LeaveRequest`** | `leave_requests` | Temporal student leave lifecycle (`departure_datetime`, `expected_arrival_datetime`, `actual_arrival_datetime`). Tracks destination, emergency contact, parent consent flags, and status (`DRAFT`, `PENDING_PARENT_CONSENT`, `PENDING_WARDEN`, `APPROVED`, `ACTIVE`, `COMPLETED`, `CANCELLED`, `REJECTED`, `OVERDUE`). | Belongs to `Student` and `LeaveType`. Has many `LeaveApproval` records. Has one `PermissionPass`. |
| **`LeaveApproval`** | `leave_approvals` | Multi-tier approval stages. Tracks `approval_level`, `approval_role` (`WARDEN`, `HOSTEL_ADMIN`, etc.), `decision` (`APPROVED`, `REJECTED`, `FORWARDED`), `remarks`, and `decided_at`. | Belongs to `LeaveRequest` (`ON DELETE CASCADE`) and `User` (approver, `ON DELETE RESTRICT`). |
| **`PermissionPass`** | `permission_passes` | Turnstile-verifiable digital/physical pass. Stores unique `pass_number`, `pass_type` (`OUTING`, `NIGHT_OUT`, `SPECIAL_PERMISSION`, `EMERGENCY`), active time window (`valid_from` to `valid_to`), and usage status (`is_used`, `used_at`). | Optionally linked to `LeaveRequest` (`ON DELETE SET NULL`). |

### 2.2 Domain 5: Dynamic Hostel Rule Engine (6 Models)

| Entity / Model | Table Name | Purpose & Primary Attributes | Relationships |
| :--- | :--- | :--- | :--- |
| **`HostelRule`** | `hostel_rules` | High-level regulatory entity. Stores unique rule `code`, `name`, `category` (`CURFEW`, `ENTRY_RESTRICTION`, `EXIT_RESTRICTION`, `VISITOR`, `DISCIPLINARY`), and `is_active`. | Optionally scoped to `Hostel` (`ON DELETE SET NULL`) for hostel-specific vs global institutional rules. Has many `RuleVersion` records. |
| **`RuleVersion`** | `rule_versions` | Immutable rule configuration container. Tracks `version_number`, `status` (`DRAFT`, `PUBLISHED`, `DEPRECATED`), `effective_from`, `effective_to`, `change_reason`, and complete `config_snapshot` JSONB. | Belongs to `HostelRule`. Linked to creator and publisher `User` accounts. Has many conditions, schedules, and violations. |
| **`RuleCondition`** | `rule_conditions` | Granular programmatic conditions evaluating metrics (e.g. `STUDENT_CATEGORY == 'FIRST_YEAR'`). Contains `target_group`, `metric`, `operator`, `threshold_value`, and `grace_period_minutes`. | Belongs to `RuleVersion` (`ON DELETE CASCADE`). |
| **`RuleSchedule`** | `rule_schedules` | Temporal curfew matrix. Specifies `schedule_type` (`WEEKDAY`, `WEEKEND`, `HOLIDAY`, `EXAM_PERIOD`, `EMERGENCY_OVERRIDE`), optional `day_of_week`, `curfew_time` (e.g. `"21:30"`), `grace_period_minutes`, date boundaries, and `priority_precedence`. | Belongs to `RuleVersion` (`ON DELETE CASCADE`). |
| **`RuleViolation`** | `rule_violations` | Immutable disciplinary incident. Directly points to the exact `rule_version_id` active at infraction time, `student_id`, optional `movement_event_id` (turnstile link), `violation_timestamp`, `severity` (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`), and `status` (`DETECTED`, `UNDER_REVIEW`, `CONFIRMED`, `RESOLVED`, `DISMISSED`). | Belongs to `Student`, `RuleVersion`, and optional `GateMovementEvent`. Has one `ViolationResolution`. |
| **`ViolationResolution`** | `violation_resolutions` | Formal resolution log for disciplinary actions. Captures `action` (`WARNING`, `FINE_REFERRAL`, `PARENT_ESCALATION`, `DISCIPLINARY_HEARING`, `WAIVER`, `DISMISSAL`), `remarks`, optional `penalty_fine_id`, and `resolved_at`. | Belongs to `RuleViolation` and `User` (disciplinary officer). |

---

## 3. Dynamic Rule Engine Architecture & Curfew Evaluation

### 3.1 Immutable Versioning Lifecycle

To prevent historical audit corruption when hostel curfews change (e.g., changing curfew from 21:00 to 22:00 in the second semester):
1. **Never Overwrite Rules:** Active rules are not mutated directly. Instead, a new `RuleVersion` (e.g., version 2) is created in `DRAFT` status.
2. **Review & Publish:** The warden publishes version 2 with an `effective_from` timestamp. The previous version's `effective_to` is marked.
3. **Auditable Incident Binding:** Any `RuleViolation` created maintains a strict foreign key to `rule_version_id`. Historical violations are forever evaluated against the exact version, schedules, and conditions in effect at the moment of the event.

### 3.2 Schedule Priority Precedence Matrix

Hostel environments encounter overlapping schedules (e.g., a Sunday that is also an Exam Period or subject to an Emergency Curfew). HostelFlow resolves conflicts via integer `priority_precedence`:

$$\text{Precedence Hierarchy: } \text{EMERGENCY\_OVERRIDE (100)} > \text{EXAM\_PERIOD (80)} > \text{HOLIDAY (50)} > \text{WEEKEND (20)} > \text{WEEKDAY (10)}$$

When evaluating whether a student movement at time $T$ violates curfew:
1. Identify all active schedules for the current date.
2. Order active schedules by `priority_precedence DESC`.
3. Select the top-ranking schedule.
4. Calculate cutoff: $\text{Cutoff} = \text{CurfewTime} + \text{GracePeriodMinutes}$.
5. If $\text{EventTimestamp} > \text{Cutoff}$ and student has no active approved `LeaveRequest` or `PermissionPass`, automatically generate a `RuleViolation`.

---

## 4. Advanced PostgreSQL Constraints & Migration Integrity

The additive migration file was authored and placed in:  
`prisma/migrations/20261109043000_add_leave_and_rule_engine/migration.sql`

### 4.1 Temporal Range Check Constraints
```sql
-- 1. Leave departure must strictly precede expected arrival
ALTER TABLE "leave_requests" ADD CONSTRAINT "chk_leave_requests_departure_before_arrival"
CHECK ("departure_datetime" < "expected_arrival_datetime");

-- 2. Permission pass validity window must be valid
ALTER TABLE "permission_passes" ADD CONSTRAINT "chk_permission_passes_valid_range"
CHECK ("valid_from" < "valid_to");

-- 3. Rule version effective range
ALTER TABLE "rule_versions" ADD CONSTRAINT "chk_rule_versions_effective_range"
CHECK ("effective_to" IS NULL OR "effective_from" < "effective_to");

-- 4. Rule schedule date bounds
ALTER TABLE "rule_schedules" ADD CONSTRAINT "chk_rule_schedules_date_range"
CHECK ("effective_start_date" IS NULL OR "effective_end_date" IS NULL OR "effective_start_date" <= "effective_end_date");
```

### 4.2 GiST Exclusion Constraint: Concurrency Overlap Protection
To mathematically eliminate double-booking or fraudulent overlapping leaves for a student:
```sql
ALTER TABLE "leave_requests" ADD CONSTRAINT "no_overlapping_approved_leaves"
EXCLUDE USING gist (
    "student_id" WITH =,
    tstzrange("departure_datetime", "expected_arrival_datetime", '[]') WITH &&
) WHERE ("status" IN ('APPROVED', 'ACTIVE', 'PENDING_WARDEN'));
```
*Note: Uses the `btree_gist` PostgreSQL extension configured in the foundation migration.*

---

## 5. Verification & Quality Gates

The implementation passed all automated verification gates:

| Verification Stage | Command | Result | Notes |
| :--- | :--- | :--- | :--- |
| **Prisma Validation** | `npx prisma validate` | **Passed** | Schema syntax, enums, models, and relations valid. |
| **Prisma Generation** | `npx prisma generate` | **Passed** | Prisma Client v5.22.0 typed delegates generated for all 28 models. |
| **TypeScript Typecheck** | `npm run typecheck` | **Passed** | Zero type errors (`tsc --noEmit`). |
| **Unit & Model Tests** | `npx vitest run` | **Passed (18/18 tests)** | 4 test suites passed (database foundation, gate movements, leave/rule engine, and system foundation). |
| **ESLint Analysis** | `npm run lint` | **Passed** | Zero lint errors or warnings. |
| **Prettier Formatting** | `npm run format:check` | **Passed** | All repository files adhere to Prettier code style. |
| **Production Build** | `npm run build` | **Passed** | Next.js 14 App Router production build succeeded cleanly. |

---

## 6. Migration Status & Next Steps

- **Cumulative Models in Schema:** 28 models (11 IAM/Hostel Foundation + 7 Gate Movement + 10 Leave & Rule Engine).
- **Additive Migration File:** `prisma/migrations/20261109043000_add_leave_and_rule_engine/migration.sql`.
- **Pre-existing Migrations:** All three previous migrations (`20261108212000`, `20261108214500`, and `20261108220000`) remain untouched and pristine.
- **Database Connection Note:** Static verification is complete. PostgreSQL migration execution will take place upon `prisma migrate deploy` against a live instance.

### Awaiting Approval
Block 03.2.3 is complete. We are ready to proceed with **Block 03.2.4: Mess Management & Attendance Database Models** upon your signal.
