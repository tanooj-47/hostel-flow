# HOSTELFLOW — BLOCK 08.1 DUAL-DEPLOYMENT ARCHITECTURE

**Product:** HostelFlow — Smart Hostel Management Platform  
**Tagline:** Manage. Monitor. Simplify.  
**Milestone:** Block 08.1 — Dual-Deployment Architecture  
**Git Baseline:** `908f843` (`v0.7.7-block-07.7`)

---

## 1. Architectural Overview

HostelFlow uses a **single Next.js 14 App Router + Prisma 5.22 + PostgreSQL 16 codebase** configured exclusively via runtime environment variables (`src/config/env.ts`). Both deployment targets run the exact same compiled application logic while maintaining strict isolation of:

- Environment variables and cryptographic secrets (`JWT_SECRET`, `APP_URL`, `COOKIE_SECURE`)
- PostgreSQL databases (`hostelflow_local` vs `hostelflow_prod`, completely isolated from `scout`)
- Operational settings (LAN HTTP cookie support vs Cloud HTTPS strict HSTS/cookies, trusted proxy headers, log verbosity)

```
+-------------------------------------------------------------------+
|                   SINGLE HOSTELFLOW CODEBASE                      |
|         Next.js 14 (standalone) + Prisma 5.22 + TypeScript        |
+-----------------------------+-------------------------------------+
                              |
          +-------------------+-------------------+
          |                                       |
          v                                       v
+-------------------------+             +---------------------------+
|   LOCAL LAN DEPLOYMENT  |             |  CLOUD PRODUCTION DEPLOY  |
|  College / Hostel Host  |             |   Public Internet Domain  |
+-------------------------+             +---------------------------+
| HTTP LAN (0.0.0.0:3000) |             | HTTPS (TLS 1.2/1.3)       |
| COOKIE_SECURE=false*    |             | COOKIE_SECURE=true        |
| ENABLE_HSTS=false       |             | ENABLE_HSTS=true          |
| docker-compose.local.yml|             | Managed PaaS / VPS + TLS  |
| Local PostgreSQL 16 Vol |             | Managed PostgreSQL 16     |
| Local Backup Directory  |             | Automated Daily Snapshots |
+-------------------------+             +---------------------------+
  * Auto-derived from APP_URL when COOKIE_SECURE is unset.
```

---

## 2. Environment Separation Matrix

