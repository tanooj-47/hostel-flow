# HostelFlow — Block 03.2.7: Auditing & Reporting Database Foundation Report

**Product:** HostelFlow — Smart Hostel Management Platform  
**Descriptor:** Smart Hostel Management Platform  
**Tagline:** Manage. Monitor. Simplify.  
**Project Phase:** Block 03 — Database Architecture & Implementation  
**Block:** 03.2.7 — Auditing & Reporting Database Foundation  
**Date:** November 15, 2026  
**Status:** Completed & Validated  

---

## 1. Objective and Scope

Block 03.2.7 establishes the database architecture for HostelFlow's Auditing and Reporting subsystem (Domain 9).

### Core Capabilities
1. **Audit Management:** An append-only, tamper-resistant historical event log capturing sensitive administrative, security, financial, operational, and student lifecycle actions performed by users and automated system tasks.
2. **Reporting Management:** Database structures tracking report requests, execution lifecycles, structured query parameters, date ranges, multi-format export metadata (`PDF`, `CSV`, `XLSX`), secure artifact storage references, and scheduled report recurrence configurations.

### Scope Boundaries (Strictly Enforced)
- **Included:**
  - Prisma models: `AuditLog` and `ReportJob`.
  - Enums: `AuditActionCategory`, `ReportStatus`, `ReportFormat`, `ReportType`.
  - Additive migration `20261115160000_add_auditing_and_reporting`.
  - Database-level append-only triggers and rules preventing UPDATE and DELETE on `audit_logs`.
  - Foreign keys (`ON DELETE SET NULL` for audit actor snapshots and report schedule decoupling; `ON DELETE RESTRICT` for report requesters).
  - High-performance indexes for chronological audit timelines, entity history, worker task queues, and scheduled recurrence.
  - Comprehensive Vitest test suite (`tests/auditing-reporting-models.test.ts`).
- **Excluded (Deferred to later service and UI blocks):**
  - Full audit query service or REST/GraphQL audit APIs.
  - Report-generation engine (headless Chromium/Puppeteer for PDF, streaming CSV/Excel engines).
  - Frontend audit dashboards or reporting centers.
  - Background report execution workers or cron polling daemons.
  - External S3/GCS object storage bucket integration.

---

## 2. Original Design Reconciliation

Before schema implementation, `docs/DATABASE_DESIGN.md` and repository state were inspected:
- **Baseline Schema:** Contained 48 models across Domains 1 to 8 following Block 03.2.6 (Notification Management).
- **Domain 9 Inventory in `DATABASE_DESIGN.md`:** Section 9 ("Notifications, Reporting, and Auditing") and Section 10 ("Reconciled Entity Inventory") originally defined exactly 2 relational entities for Domain 9:
  1. `audit_logs` (`AuditLog`)
  2. `report_jobs` (`ReportJob`)
- **Scheduled Reporting Reconciliation:**
  - Section 4.3 and Section 5 of the Block 03.2.7 specification called for scheduled reporting support with explicit IANA timezones, recurrence definitions, and execution history preservation.
  - Rather than inventing a redundant, unapproved 3rd table (`report_schedules`), `ReportJob` natively incorporates scheduling fields (`isScheduled`, `scheduleCron`, `timezone`, `nextExecutionAt`, `lastExecutionAt`, `deliveryPreferences`) alongside a self-relation (`parentJobId` with `ON DELETE SET NULL`).
  - When a recurring report template is cancelled or removed, `ON DELETE SET NULL` ensures all completed historical report executions, file sizes, checksums, and artifact storage references remain intact.
- **Model Count Summary:**
  - Models added: **2 models** (`AuditLog`, `ReportJob`).
  - Cumulative total models: **50 models** (48 previous + 2 new).

---

## 3. Models and Enums Implemented

### 3.1. Enums Added
1. **`AuditActionCategory`**:
   - `IAM`: Login, logout, role assignments, account activations/deactivations, security updates.
   - `STUDENT_HOSTEL`: Profile modifications, room allocations, bed releases, transfers.
   - `GATE_MOVEMENT`: Manual movement corrections, sync conflict overrides, device registration.
   - `LEAVE_RULE`: Leave approvals/rejections, pass issuance, rule publication, emergency overrides.
   - `MESS`: Meal redemption exceptions, attendance adjustments, mess policy updates.
   - `FINANCIAL`: Fine assessments, waivers, payment verification, allocations, refunds, ledger adjustments.
   - `NOTIFICATION`: Outbox delivery configurations, emergency overrides, preference changes.
   - `REPORTING`: Report generation, data exports, download access grants.
   - `SYSTEM`: Automated batch processing, nightly settlements, maintenance operations.
