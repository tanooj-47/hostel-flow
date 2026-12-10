# Block 05 — Frontend API Integration & Data Architecture

**Product:** HostelFlow — Smart Hostel Management Platform  
**Descriptor:** Smart Hostel Management Platform  
**Tagline:** Manage. Monitor. Simplify.  
**Repository:** `C:\Users\TANOOJ\OneDrive\Desktop\Smart Hostel`  
**Phase:** Block 05 — Complete Frontend Application, Role-Based Portals & Dashboards  

---

## 1. Centralized API Client Architecture (`src/lib/api-client.ts`)

The frontend interacts with the Block 04 Next.js App Router API layer through a strongly-typed API client wrapper:
- **Automatic Session Cookie Attachment:** Uses `credentials: 'include'` so browser HTTP-only `hostelflow_session` cookies are sent transparently with all API requests.
- **Error Normalization:** Parses standardized `{ success: false, error: { code, message, details } }` responses and throws typed `ApiClientError` containing HTTP status code and error messages.
- **Standardized Methods:**
  - `api.get<T>(endpoint, options)`
  - `api.post<T>(endpoint, body, options)`
  - `api.patch<T>(endpoint, body, options)`
  - `api.put<T>(endpoint, body, options)`
  - `api.delete<T>(endpoint, options)`

---

## 2. Complete Frontend Screen to API Route Mapping

| Screen / Feature | Route Handler Invoked | HTTP Method | Request Payload / Params | Invariants Enforced |
|---|---|---|---|---|
| **Login Screen** | `/api/auth/login` | `POST` | `{ email, password }` | Sets `hostelflow_session` HTTP-only cookie (24h). |
| **Auth Context Hydration** | `/api/auth/me` | `GET` | Cookie / Bearer Header | Verifies account active status and returns role & scopes. |
| **Password Change** | `/api/auth/change-password` | `POST` | `{ currentPassword, newPassword }` | Re-hashes password with PBKDF2-SHA512 (100,000 iter). |
| **Dynamic QR Pass** | `/api/movements/qr/generate` | `POST` | Authenticated Student Session | Generates 30-second Ed25519-signed dynamic token. |
| **Gate Optical Scanner** | `/api/movements/scan` | `POST` | `{ qrToken, movementType, gateId }` | Validates Ed25519 signature, checks 30s expiry, prevents nonce replays. |
| **Offline Turnstile Sync** | `/api/movements/sync` | `POST` | `{ batchId, gateId, scans: [...] }` | Reconciles batch scans idempotently using batch ID. |
| **Campus Roll-Call** | `/api/movements/occupancy` | `GET` | Scope: Hostel / Gate | Computes aggregate inside vs outside student headcounts. |
| **Submit Leave Request** | `/api/leaves` | `POST` | `{ leaveType, startDate, endDate, reason }` | Validates date ranges and creates pending leave. |
| **Warden Leave Review** | `/api/leaves/[id]/approve` | `POST` | None | Updates status to `APPROVED` and emits domain event. |
| **Warden Leave Reject** | `/api/leaves/[id]/reject` | `POST` | `{ reason }` | Mandatory explanation stored in `rejection_reason`. |
| **Hourly Permissions** | `/api/permissions` | `GET`, `POST` | `{ purpose, validFrom, validUntil }` | Authorizes short-duration passes within curfew bounds. |
| **Curfew Violations** | `/api/rules/violations` | `GET` | Scope: Assigned Hostel | Deterministic rule precedence evaluation. |
| **Resolve Violation** | `/api/rules/violations/[id]/resolve` | `POST` | `{ notes }` | Records formal counseling/hearing notes. |
| **Bed Allocation** | `/api/allocations` | `POST` | `{ studentId, bedId, startDate }` | Serialized via PostgreSQL 64-bit advisory lock. |
| **Bed Transfer** | `/api/allocations/[id]/transfer` | `POST` | `{ newBedId, transferDate }` | Enforces $D-1$ / $D$ contiguous non-overlapping dates. |
| **Resident Checkout** | `/api/allocations/[id]/checkout` | `POST` | `{ departureDate }` | Marks bed available and completes allocation. |
| **Meal Opt-In / Opt-Out** | `/api/mess/opt-in` | `POST` | `{ mealType, optIn, date }` | Checks cutoff window before updating attendance expectation. |
| **Dining QR Scanner** | `/api/mess/redemptions/scan` | `POST` | `{ credentialToken, facilityId, mealType, mealDate }` | Enforces hostel-wide uniqueness (`student_id + hostel_id + meal_date + meal_type`). |
| **Leave Reimbursements** | `/api/reimbursements/evaluate` | `POST` | `{ studentId, startDate, endDate }` | Enforces full-day dominance (`SUPERSEDED_BY_FULL_DAY`). |
| **Assess Fine** | `/api/finance/fines` | `POST` | `{ studentId, amount, fineType, reason }` | Posts debit to student account and credit to hostel revenue. |
| **Waive Fine** | `/api/finance/fines/[id]/waive` | `POST` | `{ reason }` | Posts balanced offsetting journal entry. |
| **Record Payment** | `/api/finance/payments` | `POST` | `{ studentId, amount, paymentMethod }` | Balanced general ledger entry ($\sum \text{Debits} = \sum \text{Credits}$). |
| **Refund Payment** | `/api/finance/payments/[id]/refund` | `POST` | `{ reason }` | Coordinates balanced reversal of allocations. |
| **Financial Statement** | `/api/finance/statement/[studentId]` | `GET` | Scope: Student / Admin | Computes decimal-safe ledger balance from journal lines. |
| **Notification Center** | `/api/notifications` | `GET` | Pagination params | Respects emergency safeguard override (`EMERGENCY_ALERT`). |
| **Report Generation** | `/api/reports`, `.../process` | `POST` | `{ reportType, exportFormat }` | Generates payload and computes SHA-256 integrity checksum. |
| **Audit Explorer** | `/api/audit` | `GET` | Filter query params | Displays append-only audit trail with masked credentials. |
