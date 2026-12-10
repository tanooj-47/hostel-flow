# HostelFlow — Block 03.2.6: Notification Management Database Foundation Report

**Product:** HostelFlow — Smart Hostel Management Platform  
**Descriptor:** Smart Hostel Management Platform  
**Tagline:** Manage. Monitor. Simplify.  
**Project Phase:** Block 03 — Database Architecture & Implementation  
**Block:** 03.2.6 — Notification Management Database Foundation  
**Date:** November 15, 2026  
**Status:** Completed & Validated  

---

## 1. Objective and Scope

Block 03.2.6 establishes the database foundation for HostelFlow's notification management subsystem. This subsystem is architected to power transactional in-app notifications, multi-channel delivery readiness (in-app and email), unread count tracking, user notification preferences, and safe asynchronous delivery retries.

### Scope Boundaries (Strictly Enforced)
- **Included:** 
  - Prisma models: `Notification`, `NotificationDelivery`, `NotificationPreference`.
  - Enums: `NotificationCategory`, `NotificationPriority`, `NotificationChannel`, `NotificationDeliveryStatus`.
  - Additive migration `20261115153000_add_notification_management`.
  - Uniqueness and integrity constraints (including mandatory emergency notification protection).
  - Performance indexes for inbox queries, unread counts, and worker retry scheduling.
  - Comprehensive unit and DMMF test suite (`tests/notification-management-models.test.ts`).
- **Excluded (Deferred to later service and UI blocks):**
  - Actual email provider integrations (SendGrid, AWS SES, Resend, etc.).
  - SMTP credentials, API keys, or webhooks.
  - Actual transmission of emails.
  - Web Push / APNS subscriptions or push notifications.
  - Frontend UI components (Notification Bell, Inbox Drawer, Preference Center).
  - REST / GraphQL / RPC notification APIs.
  - Background daemon workers or cron polling processes.

---

## 2. Existing Architecture Inspected

Prior to schema modifications, the repository state was thoroughly analyzed:
- **Prisma Schema (`prisma/schema.prisma`):** Contains 45 models across Domains 1 to 7 following the acceptance of Block 03.2.5 (Financial Management & Double-Entry Ledger).
- **Migration History:** All previous migrations (`20261108212000_init_foundation` through `20261115150000_financial_integrity_and_allocation_coverage`) remain completely intact. No past migrations were altered or rewritten.
- **Database Design Blueprint (`docs/DATABASE_DESIGN.md`):** Section 9 and Section 10 defined Domain 8 with 3 notification entities, yielding a cumulative total of exactly 48 relational models.
- **Relational Integrity Context:**
  - `User` (`users` table): Target recipient for notifications and owner of preference settings.
  - `Hostel` (`hostels` table): Scoping boundary for hostel-level alerts and announcements.

---

## 3. Models and Enums Implemented

### 3.1. Enums Added
1. **`NotificationCategory`**:
   - `LEAVE`: Leave application status changes, approval requests, and curfew extensions.
   - `PERMISSION`: Short-term gate permission requests and approvals.
   - `GATE_MOVEMENT`: Real-time entry/exit movements, late arrivals, and gate discrepancies.
   - `RULE_VIOLATION`: Disciplinary citations, curfew violations, and automated rule infractions.
   - `EMERGENCY`: Hostel-wide emergency alerts, roll-call mandates, and safety evacuations.
   - `MESS`: Meal schedule updates, mess closures, special menus, and meal credit alerts.
   - `FINANCIAL`: Fee demands, fine assessments, payment receipts, and balance alerts.
   - `REIMBURSEMENT`: Mess rebate calculation provenance, approvals, and disbursement status.
   - `HOSTEL_ALLOCATION`: Room allocations, transfers, check-in, and check-out confirmations.
   - `ACCOUNT`: Password updates, credential resets, security logins, and role assignments.
   - `SYSTEM`: Scheduled maintenance windows and platform operational notices.
2. **`NotificationPriority`**:
   - `LOW`, `NORMAL`, `HIGH`, `URGENT`
3. **`NotificationChannel`**:
   - `IN_APP`, `EMAIL`
4. **`NotificationDeliveryStatus`**:
   - `PENDING`, `PROCESSING`, `DELIVERED`, `FAILED`, `RETRY_SCHEDULED`, `CANCELLED`

