# HostelFlow — Phase 5: Public End-to-End Acceptance Report

**Date:** 2026-12-14  
**Public Preview URL:** https://hostelflow-9lfmae4xw-tanooj2.vercel.app  
**Deployed Commit:** `3dd6f55bce29e14fba520a5cf1d3d54e24820f04`  
**Cloud Database:** Neon PostgreSQL (`flat-frog-38104725` / `production` / `hostelflow`)  
**Vercel Project / Region:** `tanooj2/hostelflow` / Mumbai (`bom1`)

---

## 1. Executive Summary

Phase 5 end-to-end acceptance testing was executed against the live public Vercel preview deployment (`https://hostelflow-9lfmae4xw-tanooj2.vercel.app`) backed by Neon PostgreSQL (`hostelflow`). Core multi-role workflows — Student registration, login/logout, leave submission, mess opt-out, complaint creation, dynamic QR generation, Guard invalid-QR rejection & live valid-QR `EXIT`/`ENTRY` with curfew evaluation, Warden leave approval/rejection & Rule Engine lifecycle (create, edit draft, publish, compare, deprecate), Mess Admin schedule editing & reimbursement review, Hostel Admin complaint resolution & hostel-scoped rules, Super Admin institutional dashboard/users/reports/audit logs, and cross-role visibility — **all passed with zero HTTP 5xx errors and zero console/hydration errors**.

One **MEDIUM** functional defect (consecutive same-direction Guard QR scans accepted with HTTP `200` when using a freshly generated token), two **LOW** UX defects, and several **NOT IMPLEMENTED** UI sub-features (self-service student profile edit, student room-transfer UI, student meal attendance history table, `/admin/finance` fines/waiver UI, and manual roll-number Mess scanner entry) were identified and documented honestly.

**Final Acceptance Verdict:** **PASS WITH LIMITATIONS**

---

## 2. Public URL & Deployed Commit

- **URL:** `https://hostelflow-9lfmae4xw-tanooj2.vercel.app` (HTTPS, `ssoProtection: false`)
- **Commit:** `3dd6f55bce29e14fba520a5cf1d3d54e24820f04`
- **`/api/health`:** HTTP `200`, `status: "healthy"`, `deploymentTarget: "cloud"`, `databaseName: "hostelflow"`

---

## 3. Test Environment & Database Identity

- **Cloud DB:** Neon PostgreSQL 18.7 (`hostelflow`, owner `neondb_owner`, `15` applied migrations).
- **Protected DBs Untouched:** Neon `neondb` (`0` tables), local `hostelflow_local`, and `scout-postgis` (`scout`, `hostelflow`) untouched.
- **Credentials:** Retrieved locally from git-ignored `.env.cloud-demo-credentials`; never printed or committed.

---

## 4. Role-by-Role Test Matrix

| Role | Account | Core Workflows Tested | Status |
| :--- | :--- | :--- | :--- |
| **STUDENT** | `student001@hostelflow.test`, `p5.reg01@hostelflow.test` | Login/logout, protected redirect, `/register`, profile/allocation view, leave create, mess opt-out, complaint create, QR pass, mobile view | **PASS** (with `NOT IMPLEMENTED` self-service edit/transfer UI) |
| **SECURITY_GUARD** | `guard1@hostelflow.test` | Dashboard, occupancy, offline sync, invalid/malformed QR rejection, live valid-QR `EXIT`/`ENTRY` + curfew eval, RBAC denials | **PASS WITH LIMITATIONS** (`DEF-P5-01` duplicate-direction scan; browser sandbox QR redaction) |
| **WARDEN** | `warden1@hostelflow.test` | Dashboard, leave approve & reject, Rule Engine create/edit/publish/compare/deprecate, cross-hostel isolation | **PASS** (`DEF-P5-02` minor refresh quirk) |
| **MESS_ADMIN** | `mess1@hostelflow.test` | Dashboard, schedule edit/restore, attendance filters/search, reimbursement approve & reject, RBAC denials | **PASS WITH LIMITATIONS** (manual roll scanner requires signed QR) |
| **HOSTEL_ADMIN** | `admin1@hostelflow.test` | Dashboard, hostels list, complaint resolution, finance ledger view, hostel-scoped rules & violations | **PASS WITH LIMITATIONS** (`/admin/users` restricted to `SUPER_ADMIN` in UI; no fines/waiver UI on `/admin/finance`) |
| **SUPER_ADMIN** | `superadmin@hostelflow.test` | Institutional dashboard (`5` hostels, `120` beds, `96` allocated), `/admin/users` search/filter/pagination, reports, immutable audit logs | **PASS** |