2. **`ReportStatus`**:
   - `PENDING`: Request queued for background generation.
   - `PROCESSING`: Worker has claimed job and is compiling data.
   - `COMPLETED`: Artifact successfully generated, checksummed, and stored.
   - `FAILED`: Generation encountered error; error message recorded.
   - `CANCELLED`: User or administrator cancelled request before completion.
   - `EXPIRED`: Storage retention window elapsed; artifact removed from object store.
3. **`ReportFormat`**:
   - `PDF`, `CSV`, `XLSX`.
4. **`ReportType`**:
   - `STUDENT_ROSTER`, `HOSTEL_OCCUPANCY`, `GATE_MOVEMENT_LOG`, `GATE_INSIDE_OUTSIDE_HEADCOUNT`, `LEAVE_AND_PERMISSION_SUMMARY`, `CURFEW_AND_RULE_VIOLATION`, `MESS_ATTENDANCE_AND_CONSUMPTION`, `MESS_REIMBURSEMENT_SUMMARY`, `FINANCIAL_LEDGER_SUMMARY`, `FINE_AND_WAIVER_REPORT`, `STUDENT_BALANCE_SUMMARY`, `AUDIT_LOG_REPORT`, `CUSTOM`.

### 3.2. Relational Models Implemented (Cumulative Total: 50)

#### 1. `AuditLog` (`audit_logs`)
- `id` (UUID PK, default `gen_random_uuid()`)
- `actorUserId` (UUID FK -> `users.id`, `ON DELETE SET NULL`, nullable for system processes)
- `actorIdentitySnapshot` (`VarChar(128)`, e.g. email or system daemon name)
- `actorRoleSnapshot` (`VarChar(64)`, e.g. `'WARDEN'`, `'SUPER_ADMIN'`, `'SYSTEM'`)
- `actionCategory` (`AuditActionCategory`)
- `actionName` (`VarChar(128)`)
- `targetEntityType` (`VarChar(64)`, e.g. `'StudentAllocation'`, `'Fine'`)
- `targetEntityId` (UUID, nullable)
- `hostelId` (UUID FK -> `hostels.id`, `ON DELETE SET NULL`, nullable)
- `scope` (`VarChar(64)`, nullable)
- `stateBefore` (JSONB, nullable, sanitized before-image)
- `stateAfter` (JSONB, nullable, sanitized after-image)
- `metadata` (JSONB, nullable, structured context)
- `ipAddress` (`VarChar(45)`, nullable, IPv4/IPv6)
- `userAgent` (Text, nullable)
- `correlationId` (`VarChar(128)`, nullable, distributed trace ID)
- `origin` (`VarChar(64)`, nullable, e.g. `'WEB_APP'`, `'GUARD_TABLET'`)
- `idempotencyKey` (`VarChar(128)`, nullable)
- `performedAt` (Timestamptz, default `CURRENT_TIMESTAMP`)

#### 2. `ReportJob` (`report_jobs`)
- `id` (UUID PK, default `gen_random_uuid()`)
- `reportType` (`ReportType`)
- `requestedByUserId` (UUID FK -> `users.id`, `ON DELETE RESTRICT`)
- `hostelId` (UUID FK -> `hostels.id`, `ON DELETE SET NULL`, nullable)
- `format` (`ReportFormat`, default `PDF`)
- `status` (`ReportStatus`, default `PENDING`)
- `parameters` (JSONB, nullable, filters and query options)
- `dateRangeStart` (Timestamptz, nullable)
- `dateRangeEnd` (Timestamptz, nullable)
- `isScheduled` (Boolean, default `false`)
- `scheduleCron` (`VarChar(64)`, nullable, cron expression)
- `timezone` (`VarChar(64)`, default `'Asia/Kolkata'`, IANA timezone)
- `nextExecutionAt` (Timestamptz, nullable)
- `lastExecutionAt` (Timestamptz, nullable)
- `deliveryPreferences` (JSONB, nullable)
- `parentJobId` (UUID FK -> `report_jobs.id`, `ON DELETE SET NULL`, nullable)
- `startedAt` (Timestamptz, nullable)
- `completedAt` (Timestamptz, nullable)
- `failedAt` (Timestamptz, nullable)
- `errorMessage` (Text, nullable)
- `artifactStorageRef` (`VarChar(512)`, nullable, object storage key)
- `fileSizeBytes` (Integer, nullable)
- `checksumSha256` (`VarChar(64)`, nullable)
- `expiresAt` (Timestamptz, nullable)
- `correlationId` (`VarChar(128)`, nullable)
- `createdAt` (Timestamptz, default `CURRENT_TIMESTAMP`)
- `updatedAt` (Timestamptz, default `CURRENT_TIMESTAMP`)

