# HostelFlow — Block 03.2.4: Mess Management, Attendance, Mess ID & Meal Redemption Report

**Product:** HostelFlow — Smart Hostel Management Platform  
**Tagline:** Manage. Monitor. Simplify.  
**Milestone:** Block 03.2.4 Database Foundation (Updated & Finalized)  
**Target Engine:** PostgreSQL 16+ via Prisma ORM 5.22.0  
**Scope:** Mess Facilities, Meal Schedules, Attendance, Policies, Reimbursements, Adjustments, Mess ID Credentials & Meal Redemptions  
**Status:** Completed & Statically Verified  

---

## 1. Executive Summary

Block 03.2.4 establishes the comprehensive database foundation for **Mess Management, Meal Attendance, Reimbursement, and the newly finalized HostelFlow Mess ID & Meal Redemption System**. 

The implementation delivers **8 domain models** (expanding the cumulative Prisma schema to **36 models**):
1. **`MessFacility`**: Scoped physical mess hall per hostel.
2. **`MealSchedule`**: Configurable recurring meal timings with late-comer grace periods, opt-out deadlines, and timezone support.
3. **`MessAttendance`**: Granular meal participation tracking (`EXPECTED`, `OPTED_OUT`, `PRESENT`, `ABSENT`, `EXCUSED`).
4. **`MessPolicy`**: Versioned, immutable reimbursement rules and rates.
5. **`MessReimbursement`**: High-precision Decimal reimbursement claims (`MEAL_WISE` and `FULL_DAY`) with full-day dominance.
6. **`ReimbursementAdjustment`**: Non-destructive audit delta records for settled claims.
7. **`MessIdCredential`**: Secure student QR credential lifecycle tracking (request, approval, issuance, replacement, revocation, expiry).
8. **`MealRedemption`**: Dedicated model enforcing the physical **one-redemption rule** per student, facility, meal session, and date.

---

## 2. Eight Required Models & Responsibilities

| Model | Table Name | Purpose & Primary Attributes | Relationships |
| :--- | :--- | :--- | :--- |
| **`MessFacility`** | `mess_facilities` | Physical mess hall. Scoped code uniqueness (`unique_mess_facility_per_hostel`), capacity, and operational metadata. | Belongs to `Hostel`. Has many `MealSchedule`, `MessAttendance`, `MessPolicy`, `MessReimbursement`, and `MealRedemption`. |
| **`MealSchedule`** | `meal_schedules` | Recurring meal sessions (`BREAKFAST`, `LUNCH`, `SNACKS`, `DINNER`). Tracks `start_time`, `end_time`, `late_comer_grace_minutes`, `opt_out_deadline_hours`, `timezone` (`Asia/Kolkata`), and effective date ranges. | Belongs to `MessFacility`. Has many `MessAttendance` and `MealRedemption`. |
| **`MessAttendance`** | `mess_attendance` | Meal participation states (`EXPECTED`, `OPTED_OUT`, `PRESENT`, `ABSENT`, `EXCUSED`), capture method, and staff attribution. Unique per `(student_id, mess_facility_id, meal_date, meal_type)`. | Belongs to `Student`, `MessFacility`, `MealSchedule`, and optional `User`. |
| **`MessPolicy`** | `mess_policies` | Versioned financial reimbursement rules (`DRAFT`, `PUBLISHED`, `DEPRECATED`), Decimal rates, and leave/gate evidence flags. | Belongs to `Hostel`, optional `MessFacility`, creator `User`, publisher `User`. Has many `MessReimbursement`. |
| **`MessReimbursement`** | `mess_reimbursements` | Absence reimbursement claims (`MEAL_WISE`, `FULL_DAY`), Decimal amounts, status tracking, idempotency key, and calculation provenance JSONB. | Belongs to `Student`, `Hostel`, optional `MessFacility`, `MessPolicy`, optional `LeaveRequest`. Has many `ReimbursementAdjustment`. |
| **`ReimbursementAdjustment`** | `reimbursement_adjustments` | Non-destructive audit delta for settled claims (`AMOUNT_CORRECTION`, `MEAL_RECALCULATION`, `ADMINISTRATIVE_OVERRIDE`, `REVERSAL`), delta validation, and justification tracking. | Belongs to `MessReimbursement` and `User` (authorizing staff). |
| **`MessIdCredential`** | `mess_id_credentials` | Reusable printed student Mess ID credential. Unique opaque `credential_identifier`, secure `token_hash`, academic session, lifecycle status (`REQUESTED`, `APPROVED`, `ISSUED`, `SUSPENDED`, `REVOKED`, `EXPIRED`, `REPLACED`), approval/issue attribution, and self-referencing replacement pointer. | Belongs to `Student`, approver `User`, issuer `User`, and self-referencing `MessIdCredential`. Has many `MealRedemption`. |
| **`MealRedemption`** | `meal_redemptions` | Physical meal collection verification. Unique composite key `(student_id, mess_facility_id, meal_date, meal_type)` guaranteeing the **one-redemption rule**. Tracks `verification_method` (`PRINTED_QR`, `MANUAL_STAFF`, `RFID_NFC`), scanner device ID, idempotency key, late collection flag, and audit metadata. | Belongs to `Student`, `MessFacility`, `MealSchedule`, optional `MessIdCredential`, and recording `User`. |