---

## 5. Detailed Workflow Results

### Phase 5.1 — Student (`student001@hostelflow.test`, `p5.reg01@hostelflow.test`)
- **Login / Logout / Protected Redirect:** **PASS** — `/student/dashboard` loaded Aarav Reddy (`Bhaskara Hall`, `Room 101`, `Bed 101-A`); logged-out access to `/student/dashboard` redirected to `/login?redirect=%2Fstudent%2Fdashboard`.
- **Registration (`/register`):** **PASS** — Empty/invalid email blocked client-side; duplicate email (`student001@hostelflow.test`) returned HTTP `409`; new synthetic `p5.reg01@hostelflow.test` (`P5REG001`) returned HTTP `201` and immediately logged in (`200`, `Not Allocated`).
- **Profile (`/student/profile`):** **PASS (View)** / **NOT IMPLEMENTED (Self-Service Edit)** — Read-only display verified; no edit inputs exist.
- **Allocation:** **PASS (View)** / **NOT IMPLEMENTED (Student Transfer UI)** — View-only allocation confirmed.
- **Leave Request (`/student/leaves`):** **PASS** — Created `P5 Test Jaipur` leave (`PENDING`), persisted across reload.
- **Mess (`/student/mess`):** **PASS** — Verified 4 meal schedules, toggled `DINNER` to `OPTED OUT`, persisted across reload. (Student attendance history table: **NOT IMPLEMENTED**.)
- **Complaints (`/student/complaints`):** **PASS** — Created `P5 Test Fan Issue` (`201`, `PENDING`), persisted across reload.
- **QR (`/student/qr`):** **PASS** — Dynamic Ed25519 QR SVG & 30s countdown rendered with no raw token leak.

### Phase 5.2 — Security Guard (`guard1@hostelflow.test`)
- **Dashboard, Occupancy (`/guard/occupancy`), Offline Sync (`/guard/offline-sync`):** **PASS** — `Main Campus Gate 01`, `20/20` Bhaskara Hall residents, `0 PENDING` offline queue.
- **Invalid / Malformed QR (`/guard/scanner`):** **PASS** — `INVALID-QR-TEST` and `{"bad":"json"}` rejected with HTTP `400` (`"Malformed QR token structure"`).
- **Valid Student QR `EXIT` & `ENTRY`:**
  - In-browser manual paste from `/student/qr` was **BLOCKED** by the browser tool's network scrubber (`[REDACTED]`) and SVG-only QR rendering.
  - Verified directly against live `https://hostelflow-9lfmae4xw-tanooj2.vercel.app/api/movements/scan` using genuine 30s Ed25519 tokens from `/api/movements/qr/generate`:
    - `EXIT`: **PASS** (HTTP `200`, `locationState: "OUTSIDE"`).
    - `ENTRY`: **PASS** (HTTP `200`, `locationState: "INSIDE"`, live curfew evaluation `isViolation: false`, `curfewTime: "22:30:00"`, `gracePeriodMinutes: 15`, `priority 100`).
    - Duplicate consecutive `EXIT` (while `OUTSIDE`) & Duplicate consecutive `ENTRY` (while `INSIDE`) with fresh QR tokens: **FAIL** (`DEF-P5-01` — returned HTTP `200` instead of rejecting consecutive same-direction scans).
