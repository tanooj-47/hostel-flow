# HostelFlow — Cloud Infrastructure & Environment Inventory (Phase 2)

**Date:** 2026-12-13  
**Phase 2 Status:** **IN PROGRESS (Awaiting User Provider Provisioning / Credentials)**

---

## 1. Target Cloud Architecture (Free Tier)

| Layer | Provider | Tier | Purpose |
| :--- | :--- | :--- | :--- |
| Source Control | GitHub (`https://github.com/tanooj-47/hostel-flow`) | Free | Source repository (`main` branch) |
| Application Hosting | Vercel | Hobby (Free) | Next.js 16.5.1 App Router + Serverless APIs |
| Managed Database | Neon PostgreSQL 16 | Free Tier | Dedicated `neondb` (or `hostelflow_demo`) cloud DB |
| Object Storage | Not Required | N/A | No local file upload persistence used |

---

## 2. Environment Separation

- **Local Development / Docker:** `hostelflow_local` (`localhost:5433`, container `hostelflow-local-postgres`) — **untouched**.
- **Protected Local Databases:** `scout` and `hostelflow` in `scout-postgis` — **strictly off-limits**.
- **Cloud Public Demo:** Dedicated Neon PostgreSQL database with independent `JWT_SECRET` and credentials.

---

## 3. Production Environment Variable Inventory

Configure these in **Vercel -> Project Settings -> Environment Variables** (never commit real values):

| Variable | Required | Scope | Example / Value Guidance |
| :--- | :--- | :--- | :--- |
| `NODE_ENV` | Yes | Server | `production` (set by Vercel) |
| `DEPLOYMENT_TARGET` | Yes | Server | `cloud` |
| `APP_URL` | Yes | Server | `https://<your-vercel-domain>.vercel.app` |
| `DATABASE_URL` | Yes | Server-only | Neon **pooled** connection string (`postgresql://...?sslmode=require&pgbouncer=true`) |
| `DIRECT_URL` | Migration only | Local/CI CLI | Neon **direct** (non-pooler) connection string for `prisma migrate deploy` |
| `EXPECTED_DATABASE_NAME` | Yes | Server | Exact Neon DB name (e.g. `neondb`) for `/api/health` |
| `JWT_SECRET` | Yes | Server-only | Unique 32+ char secret (`openssl rand -base64 32`) |
| `REQUIRE_PROD_SECRETS` | Yes | Server | `true` |
| `COOKIE_SECURE` | Yes | Server | `true` |
| `ENABLE_HSTS` | Yes | Server | `true` |
| `TRUST_PROXY` | Yes | Server | `true` |
| `RATE_LIMIT_ENABLED` | Yes | Server | `true` |
| `LOG_LEVEL` | Optional | Server | `info` |
| `PAYMENT_GATEWAY_MODE` | Optional | Server | `test` (Razorpay deferred) |
