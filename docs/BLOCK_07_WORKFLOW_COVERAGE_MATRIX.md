# HOSTELFLOW — BLOCK 07 WORKFLOW COVERAGE MATRIX
## Multi-Domain End-to-End Workflow & Integration Inventory
### Manage. Monitor. Simplify.

**Product:** HostelFlow — Smart Hostel Management Platform  
**Descriptor:** Smart Hostel Management Platform  
**Target Repository:** `c:/Users/TANOOJ/OneDrive/Desktop/Smart Hostel`  
**Execution Timestamp:** 2026-11-22T15:20:00+05:30 (Asia/Kolkata / IST)  
**Deliverable Document:** [BLOCK_07_WORKFLOW_COVERAGE_MATRIX.md](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/docs/BLOCK_07_WORKFLOW_COVERAGE_MATRIX.md)  
**Verification Evidence:** [block_07_results.json](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/docs/qa_evidence/block_07_results.json)  

---

## 1. Executive Matrix Summary

The Block 07 integration and verification phase brings together all backend services, API routes, frontend portals, role-based access control, cryptographic verification, event publishing, audit logging, and PostgreSQL 16 database constraints into a cohesive, verified enterprise platform.

| Domain # | Functional Domain Area | Primary Actors | Frontend Portal | API Endpoint | Domain Service | Verification Status |
| :---: | :--- | :--- | :--- | :--- | :--- | :---: |
| **01** | Student Onboarding & Registration | Resident, Admin | `/register`, `/admin/users` | `/api/auth/register`, `/api/students` | `StudentService` | **VERIFIED COMPLETE** |
| **02** | Identity, Auth & Profile Lifecycle | All 6 Roles | `/login`, `/student/profile`, `/settings` | `/api/auth/login`, `/api/auth/me`, `/api/auth/change-password` | `AuthService` | **VERIFIED COMPLETE** |
| **03** | Hostel Allocation & Occupancy | Warden, Admin | `/warden/allocations`, `/admin/hostels` | `/api/allocations`, `/api/hostels/[id]/occupancy` | `AllocationService` | **VERIFIED COMPLETE** |
| **04** | Leave & Permission Pass System | Student, Warden | `/student/leaves`, `/warden/leaves` | `/api/leaves`, `/api/leaves/[id]/approve`, `/api/permissions` | `LeaveService` | **VERIFIED COMPLETE** |
| **05** | Dynamic Rule Engine & Curfew | Warden, Admin | `/warden/rules`, `/student/dashboard` | `/api/rules`, `/api/rules/evaluate`, `/api/rules/violations` | `RuleEngineService` | **VERIFIED COMPLETE** |
| **06** | Cryptographic QR Generation | Student | `/student/qr`, `/student/mess-id` | `/api/movements/qr/generate`, `/api/mess/credentials/issue` | `GateMovementService` | **VERIFIED COMPLETE** |
| **07** | Gate Movement & Synchronization | Guard, Warden | `/guard/scanner`, `/guard/offline-sync` | `/api/movements/scan`, `/api/movements/sync` | `GateMovementService` | **VERIFIED COMPLETE** |
| **08** | Mess Management & Redemptions | Mess Admin, Student | `/mess-admin/scanner`, `/student/mess` | `/api/mess/redemptions/scan`, `/api/mess/opt-in` | `MessService` | **VERIFIED COMPLETE** |
| **09** | Mess Rebates & Reimbursements | Mess Admin, Warden | `/mess-admin/reimbursements` | `/api/reimbursements/evaluate` | `ReimbursementService` | **VERIFIED COMPLETE** |
| **10** | Finance, Ledger, Fines & Payments | Student, Warden, Admin | `/student/finance`, `/warden/finance`, `/admin/finance` | `/api/finance/fines`, `/api/finance/payments`, `/api/finance/statement/[studentId]` | `FinanceService` | **VERIFIED COMPLETE** |
| **11** | Multi-Channel Notifications | All Roles | `/notifications`, `/student/notifications` | `/api/notifications`, `/api/notifications/preferences` | `NotificationService` | **VERIFIED COMPLETE** |
| **12** | Enterprise Audit & Reporting | Warden, Admin, Super Admin | `/admin/audit`, `/admin/reports` | `/api/audit`, `/api/reports`, `/api/reports/[id]/process` | `AuditService`, `ReportingService` | **VERIFIED COMPLETE** |

---

## 2. Domain-by-Domain Integration Specification

