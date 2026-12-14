# HostelFlow — Cloud Deployment Report (Phase 4)

**Date:** 2026-12-14  
**Verdict:** **PASS WITH LIMITATIONS**

---

## A. GitHub Publication

- **Repository:** `https://github.com/tanooj-47/hostel-flow`
- **Branch:** `main`
- **Commit 1:** `58e90952bbe9714172c05eb6bd4907bc73bd9763` (`chore(cloud): add Neon cloud demo seeder and deployment documentation`)
- **Commit 2 (Deployed):** `3dd6f55bce29e14fba520a5cf1d3d54e24820f04` (`chore(vercel): configure Prisma build command and bom1 region`)
- **Remote `main` SHA:** `3dd6f55bce29e14fba520a5cf1d3d54e24820f04` (verified via `git push origin main`)
- **Security Scan:** Zero credentials, `.env*` files, `.neon`, `.vercel`, or private keys tracked or published.
- **Regression Checks:** `prisma validate`, `tsc --noEmit`, `eslint .`, `prettier --check .`, and `npx vitest run --no-file-parallelism` (`24/24` files, `309/309` tests) all passed.

---

## B. Vercel Configuration & Deployment

- **Project Name:** `tanooj2/hostelflow` (`prj_l90YAeY8SzPFGKuRMMR1yrZEBASg`)
- **Public Preview URL:** `https://hostelflow-9lfmae4xw-tanooj2.vercel.app`
- **Deployment ID & Status:** `dpl_95yR9MkquSZgwTErg3CiVc1MjJWP` — `READY` (Build: `23.5s`)
- **Runtime Region:** Mumbai (`bom1` via `vercel.json`)
- **Build Command:** `npx prisma generate && npm run build`
- **Deployment Protection:** `vercel_authentication` disabled (`ssoProtection: false`) so the preview URL is publicly accessible over HTTPS without promoting to production.
- **Environment Variables Configured (Names Only):** `DATABASE_URL` (Neon pooled `-pooler` for `hostelflow`), `EXPECTED_DATABASE_NAME`, `DEPLOYMENT_TARGET`, `APP_URL`, `JWT_SECRET`, `REQUIRE_PROD_SECRETS`, `COOKIE_SECURE`, `ENABLE_HSTS`, `TRUST_PROXY`, `RATE_LIMIT_ENABLED`, `LOG_LEVEL`, `PAYMENT_GATEWAY_MODE`.

---

## C. Neon Database

- **Organization / Project / Branch:** `org-rapid-pond-86770326` / `flat-frog-38104725` / `production`
- **Confirmed Database Identity:** `hostelflow` (verified via `/api/health`: `status=healthy`, `databaseName=hostelflow`)
- **Migration Status:** All `15` committed Prisma migrations applied; zero destructive changes.
- **Demo Dataset:** Intact (`115` users, `100` synthetic `.test` students, `5` hostels, `120` beds, `450` mess attendance rows, `35` complaints, `15` fines, balanced `7500.00` ledger).
- **Protected Databases Untouched:** Neon `neondb`, local `hostelflow_local`, and `scout-postgis` (`scout`, `hostelflow`) remain untouched.

---

## D. Live Public Smoke Tests (`https://hostelflow-9lfmae4xw-tanooj2.vercel.app`)

| Test | Expected | Actual | Result |
| :--- | :--- | :--- | :--- |
| Landing Page (`/`) | HTTPS 200, HostelFlow branding, zero console/5xx errors | HTTP 200, branding verified, zero console/hydration/5xx errors | **PASS** |
| `/api/health` | HTTP 200, `status=healthy`, `databaseName=hostelflow` | HTTP 200, `status=healthy`, `databaseName=hostelflow`, `755ms` | **PASS** |
| Cookie & Payload Security | `Secure`, `HttpOnly`, zero password hash exposure | `Secure=True`, `HttpOnly=True`, `HashExposed=False` | **PASS** |
| Student Login & Dashboard | Lands on `/student/dashboard` with real data | Loaded Aarav Reddy, Room 101-A, ₹250 balance, mess schedule | **PASS** |
| Security Guard Login & Dashboard | Lands on `/guard/dashboard` | Loaded Guard Ramesh Yadav, Gate 01, Campus Occupancy `20/20` | **PASS** |
| Warden Login & Dashboard | Lands on `/warden/dashboard` | Loaded Warden Arvind Menon, Leave/Curfew/Room sections (`200`) | **PASS** |
| Mess Admin Login & Dashboard | Lands on `/mess-admin/dashboard` with live data | Loaded Bhaskara Dining Hall, `20` eligible, 4 meal windows | **PASS** |
| Hostel Admin Login & Dashboard | Lands on `/admin/dashboard` | Loaded Institutional Master Administration (`200`) | **PASS** |
| Super Admin Login & Users | Lands on `/admin/dashboard`, `/admin/users` shows `115` | `5` hostels, `120` beds (`96` allocated), `115` users | **PASS** |
| `STUDENT` -> `/api/admin/users` | `403` | `403` | **PASS** |
| `SECURITY_GUARD` -> `/api/mess/dashboard` & `/api/mess/opt-in` | `403` | `403` / `403` | **PASS** |
| `MESS_ADMIN` cross-hostel `/api/mess/dashboard` | `403` (`200` same-hostel) | `200` same-hostel, `403` cross-hostel | **PASS** |
| `HOSTEL_ADMIN` cross-hostel `/api/mess/dashboard` | `403` (`200` `/api/admin/users`) | `200` `/api/admin/users`, `403` cross-hostel | **PASS** |
| `SUPER_ADMIN` cross-hostel `/api/mess/dashboard` | `200` | `200` | **PASS** |
| Mobile Responsiveness (`390x844`) | Zero horizontal overflow | Verified across `/student/dashboard`, `/admin/dashboard`, `/login` | **PASS** |

---

## E. Limitations

1. **In-Memory Rate Limiter:** `src/lib/rate-limit.ts` uses a per-instance `Map`, so rate limits are enforced per warm Vercel serverless instance rather than globally across instances.
2. **Payment Gateway Deferred:** Razorpay / live payment settlement remains intentionally deferred (`PAYMENT_GATEWAY_MODE=test`).
3. **Preview Deployment Target:** The verified public URL (`https://hostelflow-9lfmae4xw-tanooj2.vercel.app`) is a **Preview** deployment (not promoted to production per Phase 4.5 rules). Note that Vercel CLI's initial deploy created `https://hostelflow-virid.vercel.app` before preview env vars were synced to `production`.
4. **Local Docker Build:** Docker Desktop was not running during Phase 4.2 on Windows, so the production Next.js build was verified directly by Vercel's Linux build (`23.5s`, exit `0`).
5. **Demonstration Environment Notice:** Contains synthetic `.test` identities only; not a production system for real hostel residents.
