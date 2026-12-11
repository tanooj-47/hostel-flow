# HOSTELFLOW — BLOCK 08.5 SECURITY HARDENING CHECKLIST

**Product:** HostelFlow — Smart Hostel Management Platform  
**Milestone:** Block 08.5 — Security Hardening

---

## 1. Verified Security Controls

| Control | Implementation | Status |
|---|---|---|
| **Password Hashing** | Per-user salt PBKDF2 (`src/lib/auth/password.ts`) | Verified |
| **JWT Signing & Expiry** | HMAC-SHA256 (`src/lib/auth/jwt.ts`) with `timingSafeEqual`, `jti`, `exp`, and `REQUIRE_PROD_SECRETS=true` placeholder rejection (`src/config/env.ts`) | Verified |
| **Cookie Security** | `httpOnly: true`, `sameSite: 'lax'`, dynamic `Secure` via `shouldUseSecureCookie()` (`https://` -> `true`, HTTP LAN -> `false`, explicit `COOKIE_SECURE` override) | Verified |
| **RBAC & Hostel Scope** | Backend `requireRole()` + `resolveAuthorizedRuleHostelId()` (`SUPER_ADMIN` global, `HOSTEL_ADMIN`/`WARDEN` hostel-scoped, `GUARD`/`STUDENT` read-only on rules) | Verified |
| **Demo Login Restriction** | Demo persona login disabled in `NODE_ENV=production` (`tests/demo-persona-auth.test.ts`) | Verified |
| **Login Rate Limiting** | In-memory fixed-window limiter on `POST /api/auth/login` (`src/lib/rate-limit.ts`, `429` + `Retry-After`) | Verified |
| **Security Headers** | `poweredByHeader: false`, `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, conditional `Strict-Transport-Security` (`next.config.js`) | Verified |
| **Input & SQLi Protection** | Zod schema validation on API routes + parameterized Prisma queries | Verified |
| **Log & Audit Redaction** | `Logger` redacts `password`, `token`, `secret`, `jwt`, `cookie`, `database_url`, `connectionString`, `qrSecret`, `x-razorpay-signature` (`src/lib/logger.ts`) | Verified |
| **Request Correlation** | `X-Request-Id` header attached to `/api/*` requests/responses (`src/middleware.ts`) | Verified |

---

## 2. Dependency Vulnerability Audit (`npm audit --omit=dev`)

### Targeted Upgrades Applied (Block 08.1 Step 1)
- **`next` (`14.2.18` -> `14.2.35`) & `eslint-config-next` (`14.2.18` -> `14.2.35`):** **FIXED** 9 `14.2.x`-scoped advisories (`GHSA-f82v-jwr5-mffw`, `GHSA-mwv6-3258-q52c`, `GHSA-5j59-xgg2-r9c4`, `GHSA-7m27-7ghc-44w9`, `GHSA-4342-x723-ch2f`, `GHSA-g5qg-72qw-gw5v`, `GHSA-xv57-4mr9-wg8v`, `GHSA-qpjv-v59x-3qc4`, `GHSA-3h52-269p-cp9r`) without breaking Next.js 14 compatibility.
- **`postcss` (`8.4.31` nested inside `next` -> `8.5.32` via `overrides.next.postcss`):** **FIXED** all 4 PostCSS advisories (`GHSA-qx2v-qp2m-jg93`, `GHSA-6g55-p6wh-862q`, `GHSA-fxqj-rqcc-2cmp`, `GHSA-r28c-9q8g-f849`).

### Remaining Unresolved Advisories (2 total: 1 Critical, 1 High)
- **`next` (`<=15.5.28`, `critical`):** **UNRESOLVED** (requires Next.js 16 major migration). Affected advisories (`GHSA-9g9p-9gw9-jx7f`, `GHSA-p293-qw3h-jr36`, `GHSA-2464-fhr4-w9xw`, `GHSA-p3m5-59mp-jv5r`, `GHSA-pc58-hwjq-p385`, etc.) primarily target Server Actions, `next/image` optimization (`remotePatterns`/SVG/AVIF), and `rewrites`; HostelFlow does not configure `remotePatterns` or Server Actions, and Windows hosting is mitigated by Linux container deployment (`Dockerfile`).
- **`zod` (`3.25.76`, `GHSA-mrhx-c7xc-m3w5`, `<4.6.6`, `high`):** **UNRESOLVED** (requires Zod v4 major migration). Mitigated by Next.js default request body limits and bounded schema inputs.
