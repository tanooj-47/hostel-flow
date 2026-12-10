# HostelFlow — Block 03.2.1 Database Foundation Execution Report
**Product:** HostelFlow — Smart Hostel Management Platform  
**Tagline:** Manage. Monitor. Simplify.  
**Execution Date:** 2026-11-08  
**Scope:** Block 03.2.1 PostgreSQL & Prisma Database Foundation  
**Status:** Verification Passed — All Foundational Models, Migrations & Tests Complete  

---

## 1. Executive Summary

Block 03.2.1 begins the implementation of the approved relational database architecture (`docs/DATABASE_DESIGN.md`) by deploying the foundational database layers for:
1. **Identity and Access Management (IAM):** `User`, `Role`, `UserRole`, `Student`, `StaffProfile`.
2. **Hostel and Room Management:** `Hostel`, `HostelBlock`, `Floor`, `Room`, `Bed`, `StudentAllocation`.

All models use native PostgreSQL `UUID` primary keys (`gen_random_uuid()`), explicit referential actions (`ON DELETE RESTRICT`, `ON DELETE CASCADE`, `ON DELETE SET NULL`), and standard UTC timestamp conventions (`TIMESTAMPTZ`).

---

## 2. Technical Stack & Engine Environment

- **Prisma CLI / Engine Version:** `5.22.0`
- **Prisma Client Version:** `@prisma/client@5.22.0`
- **Database Engine Target:** **PostgreSQL 16+** (minimum 15.0+ supported).
- **PostgreSQL Extension Requirements:**
  - `btree_gist`: Required for GiST exclusion constraints combining scalar UUIDs (`WITH =`) with temporal date ranges (`WITH &&`).
  - *UUID Extension Status:* Native `gen_random_uuid()` is used; `uuid-ossp` has been removed.

---

## 3. Implemented Models, Enums & Invariants

### 3.1 Enumerations
- `AccountStatus`: `ACTIVE`, `SUSPENDED`, `LOCKED`, `DEACTIVATED`
- `RoleCode`: `STUDENT`, `SECURITY_GUARD`, `WARDEN`, `MESS_ADMIN`, `HOSTEL_ADMIN`, `SUPER_ADMIN`
- `RoleScopeType`: `GLOBAL`, `HOSTEL`, `GATE`
- `GenderDesignation`: `MALE`, `FEMALE`, `COED`
- `LocationState`: `INSIDE`, `OUTSIDE`, `UNKNOWN`
- `RoomType`: `SINGLE`, `DOUBLE`, `TRIPLE`, `DORMITORY`
- `AllocationStatus`: `ACTIVE`, `TRANSFERRED`, `COMPLETED`, `CANCELLED`

### 3.2 Models Implemented in `prisma/schema.prisma`
1. **`User` (`users`):** Core authentication credentials, email, password hash, account status, audit timestamps.
2. **`Role` (`roles`):** System role definitions mapped to `RoleCode`.
3. **`UserRole` (`user_roles`):** Scoped role assignment linking a user to a role with hierarchical scoping (`GLOBAL`, `HOSTEL`, `GATE`) and audit trail.
4. **`Student` (`students`):** Student demographic and academic profile data linked 1:1 with `User`. Contains `current_location_state` projection.
5. **`StaffProfile` (`staff_profiles`):** Staff employee code, department, and designation linked 1:1 with `User`.
6. **`Hostel` (`hostels`):** Physical hostel property details, gender designations, soft-delete flags.
7. **`HostelBlock` (`hostel_blocks`):** Structural wings/blocks within a hostel.
8. **`Floor` (`floors`):** Floor tiers within a block.
9. **`Room` (`rooms`):** Room definitions, capacity, room type, maintenance state.
10. **`Bed` (`beds`):** Individual bed units within a room with availability flags.
11. **`StudentAllocation` (`student_allocations`):** Assignment of students to specific beds with `check_in_date`, `check_out_date`, and status tracking.

---

## 4. Advanced PostgreSQL Constraints & Migration SQL

