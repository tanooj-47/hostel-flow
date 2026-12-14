# HostelFlow — Cloud Database Preparation & Migration Readiness

**Date:** 2026-12-14  
**Neon Project:** `flat-frog-38104725` (`hostelflow`, `aws-ap-southeast-1`)  
**Organization:** `org-rapid-pond-86770326`  
**Branch:** `production` (`br-sparkling-pine-bijojasr`)  
**PostgreSQL Server:** `PostgreSQL 18.7`  
**Status:** **READY FOR APPROVAL (No cloud writes performed)**

---

## 1. Phase 1 — Database Identity & Naming Recommendation

### Existing Neon State (Read-Only Inspection)
- `list_postgres_databases`: Only `neondb` (owner: `neondb_owner`) exists.
- `list_postgres_roles`: Only `neondb_owner` exists.
- `run_sql`: `current_database() = neondb`, `current_user = neondb_owner`, `public_table_count = 0`.

### Health-Check Identity Implementation (`src/config/env.ts` & `src/app/api/health/route.ts`)
- `getExpectedDatabaseName()` checks `EXPECTED_DATABASE_NAME` first, then falls back to the pathname of `DATABASE_URL`, and defaults to `'hostelflow'`.
- `/api/health` executes `SELECT current_database();` and returns HTTP `503` (`degraded` / `misconfigured`) if `current_database !== expectedDb`.

### Recommendation
- **Create a dedicated `hostelflow` database** on branch `br-sparkling-pine-bijojasr` owned by `neondb_owner` (`create_postgres_database` / `CREATE DATABASE hostelflow`), leaving `neondb` intact and untouched.
- Set `EXPECTED_DATABASE_NAME="hostelflow"` and point both pooled (`DATABASE_URL`) and direct (`DATABASE_URL_UNPOOLED`) URLs to `/hostelflow?sslmode=require`.
- **Why:** Isolates HostelFlow tables from Neon's default `neondb`, aligns with `getExpectedDatabaseName()`'s default, and keeps `neondb` untouched.

---

## 2. Phase 2 — Prisma Migration Inventory & PostgreSQL 18 Compatibility Audit

All **15** committed migrations in `prisma/migrations/` were inspected in chronological order:

| # | Migration | Purpose | PG 18 / Neon Compatibility |
| :--- | :--- | :--- | :--- |
| 1 | `20261108212000_init_foundation` | Core IAM, hostels, blocks, floors, rooms, beds, students, allocations, `btree_gist` | **COMPATIBLE** (`btree_gist` `1.8` available via `pg_available_extensions`) |
| 2 | `20261108214500_add_gate_movement_models` | Gates, devices, credentials, movements, sync | **COMPATIBLE** |
| 3 | `20261108220000_add_gate_movement_integrity_triggers` | Gate movement integrity triggers | **COMPATIBLE** |
| 4 | `20261109043000_add_leave_and_rule_engine` | Leave requests, permissions, rule engine & curfew | **COMPATIBLE** |
| 5 | `20261109053500_add_mess_management_models` | Mess facilities, schedules, attendance, redemptions, policies, reimbursements | **COMPATIBLE** |
| 6 | `20261109121500_hostel_wide_meal_redemption_integrity` | Hostel-wide meal redemption uniqueness | **COMPATIBLE** |
| 7 | `20261115123000_explicit_hostel_scoped_redemption` | Explicit hostel-scoped redemption constraints | **COMPATIBLE** |
| 8 | `20261115143000_add_financial_management_ledger` | Financial accounts, transactions, ledger, fines | **COMPATIBLE** |
| 9 | `20261115150000_financial_integrity_and_allocation_coverage` | Financial integrity constraints & allocation coverage | **COMPATIBLE** |
| 10 | `20261115153000_add_notification_management` | Notification templates, deliveries, preferences | **COMPATIBLE** |
| 11 | `20261115160000_add_auditing_and_reporting` | Audit logs & report jobs | **COMPATIBLE** |
| 12 | `20261115163000_audit_immutability_and_truncate_protection` | Append-only triggers (`UPDATE`/`DELETE`/`TRUNCATE`) on `audit_logs` | **COMPATIBLE** (standard PL/pgSQL trigger functions, no superuser-only `CREATE ROLE`) |
| 13 | `20261121174500_fix_database_trigger_type_casts` | Trigger type-cast corrections | **COMPATIBLE** |
| 14 | `20261206042500_add_payment_gateway_and_refund_models` | Payments, refunds, webhooks | **COMPATIBLE** |
| 15 | `20261211060425_add_complaints_management` | Additive `complaints` table & enums | **COMPATIBLE** |

