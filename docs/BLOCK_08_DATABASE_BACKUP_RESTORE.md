# HOSTELFLOW — BLOCK 08.1 STEP 3: DATABASE BACKUP & RESTORE ACCEPTANCE

**Product:** HostelFlow — Smart Hostel Management Platform  
**Milestone:** Block 08.1 Step 3 — Local Database Backup & Restore Verification  
**Source Container:** `hostelflow-local-postgres` (PostgreSQL `16.16`, volume `hostelflow_local_pgdata`)

---

## 1. Acceptance Status Summary

| Stage | Status | Evidence |
|---|---|---|
| **BACKUP CREATED** | **VERIFIED** | `backups/local/hostelflow_local_2026-12-11T00-58-35-670Z.dump` (`298,930` bytes) via `pg_dump (PostgreSQL) 16.16` (`-Fc --no-owner --no-privileges`) |
| **BACKUP VALIDATED** | **VERIFIED** | SHA-256 `c8c1a140ac5a57688bbbeee4b3d0927173dae066057578f293b78b008fde2dc7` matched independently via `Get-FileHash`; `pg_restore --list` read `623` TOC entries (`634` lines) |
| **RESTORE COMPLETED** | **VERIFIED** | Restored into isolated `hostelflow_restore_verify` (exit code `0`) using `pg_restore --exit-on-error --no-owner --no-privileges` |
| **RESTORE VERIFIED** | **VERIFIED** | `53/53` tables, all columns/types, `213/213` constraints, `311/311` indexes, `18/18` custom triggers, `btree_gist` extension, `53/53` per-table row counts (`0` mismatches), and `14/14` Prisma migrations (`Database schema is up to date!`) |
| **APPLICATION RECOVERY VERIFIED** | **VERIFIED** | `http://localhost:3005/api/health` returned HTTP `200` (`"databaseName": "hostelflow_local"`), Warden login returned `200`, and `scout-postgis` remained untouched |

---

## 2. Backup & Restore Verification Details

- **Source Identity:** `current_database() = hostelflow_local`, `current_user = hostelflow_local_admin`, `UTF8`
- **Restore Identity:** `current_database() = hostelflow_restore_verify`, `current_user = hostelflow_local_admin` (inside `hostelflow-local-postgres`)
- **Non-Empty Table Row Counts (Source = Restored):**
  - `_prisma_migrations`: `14`, `audit_logs`: `22`, `beds`: `2`, `chart_of_accounts`: `1`, `floors`: `1`, `gate_devices`: `1`, `gate_movement_events`: `5`, `gates`: `1`, `general_accounts`: `1`, `hostel_blocks`: `1`, `hostel_rules`: `1`, `hostels`: `1`, `leave_types`: `4`, `meal_schedules`: `4`, `mess_facilities`: `1`, `mess_id_credentials`: `1`, `notification_deliveries`: `12`, `notifications`: `6`, `roles`: `6`, `rooms`: `1`, `rule_conditions`: `4`, `rule_schedules`: `4`, `rule_versions`: `4`, `staff_profiles`: `5`, `student_allocations`: `2`, `student_financial_accounts`: `1`, `students`: `2`, `sync_batches`: `2`, `user_roles`: `7`, `users`: `7` (all remaining 23 tables had `0` rows in both source and restored).

---

## 3. Practical PowerShell Commands

### Create a new backup
```powershell
node scripts/db-backup.mjs --container hostelflow-local-postgres --user hostelflow_local_admin --db hostelflow_local --outDir backups/local
```

### Validate checksum & list archive contents
```powershell
$dump = "backups\local\<filename>.dump"
(Get-FileHash $dump -Algorithm SHA256).Hash.ToLower()
Get-Content "$dump.sha256"
docker exec hostelflow-local-postgres pg_restore --list "/backups/local/<filename>.dump"
```

### Restore into a newly created isolated verification database
```powershell
docker exec hostelflow-local-postgres psql -U hostelflow_local_admin -d hostelflow_local -c "CREATE DATABASE hostelflow_restore_verify OWNER hostelflow_local_admin;"
node scripts/db-restore.mjs --file $dump --container hostelflow-local-postgres --user hostelflow_local_admin --db hostelflow_restore_verify
```

### Recovering the application database in a future incident
1. Stop `hostelflow-local-app` (`docker compose --env-file .env.local -f docker-compose.local.yml stop hostelflow-app`).
2. Restore the verified `.dump` into a newly created clean database (`hostelflow_local_recovered`), verify row counts and `npx prisma migrate status`, and then switch `LOCAL_DB_NAME` / `DATABASE_URL` or rename databases cleanly during a maintenance window.
3. Restart `hostelflow-app` and confirm `GET /api/health` returns `200` with `"status": "healthy"`.

---

## 4. Limitations
- **Backup Encryption:** Not configured in this step; backups are stored locally in git-ignored `backups/local/` and must be protected by host OS filesystem permissions.
- **Off-Site / Automated Scheduling / PITR:** Not implemented or tested in Step 3 (local on-demand backup/restore only).
- **Direct App Cutover to Restored DB:** Kept `hostelflow-local-app` pointing to `hostelflow_local` per safety rules; Prisma compatibility was verified directly against `hostelflow_restore_verify` via `npx prisma migrate status`.
