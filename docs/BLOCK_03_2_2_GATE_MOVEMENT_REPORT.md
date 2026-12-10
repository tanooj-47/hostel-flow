# HostelFlow — Block 03.2.2 Gate Movement & Offline Sync Report
**Product:** HostelFlow — Smart Hostel Management Platform  
**Tagline:** Manage. Monitor. Simplify.  
**Execution Date:** 2026-11-08  
**Scope:** Block 03.2.2 Gate Movement & Offline Sync Database Implementation  
**Status:** Verification Passed — All 7 Models, Relations, Migrations & Tests Complete  

---

## 1. Executive Summary

Block 03.2.2 implements the database foundation for the **Gate Movement & Offline Synchronization** subsystem, translating the verified specifications from `docs/DATABASE_DESIGN.md` into concrete Prisma schema models, additive PostgreSQL migration SQL, and automated verification suites.

This subsystem provides the core persistence backbone for:
- **Decision A (Dynamic QR Identity):** Cryptographic token verification metadata, rotating JTI nonces, and single-use replay protection.
- **Decision C (Secure Offline Gate Scanning):** Monotonic offline queue ingestion, dual-timestamp separation, multi-master reconciliation, device attestation, and key rotation.

All models utilize PostgreSQL native `UUID` primary keys (`gen_random_uuid()`), strict foreign-key referential constraints, and immutable audit structures.

---

## 2. Models Implemented & Responsibilities

