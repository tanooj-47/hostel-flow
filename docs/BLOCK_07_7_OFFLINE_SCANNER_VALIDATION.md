# HOSTELFLOW — BLOCK 07.7 OFFLINE SCANNER & SYNC VALIDATION

**Project:** HostelFlow — Smart Hostel Management Platform  
**Milestone:** Block 07.7  
**Date:** December 7, 2026  

---

## 1. Offline Queue & Transparency
- Removed hardcoded mock records from [src/app/guard/offline-sync/page.tsx](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/guard/offline-sync/page.tsx).
- Queued offline scans are persisted in browser `localStorage` (`hostelflow_offline_scan_queue_v1`) so records survive browser refreshes and restarts.
- Every locally queued scan is explicitly labeled **`LOCALLY VERIFIED PENDING SYNC`** (never presented as server-confirmed until reconciled).

## 2. Authoritative Synchronization & Replay Protection
- `POST /api/movements/sync` ([src/app/api/movements/sync/route.ts](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/api/movements/sync/route.ts)):
  - Enforces `isAuthorizedForGate` for `SECURITY_GUARD`.
  - Rejects (`400 Bad Request`) any offline event missing `qrTokenJti` or `studentId`.
- `GateMovementService.syncOfflineBatch` ([src/modules/gate-movement/gate-movement.service.ts](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/modules/gate-movement/gate-movement.service.ts)):
  - Deduplicates batches via `batchIdempotencyKey` (`SyncBatch`).
  - Checks `qrTokenJti` against `GateMovementEvent`; replays are recorded as `CONFLICT_REJECTED` and returned per-item in `itemResults` so the UI marks only confirmed items `SERVER_CONFIRMED` and flags rejected items `CONFLICT_REJECTED`.
  - Network failures preserve all `LOCALLY_VERIFIED_PENDING_SYNC` items locally for safe retry.
  - Confirmed offline `ENTRY` scans are evaluated server-side via `RuleEngineService.evaluateCurfew()`.

## 3. Policy Staleness Detection
- `GET /api/rules/effective` returns `policyFetchedAt` and `maxAgeSeconds` (`300`).
- [src/app/guard/scanner/page.tsx](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/guard/scanner/page.tsx) displays **`Policy Current`** vs **`Policy Stale`** with a **Refresh Policy** control.
