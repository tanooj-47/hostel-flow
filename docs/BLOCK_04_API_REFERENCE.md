# HostelFlow — Block 04 API Reference
**Product:** HostelFlow — Smart Hostel Management Platform  
**Descriptor:** Smart Hostel Management Platform  
**Tagline:** Manage. Monitor. Simplify.  
**Version:** 1.0.0  
**Base URL:** `/api`  
**Timezone:** `Asia/Kolkata` (UTC+05:30)

---

## Overview

HostelFlow provides a RESTful API built on Next.js 14 App Router Route Handlers. All request and response bodies use JSON encoding with UTF-8 character sets. Authentication is performed via Bearer JWT tokens in the `Authorization` header (`Authorization: Bearer <token>`) or the HttpOnly `hostelflow_session` cookie.

### Standard Response Envelope

#### Success Response
```json
{
  "success": true,
  "data": { ... }
}
```

#### Paginated Response
```json
{
  "items": [ ... ],
  "total": 120,
  "page": 1,
  "limit": 20,
  "totalPages": 6
}
```

#### Error Response
```json
{
  "success": false,
  "error": {
    "code": "BAD_REQUEST",
    "message": "Human-readable error description",
    "details": { ... }
  }
}
```

---

## 1. Authentication & Identity APIs (Phase 04.1)

### `POST /api/auth/login`
- **Description:** Authenticates user credentials and issues session token.
- **Access Control:** Public.
- **Request Body:**
  ```json
  {
    "email": "warden@hostelflow.edu",
    "password": "Password123!"
  }
  ```
- **Response:** `200 OK`
  ```json
  {
    "success": true,
    "data": {
      "token": "eyJhbGciOi...",
      "user": {
        "id": "c1f7a0b1-...",
        "email": "warden@hostelflow.edu",
        "fullName": "Dr. Ramesh Sharma",
        "roles": [
          { "code": "WARDEN", "scopeType": "HOSTEL", "hostelId": "h-01" }
        ]
      }
    }
  }
  ```

### `POST /api/auth/logout`
- **Description:** Clears session cookies and invalidates client credentials.
- **Access Control:** Authenticated user.
- **Response:** `200 OK`

### `GET /api/auth/me`
- **Description:** Returns the profile and active role assignments of the caller.
- **Access Control:** Authenticated user.
- **Response:** `200 OK`

### `POST /api/auth/change-password`
- **Description:** Updates password with verification of old password.
- **Access Control:** Authenticated user.
- **Request Body:**
  ```json
  {
    "oldPassword": "OldPassword123!",
    "newPassword": "NewSecurePassword2026!"
  }
  ```
- **Response:** `200 OK`

---

## 2. Student & Hostel Management APIs (Phase 04.2)

### `POST /api/students`
- **Description:** Registers a new student and initializes financial ledger account.
- **Access Control:** `SUPER_ADMIN`, `HOSTEL_ADMIN`.
- **Request Body:**
  ```json
  {
    "email": "student@hostel.edu",
    "fullName": "Aarav Sharma",
    "rollNumber": "CS2026-042",
    "gender": "MALE",
    "phoneNumber": "+919876543210",
    "guardianName": "Suresh Sharma",
    "guardianPhone": "+919876543211",
    "bloodGroup": "O+"
  }
  ```
- **Response:** `201 Created`

### `GET /api/students`
- **Description:** Lists students with pagination, search, and hostel filtering.
- **Access Control:** `SUPER_ADMIN`, `HOSTEL_ADMIN`, `WARDEN`, `MESS_ADMIN`, `SECURITY_GUARD`.
- **Query Parameters:** `page`, `limit`, `search`, `hostelId`, `status`.
- **Response:** `200 OK` (Paginated)

### `GET /api/students/[id]`
- **Description:** Retrieves student profile by ID.
- **Access Control:** Student owner, Warden (assigned hostel), Hostel Admin, Super Admin.
- **Response:** `200 OK`

### `PATCH /api/students/[id]`
- **Description:** Updates student profile details.
- **Access Control:** Student owner (profile fields only), Admins.
- **Response:** `200 OK`

### `POST /api/hostels`
- **Description:** Creates a new hostel facility.
- **Access Control:** `SUPER_ADMIN`, `HOSTEL_ADMIN`.
- **Request Body:**
  ```json
  {
    "name": "Cauvery Hall of Residence",
    "code": "CAUVERY-01",
    "genderDesignation": "MALE",
    "address": "South Campus, Sector 4"
  }
  ```
- **Response:** `201 Created`

### `GET /api/hostels`
- **Description:** Lists active hostels.
- **Access Control:** Authenticated users.
- **Response:** `200 OK` (Paginated)