### 3.2. Relational Models Implemented (Cumulative Total: 48)

#### 1. `Notification` (`notifications`)
The core notification record representing a single communication directed to a user.
- `id` (UUID PK, default `gen_random_uuid()`)
- `recipientUserId` (UUID FK -> `users.id`, `ON DELETE RESTRICT`)
- `category` (`NotificationCategory`)
- `priority` (`NotificationPriority`, default `NORMAL`)
- `title` (`VarChar(255)`)
- `message` (`Text`)
- `payload` (`JsonB`, optional, for minimal display metadata and entity IDs)
- `sourceEntityType` (`VarChar(64)`, optional, e.g., `'LeaveRequest'`, `'Fine'`)
- `sourceEntityId` (`UUID`, optional, foreign identifier of triggering record)
- `hostelId` (`UUID FK -> hostels.id`, `ON DELETE SET NULL`, optional hostel scope)
- `isRead` (`Boolean`, default `false`)
- `readAt` (`Timestamptz`, nullable)
- `expiresAt` (`Timestamptz`, nullable)
- `createdAt` (`Timestamptz`, default `now()`)

#### 2. `NotificationDelivery` (`notification_deliveries`)
Tracks outbox delivery state, attempt counts, provider message identifiers, and retry scheduling per channel.
- `id` (UUID PK, default `gen_random_uuid()`)
- `notificationId` (`UUID FK -> notifications.id`, `ON DELETE CASCADE`)
- `channel` (`NotificationChannel`)
- `status` (`NotificationDeliveryStatus`, default `PENDING`)
- `attemptCount` (`Int`, default `0`)
- `maxAttempts` (`Int`, default `3`)
- `nextRetryAt` (`Timestamptz`, nullable)
- `lastAttemptAt` (`Timestamptz`, nullable)
- `deliveredAt` (`Timestamptz`, nullable)
- `failedAt` (`Timestamptz`, nullable)
- `providerMessageId` (`VarChar(128)`, nullable)
- `providerResponse` (`JsonB`, nullable, sanitized provider telemetry)
- `createdAt` (`Timestamptz`, default `now()`)
- `updatedAt` (`Timestamptz`, updated on mutation)

#### 3. `NotificationPreference` (`notification_preferences`)
Stores per-user notification preferences across categories and delivery channels.
- `id` (UUID PK, default `gen_random_uuid()`)
- `userId` (`UUID FK -> users.id`, `ON DELETE CASCADE`)
- `category` (`NotificationCategory`)
- `channel` (`NotificationChannel`)
- `isEnabled` (`Boolean`, default `true`)
- `createdAt` (`Timestamptz`, default `now()`)
- `updatedAt` (`Timestamptz`, updated on mutation)

---

## 4. Relationships and Constraints

1. **Foreign Key Integrity:**
   - `notifications.recipient_user_id` -> `users.id` with `ON DELETE RESTRICT` (prevents deleting active users with historical notification records; maintains compliance and audit trail).
   - `notifications.hostel_id` -> `hostels.id` with `ON DELETE SET NULL` (hostel deletion preserves historical notifications).
   - `notification_deliveries.notification_id` -> `notifications.id` with `ON DELETE CASCADE` (deleting a notification clears its outbox delivery items).
   - `notification_preferences.user_id` -> `users.id` with `ON DELETE CASCADE` (deleting a user account cleans up personal preferences).
2. **Channel Delivery Uniqueness:**
   - `CONSTRAINT "unique_notification_channel_delivery" UNIQUE ("notification_id", "channel")`
   - Guarantees that a notification can never spawn duplicate delivery outbox rows for the same channel.
3. **User Preference Uniqueness:**
   - `CONSTRAINT "unique_user_category_channel_preference" UNIQUE ("user_id", "category", "channel")`
   - Guarantees that each user has at most one preference row per category and channel combination.
4. **Mandatory Emergency Notification Safeguard:**
   - `CONSTRAINT "chk_mandatory_emergency_notifications_enabled" CHECK (NOT ("category" = 'EMERGENCY' AND "is_enabled" = false))`
   - Enforces at the database engine level that emergency safety alerts cannot be disabled by any user.