- **Security Restrictions:** **PASS** — `/admin/users`, `/warden/rules`, `/mess-admin/reimbursements` denied (`403` / `/unauthorized`).

### Phase 5.3 — Warden (`warden1@hostelflow.test`)
- **Dashboard (`/warden/dashboard`):** **PASS** — Bhaskara Hall (`20` residents, `20` inside, pending leaves updated `4` -> `2`).
- **Leave Approval (`/warden/leaves`):** **PASS** — Approved `P5 Test Jaipur` (`APPROVED`), rejected `HF2026026` (`REJECTED` with `"P5 Acceptance Rejection Test"`), persisted across reload.
- **Rule Engine (`/warden/rules`):** **PASS** — Created `P5_CURFEW_TEST`, created & edited `v1 DRAFT`, published `v1`, compared `CURFEW-DEMO-BH-1` `v3 DRAFT` vs `v2 PUBLISHED`, deprecated `P5_CURFEW_TEST v1` (`DEPRECATED`), persisted across reload.
- **Hostel Isolation:** **PASS** — Cross-hostel `DEMO-GH-1` rule ID returned `404`; `/rules` & `/leaves` query params ignored cross-hostel IDs; `/admin/users` returned `403`.

### Phase 5.4 — Mess Admin (`mess1@hostelflow.test`)
- **Dashboard (`/mess-admin/dashboard`):** **PASS** — `Bhaskara Dining Hall`, `20` eligible, `19` expected headcount (reflecting `student001` opt-out), `4` active windows.
- **Meal Schedules (`/mess-admin/schedules`):** **PASS** — Edited `SNACKS` to `Evening Snacks (P5)`, reloaded to confirm persistence, restored to `Evening Snacks`.
- **Attendance & Scanner (`/mess-admin/attendance`, `/mess-admin/scanner`):** **PASS (Filters)** / **NOT VERIFIED (Live QR Scan)** — Search, meal filter, date filter, and totals (`91` records) verified; `/mess-admin/scanner` rejected unsigned roll `HF2026002` with `401` (`"Invalid, expired or revoked Mess ID credential"`).
- **Reimbursements (`/mess-admin/reimbursements`):** **PASS** — Rejected `HF2026026` with `"P5 Acceptance Rejection"` (`200`) and approved `Ananya Bose` (`200`), persisted across reload.
- **Permissions:** **PASS** — `/admin/users` returned `403` (`/unauthorized`).

### Phase 5.5 — Hostel Admin (`admin1@hostelflow.test`)
- **Dashboard & Hostels (`/admin/dashboard`, `/admin/hostels`):** **PASS** — `20` allocated (`17%` of `120` beds across 5 hostels); `/admin/hostels` lists all 5 hostels (no floor/room drill-down UI).
- **Users (`/admin/users`):** **NOT IMPLEMENTED / RESTRICTED** — `/admin/users` redirected `HOSTEL_ADMIN` to `/unauthorized` (`403` in UI guard, whereas `/api/admin/users` allows `HOSTEL_ADMIN`).
- **Complaints (`/admin/complaints`):** **PASS** — Resolved `P5 Test Fan Issue` with `"P5 resolved by Hostel Admin"`, persisted across reload.
- **Finance (`/admin/finance`):** **PASS (Ledger View)** / **NOT IMPLEMENTED (Fines & Waiver UI)** — Ledger Integrity `BALANCED` displayed; no fines table or waiver action exists on `/admin/finance`.
- **Rules (`/admin/rules`):** **PASS** — Strictly scoped to Bhaskara Hall; zero cross-hostel rules exposed.

### Phase 5.6 — Super Admin (`superadmin@hostelflow.test`)
- **Dashboard (`/admin/dashboard`):** **PASS** — `5` Managed Hostels, `120` beds (`96` allocated / `80%`), `77` Inside Campus Now (`96` active residents), `Append-Only Audit Logs: SECURE`.
- **User Management (`/admin/users`):** **PASS** — `116` directory accounts, pagination (`Page 1 of 6` -> `Page 2`), search (`student001`), combined role+hostel filter (`Warden` + `Bhaskara Hall`), zero password hashes returned.
- **Reports & Audit (`/admin/reports`, `/admin/audit`):** **PASS** — Generated CSV/JSON reports with SHA-256 checksums; `audit_logs` showed recent P5 events with `TRIGGER LOCKED` and zero edit/delete controls.