### `GET /api/hostels/[id]/occupancy`
- **Description:** Retrieves real-time occupancy counts and percentages.
- **Access Control:** `SUPER_ADMIN`, `HOSTEL_ADMIN`, `WARDEN`.
- **Response:** `200 OK`

### `POST /api/allocations`
- **Description:** Allocates a bed to a student with 64-bit advisory locking.
- **Access Control:** `SUPER_ADMIN`, `HOSTEL_ADMIN`, `WARDEN`.
- **Request Body:**
  ```json
  {
    "studentId": "b3e01234-...",
    "bedId": "bed-7890-...",
    "checkInDate": "2026-11-15T00:00:00Z"
  }
  ```
- **Response:** `201 Created`

### `POST /api/allocations/[id]/transfer`
- **Description:** Transfers student to a new bed enforcing same-day transfer semantics (old checkout D-1, new checkin D).
- **Access Control:** `SUPER_ADMIN`, `HOSTEL_ADMIN`, `WARDEN`.
- **Request Body:**
  ```json
  {
    "newBedId": "bed-new-001",
    "transferDate": "2026-11-20"
  }
  ```
- **Response:** `200 OK`

### `POST /api/allocations/[id]/checkout`
- **Description:** Closes allocation, marks COMPLETED, and releases bed to available.
- **Access Control:** `SUPER_ADMIN`, `HOSTEL_ADMIN`, `WARDEN`.
- **Response:** `200 OK`

---

## 3. Gate Movement & Offline Synchronization APIs (Phase 04.3)

### `POST /api/movements/qr/generate`
- **Description:** Generates signed dynamic QR credential with 45-second validity.
- **Access Control:** Student owner, Warden, Super Admin.
- **Response:** `200 OK`
  ```json
  {
    "success": true,
    "data": {
      "qrToken": "eyJhbGciOi...signature",
      "expiresAt": "2026-11-15T17:35:45.000Z",
      "studentId": "...",
      "validitySeconds": 45
    }
  }
  ```

### `POST /api/movements/scan`
- **Description:** Verifies QR signature online, prevents replay via JTI, and updates student location.
- **Access Control:** `SECURITY_GUARD`, `WARDEN`, `SUPER_ADMIN`.
- **Request Body:**
  ```json
  {
    "qrToken": "...",
    "gateDeviceId": "dev-001",
    "direction": "ENTRY"
  }
  ```
- **Response:** `200 OK`

### `POST /api/movements/sync`
- **Description:** Ingests buffered offline batch scans from edge turnstiles.
- **Access Control:** `SECURITY_GUARD`, `SUPER_ADMIN`.
- **Request Body:**
  ```json
  {
    "gateDeviceId": "dev-turnstile-01",
    "batchIdempotencyKey": "BATCH-20261115-001",
    "keyVersionNumber": 1,
    "events": [
      {
        "clientEventId": "evt-001",
        "qrTokenJti": "jti-uuid-001",
        "studentId": "stu-uuid-001",
        "direction": "ENTRY",
        "deviceReportedAt": "2026-11-15T16:45:00.000Z",
        "verificationMethod": "ED25519_QR_OFFLINE"
      }
    ]
  }
  ```
- **Response:** `200 OK`

### `GET /api/movements/occupancy`
- **Description:** Compiles real-time emergency roll-call headcount (inside vs outside).
- **Access Control:** `SUPER_ADMIN`, `WARDEN`, `HOSTEL_ADMIN`, `SECURITY_GUARD`.
- **Query Parameter:** `hostelId`.
- **Response:** `200 OK`

---

## 4. Leave, Permissions & Rule Engine APIs (Phase 04.4)

### `POST /api/leaves`
- **Description:** Applies for leave request with overlapping active request validation.
- **Access Control:** Student owner, Warden, Admin.
- **Request Body:**
  ```json
  {
    "studentId": "stu-001",
    "leaveTypeId": "lt-home-01",
    "departureDateTime": "2026-11-20T09:00:00Z",
    "expectedArrivalDateTime": "2026-11-23T18:00:00Z",
    "destination": "Home - Bengaluru",
    "reason": "Family function"
  }
  ```
- **Response:** `201 Created`

### `GET /api/leaves`
- **Description:** Lists leaves filtered by student or hostel.
- **Access Control:** Authenticated user (scoped).
- **Response:** `200 OK` (Paginated)

### `POST /api/leaves/[id]/approve`
- **Description:** Approves leave request, emits domain event and notification.
- **Access Control:** `SUPER_ADMIN`, `HOSTEL_ADMIN`, `WARDEN`.
- **Response:** `200 OK`

