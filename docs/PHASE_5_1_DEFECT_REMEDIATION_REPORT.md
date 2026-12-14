# HostelFlow — Phase 5.1: Acceptance Defect Remediation Report

**Date:** 2026-12-14  
**Scope:** Targeted remediation of `DEF-P5-01`, `DEF-P5-02`, and `DEF-P5-03` from `docs/PHASE_5_PUBLIC_E2E_ACCEPTANCE_REPORT.md`  
**Status:** **FIXED (Verified locally; pending approved commit/redeploy to Vercel preview)**

---

## 1. Root Causes & Exact Changes

### DEF-P5-01 — Duplicate-Direction Gate Scan Accepted (`MEDIUM` -> **FIXED**)
- **Root Cause:** `GateMovementService.processScan` (`src/modules/gate-movement/gate-movement.service.ts`) checked `qrTokenJti` replay protection inside `prisma.$transaction`, but did not acquire `StudentLockManager.acquireStudentLock(tx, student.id)`, did not re-read `student.currentLocationState` or active allocation inside the transaction, and did not enforce `INSIDE` -> `EXIT` / `OUTSIDE` -> `ENTRY` state transitions or cross-hostel gate matching. Additionally, `POST /api/movements/scan` (`src/app/api/movements/scan/route.ts`) did not enforce gate/hostel scope on `SECURITY_GUARD` / `WARDEN` callers.
- **Files Changed:**
  - `src/modules/gate-movement/gate-movement.service.ts`: Added `StudentLockManager.acquireStudentLock(tx, student.id)` inside `prisma.$transaction`, locked student + active allocation lookup, hostel scope validation (`403` on cross-hostel scan, `400` if unallocated), invalid state rejection (`400`), and strict transition validation (`EXIT` requires `INSIDE`, `ENTRY` requires `OUTSIDE`; throws `409 Conflict` on duplicate direction before any DB write).
  - `src/app/api/movements/scan/route.ts`: Scoped default `gateDevice` lookup to the caller's assigned gate/hostel, enforced `isAuthorizedForGate` and `isAuthorizedForHostel` (`403`) for non-`SUPER_ADMIN` callers, and validated `direction` (`ENTRY` | `EXIT`, `400`).
- **Security Implications:** Closes cross-hostel gate scanning by guards/wardens, eliminates race conditions on concurrent scans via PostgreSQL advisory locking (`pg_advisory_xact_lock`), and guarantees rejected scans write zero `GateMovementEvent` or `Student` state rows.

### DEF-P5-02 — Warden Rule Engine List Did Not Refresh Immediately (`LOW` -> **FIXED**)
- **Root Cause:** `RuleEngineWorkspace.tsx` fetched `/api/rules`, `/api/rules/effective`, and `/api/rules/violations` without `{ cache: 'no-store' }`, and `GET /api/rules` (`src/app/api/rules/route.ts`) did not set `force-dynamic` or `Cache-Control: no-store`. After `POST /api/rules`, `loadData()` could receive cached rule data until a manual reload.
- **Files Changed:**
  - `src/app/api/rules/route.ts`: Added `export const dynamic = 'force-dynamic';` and `Cache-Control: no-store, max-age=0` header on `GET /api/rules`.
  - `src/components/rules/RuleEngineWorkspace.tsx`: Passed `{ cache: 'no-store' }` to `api.get` calls in `loadData()`, surfaced error banners if `/api/rules` refresh fails, and immediately merged the newly created rule (deduplicated by `id`) into state on `handleCreateRule` before `await loadData()`.
- **Security Implications:** None (preserves existing role/hostel scope).

### DEF-P5-03 — Logout Preserved Previous Dashboard in `?redirect=` (`LOW` -> **FIXED**)
- **Root Cause:** In `src/contexts/AuthContext.tsx`, `logout()` cleared `user` (`setUser(null); setIsLoading(false);`) before `router.replace('/login')` completed, causing `ProtectedRoute.tsx` to observe `!isLoading && !isAuthenticated` while still mounted on the previous role dashboard and fire `router.replace('/login?redirect=' + encodeURIComponent(pathname))`.
- **Files Changed:**
  - `src/contexts/AuthContext.tsx`: Added `isLoggingOut` state (set `true` on `logout()`, reset `false` on `login()` and authenticated `refreshProfile()`).
  - `src/components/auth/ProtectedRoute.tsx`: Suppressed `?redirect=` when `isLoggingOut` is `true` (`router.replace('/login')`), while preserving `?redirect=` for unauthenticated direct deep-link navigation.
- **Security Implications:** Preserves open-redirect safety, cookie clearing via `/api/auth/logout`, and role-based post-login routing.

---

## 2. Tests Added & Validation Results

- **New Regression Suite:** `tests/phase-5-1-defect-remediation.test.tsx` (`12` tests covering valid `ENTRY`/`EXIT`, duplicate `ENTRY`/`EXIT`, invalid state, expired QR, tampered signature, cross-hostel student & guard gate scan, concurrent duplicate `EXIT` serialization, Rule Engine immediate refresh with `no-store`, and clean `/login` logout redirect vs deep-link `?redirect=`).
- **Updated Existing Mock:** `tests/block-07-6-curfew-rules.test.ts` (added `$queryRaw` and `tx.student.findUnique` returning `OUTSIDE` + active allocation in `'h-1'` to test #25's mock `tx`).
- **Executed Checks (All Passed After Final Edit):**
  - `npx vitest run tests/phase-5-1-defect-remediation.test.tsx`: **1/1 file, 12/12 tests passed**
  - `npx vitest run tests/block-07-6-curfew-rules.test.ts`: **1/1 file, 6/6 tests passed**
  - `npx vitest run --no-file-parallelism`: **25/25 files, 321/321 tests passed**
  - `npx prisma validate`: **Passed**
  - `npm run typecheck`: **Passed** (`tsc --noEmit`)
  - `npm run lint`: **Passed** (`eslint .`)
  - `npm run format:check`: **Passed** (`prettier --check .`)
  - `npm run build`: **Passed** (`93/93` routes compiled cleanly)

---

## 3. Remaining Limitations

1. **Public Preview Deployment:** Fixes are verified locally; the public Vercel preview (`https://hostelflow-9lfmae4xw-tanooj2.vercel.app`) still runs commit `3dd6f55` until you approve committing, pushing, and redeploying.
2. **Deferred Scope:** The `NOT IMPLEMENTED` UI items from Phase 5 and Razorpay integration remain intentionally out of scope.