| Dimension | Local LAN Deployment | Optional Staging | Cloud Production |
|---|---|---|---|
| **Access Scope** | College/Hostel Wi-Fi / LAN (`http://<LAN_IP>:3000`) | Restricted HTTPS (`https://staging.hostelflow.example`) | Public Internet (`https://app.hostelflow.example`) |
| **TLS / HTTPS** | Optional (HTTP on trusted LAN, or local Caddy/Nginx TLS) | Mandatory (Platform/Let's Encrypt) | Mandatory (TLS 1.2/1.3 + HSTS) |
| **Session Cookie `Secure`** | `false` over HTTP LAN (`true` if LAN HTTPS enabled) | `true` | `true` |
| **Database** | Dedicated local PostgreSQL 16 container (`hostelflow_local`) | Isolated staging PostgreSQL 16 | Dedicated managed PostgreSQL 16 (`hostelflow_prod`) |
| **`REQUIRE_PROD_SECRETS`** | `true` (unique local secret, >=32 chars) | `true` | `true` (unique cloud secret, >=32 chars) |
| **Demo Persona Login** | Disabled when `NODE_ENV=production` | Disabled | Disabled |
| **Backups** | Scheduled local `pg_dump` to separate drive/NAS | Daily snapshot | Automated PITR / daily encrypted off-site snapshots |

---

## 3. Hosting & Infrastructure Options Comparison

### 3.1 Application Hosting

| Option | Fit for HostelFlow | Estimated Cost | Pros | Trade-offs |
|---|---|---|---|---|
| **Docker Compose on Local Server / Mini-PC (Local)** | **Recommended (Local)** | Hardware only | Zero monthly fee, works without internet, full LAN speed for gate QR scans | Requires local UPS, manual OS/backup maintenance |
| **Managed Container PaaS (Railway / Render / Fly.io)** | **Recommended (Cloud)** | ~\$5–\$20/mo | Supports `Dockerfile` + `next start` standalone, persistent process for Ed25519 QR key cache & rate-limit state, built-in HTTPS & health checks | Small monthly cost; single-region unless scaled |
| **VPS + Docker + Caddy/Nginx (Hetzner / DigitalOcean)** | Strong Alternative (Cloud) | ~\$6–\$12/mo | Predictable fixed cost, full PostgreSQL + app control, automatic Let's Encrypt via Caddy | Requires Linux sysadmin & firewall patching |
| **Serverless (Vercel)** | Conditional | \$0–\$20/mo | Zero server ops, global CDN | Ephemeral lambdas reset `globalThis` Ed25519 QR keys unless keys are externalized to env/DB; requires external connection pooler (PgBouncer) |

**Recommendation:**
- **Local:** `docker-compose.local.yml` (Next.js standalone container + dedicated PostgreSQL 16 container on persistent Docker volume, isolated from `scout-postgis`).
- **Cloud:** **Container-based PaaS (Render / Railway / Fly.io)** or **Single VPS + Caddy** running the exact same `Dockerfile`, paired with Managed PostgreSQL 16. Container hosting preserves in-memory `globalThis` state cleanly and avoids serverless cold-start/connection-pool exhaustion.

### 3.2 PostgreSQL Hosting

| Option | Cost | Pros | Trade-offs |
|---|---|---|---|
| **Local PostgreSQL 16 Container (named volume)** | \$0 | Full control, runs offline on hostel LAN, supports GiST exclusion & PL/pgSQL triggers | Requires local backup script & off-machine copy |
| **Managed PostgreSQL (Neon / Supabase / Render PG / RDS)** | \$0 (free tier) – \$15+/mo | Automated backups, TLS `sslmode=require`, connection pooling | Free tiers may sleep or limit storage/connections |

**Important Prisma Note:** HostelFlow relies on **GiST exclusion constraints** (`btree_gist` / `no_overlapping_bed_allocations`) and **PL/pgSQL triggers** (`protect_rule_versions_immutability`, `trg_prevent_audit_logs_truncate`, etc.). Any managed PostgreSQL provider MUST support PostgreSQL 16 and standard extensions (`btree_gist`).

### 3.3 Domain, HTTPS & Reverse Proxy
- **Cloud:** Custom domain + Cloudflare DNS/Proxy or platform-managed TLS (Let's Encrypt). Set `TRUST_PROXY=true`, `APP_URL=https://your-domain`, and `ENABLE_HSTS=true`.
- **Local LAN:** Host LAN IP (e.g., `http://192.168.1.50:3000`) or internal DNS (`http://hostelflow.lan:3000`). Note: modern browsers restrict `navigator.mediaDevices.getUserMedia` (physical webcam QR scanning) on non-`localhost` plain HTTP origins unless served over HTTPS (e.g., Caddy internal CA) or using manual/USB barcode-wedge QR input.

### 3.4 File Storage & Background Jobs
- **Report Artifacts (`ReportJob`):** Currently generated on demand; for cloud multi-instance deployments, attach S3-compatible storage (Cloudflare R2 / AWS S3) or a persistent volume if async artifact retention is enabled.
- **Email / Outbox Delivery:** Notification outbox records (`IN_APP`, `EMAIL`) are persisted atomically in PostgreSQL. External SMTP/email provider credentials remain optional and decoupled.

### 3.5 Monitoring & Alerting
- **Built-in:** `GET /api/health` (verifies database connectivity, expected DB identity, latency, uptime, and memory usage) + structured JSON logs with sensitive-field redaction (`src/lib/logger.ts`).
- **External (Cloud):** UptimeRobot / BetterStack polling `GET /api/health` every 60s + log aggregation (platform logs or Axiom/Datadog).

---

## 4. External Prerequisites & Blockers for Live Cloud Provisioning

No paid cloud resources were provisioned automatically. To execute live Cloud Deployment, the user must provide/approve:
1. Cloud hosting account & budget approval (e.g., Railway, Render, Fly.io, or VPS).
2. Managed PostgreSQL 16 instance & connection string (`DATABASE_URL` with `sslmode=require`).
3. Registered domain name and DNS control for HTTPS.
4. Generated production `JWT_SECRET` (`openssl rand -base64 32`).
