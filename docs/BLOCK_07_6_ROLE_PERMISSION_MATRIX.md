# HOSTELFLOW — BLOCK 07.6 ROLE PERMISSION MATRIX

**Project:** HostelFlow — Smart Hostel Management Platform  
**Milestone:** Block 07.6  
**Date:** December 6, 2026  

---

## 1. Curfew & Dynamic Rule Engine Permissions

Enforced at API route level via `requireRole()` + `resolveAuthorizedRuleHostelId()` ([src/lib/authorization/rule-scope.ts](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/lib/authorization/rule-scope.ts)):

| Action | Student | Security Guard | Warden | Hostel Admin | Super Admin |
| :--- | :---: | :---: | :---: | :---: | :---: |
| View assigned hostel rules | Read-only (own) | Read-only (assigned) | Yes (assigned hostel) | Yes (assigned hostel) | Yes (global & all hostels) |
| Create rule drafts | No (403) | No (403) | Yes (assigned hostel) | Yes (assigned hostel) | Yes |
| Edit draft rules | No (403) | No (403) | Yes (assigned hostel) | Yes (assigned hostel) | Yes |
| Publish authorized rules | No (403) | No (403) | Yes (assigned hostel) | Yes (assigned hostel) | Yes |
| Configure curfew / late-entry | No (403) | No (403) | Yes (assigned hostel) | Yes (assigned hostel) | Yes |
| Configure festival schedules | No (403) | No (403) | Yes (assigned hostel) | Yes (assigned hostel) | Yes |
| Create emergency override | No (403) | No (403) | Yes (assigned hostel) | Yes (assigned hostel) | Yes |
| View rule history & compare | No (403) | No (403) | Yes (assigned hostel) | Yes (assigned hostel) | Yes |
| Manage another hostel's rules | No (403) | No (403) | No (403) | Only if authorized | Yes (Global scope) |

---

## 2. Payment Gateway & Refund Permissions

Enforced across `/api/finance/payments/*`, `/api/finance/refunds/*`, and `RefundService.initiateRefund()`:

| Action | Student | Security Guard | Warden | Hostel Admin | Super Admin |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Create Razorpay order (own dues) | Yes | No (403) | No (403) | Yes | Yes |
| Verify own Razorpay payment | Yes | No (403) | No (403) | Yes | Yes |
| Record offline payment | No (403) | No (403) | Yes (scoped) | Yes (scoped) | Yes (global) |
| Initiate full / partial refund | No (403) | No (403) | No (403) | Yes (assigned hostel only) | Yes (global) |
| Cross-hostel refund | No (403) | No (403) | No (403) | No (403) | Yes |
| Reconcile pending refund | No (403) | No (403) | No (403) | Yes | Yes |
| View refund history | Own payments | No (403) | Scoped | Scoped | Global |