Seven new relational models were added to [`prisma/schema.prisma`](file:///C:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/prisma/schema.prisma):

| Model Name | Table Name | Core Responsibilities |
|---|---|---|
| **`Gate`** | `gates` | Represents a physical entry/exit gate or turnstile barrier on campus. Linked optionally to a parent `Hostel` and referenced by scoped `UserRole` assignments. |
| **`GateDevice`** | `gate_devices` | Represents registered hardware devices (tablets, handheld POS scanners, embedded turnstile terminals) bound to a physical `Gate`. Captures device identifier, hardware model, OS, registration audit, and operational status (`ACTIVE`, `MAINTENANCE`, `QUARANTINED`, etc.). |
| **`GateDeviceKey`** | `gate_device_keys` | Manages versioned asymmetric cryptographic public keys (Ed25519) for registered devices. Tracks validity intervals (`valid_from`, `valid_to`), revocation flags, and revocation audit justifications, enabling zero-downtime key rotation. |
| **`SyncBatch`** | `sync_batches` | Represents an atomic transmission batch of locally queued offline events uploaded by a gate device upon reconnecting. Contains client-generated `batch_idempotency_key`, sequence numbering, event counts, and synchronization status tracking (`RECEIVED`, `PROCESSING`, `RECONCILED`, `FAILED`). |
| **`GateMovementEvent`** | `gate_movement_events` | Authoritative transactional event record for every physical entry or exit. Captures student, gate, device, device-generated event ID, dynamic QR token JTI, dual timestamps (`device_reported_at` vs `server_authoritative_at`), offline capture flag, and verification lifecycle status. |
| **`MovementVerification`** | `movement_verifications` | Stores verification evidence for each movement event, recording verification method (`ED25519_QR_ONLINE`, `ED25519_QR_OFFLINE`, `GUARD_MANUAL_OVERRIDE`, `BIOMETRIC_FALLBACK`), performing guard ID, cryptographic signature hash, and verification remarks. |
| **`ManualMovementCorrection`** | `manual_movement_corrections` | Authoritative audit record for manual corrections made by wardens (e.g., student slipped past unrecorded during an emergency). Strictly preserves the original event without mutating raw history. |

---

## 3. Enumerations Defined

1. **`GateType`:** `MAIN_ENTRANCE`, `PEDESTRIAN_TURNSTILE`, `VEHICULAR_GATE`, `EMERGENCY_EXIT`, `HOSTEL_BLOCK_GATE`.
2. **`GateDeviceStatus`:** `ACTIVE`, `INACTIVE`, `MAINTENANCE`, `QUARANTINED`, `DECOMMISSIONED`.
3. **`SyncStatus`:** `RECEIVED`, `PROCESSING`, `RECONCILED`, `PARTIALLY_RECONCILED`, `FAILED`.
4. **`MovementType`:** `ENTRY`, `EXIT`.
5. **`EventVerificationStatus`:** `LOCALLY_VERIFIED`, `PENDING_SYNC`, `SERVER_CONFIRMED`, `CONFLICT_REJECTED`, `FLAGGED_MANUAL`.
6. **`VerificationMethod`:** `ED25519_QR_ONLINE`, `ED25519_QR_OFFLINE`, `GUARD_MANUAL_OVERRIDE`, `BIOMETRIC_FALLBACK`.

---

## 4. Key Architectural & Database Integrity Invariants

### 4.1 Replay Protection & Unique Token Nonces
Dynamic QR credentials contain a cryptographically random UUIDv4 (`qr_token_jti`). To enforce single-use across all gates while allowing rejected attempts to be audited, a partial unique index is enforced in PostgreSQL:
```sql
CREATE UNIQUE INDEX "idx_gate_events_unique_jti" 
ON "gate_movement_events"("qr_token_jti") 
WHERE "verification_status" = 'SERVER_CONFIRMED';
```
If two disconnected gates record the same JTI, the first chronological event is confirmed and the second triggers a conflict rejection upon synchronization.

### 4.2 Idempotent Batch Synchronization
Network timeouts during offline queue transmission frequently cause duplicate HTTP requests. Idempotency is enforced at two distinct levels:
1. **Batch Level:** `sync_batches.batch_idempotency_key` has a `UNIQUE` constraint, ensuring a retried batch payload is never processed twice.
2. **Device Event Level:** Compound unique index `(device_id, device_event_id)` ensures individual events within a batch cannot duplicate even across overlapping batch transmissions.

### 4.3 Separation of Clocks & Monotonic Tamper Defense
Every event records:
- `device_reported_at TIMESTAMPTZ NOT NULL`: The timestamp reported by the edge tablet's hardware clock.
- `server_authoritative_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP`: The timestamp assigned by the central ingestion server.
Comparing these timestamps protects against client clock tampering and monotonic rollback.

### 4.4 Manual Correction Immutability
To comply with financial and institutional compliance, `gate_movement_events` records are **never overwritten or mutated**. When a warden adjusts an entry/exit record, an immutable record is created in `manual_movement_corrections`, preserving:
- Foreign key to the unaltered `original_event_id`.
- The `original_movement_type` and `corrected_movement_type`.
- Mandatory `justification_reason` and warden identity.

---

## 5. Additive Migration SQL

An additive migration has been authored and committed to:
[`prisma/migrations/20261108214500_add_gate_movement_models/migration.sql`](file:///C:/Users/TANOOJ/OneDrive/Desktop/Smart%20Hostel/prisma/migrations/20261108214500_add_gate_movement_models/migration.sql)

- Contains table definitions, enum types, indexes, partial unique replay indexes, and foreign keys linking `user_roles.gate_id` to `gates.id`.
- Preserves the previous migration (`20261108212000_init_foundation`) without mutation.
- **Migration Status:** Generated and committed. As PostgreSQL daemon was not active locally, the migration is ready for deployment via `npx prisma migrate deploy` once a live database is connected.

---

## 6. Verification Results

| Quality Check | Executed Command | Result | Verification Notes |
|---|---|---|---|
| **Prisma Schema Validation** | `npx prisma validate` | **PASSED** | Schema at `prisma/schema.prisma` is valid |
| **Prisma Client Generation** | `npx prisma generate` | **PASSED** | Generated `@prisma/client` with 18 total models (11 foundation + 7 gate movement) |
| **TypeScript Strict Checking** | `npm run typecheck` | **PASSED** | `tsc --noEmit` exited 0 with zero errors |
| **Vitest Automated Tests** | `npm test` | **PASSED** | 11/11 tests passing across 3 test suites (`tests/gate-movement-models.test.ts`, `tests/database-foundation.test.ts`, `tests/foundation.test.ts`) |
| **ESLint Verification** | `npm run lint` | **PASSED** | `✔ No ESLint warnings or errors` |
| **Prettier Formatting** | `npm run format:check` | **PASSED** | All matched files adhere to formatting standards |
| **Production Build** | `npx next build` | **PASSED** | Compiled all App Router static routes (`/`, `/_not-found`, `/api/health`) |

---

## 7. Deferred Scope

In compliance with Block 03.2.2 restrictions, the following domains remain deferred to subsequent blocks:
- **Block 03.2.3:** Leave, Permissions & Rule Engine Schema.
- **Block 03.2.4:** Mess Facilities, Meal Schedules & Configurable Reimbursement Schema.
- **Block 03.2.5:** True Double-Entry General Ledger & Accounts Schema.
- **Block 03.2.6:** Notifications, Reporting & Auditing Schema.