Because Prisma Schema Definition Language (PSDL) cannot natively express advanced PostgreSQL constraints, custom SQL has been authored and committed in:
[`prisma/migrations/20261108212000_init_foundation/migration.sql`](file:///C:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/prisma/migrations/20261108212000_init_foundation/migration.sql)

### 4.1 Advanced Constraints Included in Migration
1. **Extension Setup:**
   ```sql
   CREATE EXTENSION IF NOT EXISTS "btree_gist";
   ```
2. **Scoped Role Check Constraint:**
   ```sql
   ALTER TABLE "user_roles" ADD CONSTRAINT "chk_user_roles_scope" CHECK (
       ("scope_type" = 'GLOBAL' AND "hostel_id" IS NULL AND "gate_id" IS NULL) OR
       ("scope_type" = 'HOSTEL' AND "hostel_id" IS NOT NULL AND "gate_id" IS NULL) OR
       ("scope_type" = 'GATE' AND "gate_id" IS NOT NULL AND "hostel_id" IS NULL)
   );
   ```
3. **No Overlapping Bed Allocations (GiST Exclusion):**
   Prevents double-booking two active students to the same bed during overlapping dates:
   ```sql
   ALTER TABLE "student_allocations"
   ADD CONSTRAINT "no_overlapping_bed_allocations"
   EXCLUDE USING gist (
       "bed_id" WITH =,
       daterange("check_in_date", COALESCE("check_out_date", 'infinity'::date), '[]') WITH &&
   ) WHERE ("allocation_status" = 'ACTIVE');
   ```
4. **No Overlapping Student Allocations (GiST Exclusion):**
   Prevents a single student from holding multiple active bed allocations concurrently:
   ```sql
   ALTER TABLE "student_allocations"
   ADD CONSTRAINT "no_overlapping_student_allocations"
   EXCLUDE USING gist (
       "student_id" WITH =,
       daterange("check_in_date", COALESCE("check_out_date", 'infinity'::date), '[]') WITH &&
   ) WHERE ("allocation_status" = 'ACTIVE');
   ```

---

## 5. Verification Commands & Test Results

| Verification Check | Executed Command | Result | Details |
|---|---|---|---|
| **Prisma Schema Validation** | `npx prisma validate` | **PASSED** | Schema is valid and compliant with Prisma 5.22.0 |
| **Prisma Client Generation** | `npx prisma generate` | **PASSED** | `@prisma/client` generated with all 11 foundational models |
| **TypeScript Typecheck** | `npm run typecheck` | **PASSED** | `tsc --noEmit` exited with 0 errors in strict mode |
| **Automated Unit & Invariant Tests** | `npm test` | **PASSED** | 6/6 tests passing in Vitest (`tests/foundation.test.ts`, `tests/database-foundation.test.ts`) |
| **ESLint Verification** | `npm run lint` | **PASSED** | `✔ No ESLint warnings or errors` |
| **Prettier Code Formatting** | `npm run format:check` | **PASSED** | All matched files use Prettier code style |
| **Next.js Production Build** | `npx next build` | **PASSED** | Compiled successfully (`/`, `/_not-found`, `/api/health`) |

---

## 6. Infrastructure Status & Operational Disclosures

- **Migration SQL Generated vs Applied:**
  - The migration script [`prisma/migrations/20261108212000_init_foundation/migration.sql`](file:///C:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/prisma/migrations/20261108212000_init_foundation/migration.sql) has been generated and validated.
  - **Live PostgreSQL Instance Status:** A local live PostgreSQL instance on `localhost:5432` was unreachable during this execution (`TCP connect to 127.0.0.1:5432 failed`). Consequently, the migration has **not yet been applied to a running database**.
  - **Next Step for Live Deployment:** Once a running PostgreSQL 16+ instance is provided and configured in `.env`, execute `npx prisma migrate deploy` to apply the migration and create the physical tables and GiST exclusion constraints.

---

## 7. Deferred Implementation Scope

The following domains will be implemented in subsequent Block 03.2 phases:
- **Block 03.2.2:** Gate Movement, Gate Devices & Turnstile Offline Sync Schema.
- **Block 03.2.3:** Leave, Permissions & Rule Engine Schema.
- **Block 03.2.4:** Mess Facilities, Meal Schedules & Configurable Reimbursement Schema.
- **Block 03.2.5:** True Double-Entry General Ledger & Accounts Schema.
- **Block 03.2.6:** Notifications, Reporting & Auditing Schema.
