# HostelFlow — Cloud Deployment Compatibility Audit (Phase 1)

**Date:** 2026-12-13  
**Checkpoint:** `main` @ `54d79907bd2693a751ab6f72841b36f768db4be1`  
**Target Architecture:** Vercel (Next.js 16.5.1 App Router) + Neon Managed PostgreSQL 16 (Free Tier)  
**Phase 1 Status:** **PASSED**

---

## 1. Hosting Compatibility (Vercel)

- **Framework & Runtime:** Next.js `16.5.1` (App Router), React `18.3.1`, TypeScript, Node.js `22`.
- **Output Configuration:** `next.config.js` sets `output: 'standalone'`, `reactStrictMode: true`, `poweredByHeader: false`, and security headers (`X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, conditional `Strict-Transport-Security` when `ENABLE_HSTS="true"` or `APP_URL` starts with `https://`).
- **Serverless Runtime:** API routes use Node.js runtime (`crypto`, `@prisma/client`, PostgreSQL queries). No Edge Runtime incompatibilities exist.
- **Long-Running Workers / Cron:** None required for core workflows. No background daemon processes block serverless deployment.

## 2. Database Compatibility (Neon PostgreSQL + Prisma 5.22.0)

- **Prisma Configuration:** `prisma/schema.prisma` uses `provider = "postgresql"` and `url = env("DATABASE_URL")`. Keeping `directUrl` out of `schema.prisma` preserves compatibility with existing local/Docker `.env` and `.env.local` setups; during cloud migrations, `npx prisma migrate deploy` can be run with `DATABASE_URL` set to Neon's **direct** (non-pooler) connection string, while Vercel runtime uses Neon's **pooled** (`-pooler`) connection string with `sslmode=require`.
- **Advisory Locking:** `src/lib/locking.ts` (`StudentLockManager`) uses transaction-scoped `SELECT pg_advisory_xact_lock(hashtextextended(..., 0::bigint))::text` inside `prisma.$transaction(...)`, which is compatible with PostgreSQL 16 and PgBouncer transaction pooling.
- **Health Endpoint Identity Check:** `src/app/api/health/route.ts` verifies `SELECT current_database()` against `getExpectedDatabaseName()` (`EXPECTED_DATABASE_NAME` or `DATABASE_URL` pathname). `EXPECTED_DATABASE_NAME` must be explicitly configured in Vercel to match the Neon database name (e.g. `neondb`).

## 3. Storage Compatibility

- **File Upload Audit:** Searching `src/` confirmed zero local filesystem persistence (`fs`, `writeFile`, `multer`, etc.) for user uploads.
- **Decision:** **Cloudflare R2 is not required** for the current feature set. All persistent state resides in PostgreSQL.

## 4. Authentication & Session Compatibility

- **Password Hashing:** PBKDF2-SHA512 (`100,000` iterations, 16-byte salt) via Node.js `crypto`, timing-safe verification.
- **JWT Sessions:** Stateless HMAC-SHA256 JWT (`src/lib/auth/jwt.ts`) stored in HTTP-only cookie `hostelflow_session` (`sameSite: 'lax'`, `maxAge: 86400`), compatible across stateless Vercel serverless instances.
- **Cookie Security:** `shouldUseSecureCookie()` in `src/config/env.ts` enables `Secure` automatically when `COOKIE_SECURE="true"` or `APP_URL` starts with `https://`.
- **Secret Enforcement:** `REQUIRE_PROD_SECRETS="true"` with `NODE_ENV="production"` rejects placeholder `JWT_SECRET` values.
- **QR Signing:** `src/lib/crypto/qr-crypto.ts` uses Node.js `crypto` (Ed25519 + AES-256-GCM) with keys stored in PostgreSQL / environment.

## 5. Background Jobs & Rate Limiting

- **Rate Limiting:** `src/lib/rate-limit.ts` uses an in-memory `Map` (`globalThis.__hostelFlowRateLimitStore`). On Vercel serverless functions, rate limits are enforced per warm function instance rather than globally across regions/instances. This is acceptable for the initial public demo and is documented as a limitation (upgradeable to Redis/Upstash if needed).

## 6. Required Code Changes for Cloud Deployment

1. **Public Demo Seeder Support (Phase 3):** `scripts/seed-demo-data.mjs` currently refuses `NODE_ENV=production`, `DEPLOYMENT_TARGET !== 'local'`, and any DB other than `hostelflow_local`. Before Phase 3 seeding, add a strictly gated opt-in path (e.g. `HOSTELFLOW_ALLOW_CLOUD_DEMO_SEED=true` + explicit `EXPECTED_DATABASE_NAME` match, still refusing `hostelflow`, `scout`, and `hostelflow_local` unless explicitly intended) so the cloud demo database can be seeded safely without weakening local guards.
2. **Vercel Build Command:** Ensure `npx prisma generate && npm run build` (or `postinstall: prisma generate`) runs cleanly on Vercel.
