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

Observed 3 non-patched production dependency advisories (requiring major-version upgrades outside Block 08 scope):
- `next` (`14.2.18` -> `<=16.3.0-preview.10`, `critical`)
- `postcss` (`high`)
- `zod` (`3.23.8` -> `<4.6.6`, `high`)

**Mitigation:** No major framework upgrades were performed in Block 08 to preserve verified stability. Schedule a dedicated dependency-upgrade milestone after Block 08 with full regression testing.
