# HOSTELFLOW — BLOCK 07.7 TESTING & VALIDATION REPORT

**Project:** HostelFlow — Smart Hostel Management Platform  
**Milestone:** Block 07.7  
**Date:** December 7, 2026  

---

## 1. Executed Quality Gates & Results

| Gate | Command | Status | Exact Details |
| :--- | :--- | :---: | :--- |
| Prisma Schema Validation | `npx prisma validate` | **PASSED** | 52 models valid |
| TypeScript Typecheck | `npm run typecheck` | **PASSED** | 0 errors (`tsc --noEmit`) |
| ESLint Analysis | `npm run lint` | **PASSED** | 0 warnings, 0 errors |
| Prettier Format Check | `npm run format:check` | **PASSED** | All matched files formatted |
| Vitest Automated Suite | `npm test` | **PASSED** | **20/20 suites, 277/277 tests passed** |
| Production Build | `npm run build` | **PASSED** | **82/82 routes compiled cleanly** |
| Live PostgreSQL Invariants | `node scripts/run-block-06-live-db-tests.js` | **PASSED** | **11/11 invariants passed** against `hostelflow` (PostgreSQL 16.4 in `scout-postgis`; previously `BLOCKED (Env)` prior to Docker recovery) |
| Live E2E DB Workflows | `node scripts/run-block-07-live-e2e-tests.js` | **PASSED** | **12/12 canonical journeys passed** against `hostelflow` (PostgreSQL 16.4 in `scout-postgis`; previously `BLOCKED (Env)` prior to Docker recovery) |
| Live API Acceptance Suite | `verify_block_07_7_api.mjs` (on `http://localhost:3005`) | **PASSED** | **8/8 live API suites passed** (Auth, RBAC/403, Cross-hostel 403, Rule lifecycle, QR + ENTRY/EXIT + Replay 409, Curfew matrix, Offline batch sync + idempotency, Notifications/Violations 200 OK) |
| Browser Acceptance Verification | Playwright / Built-in Webview (`http://localhost:3005`) | **PASSED** | Verified Warden `/warden/rules`, Hostel Admin `/admin/rules`, Super Admin `/admin/rules` + `/admin/audit`, Guard `/guard/scanner`, Guard `/guard/offline-sync` with 0 console errors |

---

## 2. New Block 07.7 Acceptance Test Suite ([tests/block-07-7-acceptance.test.ts](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/tests/block-07-7-acceptance.test.ts))
- **11/11 tests passed**, verifying:
  - `SUPER_ADMIN` global rule creation across Hostel A & B
  - `HOSTEL_ADMIN` and `WARDEN` create, edit draft, publish, and deprecate within assigned Hostel A
  - Cross-hostel `hostelId` and `versionId` manipulation rejected (`403 Forbidden`)
  - `GUARD` and `STUDENT` rejected (`403 Forbidden`)
  - Draft optimistic concurrency conflict (`409 Conflict`)
  - `Asia/Kolkata` `00:00` midnight formatting, month-end, year-end, and midnight-crossing curfew + grace window (`23:45 + 30m` at `00:10`)
  - Offline sync missing `qrTokenJti` rejection (`400`), replay conflict (`CONFLICT_REJECTED`), and batch audit event emission
  - Cross-hostel `GET /api/audit` rejection (`403`) and mandatory `EMERGENCY` notification preference guard

---

## 3. Deferred Scope
- **Razorpay / External Payment Gateway:** Intentionally postponed per Block 07.7 instructions; no payment/refund APIs, checkout flows, or database structures were modified.

---

## 4. Final Acceptance Verification Results (Post-Recovery)

