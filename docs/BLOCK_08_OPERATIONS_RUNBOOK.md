# HOSTELFLOW — BLOCK 08.6 OPERATIONS RUNBOOK

**Product:** HostelFlow — Smart Hostel Management Platform  
**Milestone:** Block 08.6 — Monitoring & Reliability

---

## 1. Health Checks

- **Endpoint:** `GET /api/health`
- **Checks Performed:**
  - Executes `SELECT current_database();` via Prisma.
  - Compares active database against `getExpectedDatabaseName()` (`EXPECTED_DATABASE_NAME` or `DATABASE_URL` pathname).
  - Returns HTTP `200` (`"status": "healthy"`) or HTTP `503` (`"status": "degraded"`).
  - Exposes safe non-sensitive operational metrics: `deploymentTarget`, `uptimeSeconds`, `memoryUsageMb` (`rss`, `heapUsed`), and `database.latencyMs`.

---

## 2. Structured Logging & Correlation

- **Logger (`src/lib/logger.ts`):** Emits single-line JSON logs (`timestamp`, `level`, `context`, `correlationId`, `message`, redacted `data`).
- **Correlation IDs (`src/middleware.ts`):** Every `/api/*` request receives or forwards `x-request-id`.
- **Audit Separation:** Domain audit events remain persisted in PostgreSQL `audit_logs` (protected by row-level `UPDATE`/`DELETE` and statement-level `TRUNCATE` immutability triggers) and are never replaced by stdout application logs.

---

## 3. Incident Response Quick Actions

| Symptom | Diagnostic Command | Action |
|---|---|---|
| `/api/health` returns `503` (`unreachable`) | `docker ps` / check PostgreSQL service | Start PostgreSQL container (`scout-postgis` or `hostelflow-local-postgres`) and verify `DATABASE_URL` |
| `/api/health` returns `503` (`misconfigured`) | Inspect `database.databaseName` in `/api/health` | Fix `DATABASE_URL` or `EXPECTED_DATABASE_NAME` so app targets the intended environment DB |
| `429 RATE_LIMITED` on login | Check `x-forwarded-for` / `TRUST_PROXY` | Ensure reverse proxy forwards real client IP; wait `Retry-After` seconds |
| Cookie not persisting on LAN HTTP | Check `APP_URL` and `COOKIE_SECURE` | Ensure `APP_URL` starts with `http://` and `COOKIE_SECURE="auto"` (or `"false"`) |