### Domain 01: Student Onboarding & Self-Registration
- **Feature Scope:** Self-service registration request, administrator-driven batch student creation, unique roll number and email enforcement, automated role assignment (`STUDENT`), and initial student financial account provisioning (`SFA-${rollNumber}`).
- **Frontend Portal:** [register/page.tsx](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/register/page.tsx), [admin/users/page.tsx](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/admin/users/page.tsx)
- **API Endpoints:**
  - `POST /api/auth/register`: Public self-onboarding endpoint wired to `StudentService.registerStudent`.
  - `POST /api/students`: Administrator endpoint guarded by `requireRole(['SUPER_ADMIN', 'HOSTEL_ADMIN'])`.
- **Backend Service:** [student.service.ts](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/modules/students/student.service.ts) (`registerStudent`, `listStudents`, `getStudentById`)
- **Database Entities:** `User`, `Student`, `UserRole`, `Role`, `StudentFinancialAccount`
- **Database Constraints:** `users_email_key`, `students_roll_number_key`, `students_user_id_key`
- **RBAC Guard:** Public for registration, `SUPER_ADMIN` / `HOSTEL_ADMIN` for administrative provisioning.
- **Audit & Notification:** Emits `STUDENT_REGISTERED` domain event, creates category `STUDENT_HOSTEL` audit log, dispatches welcome notification to student inbox.

### Domain 02: Identity, Authentication & Profile Lifecycle
- **Feature Scope:** PBKDF2-SHA512 password hashing (100,000 iterations), timing-safe verification, JWT cookie issuance (`hostelflow_session`, HTTP-only, 24h TTL), profile retrieval, authenticated password changes, and OWASP-compliant password recovery.
- **Frontend Portal:** [login/page.tsx](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/login/page.tsx), [forgot-password/page.tsx](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/forgot-password/page.tsx), [student/profile/page.tsx](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/student/profile/page.tsx), [settings/page.tsx](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/settings/page.tsx)
- **API Endpoints:**
  - `POST /api/auth/login`: Authenticates credentials and sets HTTP-only session cookie.
  - `GET /api/auth/me`: Hydrates user context and active role permissions.
  - `POST /api/auth/logout`: Clears session cookie and invalidates client state.
  - `POST /api/auth/change-password`: Verifies current password before updating PBKDF2 hash.
  - `POST /api/auth/forgot-password`: Anti-enumeration password recovery request handler.
- **Backend Service:** [auth.service.ts](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/modules/auth/auth.service.ts), [jwt.ts](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/lib/auth/jwt.ts), [password.ts](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/lib/auth/password.ts)
- **Database Entities:** `User`, `UserRole`, `Role`, `RefreshToken`
- **RBAC Guard:** Session authentication; password changes require matching `userId`.
- **Audit & Notification:** Emits `IAM` category audit logs on password change and login.

### Domain 03: Hostel Allocation & Occupancy Management
- **Feature Scope:** Room, floor, block, and bed inventory management; bed allocation with temporal overlap prevention via PostgreSQL GiST exclusion constraints; seamless inter-room transfers; check-out workflows.
- **Frontend Portal:** [warden/allocations/page.tsx](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/warden/allocations/page.tsx), [admin/hostels/page.tsx](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/admin/hostels/page.tsx)
- **API Endpoints:**
  - `POST /api/allocations`: Allocates a bed to an active student.
  - `POST /api/allocations/[id]/transfer`: Executes an atomic bed transfer.
  - `POST /api/allocations/[id]/checkout`: Checks out a student and marks bed available.
  - `GET /api/hostels/[id]/occupancy`: Calculates current bed occupancy and headcount.
- **Backend Service:** [allocation.service.ts](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/modules/allocations/allocation.service.ts)
- **Database Entities:** `Hostel`, `Block`, `Floor`, `Room`, `Bed`, `StudentAllocation`
- **Database Constraints:** `no_overlapping_bed_allocations` (PostgreSQL GiST exclusion constraint on bedId and daterange), `chk_valid_allocation_daterange`.
- **RBAC Guard:** `SUPER_ADMIN`, `HOSTEL_ADMIN`, and `WARDEN` (scoped to assigned hostel).
- **Audit & Notification:** Emits `ALLOCATION_CREATED`, `ALLOCATION_TRANSFERRED`, `ALLOCATION_CHECKED_OUT`; notifies student of assigned room/bed.

