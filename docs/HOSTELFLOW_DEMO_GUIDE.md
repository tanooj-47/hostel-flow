# HostelFlow — Local Demonstration Guide

> **DEMO ONLY — NOT FOR PRODUCTION USE**  
> All accounts, emails (`.test` domain), phone numbers (`+919000xxxxxx`), and records in this guide are **100% synthetic demonstration data** seeded strictly into the local `hostelflow_local` PostgreSQL database. Never enable or seed these accounts in production.

---

## 1. Environment Setup & Startup

### Prerequisites
- Docker Desktop running with `hostelflow-local-postgres` (port `5433`) and `hostelflow-local-app` (`http://localhost:3005`).
- `.env.local` configured for `hostelflow_local` (never `.env` production or protected databases).

### Start the Local Application
```powershell
docker compose --env-file .env.local -f docker-compose.local.yml up -d --wait
```
Verify health at `http://localhost:3005/api/health`.

### Seed or Refresh Demo Data (Idempotent)
The seeder (`scripts/seed-demo-data.mjs`) enforces strict safety guards:
- Refuses to run when `NODE_ENV=production` or `DEPLOYMENT_TARGET` is non-local.
- Requires explicit opt-in: `HOSTELFLOW_ALLOW_DEMO_SEED=true`.
- Verifies `current_database() === 'hostelflow_local'` before any write.
- Uses deterministic IDs and upserts — safe to re-run without creating duplicates or deleting unrelated records.

```powershell
$env:HOSTELFLOW_ALLOW_DEMO_SEED="true"
npm run db:seed:demo
```

---

## 2. Demo Credentials (DEMO ONLY — NOT FOR PRODUCTION USE)