5. **Delivery Attempt Integrity:**
   - `CONSTRAINT "chk_notification_deliveries_attempt_count_non_neg" CHECK ("attempt_count" >= 0)`
   - `CONSTRAINT "chk_notification_deliveries_max_attempts_positive" CHECK ("max_attempts" >= 1)`

---

## 5. Index Strategy

Indexes have been tailored to optimize the specific high-frequency access patterns of notification systems while avoiding unnecessary write overhead:

| Index Name | Table | Columns | Access Pattern Optimized |
|---|---|---|---|
| `notifications_recipient_user_id_created_at_idx` | `notifications` | `(recipient_user_id, created_at DESC)` | Student/Staff notification feed ordered chronologically |
| `notifications_recipient_user_id_is_read_created_at_idx` | `notifications` | `(recipient_user_id, is_read, created_at DESC)` | Unread notification count badge and unread inbox queries |
| `notifications_category_idx` | `notifications` | `(category)` | Category-filtered inbox queries (e.g., Financial only) |
| `notifications_priority_idx` | `notifications` | `(priority)` | Emergency and urgent notification filtering |
| `notifications_hostel_id_idx` | `notifications` | `(hostel_id)` | Hostel-scoped broadcast notices |
| `notifications_source_entity_type_source_entity_id_idx` | `notifications` | `(source_entity_type, source_entity_id)` | Locating notifications linked to a specific entity (e.g. Leave #102) |
| `notifications_expires_at_idx` | `notifications` | `(expires_at)` | Efficient background filtering of active vs. expired notices |
| `notification_deliveries_notification_id_idx` | `notification_deliveries` | `(notification_id)` | Inspecting delivery status from notification detail view |
| `notification_deliveries_status_channel_idx` | `notification_deliveries` | `(status, channel)` | Background delivery workers polling for pending tasks |
| `notification_deliveries_status_next_retry_at_idx` | `notification_deliveries` | `(status, next_retry_at)` | Background delivery workers picking up scheduled retries |
| `notification_deliveries_provider_message_id_idx` | `notification_deliveries` | `(provider_message_id)` | Ingestion of webhook delivery status reports |
| `notification_preferences_user_id_idx` | `notification_preferences` | `(user_id)` | Fetching complete user preference profile |
| `notification_preferences_category_channel_idx` | `notification_preferences` | `(category, channel)` | Batch querying user preference settings during fan-out |

---

## 6. Migration Details

- **Migration Directory:** `prisma/migrations/20261115153000_add_notification_management`
- **Migration File:** `migration.sql`
- **DDL Actions:**
  - Creates 4 PostgreSQL custom ENUM types.
  - Creates 3 tables (`notifications`, `notification_deliveries`, `notification_preferences`).
  - Creates 2 unique constraints, 3 check constraints, and 4 foreign keys.
  - Creates 13 performance indexes.
- **Backward Compatibility:** 100% additive; no existing tables, columns, or triggers modified or dropped.

---

## 7. Delivery Lifecycle

```mermaid
stateDiagram-v2
    [*] --> PENDING: Notification & Delivery Created
    PENDING --> PROCESSING: Worker claims delivery row
    PROCESSING --> DELIVERED: Provider returns 2xx success
    PROCESSING --> RETRY_SCHEDULED: Transient error (attempts < maxAttempts)
    RETRY_SCHEDULED --> PROCESSING: Clock reaches nextRetryAt
    PROCESSING --> FAILED: Permanent error or attempts >= maxAttempts
    PENDING --> CANCELLED: Notification revoked/superseded
    RETRY_SCHEDULED --> CANCELLED: Notification revoked
    DELIVERED --> [*]
    FAILED --> [*]
    CANCELLED --> [*]
```

1. **Creation:** When a domain event occurs, a `Notification` is created alongside corresponding `NotificationDelivery` rows (e.g. `IN_APP` and `EMAIL`) in state `PENDING`.
2. **Immediate In-App Availability:** `IN_APP` delivery records are immediately available to the user's dashboard.
3. **Outbox Worker Processing:** For external channels (`EMAIL`), background delivery workers query `notification_deliveries` where `status IN ('PENDING', 'RETRY_SCHEDULED') AND (next_retry_at IS NULL OR next_retry_at <= NOW())`.
4. **State Transition:** Status moves from `PENDING` -> `PROCESSING`.
5. **Success / Failure:**
   - On success: status becomes `DELIVERED`, `deliveredAt` is recorded, and `providerMessageId` is stored.
   - On transient failure: status becomes `RETRY_SCHEDULED`, `attemptCount` increments, and `nextRetryAt` is calculated.
   - On terminal failure: status becomes `FAILED` with `failedAt` stamped.

---

## 8. Retry and Idempotency Strategy

- **Exponential Backoff:** Retries follow exponential backoff:
  $$\Delta t = \text{baseDelay} \times 2^{(\text{attempt} - 1)}$$
  Defaulting to 60s, 120s, 240s with a hard cap at `max_attempts` (default 3).
- **Delivery Idempotency:**
  The composite unique constraint `(notification_id, channel)` prevents redundant delivery records from ever being created. Retries strictly mutate existing delivery rows rather than generating duplicate logical deliveries.
- **Payload & Provider Sanitization:**
  Delivery metadata strictly stores operational identifiers (`provider_message_id`, HTTP status codes, error categorization). Sensitive secrets (API keys, SMTP tokens, auth headers) are never written to `provider_response`.

---

## 9. Notification Preference Behavior

1. **Explicit Preference:** When a record exists in `notification_preferences` for `(userId, category, channel)`, the `isEnabled` boolean determines whether delivery rows are generated.
2. **Default Preference Behavior (No Record):**
   - `IN_APP`: Enabled by default for all categories.
   - `EMAIL`: Enabled by default for high-priority operational/transactional categories (`LEAVE`, `PERMISSION`, `FINANCIAL`, `RULE_VIOLATION`), disabled by default for high-frequency or promotional categories (`MESS`).
3. **Mandatory Overrides:** Security and safety notifications override user preferences completely.

---

## 10. Mandatory Notification Policy

The institution requires that students and staff cannot opt out of critical safety and operational notices:
1. **Emergency Alerts (`EMERGENCY`):**
   - Protected at the database constraint level via `CONSTRAINT "chk_mandatory_emergency_notifications_enabled" CHECK (NOT ("category" = 'EMERGENCY' AND "is_enabled" = false))`.
   - Any attempt to insert or update an emergency preference to `is_enabled = false` is rejected atomically by PostgreSQL.
2. **Account Security Notices (`ACCOUNT`):**
   - Domain dispatch services will treat password reset and credential revocation events as non-suppressible.

---

## 11. Transactional Consistency Strategy

To preserve ACID transactional guarantees without coupling external I/O to business transactions:
- **Same-Transaction Outbox Pattern:**
  When a business operation executes (e.g. `LeaveRequest` approved, `Fine` assessed), the domain service inserts the `Notification` and `NotificationDelivery` rows within the **exact same database transaction** as the entity mutation.
- **Decoupled Execution:**
  External API calls (sending emails via SMTP/HTTP) never execute inside the domain transaction.
- **Failure Isolation:**
  If an email provider is down or fails repeatedly, the `NotificationDelivery` status marks `FAILED`, but the underlying `Notification` remains intact, active, and accessible in-app.

---

## 12. Future Service Integration Plan

The database foundation is ready for direct hook-up across all 10 operational domains:

| Domain | Event Trigger | Category | Target Recipient |
|---|---|---|---|
| **Leave Management** | Leave request submitted | `LEAVE` | Assigned Hostel Warden |
| | Leave request approved / rejected | `LEAVE` | Student |
| **Permissions** | Permission pass issued / expired | `PERMISSION` | Student & Gate Security |
| **Gate Movement** | Curfew late entry detected | `GATE_MOVEMENT` | Student & Warden |
| | Unverified manual movement correction | `GATE_MOVEMENT` | Chief Warden |
| **Rule Engine** | Disciplinary violation logged | `RULE_VIOLATION` | Student & Proctor |
| **Emergency** | Evacuation or hostel curfew emergency | `EMERGENCY` | All Hostel Residents & Staff |
| **Mess Management** | Meal schedule changed / Special feast | `MESS` | All Subscribed Students |
| **Financial** | Fine assessed / Fee bill generated | `FINANCIAL` | Student |
| | Payment receipt confirmed | `FINANCIAL` | Student |
| | Fine waiver approved / rejected | `FINANCIAL` | Student |
| **Reimbursements** | Mess rebate credited to ledger | `REIMBURSEMENT` | Student |
| **Hostel Allocation** | Bed allocated / Room transfer approved | `HOSTEL_ALLOCATION` | Student |
| **Account** | Password updated / New role assigned | `ACCOUNT` | User |

---

## 13. Future Frontend Integration Plan

Future frontend modules will consume this foundation through dedicated APIs:
- **Notification Bell & Badge:** Queries `SELECT COUNT(*) FROM notifications WHERE recipient_user_id = $1 AND is_read = false AND (expires_at IS NULL OR expires_at > NOW())`.
- **Inbox Drawer / Notification Center:** Paginated query over `notifications_recipient_user_id_created_at_idx` with category filters.
- **Mark As Read / Mark All Read:** Updates `is_read = true` and `read_at = NOW()`.
- **Preference Center:** Matrix of checkboxes allowing users to configure (Category $\times$ Channel) settings with disabled/locked toggles for `EMERGENCY`.

---

## 14. Tests Executed and Results

A comprehensive Vitest test suite (`tests/notification-management-models.test.ts`) was implemented and executed:
- **23/23 tests passing** in `tests/notification-management-models.test.ts`.
- **118/118 total tests passing** across all 10 test suites in the repository.
- **Coverage Areas:**
  1. Prisma Client delegate existence for `Notification`, `NotificationDelivery`, and `NotificationPreference`.
  2. Total model count verification in Prisma DMMF (exactly 48 models).
  3. Migration SQL DDL syntax, check constraints, foreign keys, and indexes.
  4. Notification read/unread lifecycle, timestamp transitions, and unread count filtering.
  5. Notification expiry filtering without premature data loss.
  6. Multi-channel delivery generation (`IN_APP` and `EMAIL`).
  7. Duplicate delivery prevention via unique constraint simulation.
  8. Exponential backoff retry scheduling calculations.
  9. Provider response sanitization (ensuring zero secret leakage).
  10. Mandatory emergency notification constraint enforcement.
  11. User preference uniqueness and default fallback resolution.
  12. Transactional decoupling and foreign-key cascade vs. restrict behavior.

---

## 15. Quality-Gate Results

| Quality Gate | Command | Result | Notes |
|---|---|---|---|
| **Prisma Validate** | `npx prisma validate` | **PASSED** | Schema valid, 48 models |
| **Prisma Generate** | `npx prisma generate` | **PASSED** | Prisma Client v5.22.0 generated |
| **TypeScript Typecheck** | `npm run typecheck` | **PASSED** | Exit code 0, 0 type errors |
| **Vitest Tests** | `npx vitest run` | **PASSED** | 10/10 files, 118/118 tests passed |
| **ESLint** | `npm run lint` | **PASSED** | Exit code 0, 0 lint errors |
| **Prettier Formatting** | `npm run format:check` | **PASSED** | Codebase conforms to style rules |
| **Next.js Production Build**| `npm run build` | **PASSED** | Clean production build compiled |

---

## 16. Known Limitations

1. **Local PostgreSQL Service Inactive:** PostgreSQL 16 is not running locally on port 5432 in this environment. All DDL, foreign keys, unique constraints, and check constraints have been statically validated via Prisma validation and comprehensive Vitest assertion suites inspecting the migration DDL. The migration is ready to be applied via `npx prisma migrate deploy` in environments with a live database.
2. **Asynchronous Outbox Daemon Not Active:** As per the strict scope boundaries of Block 03.2.6, no background worker process or cron scheduler was started to poll the `notification_deliveries` table.
3. **No External Network Calls:** No external SMTP or HTTP network connections were configured or initiated.

---

## 17. Explicit Scope Confirmation

**Confirmed:**
- No actual email provider integration was implemented.
- No SMTP credentials, tokens, or API secrets were stored or introduced.
- No real emails were dispatched.
- No push notification or Web Push services were introduced.
- No notification bell UI, inbox UI, or frontend preference components were built.
- No REST endpoints or HTTP routes were added.
- No background workers or daemon polling loops were started.
- Completed financial, mess, gate, and leave domain logic remains completely unmodified and functional.