### 4.1 Environment & Database Safety
- **Docker & PostgreSQL:** `scout-postgis` (`postgis/postgis:16-3.4`) running and healthy on `127.0.0.1:5432`.
- **Database Isolation:** Verified `hostelflow` (`hostelflow_admin`) and `scout` (`scout_admin`) both exist; `scout` remained completely untouched.
- **Storage:** `C:` (`19.99 GB` free) and `D:` (`189.44 GB` free) verified healthy.
- **Defect Fixed During Acceptance:** Updated [gate-movement.service.ts](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/modules/gate-movement/gate-movement.service.ts#L11-L22) to cache the ephemeral Ed25519 QR keypair on `globalThis.__hostelFlowQrKeyPair` so `/api/movements/qr/generate` and `/api/movements/scan` share the same keypair across Next.js dev route bundles.

### 4.2 Live Database Regression Results
- `node scripts/run-block-06-live-db-tests.js`: **11/11 PASSED** (`0` failed).
- `node scripts/run-block-07-live-e2e-tests.js`: **12/12 PASSED** (`0` failed).

### 4.3 Live API, QR, Curfew & Offline Sync Results (`http://localhost:3005`)
- **Authentication:** All 5 seeded accounts (`superadmin`, `hosteladmin`, `warden`, `guard`, `student`) authenticated cleanly.
- **Authorization & Cross-Hostel Isolation:** `SECURITY_GUARD` and `STUDENT` `POST /api/rules` returned `403 Forbidden`; `WARDEN` and `HOSTEL_ADMIN` targeting a foreign hostel UUID returned `403 Forbidden`.
- **Rule Engine Lifecycle:** `WARDEN` created rule, created/edited/published `v1`; `HOSTEL_ADMIN` published `v2`; `SUPER_ADMIN` deprecated `v2` and listed rules across hostels.
- **QR & Guard ENTRY/EXIT:** Ed25519 generation/scan succeeded; tampered signature returned `401`; malformed token returned `400`; valid `ENTRY` persisted `GateMovementEvent` (`SERVER_CONFIRMED`) and `MovementVerification`; replay of the same `qrToken` returned `409 Conflict`; `EXIT` and `isEmergencyEntry: true` (`EMERGENCY_OVERRIDE`) succeeded.
- **Curfew Matrix (`Asia/Kolkata`):** Verified normal entry before curfew (`21:00` -> `isViolation: false`), within grace period (`22:35` -> `isViolation: false`), late entry (`23:10` -> `ENTRY_WARNING`, `LOW`/`DETECTED`), repeat violation escalation (`23:15` -> `HIGH`/`UNDER_REVIEW`), approved leave exemption (`EXEMPT_LEAVE`), approved permission pass exemption (`EXEMPT_PERMISSION`), and midnight-crossing grace (`23:50 + 20m` at `00:05` -> `isViolation: false`, at `00:15` -> `isViolation: true`).
- **Offline Sync & Idempotency:** `POST /api/movements/sync` persisted `1` `GateMovementEvent`; replaying the same `batchIdempotencyKey` and reusing the same `qrTokenJti` in a new batch both produced `0` duplicate movement records.
- **Notifications & Violations:** `GET /api/notifications?limit=20` and `GET /api/rules/violations` returned `200 OK`.

### 4.4 Browser Acceptance Results (`http://localhost:3005`)
- **Warden (`/warden/rules`):** Historical checkpoint created and edited `ACCEPT_UI_TEST` `v1`; resumed browser run published `v2`, compared `v2` vs `v1`, filtered `ALL (16)` / `ACTIVE (1)` / `DRAFT (1)` / `DEPRECATED (15)`, deprecated `v2`, and verified required-field validation on Emergency Override.
- **Hostel Admin (`/admin/rules`):** Verified scoped view (`Aryabhata Hostel`), created/edited `v3 DRAFT`, compared versions, published `v3`; `/admin/audit` correctly returned `403 — Unauthorized Access` (`/unauthorized`).
- **Super Admin (`/admin/rules` & `/admin/audit`):** Verified global hostel selector (`All Hostels` vs `Aryabhata Hostel`), version comparison, deprecation of `v3`, and immutable `TRIGGER LOCKED` audit trail records on `/admin/audit`.
- **Guard Scanner (`/guard/scanner`):** Verified `Online` and `Policy Current` badges, `Refresh Policy` (`200 OK`), `GATE ENTRY`/`GATE EXIT` toggles, and `400 Bad Request` (`ACCESS DENIED`) rejection on invalid/malformed QR inputs. *Limitation:* Physical camera was unavailable in the headless browser environment, so manual/simulated QR input was used; live signed student QR `ENTRY`/`EXIT` was verified via the live API suite.
- **Guard Offline Sync (`/guard/offline-sync`):** Verified queue UI (`Sync Pending Queue (0)`, `Offline Tolerance Policy`, `Local Turnstile Buffer`) and state stability across `page.reload()`. *Limitation:* Browser sandbox lacked an offline network toggle or in-UI queue simulator, so batch sync persistence, idempotency, and conflict rejection were verified via the live `/api/movements/sync` API suite.
- **Browser Console & Network:** `0` console errors. Transient `HTTP 503` occurred on `/api/notifications?limit=20` and `/api/rules/violations` during initial browser navigation (both subsequently verified `200 OK` on direct API check); expected `400`/`403` rejections behaved as designed.

**Final Block 07.7 Status:** **COMPLETE**