### Domain 04: Leave Request & Permission Pass Workflow
- **Feature Scope:** Student leave submission (Home Visit, Emergency, Night Out); warden review, approval, and rejection; automated permission pass generation; student self-cancellation; parental consent tracking.
- **Frontend Portal:** [student/leaves/page.tsx](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/student/leaves/page.tsx), [warden/leaves/page.tsx](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/warden/leaves/page.tsx), [warden/permissions/page.tsx](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/warden/permissions/page.tsx)
- **API Endpoints:**
  - `GET /api/leaves`: Lists leave requests filtered by status, student, or hostel.
  - `POST /api/leaves`: Submits new leave request with arrival/departure time verification.
  - `POST /api/leaves/[id]/approve`: Approves leave and issues permission pass.
  - `POST /api/leaves/[id]/reject`: Rejects leave with required warden remarks.
  - `POST /api/permissions`: Issues standalone permission pass.
- **Backend Service:** [leave.service.ts](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/modules/leave/leave.service.ts)
- **Database Entities:** `LeaveType`, `LeaveRequest`, `LeaveApproval`, `PermissionPass`
- **Database Constraints:** `permission_passes_pass_number_key`, `permission_passes_leave_request_id_key`, `chk_valid_pass_window`.
- **RBAC Guard:** Students can submit and view their own leaves; Wardens can review leaves in their assigned hostel.
- **Audit & Notification:** Emits `LEAVE_SUBMITTED`, `LEAVE_APPROVED`, `LEAVE_REJECTED`, `PERMISSION_PASS_ISSUED`; sends immediate in-app and email outbox notifications to the student.

### Domain 05: Dynamic Hostel Rule Engine & Curfew Management
- **Feature Scope:** Multi-tiered hostel rules, version-controlled schedules, curfew enforcement, day-of-week schedule precedence, deterministic priority conflict resolution, and automatic rule violation logging.
- **Frontend Portal:** [warden/rules/page.tsx](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/warden/rules/page.tsx), [student/dashboard/page.tsx](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/student/dashboard/page.tsx)
- **API Endpoints:**
  - `GET /api/rules`: Queries active rules and schedules for a hostel.
  - `POST /api/rules`: Publishes new rule version with schedule tiers.
  - `POST /api/rules/evaluate`: Evaluates student curfew status against current timestamp.
  - `GET /api/rules/violations`: Lists logged curfew and hostel rule breaches.
  - `POST /api/rules/violations/[id]/resolve`: Resolves violation with warden justification.
- **Backend Service:** [rule-engine.service.ts](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/modules/rules/rule-engine.service.ts)
- **Database Entities:** `HostelRule`, `RuleVersion`, `CurfewSchedule`, `RuleViolation`
- **Database Constraints:** `rule_versions_rule_id_version_number_key`, `chk_valid_curfew_time`.
- **RBAC Guard:** `SUPER_ADMIN`, `HOSTEL_ADMIN`, and `WARDEN` for rule creation and resolution.
- **Audit & Notification:** Emits `RULE_VERSION_PUBLISHED`, `RULE_VIOLATION_DETECTED`, `RULE_VIOLATION_RESOLVED`; notifies student of detected breaches.

### Domain 06: Cryptographic Dynamic QR Code Generation
- **Feature Scope:** Ed25519 asymmetric signature generation, AES-256-GCM authenticated payload encryption, 60-second validity TTL, client-side dynamic QR refresh, and hardware-device verification keys.
- **Frontend Portal:** [student/qr/page.tsx](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/student/qr/page.tsx), [student/mess-id/page.tsx](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/student/mess-id/page.tsx)
- **API Endpoints:**
  - `POST /api/movements/qr/generate`: Generates signed, encrypted QR payload containing student UUID, JTI, and timestamp.
  - `POST /api/mess/credentials/issue`: Issues long-lived Mess ID credential with cryptographic token hash.
- **Backend Service:** [gate-movement.service.ts](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/modules/gate-movement/gate-movement.service.ts), [qr-crypto.ts](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/lib/crypto/qr-crypto.ts)
- **Database Entities:** `Student`, `MessIdCredential`, `GateDevice`
- **Database Constraints:** `mess_id_credentials_credential_identifier_key`, `mess_id_credentials_token_hash_key`.
- **RBAC Guard:** Authenticated student requesting their own QR token.

