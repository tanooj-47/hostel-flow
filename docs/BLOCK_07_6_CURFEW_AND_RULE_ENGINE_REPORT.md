# HOSTELFLOW — BLOCK 07.6 CURFEW & DYNAMIC RULE ENGINE REPORT

**Project:** HostelFlow — Smart Hostel Management Platform  
**Milestone:** Block 07.6  
**Date:** December 6, 2026  

---

## 1. Curfew & Rule Engine Corrections

Previously, `/warden/rules` was read-only, `evaluateCurfew` ignored `RuleSchedule.effectiveStartDate`/`effectiveEndDate`, and gate entry scanning (`GateMovementService.processScan`) did not invoke the Rule Engine.

Block 07.6 upgrades [src/modules/rules/rule-engine.service.ts](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/modules/rules/rule-engine.service.ts), [src/lib/time/timezone.ts](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/lib/time/timezone.ts), and [src/app/warden/rules/page.tsx](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/warden/rules/page.tsx) into a fully configurable, versioned policy engine.

---

## 2. Supported Schedules, Priority Ordering & Timezones

### Deterministic Selection Order
Preserved identically in `RuleEngineService.getEffectiveCurfewPolicy()` and `evaluateCurfew()`:
```sql
ORDER BY priority_precedence DESC, created_at DESC, id ASC
```

### Canonical Schedule Types & Priorities
| Schedule Type | Default Priority | Configurability |
| :--- | :---: | :--- |
| `EMERGENCY_OVERRIDE` | `100` | Mandatory `effectiveTo` expiry; overrides all lower schedules |
| `EXAM_PERIOD` | `80` | Configurable curfew time, grace period, start/end dates |
| `HOLIDAY` | `50` | Configurable festival/holiday timings & date windows |
| `WEEKEND` | `20` | Independently configurable weekend timings |
| `WEEKDAY` | `10` | Independently configurable weekday timings |

- **Default Timezone:** `Asia/Kolkata`, with per-schedule `timezone` support via `getLocalTimeString(date, tz)` and `getLocalDateString(date, tz)`.
- **Policy Explanation:** `getEffectiveCurfewPolicy()` returns a human-readable explanation stating which rule version is active and why its priority superseded competing schedules.

---

## 3. Configurable Late-Entry Policy & Versioning

Administrators can configure without code changes:
- Curfew time (`HH:mm`), grace period (minutes), effective start/end dates, and target group.
- Exemptions: `exemptApprovedLeave`, `exemptApprovedPermission`, `exemptEmergency`.
- Violation handling: `firstViolationWarning` (generates `LOW` severity `ENTRY_WARNING`), default `severity`, `repeatedThreshold` (30-day window), `escalationAction`, `requiresWardenReview`, and optional `fineEnabled` + `fineAmount` (no hardcoded fine is ever imposed when `fineEnabled` is false).

### Versioning Lifecycle
- **DRAFT:** Created via `createRuleVersionDraft()`, editable via `updateRuleVersionDraft()`.
- **PUBLISHED:** Immutable; attempting to edit a `PUBLISHED` or `DEPRECATED` version is rejected (`403 Forbidden`). Publishing a draft via `publishDraftVersion()` deprecates prior published versions of that rule and records `RULE_VERSION_PUBLISHED` (or `EMERGENCY_CURFEW_OVERRIDE_PUBLISHED`) audit events.
- **DEPRECATED:** Preserved historically; all `RuleViolation` rows retain their `ruleVersionId` reference.

---

## 4. Gate Movement Integration

[src/modules/gate-movement/gate-movement.service.ts](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/modules/gate-movement/gate-movement.service.ts) now invokes `RuleEngineService.evaluateCurfew()` on `ENTRY` after Ed25519 QR verification, 30-second expiry validation, and JTI replay protection.

The Guard Scanner UI ([src/app/guard/scanner/page.tsx](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/guard/scanner/page.tsx)) supports an Emergency Entry Override toggle and displays:
- `ENTRY_PERMITTED`
- `ENTRY_WARNING`
- `LATE_ENTRY_VIOLATION`
- `EXEMPT_LEAVE`
- `EXEMPT_PERMISSION`
- `EMERGENCY_OVERRIDE`
