# HOSTELFLOW — BLOCK 08.2 LOCAL LAN DEPLOYMENT GUIDE

**Product:** HostelFlow — Smart Hostel Management Platform  
**Milestone:** Block 08.2 — Local Deployment  
**Target Environment:** College / Hostel LAN Server (Docker Compose or Node.js Standalone)

---

## 1. Prerequisites

- Docker Desktop / Docker Engine 24+ with Docker Compose v2 (for containerized deployment) **or** Node.js 20 LTS + PostgreSQL 16.
- Static LAN IP or local DNS hostname on the hostel/college network (e.g., `192.168.1.50`).
- TCP port `3000` (or configured `PORT`) open on the host firewall for LAN clients.

> [!IMPORTANT]
> `docker-compose.local.yml` uses a dedicated container (`hostelflow-local-postgres`), dedicated named volume (`hostelflow_local_pgdata`), and host port `5433` so it **never** collides with or modifies the existing `scout-postgis` container on port `5432`.

---

## 2. Environment Configuration

1. Copy `.env.local.example` to `.env.local` (git-ignored):
   ```bash
   cp .env.local.example .env.local
   ```
2. Set a strong `LOCAL_DB_PASSWORD`, a unique 32+ character `JWT_SECRET` (`openssl rand -base64 32`), and your LAN `APP_URL`:
   ```env
   APP_URL="http://192.168.1.50:3000"
   COOKIE_SECURE="auto"
   ENABLE_HSTS="false"
   ```
   - `COOKIE_SECURE="auto"` automatically sets `Secure=false` when `APP_URL` is `http://...` so browsers on the college/hostel LAN accept session cookies without HTTPS. If you terminate TLS on the LAN (e.g. via Caddy), change `APP_URL` to `https://...` and cookies will automatically enforce `Secure=true`.

---

## 3. Startup, Migration & Verification

1. **Start database and application containers:**
   ```bash
   docker compose --env-file .env.local -f docker-compose.local.yml up -d --build
   ```
2. **Apply controlled Prisma migrations to `hostelflow_local`:**
   ```bash
   npx prisma migrate deploy
   ```
   *(Use `.env.local` `DATABASE_URL` pointing to `127.0.0.1:5433/hostelflow_local`.)*
3. **Optional initial seed (only on a brand-new empty local database):**
   ```bash
   npm run db:seed
   ```
4. **Verify health endpoint:**
   ```bash
   curl http://localhost:3000/api/health
   ```
   Expected HTTP `200` with `"status": "healthy"`, `"deploymentTarget": "local"`, and `"databaseName": "hostelflow_local"`.

---

## 4. LAN Firewall & Browser Camera Note

- **Firewall:** Allow inbound TCP `3000` from the campus/hostel subnet only (do not expose port `5433` externally).
- **Guard Webcam Scanner:** Modern browsers restrict `getUserMedia` camera access on non-`localhost` plain HTTP origins. For physical webcam scanning from guard tablets over LAN, either:
  - Terminate local HTTPS with an internal reverse proxy (Caddy/Nginx), **or**
  - Use the built-in manual / USB barcode-wedge QR input on `/guard/scanner`.

---

## 5. Restart, Shutdown & Recovery

- **Restart application without touching database data:**
  ```bash
  docker compose --env-file .env.local -f docker-compose.local.yml restart hostelflow-app
  ```
- **Graceful shutdown (preserves `hostelflow_local_pgdata` volume):**
  ```bash
  docker compose --env-file .env.local -f docker-compose.local.yml down
  ```
  *(NEVER run `down -v` in production/local operations — `-v` deletes the database volume.)*
- **Unexpected Server Reboot:** Both `hostelflow-db` and `hostelflow-app` have `restart: unless-stopped` and recover automatically once Docker starts.

---

## 6. Live Local Docker Verification Results (Step 2)

- **Docker Engine / Desktop:** Docker Desktop `4.97.0`, Docker Engine `29.9.2` (`desktop-linux`).
- **Container Runtime:** `node:22-alpine` (`v22.24.0` inside `hostelflow-local-app`, satisfying Next.js `16.5.1` `>=20.9.0` requirement).
- **Running Containers:**
  - `hostelflow-local-app`: `Up (healthy)` on `0.0.0.0:3005->3000/tcp` *(port `3005` used on host because port `3000` was occupied by an unrelated local `node` process)*.
  - `hostelflow-local-postgres`: `Up (healthy)` on `0.0.0.0:5433->5432/tcp` (PostgreSQL `16.16`, `hostelflow_local`, volume `hostelflow_local_pgdata`).
  - `scout-postgis`: Untouched (`hostelflow` and `scout` preserved).
- **Migration Fix & Status:** Converted `prisma/migrations/20261206042500_add_payment_gateway_and_refund_models/migration.sql` from UTF-16LE to UTF-8 (SQL unchanged) so `prisma migrate deploy` / `resolve` works cleanly on fresh PostgreSQL instances (`14/14` migrations applied, `Database schema is up to date!`).
- **Health Endpoint:** `GET http://localhost:3005/api/health` and `GET http://192.168.31.153:3005/api/health` both returned HTTP `200` (`"status": "healthy"`, `"deploymentTarget": "local"`, `"databaseName": "hostelflow_local"`).
- **Verified Workflows:** Homepage (`200`), `/login` (`200`), HTTP LAN session cookie (`HttpOnly; SameSite=Lax`, no `Secure`), all 5 seeded role logins, RBAC `403` isolation, Rule Engine lifecycle, QR Ed25519 + replay `409`, Guard `ENTRY`/`EXIT` + curfew matrix, offline sync + idempotency, and notifications/violations APIs.
- **Persistence & Restart:** Created isolated `LOCAL_PERSIST_*` record in `hostelflow_local`; verified it persisted across both `hostelflow-local-app` restart and `hostelflow-local-postgres` restart, then cleaned up.
- **LAN Testing Limitation:** Verified LAN IPv4 (`192.168.31.153:3005`) from this host; external second-device LAN testing was **NOT TESTED** (no second physical LAN device in this environment).