### Key Compatibility Findings
- **Extensions:** Only `btree_gist` is required (`CREATE EXTENSION IF NOT EXISTS "btree_gist";`), and `pg_available_extensions` on Neon PG 18.7 confirms `btree_gist` v`1.8` is available for installation by `neondb_owner`.
- **Roles / Privileges:** Migrations contain zero `CREATE ROLE`, `ALTER ROLE`, `OWNER TO`, or `SECURITY DEFINER` statements that would fail under Neon's non-superuser `neondb_owner`.
- **Advisory Locks:** `src/lib/locking.ts` (`StudentLockManager`) uses `pg_advisory_xact_lock(hashtextextended(..., 0::bigint))::text` inside interactive Prisma transactions, compatible with PG 18 and PgBouncer transaction pooling.
- **Canonical 6 Roles:** `STUDENT`, `SECURITY_GUARD`, `WARDEN`, `MESS_ADMIN`, `HOSTEL_ADMIN`, `SUPER_ADMIN` are all defined in `prisma/schema.prisma` (`RoleCode`) and `prisma/seed.ts`.
- **Seeder Idempotency:**
  - `prisma/seed.ts` is idempotent (deterministic `upsert`s for the 6 roles, `ABH-01`, and demo accounts).
  - `scripts/seed-demo-data.mjs` is idempotent (`upsert`s + deterministic IDs) **but currently refuses** `NODE_ENV=production`, `DEPLOYMENT_TARGET !== 'local'`, and any database other than `hostelflow_local`. A controlled cloud-demo opt-in guard will be needed before running it against Neon.

---

## 3. Phase 3 — Deployment Environment Variable Mapping

| Variable | Value / Source | Scope |
| :--- | :--- | :--- |
| `NODE_ENV` | `production` | Vercel Server |
| `DEPLOYMENT_TARGET` | `cloud` | Vercel Server |
| `APP_URL` | `https://<vercel-deployment-domain>` | Vercel Server |
| `DATABASE_URL` | Neon **pooled** URL (`-pooler`) pointing to `/hostelflow?sslmode=require&pgbouncer=true` | Vercel Server-only |
| `DATABASE_URL_UNPOOLED` | Neon **direct** (non-pooler) URL pointing to `/hostelflow?sslmode=require` | Migration CLI only |
| `EXPECTED_DATABASE_NAME` | `hostelflow` | Vercel Server |
| `JWT_SECRET` | Unique 32+ char secret (`openssl rand -base64 32`) | Vercel Server-only |
| `REQUIRE_PROD_SECRETS` | `true` | Vercel Server |
| `COOKIE_SECURE` | `true` | Vercel Server |
| `ENABLE_HSTS` | `true` | Vercel Server |
| `TRUST_PROXY` | `true` | Vercel Server |
| `RATE_LIMIT_ENABLED` | `true` | Vercel Server |
| `LOG_LEVEL` | `info` | Vercel Server |
| `PAYMENT_GATEWAY_MODE` | `test` | Vercel Server |

*(No actual credentials or connection strings are printed or committed.)*

---

## 4. Risks & Blockers

1. **Dedicated Database Not Yet Created:** `hostelflow` does not yet exist on Neon (`neondb` is the only DB); awaiting approval to create `hostelflow` on branch `br-sparkling-pine-bijojasr`.
2. **Demo Seeder Guardrail:** `scripts/seed-demo-data.mjs` refuses non-`hostelflow_local` databases by design; requires an explicit cloud-demo opt-in flag before seeding Neon.
3. **Local Isolation:** All local `.env` / `.env.local` / `hostelflow_local` / `scout` databases remain untouched.

---

## 5. Exact Proposed Migration Command (Upon Approval)