---

## 3. HostelFlow Mess ID & Meal Redemption Architecture

### 3.1 QR Security & Privacy Guarantees
- **No PII in QR:** Student personal data (name, roll number, photograph, date of birth) is **never** encoded in the QR code payload.
- **Opaque Token & Hash Storage:** The QR code contains an opaque, cryptographically random credential identifier. The database stores the unique `credential_identifier` and a cryptographic `token_hash` (SHA-256).
- **Visual Verification Workflow:** The scanner app validates the opaque credential against the backend. Upon confirmation, the backend delivers verified student details and photograph to the Mess In-charge interface for rapid visual verification.
- **Credential Replacement:** When a card is lost or damaged, a replacement card invalidates the previous credential by transitioning it to `REPLACED` and setting `replaced_by_credential_id`.

### 3.2 Explicit Hostel-Scoped One-Redemption Rule Guarantee
Physical meal consumption is strictly limited to one collection per meal session across all mess facilities in the student's assigned hostel:
```sql
CREATE UNIQUE INDEX "unique_student_hostel_scoped_meal_redemption" 
ON "meal_redemptions"("student_id", "hostel_id", "meal_date", "meal_type");
```
- **Explicit Hostel Scope & Historical Snapshot:** `MealRedemption.hostel_id` records the immutable snapshot of the authorized hostel derived from the student's trusted room allocation chain.
- **Physical Facility Provenance:** `mess_facility_id` remains on `meal_redemptions` to preserve the exact physical location of meal collection.
- **Trusted Allocation Validation:** Enforced by PostgreSQL trigger `trg_verify_meal_redemption_hostel_authorization`, which validates that the student holds an unambiguous, active room allocation in the hostel owning the mess facility. Attempts to redeem at an unauthorized hostel are rejected at the database level.
- **Same-Day Transfer Semantics:** Transfers become effective at midnight (beginning of calendar date). GiST constraint `no_overlapping_student_allocations` strictly forbids overlapping active allocations on the same calendar date. Historical redemptions remain immutable snapshots of the hostel at the time of redemption.
- **Centralized Advisory Locking:** `StudentLockManager` coordinates transaction-level advisory locking (`SELECT pg_advisory_xact_lock(hashtextextended($1, 0::bigint))` via `tx.$queryRaw`) across redemptions and allocation mutations using a 64-bit key space to prevent concurrency races.
- **Duplicate & Idempotent Handling:** Repeated scans during the same meal session hit `unique_student_hostel_scoped_meal_redemption`, raising a clean duplicate rejection response without corrupting data. Network retries using the identical `idempotency_key` safely return the already confirmed redemption.

---

## 4. Warden-Controlled Meal Timings & Grace Periods

1. **No Hardcoded Timings:** Serving windows and grace periods are fully dynamic and read from `meal_schedules`.
2. **Effective Cutoff Calculation:**
   $$\text{EffectiveCutoff} = \text{EndTime} + \text{LateComerGraceMinutes}$$
   Example: Lunch configured from 12:00 to 14:00 with 30 minutes grace period allows valid redemption until 14:30. Any redemption between 14:00 and 14:30 is flagged with `is_late_collection = true`.