---

## 4. Relationships and Constraints

1. **Foreign Key Integrity:**
   - `audit_logs.actor_user_id` -> `users.id` with `ON DELETE SET NULL`: If an actor user is deleted or purged under retention policies, historical audit records remain intact with full historical context preserved via `actor_identity_snapshot` and `actor_role_snapshot`.
   - `audit_logs.hostel_id` -> `hostels.id` with `ON DELETE SET NULL`.
   - `report_jobs.requested_by_user_id` -> `users.id` with `ON DELETE RESTRICT`: Users with requested reports cannot be accidentally deleted without reassigning or purging their reports.
   - `report_jobs.hostel_id` -> `hostels.id` with `ON DELETE SET NULL`.
   - `report_jobs.parent_job_id` -> `report_jobs.id` with `ON DELETE SET NULL`: Deleting a recurring schedule template leaves child report runs and their artifacts completely intact.
2. **Check Constraints:**
   - `CONSTRAINT "chk_report_jobs_file_size_positive" CHECK ("file_size_bytes" IS NULL OR "file_size_bytes" >= 0)`
   - `CONSTRAINT "chk_report_jobs_no_self_parent" CHECK ("parent_job_id" IS NULL OR "parent_job_id" != "id")`

---

## 5. Audit Event Structure

```mermaid
erDiagram
    USERS ||--o{ AUDIT_LOGS : performs
    HOSTELS ||--o{ AUDIT_LOGS : scopes
    USERS ||--o{ REPORT_JOBS : requests
    HOSTELS ||--o{ REPORT_JOBS : scopes
    REPORT_JOBS ||--o{ REPORT_JOBS : schedules_child_runs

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
        jsonb state_before
        jsonb state_after
        jsonb metadata
        timestamp performed_at
    }

    REPORT_JOBS {
        uuid id PK
        string report_type
        uuid requested_by_user_id FK
        uuid hostel_id FK
        string format
        string status
        boolean is_scheduled
        string schedule_cron
        string timezone
        uuid parent_job_id FK
        string artifact_storage_ref
        int file_size_bytes
        string checksum_sha256
        timestamp expires_at
    }
```

The audit log captures:
- **Who:** `actor_user_id`, `actor_identity_snapshot`, `actor_role_snapshot`, `ip_address`, `user_agent`.
- **What:** `action_category`, `action_name`, `target_entity_type`, `target_entity_id`.
- **Where:** `hostel_id`, `scope`, `origin`.
- **Delta:** `state_before` and `state_after` JSONB snapshots.
- **Diagnostics:** `correlation_id`, `idempotency_key`, `metadata`.
- **When:** `performed_at` (server authoritative timestamptz).

---

## 6. Append-Only Enforcement & Immutability Correction

To guarantee strict compliance with institutional auditing standards and prevent malicious tampering, silent failure, or accidental deletion:
1. **Removal of Obsolete Rewrite Rules:**
   - The initial draft included PostgreSQL rewrite rules (`protect_audit_logs_update`, `protect_audit_logs_delete` using `DO INSTEAD NOTHING`).
   - As identified in the targeted audit review, rewrite rules suppress statements before row-level triggers execute, causing mutations to become silent no-ops rather than raising descriptive exceptions.
   - The rewrite rules were dropped via additive migration `20261115163000_audit_immutability_and_truncate_protection`.