---

## 6. Cross-Role Workflow Chains

| Chain | Roles | Outcome |
| :--- | :--- | :--- |
| 1. Leave Approval | `STUDENT` -> `WARDEN` -> `STUDENT` | **PASS** (`P5 Test Jaipur` submitted `PENDING` -> Warden `APPROVED` -> Student saw `APPROVED`) |
| 2. Gate Movement | `STUDENT` -> `SECURITY_GUARD` | **PASS WITH LIMITATIONS** (Live QR `EXIT` -> `OUTSIDE` & `ENTRY` -> `INSIDE` verified; `DEF-P5-01` duplicate-direction scan) |
| 3. Mess Opt-Out & Headcount | `STUDENT` -> `MESS_ADMIN` | **PASS** (`student001` opted out of `DINNER` -> `mess1` dashboard headcount dropped `20` -> `19`) |
| 4. Reimbursement Review | `MESS_ADMIN` -> DB/Audit | **PASS** (Reject & Approve persisted + audit logged; Student visibility verified via DB/API) |
| 5. Curfew & Rules | `WARDEN` -> `SECURITY_GUARD` | **PASS** (`CURFEW-DEMO-BH-1 v2` priority `100` evaluated on Guard `ENTRY`; `P5_CURFEW_TEST` lifecycle verified) |
| 6. Complaints | `STUDENT` -> `HOSTEL_ADMIN` -> `STUDENT` | **PASS** (`P5 Test Fan Issue` created `PENDING` -> Hostel Admin `RESOLVED` -> Student saw `RESOLVED` + notes) |

---

## 7. Security & Authorization Results

- Zero HTTP 5xx responses, zero password hash leaks, and `Secure; HttpOnly` cookies verified.
- Role isolation enforced across UI routes (`/unauthorized`) and backend APIs (`403`), with cross-hostel queries ignored/rejected.

---

## 8. Browser & Responsive Testing

- Tested `1440×900`, `1366×768`, `768×1024`, and `390×844` on `/student/dashboard`, `/admin/users`, and `/login`: **PASS** — zero page-level horizontal overflow, responsive mobile drawer functional, tables scroll inside bounded containers.

---

## 9. Database Before / After Integrity (`hostelflow`)

| Metric | Before Phase 5 | After Phase 5 | Delta / Integrity |
| :--- | :---: | :---: | :--- |
| `users` / `students` | `115` / `100` | `116` / `101` | `+1` (`p5.reg01@hostelflow.test` / `P5REG001`) |
| `student_allocations` (`ACTIVE`) | `104` (`96`) | `104` (`96`) | `96` distinct active beds & students (no duplicates) |
| `leave_requests` | `30` | `31` | `+1` (`P5 Test Jaipur`, `APPROVED`) |
| `gate_movement_events` | `60` | `64` | `+4` (`HF2026001` final state `INSIDE`) |
| `mess_attendance` / `meal_redemptions` | `450` / `270` | `451` / `270` | `+1` (`OPTED_OUT` for `student001`) |
| `hostel_rules` / `rule_versions` | `5` / `15` | `6` / `16` | `+1` (`P5-CURFEW-TEST`, `DEPRECATED`) |
| `complaints` | `35` | `36` | `+1` (`P5 Test Fan Issue`, `RESOLVED`) |
| `ledger_entries` (DR / CR) | `7500.00` / `7500.00` | `7500.00` / `7500.00` | Balanced |
| `audit_logs` | `39` | `67` | `+28` append-only audit entries |

---

## 10. Test-Created Records (Isolated Synthetic Identifiers)