### Domain 07: Gate Movement & Offline Synchronization
- **Feature Scope:** Security guard online QR scanning, student identity display, movement confirmation (`ENTRY` / `EXIT`), location state tracking (`INSIDE` / `OUTSIDE`), offline batch capture synchronization, manual warden movement corrections, and database trigger immutability.
- **Frontend Portal:** [guard/scanner/page.tsx](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/guard/scanner/page.tsx), [guard/offline-sync/page.tsx](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/guard/offline-sync/page.tsx), [guard/manual-correction/page.tsx](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/guard/manual-correction/page.tsx), [warden/movements/page.tsx](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/warden/movements/page.tsx)
- **API Endpoints:**
  - `POST /api/movements/scan`: Online QR scan validation and movement execution.
  - `POST /api/movements/sync`: Batch offline sync handler with replay detection.
  - `GET /api/movements`: Historical gate movement query with audit trail.
  - `GET /api/movements/occupancy`: Real-time campus inside/outside headcount.
- **Backend Service:** [gate-movement.service.ts](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/modules/gate-movement/gate-movement.service.ts)
- **Database Entities:** `Gate`, `GateDevice`, `GateMovementEvent`, `MovementVerification`, `SyncBatch`, `ManualMovementCorrection`
- **Database Constraints:** `idx_gate_events_unique_jti` (unique index on `qr_token_jti` preventing replay attacks), `trg_gate_movement_events_immutable` (PostgreSQL trigger preventing UPDATE and DELETE).
- **RBAC Guard:** `SECURITY_GUARD` (scoped to gate device), `WARDEN`, and administrators.
- **Audit & Notification:** Emits `GATE_MOVEMENT_CONFIRMED`; notifies student of entry/exit.

### Domain 08: Mess Enrollment, Attendance & Meal Redemptions
- **Feature Scope:** Mess facility schedules (Breakfast, Lunch, Snacks, Dinner), QR redemption scanning, hostel-wide double-dining prevention, mess staff verification, and meal opt-in/opt-out configuration.
- **Frontend Portal:** [mess-admin/scanner/page.tsx](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/mess-admin/scanner/page.tsx), [mess-admin/schedules/page.tsx](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/mess-admin/schedules/page.tsx), [student/mess/page.tsx](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/student/mess/page.tsx)
- **API Endpoints:**
  - `POST /api/mess/redemptions/scan`: Verifies credential and records meal redemption.
  - `POST /api/mess/opt-in`: Updates student monthly mess enrollment status.
- **Backend Service:** [mess.service.ts](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/modules/mess/mess.service.ts)
- **Database Entities:** `MessFacility`, `MealSchedule`, `MealRedemption`, `MessAttendance`, `MessPolicy`
- **Database Constraints:** `unique_student_hostel_scoped_meal_redemption` (unique constraint on studentId, hostelId, mealDate, mealType preventing duplicate redemption), `trg_verify_meal_redemption_hostel_authorization` (trigger preventing redemption at unallocated hostels).
- **RBAC Guard:** `MESS_ADMIN` (scoped to mess facility) and `WARDEN`.
- **Audit & Notification:** Emits `MEAL_REDEEMED`, `MESS_REDEMPTION_LOGGED` with `MESS` audit category.

### Domain 09: Mess Rebates & Reimbursements
- **Feature Scope:** Automated absence detection based on verified approved leaves, minimum absence threshold (3 consecutive days), daily reimbursement calculation, warden approval, and credit memo posting to student ledger.
- **Frontend Portal:** [mess-admin/reimbursements/page.tsx](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/mess-admin/reimbursements/page.tsx), [warden/mess/page.tsx](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/warden/mess/page.tsx)
- **API Endpoints:**
  - `POST /api/reimbursements/evaluate`: Scans leave requests and calculates eligible mess rebate amounts.
- **Backend Service:** [reimbursement.service.ts](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/modules/reimbursements/reimbursement.service.ts)
- **Database Entities:** `MessReimbursement`, `ReimbursementAdjustment`, `MessPolicy`
- **Database Constraints:** `mess_reimbursements_leave_request_id_key`, `chk_valid_reimbursement_rate`.
- **RBAC Guard:** `MESS_ADMIN` and `WARDEN`.
- **Audit & Notification:** Emits `MESS_REIMBURSEMENT_POSTED`; credits student account.