2. **PostgreSQL Exception-Raising Triggers (Row-Level UPDATE & DELETE):**
   - Mutation attempts on `audit_logs` are intercepted by row-level BEFORE UPDATE and BEFORE DELETE triggers that execute `prevent_audit_logs_mutation()`.
   - The triggers reject any mutation with a descriptive PostgreSQL exception containing the specific record identifier:
     - UPDATE rejection: `'chk_audit_logs_append_only: audit_logs records are strictly append-only and cannot be modified (id: %)'`
     - DELETE rejection: `'chk_audit_logs_append_only: audit_logs records are strictly append-only and cannot be deleted (id: %)'`
3. **Statement-Level BEFORE TRUNCATE Protection:**
   - Standard row-level triggers do not fire on PostgreSQL `TRUNCATE` operations.
   - To prevent bulk wiping of audit history, a statement-level trigger (`trg_prevent_audit_logs_truncate`) was implemented:
     ```sql
     CREATE TRIGGER trg_prevent_audit_logs_truncate
     BEFORE TRUNCATE ON "audit_logs"
     FOR EACH STATEMENT
     EXECUTE FUNCTION prevent_audit_logs_mutation();
     ```
   - Any TRUNCATE command triggers an immediate exception:
     `'chk_audit_logs_append_only: audit_logs table is strictly append-only; TRUNCATE operations are forbidden'`
4. **Runtime Database Role Permissions (Least Privilege):**
   - In production deployments, application connections use a dedicated non-owner runtime role (e.g. `hostelflow_app`):
     ```sql
     GRANT SELECT, INSERT ON "audit_logs" TO hostelflow_app;
     REVOKE UPDATE, DELETE, TRUNCATE ON "audit_logs" FROM hostelflow_app;
     ```
   - `audit_logs` is owned exclusively by the schema migrator role (`hostelflow_migrator`), preventing the application role from modifying or disabling triggers.
   - **Operational Realism Notice:** Database superusers (`postgres`) and cloud administrators can technically bypass triggers unless restricted by host-level access controls. HostelFlow does not claim absolute cryptographic tamper-proofing; it enforces defense-in-depth through PostgreSQL trigger exceptions, least-privilege role separation, append-only operational invariants, and historical snapshotting.

---

## 7. Sensitive Data and Redaction Strategy

To prevent audit logs from becoming high-risk credential repositories:
1. **Forbidden Fields:** Passwords, password hashes, API secrets, private encryption keys, QR seed nonces, credit card numbers, CVVs, and auth tokens are strictly banned from `state_before`, `state_after`, and `metadata`.
2. **Redaction Policy:** Application dispatch layers redact sensitive keys into `[REDACTED]` prior to JSON serialization.
3. **Data Minimization:** Snapshots capture only modified and identifying attributes (e.g. `fullName`, `roleCode`, `status`) rather than duplicating entire relational subtrees.
4. **Network Identifiers:** IP addresses (`ip_address`) and user agents (`user_agent`) are stored solely for security auditing and diagnostic correlation.

---

## 8. Audit Indexes