- User/Student: `p5.reg01@hostelflow.test` (`P5 Test Student`, `P5REG001`)
- Leave Request: `Destination: P5 Test Jaipur — Reason: P5 Acceptance Leave Test` (`APPROVED`)
- Complaint: `P5 Test Fan Issue` (`RESOLVED`)
- Hostel Rule: `P5_CURFEW_TEST` (`P5-CURFEW-TEST`, `v1 DEPRECATED`)

---

## 11. Defects & Severity

| ID | Role / Module | Severity | Description | Blocks Acceptance? |
| :--- | :--- | :---: | :--- | :---: |
| **DEF-P5-01** | `SECURITY_GUARD` / Gate Movement (`POST /api/movements/scan`) | **MEDIUM** | Scanning a freshly generated QR token for `EXIT` while already `OUTSIDE` (or `ENTRY` while already `INSIDE`) returned HTTP `200` (`SERVER_CONFIRMED`) instead of rejecting consecutive same-direction scans. | **FIXED in Phase 5.1** (local; pending redeploy) |
| **DEF-P5-02** | `WARDEN` / Rule Engine (`/warden/rules`) | **LOW** | Rule list count/card did not auto-refresh immediately after creating a rule or saving a new draft until manual page reload. | **FIXED in Phase 5.1** (local; pending redeploy) |
| **DEF-P5-03** | All Roles / Logout (`/login?redirect=...`) | **LOW** | Sign-out appends `?redirect=<previous-role-dashboard>` to `/login` (harmless because login redirects to the new role's own dashboard). | **FIXED in Phase 5.1** (local; pending redeploy) |

---

## 12. Not Implemented Workflows

- Student self-service profile editing (`/student/profile` is read-only).
- Student room-transfer request UI.
- Student meal attendance history table on `/student/mess`.
- Hostel Admin fines & fine-waiver UI on `/admin/finance` (only payment/refund ledger is exposed).
- Hostel/room/bed drill-down UI on `/admin/hostels`.
- `HOSTEL_ADMIN` UI access to `/admin/users` (redirects to `/unauthorized` despite API support).
- Razorpay / live payment gateway settlement (intentionally deferred).

---

## 13. Not Verified Workflows

- Manual-entry QR meal redemption on `/mess-admin/scanner` (requires a signed Ed25519 Mess ID QR token rather than plain roll number).
- In-browser manual paste of Student QR token on `/guard/scanner` (blocked by browser tool network redaction of `qrToken` and SVG-only QR rendering; verified instead via live HTTPS `POST /api/movements/scan` API calls).

---

## 14. Remaining Limitations

1. `DEF-P5-01`, `DEF-P5-02`, and `DEF-P5-03` are fixed locally (see `docs/PHASE_5_1_DEFECT_REMEDIATION_REPORT.md`); public Vercel preview awaits approved commit/redeploy.
2. Serverless per-instance in-memory rate limiting (`src/lib/rate-limit.ts`).
3. Razorpay payment gateway integration deferred (`PAYMENT_GATEWAY_MODE=test`).
4. Synthetic `.test` public demo environment only.

---

## 15. Screenshots / Evidence (`docs/phase-5-evidence/`)

- `01-student-registration.png`
- `02-student-profile-allocation.png`
- `03-student-qr.png`
- `04-guard-scanner.png`
- `05-guard-occupancy.png`
- `06-warden-leave-approval.png`
- `07-warden-rule-engine.png`
- `08-mess-attendance.png`
- `09-mess-reimbursement.png`
- `10-hostel-admin-complaints.png`
- `11-hostel-admin-finance.png`
- `12-super-admin-dashboard.png`
- `13-super-admin-user-management.png`
- `14-mobile-student-dashboard.png`

---

## 16. Final Acceptance Verdict

**PASS WITH LIMITATIONS** — All critical end-to-end role workflows, cross-role state chains, RBAC boundaries, responsive layouts, and database persistence/integrity checks passed against the live public Vercel + Neon deployment with zero HTTP 5xx errors.