### Domain 10: Financial Management, Double-Entry Ledger, Fines & Payments
- **Feature Scope:** Chart of accounts (1100 AR, 2100 Deposits, 4100 Fee Income, 4200 Fine Income), zero-sum double-entry transaction posting, fine assessment and partial/full waivers, payment recording, exact obligation allocation, and automated account balance calculation.
- **Frontend Portal:** [student/finance/page.tsx](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/student/finance/page.tsx), [warden/finance/page.tsx](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/warden/finance/page.tsx), [admin/finance/page.tsx](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/admin/finance/page.tsx)
- **API Endpoints:**
  - `POST /api/finance/fines`: Assesses disciplinary fine against student.
  - `POST /api/finance/fines/[id]/waive`: Applies authorized fine waiver.
  - `POST /api/finance/payments`: Records student payment received.
  - `POST /api/finance/payments/[id]/allocate`: Allocates payment against fine/fee obligation.
  - `POST /api/finance/payments/[id]/refund`: Issues partial or full payment refund.
  - `GET /api/finance/statement/[studentId]`: Generates student ledger statement.
- **Backend Service:** [finance.service.ts](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/modules/finance/finance.service.ts)
- **Database Entities:** `ChartOfAccounts`, `GeneralAccount`, `StudentFinancialAccount`, `FinancialTransaction`, `LedgerEntry`, `Fine`, `FineWaiver`, `Payment`, `PaymentAllocation`
- **Database Constraints:** `trg_verify_financial_transaction_posting` (trigger enforcing sum of debits == sum of credits), `trg_prevent_ledger_entry_mutation` (trigger preventing UPDATE/DELETE of posted entries), `trg_verify_payment_allocation` (trigger enforcing allocation cannot exceed payment amount).
- **RBAC Guard:** `SUPER_ADMIN`, `HOSTEL_ADMIN`, and `WARDEN` for financial adjustments; students restricted to viewing their own statement.
- **Audit & Notification:** Emits `FINE_ASSESSED`, `FINE_WAIVED`, `PAYMENT_RECORDED`, `PAYMENT_ALLOCATED`; notifies student of balance changes.

### Domain 11: Multi-Channel Notifications & Preferences
- **Feature Scope:** Multi-channel notification dispatch (in-app inbox and email queue outbox), unread count badges, individual read marking, batch mark-all-read, category filtering, and mandatory emergency notification safety constraint.
- **Frontend Portal:** [notifications/page.tsx](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/notifications/page.tsx), [student/notifications/page.tsx](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/student/notifications/page.tsx)
- **API Endpoints:**
  - `GET /api/notifications`: Retrieves paginated user notifications.
  - `GET /api/notifications/unread-count`: Returns active unread badge count.
  - `POST /api/notifications/[id]/read`: Marks specific notification as read.
  - `POST /api/notifications/read-all`: Marks all notifications as read.
  - `GET/PUT /api/notifications/preferences`: Retrieves/updates channel preferences.
- **Backend Service:** [notification.service.ts](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/modules/notifications/notification.service.ts)
- **Database Entities:** `Notification`, `NotificationDelivery`, `NotificationPreference`
- **Database Constraints:** `chk_mandatory_emergency_notifications_enabled` (check constraint preventing disabling of EMERGENCY notifications), `unique_notification_channel_delivery`.
- **RBAC Guard:** Users access exclusively their own notifications (`recipientUserId === user.id`).

### Domain 12: Enterprise Audit Logging & Reporting Engine
- **Feature Scope:** Immutable audit log stream, automatic redaction of sensitive credentials (`[REDACTED]`), statement-level truncate prevention, asynchronous report job submission, data generation (Student Roster, Occupancy, Gate Movement, Financials), SHA-256 artifact checksum verification, and authorized report retrieval.
- **Frontend Portal:** [admin/audit/page.tsx](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/admin/audit/page.tsx), [admin/reports/page.tsx](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/app/admin/reports/page.tsx)
- **API Endpoints:**
  - `GET /api/audit`: Paginated audit log search with multi-parameter filtering.
  - `POST /api/reports`: Submits asynchronous report job.
  - `POST /api/reports/[id]/process`: Generates report artifact, calculates SHA-256 checksum, and marks COMPLETED.
- **Backend Service:** [audit.service.ts](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/modules/audit/audit.service.ts), [reporting.service.ts](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/src/modules/reporting/reporting.service.ts)
- **Database Entities:** `AuditLog`, `ReportJob`
- **Database Constraints:** `trg_prevent_audit_logs_update` (trigger preventing UPDATE), `trg_prevent_audit_logs_delete` (trigger preventing DELETE), `trg_prevent_audit_logs_truncate` (statement trigger preventing TRUNCATE).
- **RBAC Guard:** `SUPER_ADMIN`, `HOSTEL_ADMIN`, and `WARDEN`.