1. Create dedicated database `hostelflow` on Neon branch `br-sparkling-pine-bijojasr` (owner `neondb_owner`).
2. Verify target database identity (`SELECT current_database(), current_user;`) equals `hostelflow` / `neondb_owner`.
3. Run Prisma migrations using the **direct** (unpooled) Neon connection string for `hostelflow`:
   ```powershell
   $env:DATABASE_URL="<NEON_DIRECT_URL_FOR_HOSTELFLOW>"; npx prisma migrate deploy
   ```

---

## 6. Exact Post-Migration Verification Plan

1. Run `npx prisma migrate status` against `<NEON_DIRECT_URL_FOR_HOSTELFLOW>` and confirm all **15** migrations are reported as applied with zero drift.
2. Run `npx prisma validate` locally against `prisma/schema.prisma`.
3. Verify via read-only Neon MCP `run_sql` (with `database_name: "hostelflow"`):
   - `SELECT extname, extversion FROM pg_extension WHERE extname = 'btree_gist';`
   - `SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public';`
   - `SELECT migration_name, finished_at FROM _prisma_migrations ORDER BY started_at;`
   - `SELECT tgname FROM pg_trigger WHERE tgrelid = 'audit_logs'::regclass;` (confirm append-only triggers exist).
4. Confirm `neondb` (`public_table_count = 0`) and local `hostelflow_local` (`http://localhost:3005/api/health`) remain untouched.

---

## 7. Execution Results — Dedicated Database Creation & Initial Migration

**Executed:** 2026-12-14  
**Status:** **PASSED (No demo data seeded yet)**

### Database Creation
- Created dedicated Neon database `hostelflow` (`id: 279193`, owner: `neondb_owner`) on branch `production` (`br-sparkling-pine-bijojasr`) in project `flat-frog-38104725` (`org-rapid-pond-86770326`).
- Updated git-ignored `.env.neon` to target `/hostelflow` and set `EXPECTED_DATABASE_NAME="hostelflow"`. Local `.env` and `.env.local` remained untouched.

### Migration Execution & Verification
- **Note on Prisma 5.22.0 & Local DNS:** Local Windows router DNS (`192.168.31.1`) failed to resolve `*.neon.tech`, and Prisma 5.22.0's engine failed on `channel_binding=require`. Running `npx prisma migrate deploy` via `hostelflow-deps:latest` with `--add-host` (resolved via `8.8.8.8`) and `sslmode=require&connect_timeout=30` (omitting `channel_binding=require`) succeeded cleanly.
- **`npx prisma migrate status`:** `15 migrations found in prisma/migrations`, `Database schema is up to date!`
- **`_prisma_migrations`:** All **15** migrations recorded `finished_at IS NOT NULL`, `rolled_back_at IS NULL`, `applied_steps_count = 1`.
- **Schema & Constraints (`hostelflow`):** `54` public tables, `115` foreign keys, `btree_gist` `v1.8` installed, and `3` append-only triggers on `audit_logs`.
- **Isolation Confirmed:**
  - `neondb` remains completely untouched (`public_table_count = 0`).
  - Local `hostelflow_local` and protected `scout-postgis` (`scout`, `hostelflow`) were untouched.

---

## 8. Phase 3 Execution Results — Cloud Demo Data Seeding & Verification

**Executed:** 2026-12-14  
**Target:** Neon `org-rapid-pond-86770326` / `flat-frog-38104725` / branch `production` / database `hostelflow` (`neondb_owner`)  
**Verdict:** **PASS WITH LIMITATIONS**

### Seeder Implementation & Safeguards
- **Created:** `scripts/seed-cloud-demo.mjs` (leaving local `scripts/seed-demo-data.mjs`, `.env`, and `.env.local` completely untouched).
- **Guards:** Requires `HOSTELFLOW_CLOUD_DEMO_SEED=true`, `EXPECTED_DATABASE_NAME=hostelflow`, a direct (non-pooler) `*.neon.tech` URL targeting `/hostelflow`, and verifies `current_database() = 'hostelflow'` with `>= 15` applied migrations.
- **Credentials:** Passwords are hashed via PBKDF2-SHA512 (`$pbkdf2$v=1$100000$...`) and stored locally only in git-ignored `.env.cloud-demo-credentials`.

