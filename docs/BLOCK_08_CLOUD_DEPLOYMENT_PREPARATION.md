# HOSTELFLOW — BLOCK 08.1 STEP 4: CLOUD DEPLOYMENT PREPARATION

**Product:** HostelFlow — Smart Hostel Management Platform  
**Milestone:** Block 08.1 Step 4 — Cloud Deployment Preparation & GitHub Readiness  
**Status:** **PREPARED LOCALLY / NOT YET DEPLOYED** *(Pending GitHub remote URL & user cloud provider approval)*

---

## 1. GitHub Readiness & Secret Audit
- **Local Branch & Commit:** `main` (includes `a465d24`, `a9ae93b`, `982bb43`, `90b5ad3`, `f5e2b88`)
- **Tags Preserved:** `v0.7.7-block-07.7`, `v0.8.0-block-08`
- **Remote Status:** **BLOCKED / REQUIRES USER APPROVAL** — `git remote -v` is empty. No GitHub remote was invented or created; awaiting the user's intended repository URL before pushing `main`.
- **Secret Audit (`git ls-files` & `.gitignore`):** Verified zero `.env`, `.env.local`, `.dump`, `.pem`, `.key`, or credential-bearing files are tracked. `/backups` and `.env*` (except `*.example`) are ignored by `.gitignore`.

---

## 2. Recommended Cloud Hosting & Runtime Architecture
- **Application Hosting:** Container-based PaaS (**Railway**, **Render**, or **Fly.io**) or **VPS + Docker + Caddy** using [Dockerfile](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/Dockerfile).
- **Runtime Compatibility:**
  - `node:22-alpine` (`>=20.9.0` required by `next@16.5.1`).
  - `next@16.5.1` (`output: 'standalone'`), React `18.3.1`, Prisma `5.22.0`, Zod `4.6.7`, ESLint `9`.
  - `.next/standalone/server.js` and `.next/standalone/node_modules/@prisma/client` verified present.
  - Built-in container `HEALTHCHECK` polling `GET /api/health`.
- **Why Container PaaS over Serverless:** Preserves `globalThis.__hostelFlowQrKeyPair` (ephemeral Ed25519 QR signing consistency) and in-memory login rate-limiter state, and avoids serverless cold-start PostgreSQL connection exhaustion.

---

## 3. Managed PostgreSQL 16 & Migration Strategy
- **Requirements:** PostgreSQL `16`, TLS (`?sslmode=require`), `btree_gist` extension support, and separate migration (`migrate deploy`) vs runtime credentials where supported by the provider.
- **Connection Pooling:** Single-container Next.js uses `PrismaClient` singleton (`src/lib/prisma.ts`). If scaling horizontally, place **PgBouncer** (`pool_mode=transaction`) in front of PostgreSQL (`?pgbouncer=true`).
- **Migration Verification:** All **14** migrations in `prisma/migrations/` are ordered, non-destructive, local-independent, and verified `UTF-8`.
- **Future Cloud Migration Procedure (Do NOT run before provisioning):**
  1. Take an automated/manual pre-migration snapshot on the managed PostgreSQL instance.
  2. Run `npx prisma migrate deploy` against the cloud `DATABASE_URL`.
  3. Run `npx prisma migrate status` to confirm `14 migrations found` and `Database schema is up to date!`.
  4. Verify `GET https://<domain>/api/health` returns HTTP `200` (`"status": "healthy"`, `"deploymentTarget": "cloud"`).

---

## 4. Production Environment Variables Reference

All 18 `process.env.*` references in `src/` are accounted for in [.env.cloud.example](file:///c:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/.env.cloud.example):

| Variable | Required | Cloud Example / Rule | Purpose |
|---|---|---|---|
| `NODE_ENV` | **Yes** | `production` | Production optimizations; disables demo persona login |
| `DEPLOYMENT_TARGET` | **Yes** | `cloud` | Exposed in `/api/health` |
| `PORT` | **Yes** | `3000` (or platform `$PORT`) | HTTP listener port |
| `APP_URL` | **Yes** | `https://app.yourdomain.com` | Canonical HTTPS URL |
| `DATABASE_URL` | **Yes** | `postgresql://...?sslmode=require` | Managed PostgreSQL 16 connection |
| `EXPECTED_DATABASE_NAME` | Recommended | `hostelflow_prod` | Validated by `/api/health` |
| `JWT_SECRET` | **Yes** | `openssl rand -base64 32` (>=32 chars) | Session JWT HMAC-SHA256 signing |
| `REQUIRE_PROD_SECRETS` | **Yes** | `true` | Rejects placeholder `JWT_SECRET` at startup |
| `COOKIE_SECURE` | **Yes** | `true` | Enforces `Secure` on `hostelflow_session` |
| `ENABLE_HSTS` | **Yes** | `true` | Emits `Strict-Transport-Security` |
| `TRUST_PROXY` | **Yes** | `true` | Reverse proxy `X-Forwarded-For` awareness |
| `RATE_LIMIT_ENABLED` | **Yes** | `true` | Enables `/api/auth/login` throttling |
| `LOG_LEVEL` | Optional | `info` | Structured JSON log threshold |
| `REDIS_URL` | Optional | `""` (empty unless Redis attached) | Optional external cache |
| `RAZORPAY_KEY_ID` | Optional | `""` (deferred) | Payment gateway public key |
| `RAZORPAY_KEY_SECRET` | Optional | `""` (deferred) | Payment gateway server secret |
| `RAZORPAY_WEBHOOK_SECRET` | Optional | `""` (deferred) | Payment webhook HMAC secret |
| `PAYMENT_GATEWAY_MODE` | Optional | `test` | `test` or `live` |

---

## 5. Cloud Backup & Recovery Targets (Not Yet Active)
- **Automated Backups:** Enable provider-managed daily snapshots + WAL archiving / PITR (30-day retention recommended, encrypted off-site).
- **Target RPO / RTO:** Recommended `RPO <= 24h` (daily snapshot) or `<= 5m` (with WAL PITR); `RTO <= 1h` (restore to new managed PG instance + redeploy/switch `DATABASE_URL`).
- **Status:** **Not Configured / Requires Cloud Provider Provisioning**.

---

## 6. CI Workflow (`.github/workflows/ci.yml`)
- Updated to **Node.js 22** and added **`npm audit --omit=dev`**.
- Runs on push/PR to `main`: `npm ci`, `prisma validate`, `prisma generate`, `typecheck`, `lint`, `format:check`, `npm test`, `npm run build`, and `npm audit --omit=dev`.
- **Automatic production deployment is intentionally disabled.** No repository secrets are required for CI verification.
