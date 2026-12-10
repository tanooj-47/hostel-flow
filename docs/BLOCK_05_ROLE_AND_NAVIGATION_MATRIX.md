# Block 05 — Role & Navigation Matrix

**Product:** HostelFlow — Smart Hostel Management Platform  
**Descriptor:** Smart Hostel Management Platform  
**Tagline:** Manage. Monitor. Simplify.  
**Repository:** `C:\Users\TANOOJ\OneDrive\Desktop\Smart Hostel`  
**Phase:** Block 05 — Complete Frontend Application, Role-Based Portals & Dashboards  

---

## 1. Master Role & Portal Mapping

HostelFlow implements strict separation of concerns across 6 distinct user roles and 3 operational scopes.

| Role Code | Primary Portal URL | Default Scope | Key Capabilities & Accessible Screens |
|---|---|---|---|
| **`STUDENT`** | `/student/dashboard` | Self / Assigned Hostel | Profile summary, 30-second dynamic Ed25519 QR pass (`/student/qr`), leave requests (`/student/leaves`), hourly passes (`/student/permissions`), dining opt-in/opt-out (`/student/mess`), digital Mess ID (`/student/mess-id`), fee and fine ledger statements (`/student/finance`), notifications (`/student/notifications`). |
| **`SECURITY_GUARD`** | `/guard/dashboard` | `GATE` Scope | Turnstile operations, live optical camera QR pass scanner (`/guard/scanner`), offline batch sync queue (`/guard/offline-sync`), manual movement override (`/guard/manual-correction`), emergency campus roll-call (`/guard/occupancy`). |
| **`WARDEN`** | `/warden/dashboard` | `HOSTEL` Scope | Resident directory (`/warden/students`), leave review & approvals (`/warden/leaves`), hourly permissions (`/warden/permissions`), curfew & rule engine management (`/warden/rules`), gate movement stream (`/warden/movements`), room & bed allocations (`/warden/allocations`), dining attendance (`/warden/mess`), financial fine assessment & waivers (`/warden/finance`). |
| **`MESS_ADMIN`** | `/mess-admin/dashboard` | `HOSTEL` Scope | Meal token redemption scanner enforcing hostel-wide uniqueness (`/mess-admin/scanner`), serving windows & menus (`/mess-admin/schedules`), attendance analytics (`/mess-admin/attendance`), absence reimbursement engine (`/mess-admin/reimbursements`). |
| **`HOSTEL_ADMIN`** | `/admin/dashboard` | `HOSTEL` Scope | Hostel building blocks and room capacity management (`/admin/hostels`), student bed allocations & contiguous transfers (`/admin/allocations`), staff directory (`/admin/users`), general ledger receipts & refunds (`/admin/finance`), report generation (`/admin/reports`). |
| **`SUPER_ADMIN`** | `/admin/dashboard` | `GLOBAL` Scope | Full institutional governance, multi-hostel inventory (`/admin/hostels`), global user role and scope provisioning (`/admin/users`), double-entry general ledger (`/admin/finance`), append-only audit trail explorer (`/admin/audit`), institutional report jobs (`/admin/reports`). |

---

## 2. Scope Enforcement & Unauthorized Access Handling

1. **Client-Side Guarding (`src/components/auth/ProtectedRoute.tsx`):**
   - Automatically inspects the active user session from `AuthContext`.
   - If unauthenticated: redirects to `/login?redirect=<target_path>`.
   - If authenticated user role is not authorized for the requested route: redirects to `/unauthorized` (HTTP 403 screen).
2. **Backend Authoritative Scope Validation:**
   - Client navigation hiding is paired with server-side validation via `requireAuth`, `requireRole`, `requireHostelScope`, and `requireGateScope` in `src/lib/authorization/guards.ts`.
   - Changing a URL identifier in the browser immediately fails on the backend if the user lacks the necessary scope ID.
