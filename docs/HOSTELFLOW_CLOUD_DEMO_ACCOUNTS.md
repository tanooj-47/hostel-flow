# HostelFlow — Cloud Demonstration Accounts Guide

**Environment:** Neon PostgreSQL (`flat-frog-38104725` / `hostelflow`)  
**Domain:** Synthetic `.test` accounts only (no real student or staff data)  
**Password Storage:** PBKDF2-SHA512 (`$pbkdf2$v=1$100000$...`)

---

## 1. Secure Initial Password Retrieval

Demo account passwords are **never committed to Git** or printed in logs. The initial cloud demonstration password is stored locally in the git-ignored file `.env.cloud-demo-credentials` at the repository root under `HOSTELFLOW_DEMO_PASSWORD`.

To retrieve it locally in PowerShell (do not share publicly beyond authorized interviewers):
```powershell
Get-Content .env.cloud-demo-credentials
```

---

## 2. Six Canonical Role Accounts (Recommended Demo Logins)

| Role | Account Email | Scope | Assigned Hostel / Gate | Suggested Demo Flow |
| :--- | :--- | :--- | :--- | :--- |
| **SUPER_ADMIN** | `superadmin@hostelflow.test` | `GLOBAL` | Platform-wide (all 5 hostels) | Platform analytics, `/admin/users`, cross-hostel rules & audits |
| **HOSTEL_ADMIN** | `admin1@hostelflow.test` | `HOSTEL` | Bhaskara Hall (`DEMO-BH-1`) | Hostel-scoped users, rooms, complaints, fines (`admin2@hostelflow.test` for `DEMO-GH-1`) |
| **WARDEN** | `warden1@hostelflow.test` | `HOSTEL` | Bhaskara Hall (`DEMO-BH-1`) | Leave approvals, curfew rules, complaints (`warden2`..`warden5@hostelflow.test` for hostels 2–5) |
| **MESS_ADMIN** | `mess1@hostelflow.test` | `HOSTEL` | Bhaskara Dining Hall (`DEMO-BH-1`) | Mess schedules, attendance, QR scan, reimbursements (`mess2@hostelflow.test` for `DEMO-GH-1`) |
| **SECURITY_GUARD** | `guard1@hostelflow.test` | `GATE` | Bhaskara Main Gate (`DEMO_GATE_1`) | Turnstile QR scanner, occupancy (`guard2`..`guard5@hostelflow.test` for gates 2–5) |
| **STUDENT** | `student001@hostelflow.test` | `HOSTEL` | Bhaskara Hall (`DEMO-BH-1`) | Dashboard, QR ID, meal opt-in/out, leaves, complaints, fines |

---

## 3. Synthetic Student Population Summary (`100` Students)

- **Emails:** `student001@hostelflow.test` through `student100@hostelflow.test`
- **Roll Numbers:** `HF2026001` through `HF2026100`
- **Distribution:** Distributed evenly across 5 hostels (`Bhaskara Hall`, `Gargi Hall`, `Chanakya Hall`, `Vikramaditya Hall`, `Sarojini Hall`).
- **Allocation Mix:**
  - `92` students with a single `ACTIVE` allocation (`student001`–`student092`)
  - `4` students with a historical `TRANSFERRED` allocation + current `ACTIVE` allocation (`student093`–`student096`)
  - `4` students with a `COMPLETED` (vacated) historical allocation (`student097`–`student100`)

---

## 4. Login & Password-Change Instructions

1. Open the login page (`/login`) and enter any role email above along with the password from `.env.cloud-demo-credentials`.
2. To change a password after signing in, use `/settings` (or `POST /api/auth/change-password`).

---

## 5. Security Warnings

- All accounts in this environment are **disposable synthetic demonstration accounts** using `.test` domains.
- Never reuse the cloud demo password for any real personal, institutional, or production system.
- Do not commit `.env.cloud-demo-credentials`, `.env.neon`, or `.env` to Git.