### Before-and-After Record Counts & Idempotency
| Table | Before Seeding | After Run #1 | After Run #2 | Notes |
| :--- | :---: | :---: | :---: | :--- |
| `users` | `0` | `115` | `115` | `100` students + `15` staff (6 roles) |
| `students` | `0` | `100` | `100` | `student001`–`student100@hostelflow.test` |
| `staff_profiles` | `0` | `15` | `15` | 1 Super Admin, 2 Hostel Admins, 5 Wardens, 5 Guards, 2 Mess Admins |
| `hostels` | `0` | `5` | `5` | `DEMO-BH-1`, `DEMO-GH-1`, `DEMO-CH-1`, `DEMO-VH-1`, `DEMO-SH-1` |
| `hostel_blocks` / `floors` / `rooms` / `beds` | `0` | `5 / 15 / 60 / 120` | `5 / 15 / 60 / 120` | `96` active beds, `24` vacant beds |
| `student_allocations` | `0` | `104` | `104` | `96` `ACTIVE`, `4` `TRANSFERRED`, `4` `COMPLETED` |
| `mess_facilities` / `meal_schedules` | `0` | `5 / 20` | `5 / 20` | All 4 meal types across 5 dining halls |
| `mess_attendance` / `meal_redemptions` | `0` | `450 / 270` | `450 / 270` | 30-day historical attendance & redemptions |
| `mess_reimbursements` | `0` | `10` | `10` | `4` `APPROVED`, `4` `PENDING`, `2` `REJECTED` |
| `leave_requests` / `permission_passes` | `0` | `30 / 15` | `30 / 15` | `6` each in `APPROVED`, `CANCELLED`, `COMPLETED`, `PENDING_WARDEN`, `REJECTED` |
| `gate_movement_events` | `0` | `60` | `60` | Consistent with student `INSIDE`/`OUTSIDE` states |
| `hostel_rules` / `rule_versions` / `rule_violations` | `0` | `5 / 15 / 12` | `5 / 15 / 12` | `5` `DEPRECATED`, `5` `PUBLISHED`, `5` `DRAFT` |
| `complaints` | `0` | `35` | `35` | `6` `ASSIGNED`, `5` `CLOSED`, `6` `IN_PROGRESS`, `6` `PENDING`, `6` `REOPENED`, `6` `RESOLVED` |
| `fines` / `fine_waivers` / `financial_transactions` / `ledger_entries` | `0` | `15 / 4 / 15 / 30` | `15 / 4 / 15 / 30` | Fines: `5` `PAID`, `5` `PENDING`, `5` `WAIVED`; Ledger balanced (`7500.00` DR = `7500.00` CR) |
| `notifications` / `audit_logs` | `0` | `20 / 15` | `20 / 15` | Append-only `audit_logs` preserved |

### Integrity, Isolation & RBAC Verification
- **Bed Uniqueness:** `active_allocs = 96`, `distinct_active_beds = 96`, `distinct_active_students = 96`.
- **Role-Based Auth & Cross-Hostel APIs (tested via ephemeral `smarthostel-hostelflow-app` container connected to Neon pooled `DATABASE_URL`):**
  - All 6 canonical roles logged in (`200`).
  - `STUDENT` allowed `/api/mess/schedules` & `/api/complaints` (`200`), rejected `/api/admin/users` (`403`).
  - `SECURITY_GUARD` allowed `/api/movements/occupancy` (`200`), rejected `/api/mess/opt-in` (`403`).
  - `WARDEN` allowed `/api/complaints` & `/api/leaves` (`200`).
  - `MESS_ADMIN` allowed same-hostel `/api/mess/dashboard` (`200`), rejected cross-hostel (`403`).
  - `HOSTEL_ADMIN` allowed `/api/admin/users` (`200`), rejected cross-hostel `/api/mess/dashboard` (`403`).
  - `SUPER_ADMIN` allowed `/api/admin/users` & cross-hostel `/api/mess/dashboard` (`200`).
- **Protected Databases Untouched:** Neon `neondb` (`0` public tables), local `hostelflow_local` (`http://localhost:3005/api/health` healthy), and `scout-postgis` (`scout`, `hostelflow`) remain untouched.

### Known Limitations
1. Razorpay / live payment gateway integration remains intentionally deferred.
2. Public Vercel deployment and live public browser acceptance (Phases 4–5) are pending user approval.