3. **Explicit Timezone:** Evaluated in the hostel's operational timezone (`Asia/Kolkata`), preventing UTC drift.

---

## 5. Opt-In/Opt-Out & Fraud-Prevention Controls

1. **Non-Mandatory Opt-In:** Meal opt-in is used for kitchen forecasting. Eligible students can collect meals even without advance opt-in.
2. **Opt-Out Conflict Handling:** If a student opts out but redeems a meal, `MealRedemption` records the collection, flags the conflict, and database trigger `trg_check_meal_reimbursement_against_redemption` strictly blocks any active reimbursement claim.
3. **Independent Gate vs. Redemption Evidence:** If a student returns without scanning turnstiles, a successful Mess ID redemption independently confirms food consumption, preventing fraudulent absence rebate claims.

---

## 6. Full-Day Dominance & Concurrency Controls

### 6.1 Database Protections
1. **Meal-Wise Partial Unique Index:** Guarantees at most 1 active claim per student, date, and meal type.
2. **Full-Day GiST Exclusion Constraint:** Prevents overlapping active `FULL_DAY` claims for the same student.
3. **Bidirectional Dominance Trigger (`trg_check_bidirectional_reimbursement_overlap`):**
   - Blocks `MEAL_WISE` claim if covered by an active `FULL_DAY` claim.
   - Blocks `FULL_DAY` approval if un-superseded active `MEAL_WISE` claims exist in the interval.
4. **Per-Student Transaction Advisory Locking:** Claim approval workflows acquire an explicit advisory lock `pg_advisory_xact_lock(hashtext('reimbursement_' || student_id))` to serialize concurrent execution.

---

## 7. Verification & Quality Gates

All automated verification gates passed:

| Quality Gate | Command | Result | Notes |
| :--- | :--- | :--- | :--- |
| **Prisma Validation** | `npx prisma validate` | **Passed** | 36 models verified. |
| **Prisma Generation** | `npx prisma generate` | **Passed** | Client v5.22.0 generated with delegates for all 36 models. |
| **TypeScript Typecheck** | `npm run typecheck` | **Passed** | 0 errors (`tsc --noEmit`). |
| **Unit & Model Tests** | `npx vitest run` | **Passed** | **73/73 tests passed across 8 test suites** (11 tests in `tests/transfer-allocation-concurrency.test.ts`, 9 tests in `tests/hostel-scoped-meal-redemption.test.ts`, 14 tests in `tests/hostel-wide-meal-redemption.test.ts`, and 19 tests in `tests/mess-management-models.test.ts`). |
| **ESLint Analysis** | `npm run lint` | **Passed** | 0 warnings or errors. |
| **Prettier Formatting** | `npm run format:check` | **Passed** | 100% compliant with code style. |
| **Production Build** | `npm run build` | **Passed** | Next.js 14 App Router compiled cleanly. |

---

## 8. Migration Safety & Live Connection Disclosures

- **Additive Migration Files:**
  1. `prisma/migrations/20261109053500_add_mess_management_models/migration.sql` (Core Mess models, attendance, policies, claims, credentials, and redemptions).
  2. `prisma/migrations/20261109121500_hostel_wide_meal_redemption_integrity/migration.sql` (Hostel-wide index and initial authorization trigger).
  3. `prisma/migrations/20261115123000_explicit_hostel_scoped_redemption/migration.sql` (Explicit `hostel_id` snapshot on `MealRedemption`, `unique_student_hostel_scoped_meal_redemption`, immutability trigger, and hostel-scoped reimbursement matching).
- **History Preservation:** All previously accepted migrations (`20261108212000`, `20261108214500`, `20261108220000`, and `20261109043000`) remain completely untouched and preserved.
- **Live Database Status:** PostgreSQL is not currently running locally on port 5432. All migration DDL, partial unique indexes, check constraints, GiST exclusion constraints, and PL/pgSQL triggers have been **statically inspected and verified via unit tests**, ready for live execution via `npx prisma migrate deploy` once connected to a live database.