### `POST /api/leaves/[id]/reject`
- **Description:** Rejects leave request with remarks.
- **Access Control:** `SUPER_ADMIN`, `HOSTEL_ADMIN`, `WARDEN`.
- **Response:** `200 OK`

### `POST /api/permissions`
- **Description:** Issues a short-term permission pass (e.g. library, project outing).
- **Access Control:** `SUPER_ADMIN`, `HOSTEL_ADMIN`, `WARDEN`.
- **Request Body:**
  ```json
  {
    "studentId": "stu-001",
    "permissionDate": "2026-11-16",
    "validFrom": "18:00",
    "validUntil": "21:30",
    "reason": "Academic lab experiment"
  }
  ```
- **Response:** `201 Created`

### `POST /api/rules`
- **Description:** Creates a hostel rule in DRAFT status.
- **Access Control:** `SUPER_ADMIN`, `HOSTEL_ADMIN`, `WARDEN`.
- **Response:** `201 Created`

### `GET /api/rules`
- **Description:** Lists rules and active versions with deterministic schedule ordering.
- **Access Control:** Authenticated user.
- **Response:** `200 OK`

### `POST /api/rules/evaluate`
- **Description:** Evaluates curfew rule compliance using deterministic precedence ordering (`ORDER BY priority_precedence DESC, created_at DESC, id ASC`).
- **Access Control:** `SECURITY_GUARD`, `WARDEN`, `SUPER_ADMIN`.
- **Request Body:**
  ```json
  {
    "studentId": "stu-001",
    "scanTime": "2026-11-15T22:30:00Z"
  }
  ```
- **Response:** `200 OK`

### `GET /api/rules/violations`
- **Description:** Lists detected rule violations.
- **Access Control:** Authenticated user (scoped).
- **Response:** `200 OK` (Paginated)

### `POST /api/rules/violations/[id]/resolve`
- **Description:** Resolves rule violation with disciplinary or waiver action.
- **Access Control:** `SUPER_ADMIN`, `HOSTEL_ADMIN`, `WARDEN`.
- **Request Body:**
  ```json
  {
    "action": "WARNING",
    "actionNotes": "First-time offense, verbal counseling given."
  }
  ```
- **Response:** `200 OK`

---

## 5. Mess Management & Reimbursement APIs (Phase 04.5)

### `POST /api/mess/credentials/issue`
- **Description:** Issues or replaces printed Mess ID QR credential with SHA-256 token hashing.
- **Access Control:** Student owner, Mess Admin, Super Admin.
- **Request Body:**
  ```json
  {
    "studentId": "stu-001",
    "academicSession": "2025-2026"
  }
  ```
- **Response:** `201 Created`

### `POST /api/mess/redemptions/scan`
- **Description:** Scanner endpoint: redeems meal with hostel-wide uniqueness integrity (`student_id + hostel_id + meal_date + meal_type`) and advisory locking.
- **Access Control:** `MESS_ADMIN`, `SUPER_ADMIN`.
- **Request Body:**
  ```json
  {
    "credentialToken": "token-raw-value",
    "messFacilityId": "facility-north-mess",
    "mealType": "LUNCH"
  }
  ```
- **Response:** `200 OK`

### `POST /api/mess/opt-in`
- **Description:** Records meal opt-in or opt-out for kitchen demand forecasting.
- **Access Control:** Student owner, Mess Admin, Super Admin.
- **Response:** `200 OK`

### `POST /api/reimbursements/evaluate`
- **Description:** Evaluates and posts mess rebate claim. Enforces approved leave, gate exit verification, meal redemption block, and full-day dominance (`SUPERSEDED_BY_FULL_DAY`).
- **Access Control:** Student owner, Mess Admin, Warden, Super Admin.
- **Request Body:**
  ```json
  {
    "studentId": "stu-001",
    "leaveRequestId": "leave-123",
    "claimType": "FULL_DAY"
  }
  ```
- **Response:** `201 Created`

---

## 6. Financial Management & Double-Entry Ledger APIs (Phase 04.6)

### `POST /api/finance/fines`
- **Description:** Assesses a fine with double-entry ledger posting (Debit Student AR, Credit Fine Revenue).
- **Access Control:** `SUPER_ADMIN`, `HOSTEL_ADMIN`, `WARDEN`.
- **Request Body:**
  ```json
  {
    "studentId": "stu-001",
    "fineType": "CURFEW_VIOLATION",
    "amount": "500.00",
    "reason": "Late entry violation on 2026-11-15"
  }
  ```
- **Response:** `201 Created`

### `GET /api/finance/fines`
- **Description:** Lists fines with status and pagination.
- **Access Control:** Student owner, Warden, Admins.
- **Response:** `200 OK` (Paginated)