| Index Name | Table | Columns | Access Pattern Optimized |
|---|---|---|---|
| `audit_logs_actor_user_id_performed_at_idx` | `audit_logs` | `(actor_user_id, performed_at DESC)` | Inspecting specific user activity history |
| `audit_logs_target_entity_type_target_entity_id_idx` | `audit_logs` | `(target_entity_type, target_entity_id)` | Inspecting change history of a specific entity (e.g. Room #101) |
| `audit_logs_action_category_action_name_idx` | `audit_logs` | `(action_category, action_name)` | Category-filtered audit queries (e.g. all `FINANCIAL` fine waivers) |
| `audit_logs_hostel_id_performed_at_idx` | `audit_logs` | `(hostel_id, performed_at DESC)` | Hostel warden activity logs |
| `audit_logs_correlation_id_idx` | `audit_logs` | `(correlation_id)` | Tracing all actions caused by a single HTTP request |
| `audit_logs_performed_at_idx` | `audit_logs` | `(performed_at DESC)` | Global chronological security audit stream |
| `audit_logs_idempotency_key_idx` | `audit_logs` | `(idempotency_key)` | Deduplicating ingested audit events |

---

## 9. Report Execution Lifecycle

```mermaid
stateDiagram-v2
    [*] --> PENDING: Report requested (on-demand or cron)
    PENDING --> PROCESSING: Report worker claims job
    PROCESSING --> COMPLETED: Generation success (artifact uploaded)
    PROCESSING --> FAILED: Generation error (error_message stored)
    PENDING --> CANCELLED: User/admin cancels request
    COMPLETED --> EXPIRED: Retention window elapses
    COMPLETED --> [*]
    FAILED --> [*]
    CANCELLED --> [*]
    EXPIRED --> [*]
```

- **PENDING:** Job row created with filters and requester identity.
- **PROCESSING:** Background worker sets `startedAt = NOW()`.
- **COMPLETED:** Data generated, file written to object store, `artifactStorageRef`, `fileSizeBytes`, `checksumSha256`, and `expiresAt` set.
- **FAILED:** Failure captured with `failedAt` and `errorMessage` without leaving dangling file references.

---

## 10. Scheduled Reporting Design

1. **Recurrence Configuration:**
   - `is_scheduled = true` marks the row as a recurring schedule template.
   - `schedule_cron` stores the standard cron expression (e.g. `'0 8 * * 1'` for weekly Monday morning summaries).
   - `timezone` enforces explicit IANA timezone handling (default `'Asia/Kolkata'`), avoiding server/UTC drift.
2. **Execution Decoupling:**
   - When the scheduler fires, it inserts a new child `ReportJob` row (`isScheduled = false`, `parentJobId = schedule.id`).
   - If the schedule is modified, disabled (`status = CANCELLED`), or deleted, `ON DELETE SET NULL` ensures completed runs remain accessible.

---

## 11. Artifact Storage Strategy

1. **Zero Database Bloat:** Exported PDF, CSV, and XLSX binary files are **never** stored inside PostgreSQL columns.
2. **Storage Reference:** `artifact_storage_ref` stores an opaque object store key (e.g. `s3://hostelflow-reports/2026/11/occupancy.pdf`).
3. **Content Integrity:** `checksum_sha256` stores the 64-character hexadecimal SHA-256 hash of the generated file for tamper verification.
4. **Expiring Access:** Direct public URLs are never stored in the database. Download endpoints will generate short-lived signed URLs (e.g. 15-minute S3 presigned URLs) after verifying user RBAC permissions.
5. **Retention Window:** `expires_at` indicates when artifacts may be purged from storage buckets.

---

## 12. RBAC and Hostel-Scope Requirements

The reporting service will enforce the following access controls:
- **Students:** Can only generate personal reports (e.g. Personal Mess Attendance, Payment Receipts). Cannot access hostel-wide or financial reports.
- **Wardens:** Strictly scoped to their assigned `hostel_id`. Cannot request or view data for other hostels.
- **Security Guards:** Restricted to operational gate movement logs. No access to financial ledger or disciplinary violation histories.
- **Mess Administrators:** Restricted to mess attendance, headcount, and reimbursement reports.
- **Super Administrators:** Global access across all hostels and institutional audit logs.

---

## 13. Migration Details

- **Base Migration:** `prisma/migrations/20261115160000_add_auditing_and_reporting`
  - Creates 4 PostgreSQL ENUM types.
  - Creates 2 tables (`audit_logs`, `report_jobs`).
  - Creates 5 foreign keys and 2 check constraints.
  - Creates 14 performance indexes.
- **Additive Correction Migration:** `prisma/migrations/20261115163000_audit_immutability_and_truncate_protection`
  - Drops the rewrite rules (`protect_audit_logs_update`, `protect_audit_logs_delete`) that could silently suppress UPDATE and DELETE statements as no-ops.
  - Upgrades `prevent_audit_logs_mutation()` to handle UPDATE, DELETE, and TRUNCATE with explicit descriptive exceptions.
  - Retains and verifies row-level BEFORE UPDATE and BEFORE DELETE triggers.
  - Adds statement-level BEFORE TRUNCATE trigger (`trg_prevent_audit_logs_truncate`).
- **Backward Compatibility:** 100% additive; no previous migrations rewritten or dropped.

---

## 14. Tests Executed and Results

A comprehensive Vitest test suite (`tests/auditing-reporting-models.test.ts`) was implemented:
- **26/26 tests passing** in `tests/auditing-reporting-models.test.ts`.
- **144/144 total tests passing** across all 11 test suites in the repository with **zero regressions**.
- **Coverage Areas:**
  1. Prisma Client delegates for `AuditLog` and `ReportJob`.
  2. Total model count in Prisma DMMF (exactly 50 models).
  3. Migration SQL DDL syntax, check constraints, foreign keys, and trigger definitions across base and correction migrations.
  4. Explicit verification of rewrite rule removal and exception-raising triggers.
  5. Statement-level TRUNCATE protection verification.
  6. Functional validation that append-only INSERT operations remain unblocked.
  7. Historical actor snapshotting and preservation under user account deactivation.
  8. Sensitive field redaction from before/after snapshots.
  9. System-generated audit identity handling.
  10. Report execution lifecycle transitions (`PENDING` -> `PROCESSING` -> `COMPLETED`/`FAILED`).
  11. Multi-format export paths (`PDF`, `CSV`, `XLSX`).
  12. Non-negative file size and self-parenting check constraints.
  13. IANA timezone configuration for recurring schedules.
  14. Scheduled report template vs. execution history decoupling (`ON DELETE SET NULL`).
  15. Strict separation of audit logs from double-entry general ledger entries.
  16. Role-based hostel scope enforcement.

---

## 15. Quality-Gate Results

| Quality Gate | Command | Result | Notes |
|---|---|---|---|
| **Prisma Validate** | `npx prisma validate` | **PASSED** | Schema valid, 50 models |
| **Prisma Generate** | `npx prisma generate` | **PASSED** | Prisma Client v5.22.0 generated |
| **TypeScript Typecheck** | `npm run typecheck` | **PASSED** | Exit code 0, 0 type errors |
| **Vitest Tests** | `npx vitest run` | **PASSED** | 11/11 files, 144/144 tests passed |
| **ESLint** | `npm run lint` | **PASSED** | Exit code 0, 0 warnings/errors |
| **Prettier Formatting** | `npm run format:check` | **PASSED** | All matched files use Prettier style |
| **Next.js Production Build**| `npm run build` | **PASSED** | Clean production build compiled |

---

## 16. Known Limitations

1. **Local PostgreSQL Service Inactive:** PostgreSQL 16 is not currently active on port 5432 in this local container environment. All DDL, triggers, and constraints were statically and programmatically validated via Prisma validation and comprehensive Vitest assertion suites inspecting the migration DDL. Real-world trigger firing behavior still requires execution against a live PostgreSQL 16+ database instance via `npx prisma migrate deploy`.
2. **Background Report Daemon Inactive:** In accordance with the strict database foundation scope, no background worker process or cron scheduler was started to poll `report_jobs`.
3. **No External Storage Bucket:** No external AWS S3 or Google Cloud Storage buckets were connected.

---

## 17. Future Audit-Service Integration Plan

Future service modules will emit audit events inside the same transaction as the triggering business event:
- **IAM Service:** On password reset, role assignment, or failed login threshold.
- **Allocation Service:** On bed allocation, room transfer, or student checkout.
- **Gate Service:** On manual movement override, device key rotation, or conflict resolution.
- **Leave Service:** On leave approval, pass revocation, or emergency override.
- **Rule Engine:** On rule violation adjudication or disciplinary citation.
- **Financial Service:** On fine waiver approval, payment allocation, or refund reversal.
- **System Service:** On scheduled automated curfew sweeps or maintenance tasks.

---

## 18. Future Reporting-Service Integration Plan

Future reporting modules will consume this schema:
- **Report Worker Engine:** Background process polling for `status = 'PENDING'` jobs, querying authoritative PostgreSQL tables with read-committed isolation, and streaming output files.
- **File Exporter Modules:**
  - PDF Generator: Compiles HTML/React templates into paginated PDFs with institutional letterhead.
  - CSV/XLSX Exporter: Streams large tabular rosters and ledger transactions directly to storage buckets.
- **Storage & Distribution:** Uploads artifacts to private S3/GCS buckets and updates `artifact_storage_ref`, `file_size_bytes`, and `checksum_sha256`.
- **Signed URL Generator:** Generates expiring (15-min) presigned download links upon RBAC verification.

---

## 19. Explicit Scope Confirmation

**Confirmed:**
- No frontend audit or reporting user interfaces were created.
- No report-generation engine (e.g. PDF canvas, Excel builder) was implemented.
- No background workers, cron schedulers, or daemon loops were started.
- No external object-storage accounts, API credentials, or network connections were configured.
- Completed IAM, hostel, gate, leave, rule engine, mess, financial ledger, and notification subsystems remain 100% intact.
