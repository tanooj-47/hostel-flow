# HOSTELFLOW — BLOCK 07.7 SECURITY & AUTHORIZATION REPORT

**Project:** HostelFlow — Smart Hostel Management Platform  
**Milestone:** Block 07.7  
**Date:** December 7, 2026  

---

## 1. Backend Authorization & Hostel Isolation
- **Rule Engine Endpoints (`/api/rules`, `/api/rules/[id]/versions`, `/api/rules/versions/[versionId]/*`, `/api/rules/emergency-override`):**
  - Enforced `requireRole(request, ['SUPER_ADMIN', 'HOSTEL_ADMIN', 'WARDEN'])` plus `resolveAuthorizedRuleHostelId(user, requestedHostelId)`.
  - Manipulating `hostelId` or `versionId`/`ruleId` belonging to another hostel returns `403 Forbidden` for `WARDEN` and `HOSTEL_ADMIN`.
  - `SECURITY_GUARD` and `STUDENT` are strictly blocked (`403 Forbidden`) from all write/publish/deprecate operations.
- **Violations & Audit Isolation:**
  - `GET /api/rules/violations` and `POST /api/rules/violations/[id]/resolve` enforce `resolveAuthorizedRuleHostelId()`. `SECURITY_GUARD` cannot list arbitrary violation records.
  - `GET /api/audit` enforces `resolveAuthorizedRuleHostelId()` for `HOSTEL_ADMIN` so audit logs cannot be queried across hostels.
- **Effective Curfew Endpoint (`/api/rules/effective`):**
  - `STUDENT` callers always resolve their own active `StudentAllocation` hostel ID rather than arbitrary `hostelId` query params.

## 2. Audit & Notification Integrity
- Existing PostgreSQL `audit_logs` UPDATE/DELETE/TRUNCATE immutability triggers remain intact.
- `NotificationService.updatePreferences()` enforces `chk_mandatory_emergency_notifications_enabled` so `EMERGENCY` safety alerts cannot be disabled by user preferences.
- Offline batch sync (`GateMovementService.syncOfflineBatch`) now emits an `EventBus` audit event with batch ID, idempotency key, confirmed count, and conflict count.