### `POST /api/finance/fines/[id]/waive`
- **Description:** Grants full or partial fine waiver (Debit Fine Waiver Expense, Credit Student AR).
- **Access Control:** `SUPER_ADMIN`, `HOSTEL_ADMIN`, `WARDEN`.
- **Request Body:**
  ```json
  {
    "amountToWaive": "200.00",
    "reason": "First infraction waiver"
  }
  ```
- **Response:** `200 OK`

### `POST /api/finance/payments`
- **Description:** Records student payment (Debit Bank Account, Credit Student AR).
- **Access Control:** `SUPER_ADMIN`, `HOSTEL_ADMIN`, `WARDEN`.
- **Request Body:**
  ```json
  {
    "studentId": "stu-001",
    "amount": "5000.00",
    "paymentMethod": "UPI",
    "paymentReference": "UPI-REF-9941002"
  }
  ```
- **Response:** `201 Created`

### `GET /api/finance/payments`
- **Description:** Lists payments and allocations.
- **Access Control:** Authenticated user (scoped).
- **Response:** `200 OK` (Paginated)

### `POST /api/finance/payments/[id]/allocate`
- **Description:** Allocates payment against fine, hostel fee, mess fee, or other obligations.
- **Access Control:** `SUPER_ADMIN`, `HOSTEL_ADMIN`, `WARDEN`.
- **Request Body:**
  ```json
  {
    "obligationType": "FINE",
    "fineId": "fine-123",
    "allocatedAmount": "500.00"
  }
  ```
- **Response:** `200 OK`

### `POST /api/finance/payments/[id]/refund`
- **Description:** Processes payment refund, reverses active allocations, and posts inverse double-entry transaction.
- **Access Control:** `SUPER_ADMIN`, `HOSTEL_ADMIN`.
- **Request Body:**
  ```json
  {
    "refundAmount": "1000.00",
    "reason": "Overpayment refund requested"
  }
  ```
- **Response:** `200 OK`

### `GET /api/finance/statement/[studentId]`
- **Description:** Retrieves real-time student account balance, ledger history, fines, and payments.
- **Access Control:** Student owner, Warden, Admins.
- **Response:** `200 OK`

---

## 7. Notifications, Auditing & Reporting APIs (Phase 04.7)

### `GET /api/notifications`
- **Description:** Returns user inbox notifications with pagination.
- **Access Control:** Authenticated user.
- **Response:** `200 OK` (Paginated)

### `GET /api/notifications/unread-count`
- **Description:** Returns badge count of unread notifications.
- **Access Control:** Authenticated user.
- **Response:** `200 OK` (`{ "success": true, "count": 3 }`)

### `POST /api/notifications/[id]/read`
- **Description:** Marks notification as read.
- **Access Control:** Notification recipient.
- **Response:** `200 OK`

### `GET /api/notifications/preferences`
- **Description:** Returns user notification channel preferences.
- **Access Control:** Authenticated user.
- **Response:** `200 OK`

### `PUT /api/notifications/preferences`
- **Description:** Updates preferences. Strictly enforces database safeguard: emergency safety alerts cannot be disabled!
- **Access Control:** Authenticated user.
- **Request Body:**
  ```json
  {
    "preferences": [
      { "category": "MESS", "channel": "EMAIL", "isEnabled": false },
      { "category": "EMERGENCY", "channel": "IN_APP", "isEnabled": true }
    ]
  }
  ```
- **Response:** `200 OK`

### `POST /api/reports`
- **Description:** Submits a report generation job (13 report types supported).
- **Access Control:** `SUPER_ADMIN`, `HOSTEL_ADMIN`, `WARDEN`.
- **Request Body:**
  ```json
  {
    "reportType": "HOSTEL_OCCUPANCY",
    "format": "PDF",
    "hostelId": "hostel-cauvery-01"
  }
  ```
- **Response:** `201 Created`

### `GET /api/reports`
- **Description:** Lists report jobs with status and download references.
- **Access Control:** `SUPER_ADMIN`, `HOSTEL_ADMIN`, `WARDEN`.
- **Response:** `200 OK` (Paginated)

### `POST /api/reports/[id]/process`
- **Description:** Triggers immediate generation of a pending report job.
- **Access Control:** `SUPER_ADMIN`, `HOSTEL_ADMIN`, `WARDEN`.
- **Response:** `200 OK`

### `GET /api/audit`
- **Description:** Queries append-only audit trail with sensitive credential redaction.
- **Access Control:** `SUPER_ADMIN`, `HOSTEL_ADMIN`.
- **Query Parameters:** `page`, `limit`, `actionCategory`, `actorUserId`, `targetEntityType`, `hostelId`, `startDate`, `endDate`.
- **Response:** `200 OK` (Paginated)