**Shared Local Demo Password:** `HostelFlow@Demo2026`  
*(Hashed using HostelFlow's production PBKDF2-SHA512 implementation with 100,000 iterations and per-user random salts.)*

| Role | Email | Scope / Assignment |
|---|---|---|
| **Super Admin** | `superadmin@hostelflow.test` | `GLOBAL` (All hostels & system-wide) |
| **Hostel Admin 1** | `admin1@hostelflow.test` | `Bhaskara Hall (Demo)` (`DEMO-BH-1`) |
| **Hostel Admin 2** | `admin2@hostelflow.test` | `Gargi Hall (Demo)` (`DEMO-GH-1`) |
| **Warden 1** | `warden1@hostelflow.test` | `Bhaskara Hall (Demo)` (`DEMO-BH-1`) |
| **Warden 2** | `warden2@hostelflow.test` | `Gargi Hall (Demo)` (`DEMO-GH-1`) |
| **Warden 3** | `warden3@hostelflow.test` | `Chanakya Hall (Demo)` (`DEMO-CH-1`) |
| **Warden 4** | `warden4@hostelflow.test` | `Vikramaditya Hall (Demo)` (`DEMO-VH-1`) |
| **Guard 1** | `guard1@hostelflow.test` | `Bhaskara Hall Main Gate` (`DEMO_GATE_1`) |
| **Guard 2** | `guard2@hostelflow.test` | `Gargi Hall Main Gate` (`DEMO_GATE_2`) |
| **Guard 3** | `guard3@hostelflow.test` | `Chanakya Hall Main Gate` (`DEMO_GATE_3`) |
| **Guard 4** | `guard4@hostelflow.test` | `Vikramaditya Hall Main Gate` (`DEMO_GATE_4`) |
| **Mess Admin 1** | `mess1@hostelflow.test` | `Bhaskara Hall (Demo)` (`DEMO-BH-1`) |
| **Students (100)** | `student001@hostelflow.test` – `student100@hostelflow.test` | 25 residents per demo hostel |

---

## 3. Suggested Interview & Mentor Demonstration Order

1. **Super Admin (`superadmin@hostelflow.test`)** — Show multi-hostel scale, occupancy across 4 hostels (128 demo beds, 100 demo allocations), user management, audit logs, and reports.
2. **Hostel Admin (`admin1@hostelflow.test`)** — Show hostel-scoped isolation (only `Bhaskara Hall` data visible), room allocations, and rule governance.
3. **Warden (`warden1@hostelflow.test`)** — Show day-to-day operations: student roster, leave approvals, gate movement history, curfew rules, and late-entry violations.
4. **Student (`student001@hostelflow.test`)** — Show resident experience: profile & room allocation, dynamic Ed25519 QR pass, mess ID & meal history, leave submission, and notifications.
5. **Security Guard (`guard1@hostelflow.test`)** — Show live gate terminal, Ed25519 QR verification, replay/expired rejection, and strict RBAC (guard cannot mutate rules).

---

## 4. Role-Based Walkthroughs

### Workflow A — Student (`student001@hostelflow.test`)
1. Sign in at `http://localhost:3005/login` -> lands on `/student/dashboard`.
2. Visit `/student/profile` to inspect room allocation (`DEMO-BH-1`, `Block A`), roll number (`DEMO-2026-001`), and guardian info.
3. Visit `/student/qr` to generate a live 30-second Ed25519 signed QR pass.
4. Visit `/student/mess` and `/student/mess-id` to inspect meal schedules (`BREAKFAST`, `LUNCH`, `SNACKS`, `DINNER`), attendance history, and opaque Mess ID credential.
5. Visit `/student/leaves` to view existing leave statuses and submit a new leave request.
6. Visit `/student/notifications` to view `IN_APP` alerts.

### Workflow B — Warden (`warden1@hostelflow.test`)
1. Sign in -> `/warden/dashboard` (scoped to `Bhaskara Hall (Demo)`).
2. Visit `/warden/students` to search/filter the 25 residents assigned to Bhaskara Hall.
3. Visit `/warden/leaves` to approve/reject `PENDING_WARDEN` leave requests.
4. Visit `/warden/movements` to review gate `ENTRY`/`EXIT` logs and late-entry flags.
5. Visit `/warden/rules` to inspect/edit/publish curfew rules (`DEMO-CURFEW-STD`, `22:30` IST + `15` min grace).
6. Visit `/warden/mess` to review dining hall attendance and redemptions.

### Workflow C — Hostel Admin (`admin1@hostelflow.test`)
1. Sign in -> `/admin/dashboard` (scoped to `Bhaskara Hall (Demo)`).
2. Review `/admin/hostels`, `/admin/users`, `/admin/rules`, and `/admin/reports`.
3. Verify cross-hostel isolation: `admin1@hostelflow.test` cannot view or modify `Gargi Hall (Demo)` rules or residents.

### Workflow D — Super Admin (`superadmin@hostelflow.test`)
1. Sign in -> `/admin/dashboard` (campus-wide overview across all hostels).
2. Inspect `/admin/hostels` for multi-hostel capacity & occupancy.
3. Inspect `/admin/users` to filter/search across all 111+ demo accounts.
4. Inspect `/admin/reports` for generated `HOSTEL_OCCUPANCY`, `GATE_MOVEMENT_LOG`, `MESS_ATTENDANCE_AND_CONSUMPTION`, and `CURFEW_AND_RULE_VIOLATION` jobs.
5. Inspect `/admin/audit` for immutable audit trail entries.

### Workflow E — Guard (`guard1@hostelflow.test`)
1. Sign in -> `/guard/dashboard`.
2. Open `/guard/scanner` and verify a live QR token generated from `/student/qr` (`student001@hostelflow.test`).
3. Confirm valid `EXIT` / `ENTRY` succeeds and re-submitting the same QR token is rejected (replay protection).
4. Inspect `/guard/occupancy` and `/guard/offline-sync`.
5. Confirm guard cannot access `/warden/rules` or `/admin/rules` (RBAC enforced).

---

## 5. Known Limitations
- **Payment Gateway:** Live Razorpay gateway transactions remain intentionally deferred; student financial accounts (`SFA-DEMO-2026-001`..`100`) are linked without fabricated payment settlements. Internal fines, payments, and double-entry ledger entries remain active.

---

## Appendix — 100 Synthetic Student Demo Emails (`@hostelflow.test`)

`student001@hostelflow.test` through `student100@hostelflow.test` (distributed 25 per demo hostel):

- **Bhaskara Hall (`DEMO-BH-1`):** `student001`, `student005`, `student009`, `student013`, `student017`, `student021`, `student025`, `student029`, `student033`, `student037`, `student041`, `student045`, `student049`, `student053`, `student057`, `student061`, `student065`, `student069`, `student073`, `student077`, `student081`, `student085`, `student089`, `student093`, `student097` (`@hostelflow.test`)
- **Gargi Hall (`DEMO-GH-1`):** `student002`, `student006`, `student010`, `student014`, `student018`, `student022`, `student026`, `student030`, `student034`, `student038`, `student042`, `student046`, `student050`, `student054`, `student058`, `student062`, `student066`, `student070`, `student074`, `student078`, `student082`, `student086`, `student090`, `student094`, `student098` (`@hostelflow.test`)
- **Chanakya Hall (`DEMO-CH-1`):** `student003`, `student007`, `student011`, `student015`, `student019`, `student023`, `student027`, `student031`, `student035`, `student039`, `student043`, `student047`, `student051`, `student055`, `student059`, `student063`, `student067`, `student071`, `student075`, `student079`, `student083`, `student087`, `student091`, `student095`, `student099` (`@hostelflow.test`)
- **Vikramaditya Hall (`DEMO-VH-1`):** `student004`, `student008`, `student012`, `student016`, `student020`, `student024`, `student028`, `student032`, `student036`, `student040`, `student044`, `student048`, `student052`, `student056`, `student060`, `student064`, `student068`, `student072`, `student076`, `student080`, `student084`, `student088`, `student092`, `student096`, `student100` (`@hostelflow.test`)
