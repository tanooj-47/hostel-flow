# HostelFlow — System Architecture Blueprint (Block 01 Final)
**Product:** HostelFlow — Smart Hostel Management Platform  
**Tagline:** Manage. Monitor. Simplify.  
**Status:** Approved Decisions Incorporated & Verified  
**Scope:** Planning & Technical Blueprint Specification  
**Classification:** Internal Architectural Standard  

---

## Executive Summary & Decision Register

This comprehensive architecture blueprint defines the foundational design of **HostelFlow: Smart Hostel Management Platform** (*Manage. Monitor. Simplify.*). The architecture integrates four approved core product decisions alongside verified architectural recommendations across all subsystems to deliver an enterprise-grade, offline-tolerant, and financially verifiable hostel management platform.

### Architectural Decision Status Matrix

| Decision ID | Domain | Classification | Architectural Impact Summary |
|---|---|---|---|
| **AD-01** | **Dynamic QR Identity** | **APPROVED** | Deprecates static student QRs. Implements asymmetric Ed25519-signed, time-bounded (30s) TOTP-style dynamic tokens containing nonces and encrypted identities to eliminate screenshots, credential sharing, and replay attacks. |
| **AD-02** | **Configurable Mess Reimbursement Engine** | **APPROVED** | Replaces static deduction rules with an academic-year-versioned rules engine supporting both meal-wise deductions and multi-day absence rebates. Features policy precedence hierarchies, calculation provenance trees, double-rebate guards, and immutable financial settlement logs. |
| **AD-03** | **Secure Offline Gate Scanning** | **APPROVED** | Deploys an offline-first sync architecture for turnstiles/guard tablets. Incorporates local encrypted IndexedDB SQLite caches, cached public verification keys, monotonic device clock anomaly detection, multi-master sync queues, and an authoritative asynchronous server reconciliation engine. |
| **AD-04** | **Responsive Web Application / PWA** | **APPROVED** | Standardizes on a unified Progressive Web Application (PWA) built with Next.js/React, TailwindCSS, and Service Workers across Students, Guards, Wardens, Mess Staff, Hostel Admins, and Super Admins, eliminating native mobile app duplication while ensuring offline caching and hardware camera integration. |
| **AD-05** | **Modular Monolith Backend with Prisma ORM** | **APPROVED** | Deploys a unified modular monolith backend utilizing Next.js Server Components / Route Handlers, TypeScript, PostgreSQL, and Prisma ORM, providing strict domain boundaries without distributed microservice operational overhead. |
| **AD-06** | **Role-Based Access Control (RBAC)** | **APPROVED** | Enforces 6 discrete system roles (Student, Security Guard, Warden, Mess Administrator, Hostel Administrator, Super Administrator) strictly verified at the API route layer and database access tiers. |
| **AD-07** | **Immutable Financial Ledger & Auditing** | **APPROVED** | Every financial calculation, rebate credit, fine debit, and manual adjustment writes an append-only cryptographic ledger entry with SHA-256 calculation provenance hashes. |
| **AD-08** | **Transactional Outbox Pattern** | **RECOMMENDED** | Guarantees atomic state persistence and reliable asynchronous event publication to background message queues without distributed two-phase commit transactions. |
| **AD-09** | **Device Registration & Attestation** | **RECOMMENDED** | Enforces hardware-bound asymmetric cryptographic key-pairs for all gate scanning devices to secure offline sync queues and prevent rogue submissions. |
| **AD-10** | **Zero-Knowledge Identity Obfuscation** | **OPTIONAL (Deferred)** | Gate verification of permission status without exposing full student roll number/demographics on the guard viewport. Deferred to V2. |
| **AD-11** | **Biometric Multi-Factor Turnstiles** | **OPTIONAL (Deferred)** | Turnstile hardware integrations (fingerprint / facial recognition) to supplement QR scanning for high-security zones. Deferred to V2. |
| **AD-12** | **Direct Banking / Payment Gateway Settlement**| **OPTIONAL (Deferred)** | Automated NEFT/RTGS disbursals directly to student bank accounts. V1 exports signed financial ledger schedules. Deferred to V2. |

---

## 1. System Architecture & Modular Monolith Topology

HostelFlow adopts a **Modular Monolith Architecture** with domain-driven segregation, separating real-time gate ingestion from asynchronous financial reconciliation and administrative workflows while retaining a unified deployment unit.

```mermaid
flowchart TB
    subgraph Clients["Edge Client Layer (Responsive PWA)"]
        SPWA["Student Viewport<br/>(Dynamic QR, Leave, Ledger)"]
        GPWA["Gate Guard Viewport<br/>(Wasm Scanner, Local Cache, Sync Queue)"]
        WPWA["Warden Viewport<br/>(Approvals, Curfew Desk, Headcount)"]
        MPWA["Mess Manager Viewport<br/>(Headcount, Rebate Audit, Settlement)"]
        APWA["Admin Viewports<br/>(Hostel Admin & Super Admin)"]
    end

    subgraph Edge["Edge Ingress & Security"]
        CDN["Cloudflare Edge CDN / WAF"]
        APIGW["Next.js Route Handlers & Edge Middleware<br/>(RBAC, Rate Limiting, JWT Validation)"]
    end

    subgraph CoreBackend["HostelFlow Modular Monolith Core"]
        AuthMod["Identity & Access Module<br/>(Ed25519 QR Signer, Sessions, RBAC)"]
        GateMod["Gate Ingestion Module<br/>(Sync Batches, Replay Buffer)"]
        ReconMod["Event Reconciliation Engine<br/>(State Sequence, Conflict Arbiter)"]
        LeaveMod["Leave & Movement Engine<br/>(Multi-tier Approval, Curfew Rules)"]
        MessMod["Mess Reimbursement Engine<br/>(Policy Engine, Absence Correlator)"]
        LedgerMod["Financial Ledger Module<br/>(Immutable Log, Provenance, Adjustments)"]
    end

    subgraph Persistence["Persistence & Async Engine"]
        Postgres[(PostgreSQL 16 Primary Cluster<br/>Managed via Prisma ORM)]
        Redis[(Redis 7 Cluster<br/>JTI Nonces, Active Keys, Rate Limits)]
        QueueWorker[(Background Job Workers<br/>Outbox Consumer & Reconciliation)]
    end

    Clients --> CDN --> APIGW
    APIGW --> AuthMod
    APIGW --> GateMod
    APIGW --> LeaveMod
    APIGW --> MessMod
    APIGW --> LedgerMod

    GateMod --> QueueWorker
    QueueWorker --> ReconMod
    ReconMod --> Postgres
    ReconMod --> Redis
    MessMod --> Postgres
    LeaveMod --> Postgres
    AuthMod --> Redis
    AuthMod --> Postgres
    LedgerMod --> Postgres
```

### Role-Based Access Control (RBAC) Hierarchy

HostelFlow enforces strict separation of concerns across 6 roles:
1. **Student:** Generates dynamic QRs, submits leave requests, views room allocation, tracks mess billing and approved rebates.
2. **Security Guard:** Operates turnstile/tablet scanning PWA, verifies passes offline/online, logs manual visitor/student overrides.
3. **Warden:** Approves leaves, resolves gate movement conflicts, oversees block curfew discipline, adjusts mess charges with audit logs.
4. **Mess Administrator:** Manages meal schedules, monitors live consumption rosters, configures mess billing policies, runs monthly rebate batches.
5. **Hostel Administrator:** Manages room inventory, fee structures, block allocation, staff assignments, institutional reporting.
6. **Super Administrator:** System-wide tenant orchestration, device registration/revocation, cryptographic key rollover, security audits.

---

## 2. Module Dependency & Interaction Flow

```mermaid
graph TD
    Identity[Identity & Access Module] -->|Public Key Distribution| GateSync[Gate Ingestion & Sync Module]
    Identity -->|User Context & RBAC Permissions| Leave[Leave & Movement Module]
    Identity -->|Admin Privileges| MessPolicy[Mess Policy Config Module]
    Leave -->|Approved Leave Calendars| GateSync
    Leave -->|Verified Absence Intervals| MessReimburse[Mess Reimbursement Engine]
    GateSync -->|Raw Movement Batches| Recon[Reconciliation Engine]
    Recon -->|Physical Exit/Entry Confirmation| Leave
    Recon -->|Physical Gate Evidence| MessReimburse
    MessPolicy -->|Policy Rules & Formulas| MessReimburse
    MessReimburse -->|Calculated Rebates| Ledger[Financial Ledger Module]
    Ledger -->|Audit Trail & Disbursals| Audit[Audit & Compliance Desk]
```

---

## 3. Decision A: Dynamic QR Identity Architecture

### 3.1 Token Design & Cryptographic Signing
Static student QR codes are susceptible to screenshot sharing, impersonation, and printing. HostelFlow dynamic credentials utilize an **Ephemerally Signed Nonce Token (ESNT)**.

#### Token Payload Structure (Compact Binary JSON / CBOR encoded as Base64URL)
```json
{
  "ver": 1,
  "jti": "d3b07384-d113-4f9e-b83c-1b6a22f37809",
  "sub_enc": "U2FsdGVkX1+...encrypted_student_uuid...",
  "iss_ts": 1794220800,
  "exp_ts": 1794220830,
  "n_seq": 8492,
  "scope": "GATE_PASS",
  "sig": "MEQCID7...64_byte_ed25519_signature..."
}
```
* **Signing Algorithm:** Asymmetric **Ed25519** (pure Edwards-curve Digital Signature Algorithm). Ed25519 produces compact 64-byte signatures and requires minimal CPU cycles for verification, running smoothly inside browser WebAssembly/WebCrypto on low-end guard tablets.
* **Student Identity Privacy (`sub_enc`):** The student ID is encrypted via AES-GCM-256 using an application-wide daily rotating key known to the gate devices and servers. The raw QR string exposes zero PII if photographed by bystander cameras.
* **Expiration Window:** Hard expiration set to **30 seconds**. A dynamic countdown animation and visual anti-screenshot watermark are displayed on the PWA.
* **Nonce & Sequence (`jti`, `n_seq`):** A cryptographically random UUIDv4 (`jti`) combined with a strictly incrementing sequence counter per student.

### 3.2 Token Refresh & Verification Lifecycle

```mermaid
sequenceDiagram
    autonumber
    actor S as Student PWA
    participant Auth as Identity Service
    participant R as Redis Nonce Cache
    actor G as Guard PWA Scanner
    participant DB as Central Database (PostgreSQL)

    S->>Auth: Request Dynamic QR (Client Session Bearer)
    Auth->>Auth: Generate Ed25519 Signed Token (30s TTL, Unique JTI)
    Auth->>R: Store active JTI (Key: `qr:issued:<jti>`, TTL: 60s)
    Auth-->>S: Return Token Payload & Next Seed
    S->>S: Render Animated Dynamic QR with Expiration Ring

    Note over S,G: Guard Scans Code at Gate Terminal
    G->>G: Verify Ed25519 Signature against Cached Public Key
    G->>G: Check Local Time Window: (iss_ts <= current_time <= exp_ts + clock_skew)
    G->>G: Check Device Replay Cache (Bloom Filter + IndexedDB JTI)
    alt Scan is Valid Online
        G->>Auth: Submit Gate Scan Event (Scan Payload + Device Signature)
        Auth->>R: Atomically check and consume JTI via Redis SETNX
        alt JTI Already Consumed
            Auth-->>G: REJECT: Token Replayed / Already Used
        else JTI Fresh
            Auth->>DB: Record Movement Event
            Auth-->>G: ACCEPT: Student Authorized (Green Screen + Audio Chime)
        end
    end
```

### 3.3 Online vs. Offline Verification Matrix

| Verification Attribute | Online Scenario | Offline Gate Scenario (Disconnected Gate) |
|---|---|---|
| **Signature Validation** | Real-time verification against server key store. | Verified locally using Ed25519 public key cached in IndexedDB. |
| **Expiration Check** | Verified against authoritative NTP-synchronized server clock. | Verified against device clock, guarded by monotonic skew detectors. |
| **Replay Protection** | Immediate global single-use enforcement via atomic Redis `SETNX`. | Local single-use enforcement within that specific device's SQLite/IndexedDB store. |
| **Identity Resolution** | Decrypted on server; full student profile fetched from PostgreSQL. | Decrypted locally using cached daily operational secret; photo displayed from local student roster cache. |
| **Movement Authorization**| Dynamic verification of hostel fees, disciplinary holds, curfew, and leave status. | Evaluated against cached eligibility snapshot (updated during last online sync). |

---

## 4. Decision B: Configurable Mess Reimbursement Engine

Hostel messes operate on diverse financial models across institutions:
1. **Meal-Wise Deductions:** Fine-grained billing where missing breakfast, lunch, snacks, or dinner results in specific per-meal rebates.
2. **Full-Day Absence Reimbursements:** Fixed daily rate rebates applied only when a student is absent for continuous 24-hour periods (e.g., minimum consecutive threshold of $\ge 2$ full days).

### 4.1 Policy Precedence Hierarchy & Overlap Elimination

To prevent double reimbursement when meal-wise and full-day policies coexist, the engine enforces a strict **Deterministic Policy Precedence Hierarchy**:

```mermaid
flowchart TD
    Start([Evaluate Student Billing Cycle]) --> FetchAbsence[Aggregate Physical Gate Movements & Approved Leaves]
    FetchAbsence --> IdentifyGaps[Determine Contiguous Absence Windows]
    IdentifyGaps --> RuleCheck{Is Full-Day Absence Policy Active & Met?}
    
    RuleCheck -- "Yes: Duration >= Min Consecutive Days" --> ApplyFullDay[Apply Full-Day Rebate Rate: Daily Fixed Rate * Days]
    RuleCheck -- "No: Duration < Threshold" --> ApplyMealWise[Fall Back to Meal-Wise Rebate]

    ApplyMealWise --> MealLoop[For each unconsumed meal slot during approved absence]
    MealLoop --> DeductMeal[Credit meal rate per policy tier]
    
    ApplyFullDay --> GuardOverlap[Double-Reimbursement Guard Check: Suppress Individual Meals]
    ApplyMealWise --> GuardOverlap
    
    GuardOverlap --> LedgerWrite[Create Immutable Ledger Line Item with Provenance Hash]
    LedgerWrite --> End([Settlement Finalized])
```

#### Deterministic Policy Precedence Rules
1. **Precedence Tier 1 (Full-Day Dominance):** If an approved leave interval qualifies for a full-day rebate (e.g., absent for 3 consecutive days where the policy threshold is $\ge 2$ days), the **Full-Day Policy supersedes meal-wise deductions** for that entire calendar interval. All meal slots falling within those calendar dates are marked `CONSUMED_BY_FULL_DAY_REBATE` to block individual meal-level claims.
2. **Precedence Tier 2 (Meal-Wise Residuals):** Days of departure and return that do not constitute a full 24-hour absence window (e.g., student leaves at 2:00 PM on Friday and returns at 7:00 PM on Sunday) are evaluated individually meal-by-meal (e.g., Friday Dinner, Sunday Breakfast, Sunday Lunch).
3. **Precedence Tier 3 (Physical Movement Cross-Verification):** Absence claims are valid only if an approved leave record correlates with **verified gate exit and entry timestamps** recorded by the Gate Module. If an approved leave exists but gate records prove the student never departed the hostel, reimbursement is automatically denied and flagged for warden review.

### 4.2 Reimbursement & Ledger Prisma Schema Models

```prisma
// Prisma Schema Representation for Mess & Financial Modules

model MessPolicy {
  id                         String   @id @default(uuid())
  academicYear               String   @map("academic_year") // e.g., "2026-2027"
  hostelBlockId              String?  @map("hostel_block_id")
  policyName                 String   @map("policy_name")
  version                    Int      @default(1)
  effectiveFrom              DateTime @map("effective_from") @db.Date
  effectiveTo                DateTime @map("effective_to") @db.Date
  calculationBasis           String   @map("calculation_basis") // 'FULL_DAY_DOMINANT', 'MEAL_WISE_ONLY', 'HYBRID'
  minConsecutiveAbsenceDays  Int      @default(2) @map("min_consecutive_absence_days")
  fullDayRate                Decimal  @default(0.00) @map("full_day_rate") @db.Decimal(10, 2)
  breakfastRebateRate        Decimal  @default(0.00) @map("breakfast_rebate_rate") @db.Decimal(10, 2)
  lunchRebateRate            Decimal  @default(0.00) @map("lunch_rebate_rate") @db.Decimal(10, 2)
  snacksRebateRate           Decimal  @default(0.00) @map("snacks_rebate_rate") @db.Decimal(10, 2)
  dinnerRebateRate           Decimal  @default(0.00) @map("dinner_rebate_rate") @db.Decimal(10, 2)
  requireGateExitVerification Boolean @default(true) @map("require_gate_exit_verification")
  createdAt                  DateTime @default(now()) @map("created_at")
  updatedAt                  DateTime @updatedAt @map("updated_at")

  reimbursements MessReimbursement[]

  @@unique([academicYear, hostelBlockId, version], name: "unique_policy_version")
  @@map("mess_policies")
}

model MessReimbursement {
  id                    String      @id @default(uuid())
  studentId             String      @map("student_id")
  policyId              String      @map("policy_id")
  billingCycle          String      @map("billing_cycle") // e.g., "2026-OCTOBER"
  leaveId               String?     @map("leave_id")
  claimType             String      @map("claim_type") // 'FULL_DAY', 'MEAL_WISE', 'MANUAL_ADJUSTMENT'
  periodStart           DateTime    @map("period_start")
  periodEnd             DateTime    @map("period_end")
  unitsCredited         Decimal     @map("units_credited") @db.Decimal(5, 2)
  unitRate              Decimal     @map("unit_rate") @db.Decimal(10, 2)
  totalAmount           Decimal     @map("total_amount") @db.Decimal(10, 2)
  calculationProvenance Json        @map("calculation_provenance") // Parameters, leave dates, gate IDs
  auditHash             String      @map("audit_hash") // SHA-256 (prev_hash + student_id + total_amount)
  status                String      @default("CALCULATED") @map("status") // 'CALCULATED', 'DISBURSED', 'VOIDED'
  createdAt             DateTime    @default(now()) @map("created_at")

  policy      MessPolicy                  @relation(fields: [policyId], references: [id])
  student     Student                     @relation(fields: [studentId], references: [id])
  adjustments ReimbursementAdjustment[]

  @@index([studentId, billingCycle])
  @@map("mess_reimbursements")
}

model ReimbursementAdjustment {
  id                String            @id @default(uuid())
  reimbursementId   String            @map("reimbursement_id")
  adjustedByUserId  String            @map("adjusted_by_user_id")
  previousAmount    Decimal           @map("previous_amount") @db.Decimal(10, 2)
  adjustedAmount    Decimal           @map("adjusted_amount") @db.Decimal(10, 2)
  reason            String            @db.Text
  createdAt         DateTime          @default(now()) @map("created_at")

  reimbursement MessReimbursement @relation(fields: [reimbursementId], references: [id])

  @@map("reimbursement_adjustments")
}
```

---

## 5. Decision C: Secure Offline Gate Scanning Architecture

### 5.1 The Disconnected Gate Reality & Hard Limits

In real-world campus operations, network drops, cellular dead zones, or server maintenance periods are standard operating conditions. The gate scanning system must sustain continuous turnstile passenger throughput without halting.

> [!CAUTION]
> **Fundamental Distributed Systems Limit:** Global single-use token enforcement across multiple physically disconnected gates without an active network path is **theoretically impossible** (CAP theorem / Two Generals' Problem). If Student $S$ presents dynamic token $T$ at disconnected Gate 1, and simultaneously passes a screenshot or proxy clone to Student $S_2$ at disconnected Gate 2, both gates will independently verify the cryptographic signature and permit passage.
>
> **HostelFlow Pragmatic Safeguards:**
> 1. **Ultra-Short Validity (30 Seconds):** The physical latency required to transfer and scan a token at a secondary campus gate within 30s significantly reduces the exploit window.
> 2. **Directional Pass State Rules:** An internal state machine asserts physical directionality (In vs. Out). If Gate 1 records an Exit and Gate 2 records an Exit 10 seconds later, the backend reconciliation engine flags this as a **Critical Fraud Conflict**, triggers warden alerts, and suspends the student's dynamic credential issuance pending disciplinary review.
> 3. **Maximum Offline Duration:** Gate devices are permitted to operate offline for a maximum configurable time window ($T_{\max} = 120\text{ minutes}$). Beyond this threshold, the device refuses automatic green-light grants and transitions to **Guarded Manual Inspection Mode**.
> 4. **Stale Cache Quarantine:** If the student status cache exceeds its TTL (e.g., 24 hours), unlisted students fail closed and must be verified by guard override.

### 5.2 Offline Synchronization & Storage Topology

```mermaid
flowchart LR
    subgraph GateDevice["Gate PWA (Mobile/Tablet)"]
        Cam[Camera Feed] --> Scanner[Wasm QR Reader]
        Scanner --> CryptoEngine[Ed25519 Wasm Verifier]
        CryptoEngine --> LocalDB[(Encrypted IndexedDB<br/>SQLite via OPFS)]
        LocalDB --> OutboxQ[Offline Event Queue]
        OutboxQ --> SyncMgr[Sync Manager Worker]
    end

    subgraph CentralServer["HostelFlow Monolith Engine"]
        Ingest[Sync Batch Ingest API]
        ReconEngine[Reconciliation & Anti-Replay Svc]
        MasterDB[(Primary PostgreSQL)]
    end

    SyncMgr -- "HTTPS Batch Push (When Online)" --> Ingest
    Ingest --> ReconEngine
    ReconEngine --> MasterDB
    ReconEngine -- "Return Batch Acknowledgement & New Cache Deltas" --> SyncMgr
```

### 5.3 Event Data Model & Monotonic Clock Safeguards

Device clocks can drift or be intentionally set back by rogue operators to allow expired credentials to pass. 

#### Device Clock Protections
1. **Separation of Timestamps:** The database records both `device_reported_at` and `server_authoritative_at`.
2. **Local Monotonic Skew Counter:** The PWA tracks high-resolution hardware timers (`performance.now()`) alongside the system clock. If the device wall clock jumps backwards while processing offline scans, the local database triggers a `CLOCK_TAMPER_LOCKOUT`.
3. **Heartbeat Skew Verification:** Every sync heartbeat compares server time with device time; if drift exceeds $\pm 60\text{ seconds}$, sync fails and forces time resynchronization.

#### Prisma Model: Gate Movement Events
```prisma
model GateMovementEvent {
  id                    String    @id // Client-generated UUID (Idempotency key)
  deviceId              String    @map("device_id")
  studentId             String    @map("student_id")
  movementType          String    @map("movement_type") // 'ENTRY', 'EXIT'
  qrTokenJti            String    @map("qr_token_jti")
  deviceReportedAt      DateTime  @map("device_reported_at")
  serverAuthoritativeAt DateTime  @default(now()) @map("server_authoritative_at")
  verificationStatus    String    @map("verification_status") 
  // 'LOCALLY_VERIFIED', 'PENDING_SYNC', 'SERVER_CONFIRMED', 'CONFLICT_REJECTED', 'FLAGGED_MANUAL'
  syncBatchId           String?   @map("sync_batch_id")
  reconciliationNotes   String?   @map("reconciliation_notes") @db.Text
  createdAt             DateTime  @default(now()) @map("created_at")

  device  GateDevice @relation(fields: [deviceId], references: [deviceId])
  student Student    @relation(fields: [studentId], references: [id])

  @@index([qrTokenJti])
  @@index([studentId, deviceReportedAt])
  @@map("gate_movement_events")
}

model GateDevice {
  deviceId       String              @id @map("device_id")
  locationName   String              @map("location_name")
  publicKey      String              @map("public_key") @db.Text
  isActive       Boolean             @default(true) @map("is_active")
  lastHeartbeat  DateTime?           @map("last_heartbeat")
  createdAt      DateTime            @default(now()) @map("created_at")

  events         GateMovementEvent[]

  @@map("gate_devices")
}
```

### 5.4 Reconciliation Engine State Machine

When a batch of events is uploaded from a previously disconnected gate:

```mermaid
stateDiagram-v2
    [*] --> Ingested: Batch Uploaded via API
    Ingested --> BatchDeduplicated: Check Event UUID against Database
    BatchDeduplicated --> JTIReplayCheck: Verify JTI across All Gate Submissions
    
    JTIReplayCheck --> ConflictFound: JTI already consumed by another gate
    ConflictFound --> FlaggedForInvestigation: Mark event CONFLICT_REJECTED & Alert Warden
    
    JTIReplayCheck --> SequenceCheck: JTI Unique
    SequenceCheck --> DirectionalIntegrity: Verify Last Known Location
    
    DirectionalIntegrity --> StateAnomaly: Double Exit or Double Entry
    StateAnomaly --> FlaggedForInvestigation: Record warning but honor guard decision
    
    DirectionalIntegrity --> ServerConfirmed: Valid Sequence
    ServerConfirmed --> UpdateRoster: Update In/Out Building State
    UpdateRoster --> [*]
```

---

## 6. Decision D: Responsive Web Application (PWA) Architecture

HostelFlow standardizes on a **Single Codebase Responsive PWA** delivering dedicated responsive viewports tailored to each persona, avoiding native app maintenance overhead.

```mermaid
graph TD
    PWA[HostelFlow Unified PWA Next.js Shell]
    
    subgraph Views["Role-Based Adaptive Viewports"]
        SV[Student Viewport: Mobile-First Touch UI]
        GV[Guard Viewport: High-Speed Scanning & Audio Feedback]
        WV[Warden Viewport: Tablet/Desktop Command Center]
        MV[Mess Viewport: Tablet Roster & Settlement Reports]
        AV[Admin Viewport: Desktop Configuration Desk]
    end

    subgraph ServiceWorker["Workbox Service Worker Tier"]
        SWCache[App Shell Cache: HTML/CSS/JS]
        SWData[Dynamic API Data Cache: SWR Strategy]
        SWCamera[HTML5 BarcodeDetector / WebAssembly ZXing Engine]
        SWBackground[BackgroundSync Manager]
    end

    PWA --> Views
    Views --> ServiceWorker
```

### 6.1 Role-Specific Interface Capabilities

| Interface Module | Target Form Factor | Key Capabilities & Offline Requirements |
|---|---|---|
| **Student Portal** | Mobile (iOS / Android browsers) | Installable via Web App Manifest. Offline display of cached emergency passes. Client-side TOTP animation for the dynamic QR generator. Push notification subscriptions for leave approvals. |
| **Guard Gate Interface** | Rugged Android Tablet / Handheld | Continuous camera stream using native `BarcodeDetector` API with Wasm fallback. Large visual indicators (Full green screen for pass, red for denial, loud audio chime). Instantaneous local verification ($\le 120\text{ms}$). Queue badge showing pending sync count (e.g., `42 Events Stored Offline`). |
| **Warden Dashboard** | Responsive Desktop / Tablet | Live headcount matrix, curfew violation counters, emergency lockouts, leave authorization drawer, conflict reconciliation desk. |
| **Mess Administration** | Responsive Desktop / Tablet | Meal headcount predictions, real-time consumption logging, rebate configuration matrix, year-end student settlement approval. |
| **Hostel & Super Admin**| Responsive Desktop | Room allocations, fee master records, gate device attestation management, cryptographic key rotation. |

### 6.2 Service Worker & Local Storage Security Topology
- **Cache Storage API:** Stores immutable application assets, layout bundles, audio chimes, and theme assets for instant, connectionless boot.
- **IndexedDB via Dexie.js / Origin Private File System (OPFS):**
  - `offline_students`: Local cache of active student profiles (ID, hash of photo, roll number, permission flag).
  - `pending_movements`: FIFO transaction queue storing gate scans awaiting upload.
  - `verification_keys`: Public Ed25519 signing keys with validity timestamps.
- **Background Sync API (`sync` event):** Automatically detects network restoration and dispatches pending gate scan queues silently in the background.
- **Client Storage Encryption:** Sensitive local tables in IndexedDB are encrypted using AES-GCM-256 with keys stored in non-extractable WebCrypto keystores bound to the authenticated guard session.

---

## 7. Additional Technical Requirements Evaluation

| Architectural Element | Implementation Phase | Technical Justification |
|---|---|---|
| **QR Credential Issuance & Revocation** | **Initial Version (V1)** | Mandatory. Students with disciplinary suspensions or revoked leaves must have their ability to generate valid tokens terminated immediately. Handled via server-side session kill and public key version bumping. |
| **Device Registration & Attestation** | **Initial Version (V1)** | Mandatory. Prevents rogue browser instances from calling gate sync endpoints. Gates must register with public-key client certificates or hardware-backed WebAuthn device credentials during setup. |
| **Idempotency Keys & Batch Sync** | **Initial Version (V1)** | Mandatory. Flaky cell networks cause HTTP connection timeouts. Clients must submit batches with unique client-generated UUIDs so retried network packets do not duplicate movement records. |
| **Event Reconciliation Service** | **Initial Version (V1)** | Mandatory. Asynchronous background queue consumer required to reconcile out-of-order and offline-queued events against the master movement timeline. |
| **Reimbursement Policy Version Snapshots** | **Initial Version (V1)** | Mandatory. Financial calculations must be auditable against the exact policy version in effect on the date of the leave, regardless of subsequent policy modifications. |
| **Transactional Outbox Pattern** | **Initial Version (V1)** | Mandatory. Prevents dual-write inconsistencies between the core database and message queue during high-throughput gate movement spikes. |
| **Calculation Provenance Trees** | **Initial Version (V1)** | Mandatory. Each line-item reimbursement must store the JSON graph of evaluated leaves, matched gate events, and policy constants to eliminate financial disputes. |
| **Financial Adjustment Records** | **Initial Version (V1)** | Mandatory. Wardens and accountants require auditable workflows to adjust calculations manually with recorded justifications. |
| **Zero-Knowledge Status Tokens** | **Deferred (V2)** | Advanced privacy feature; can be safely deferred until V1 establishes baseline operational stability. |
| **Automated Bank Gateway Disbursal** | **Deferred (V2)** | Year-end settlements can initially export signed CSV/NEFT formats for administrative ledger entry prior to full banking API integration. |

---

## 8. Database Entity Relationship Model (ERD)

```mermaid
erDiagram
    STUDENTS ||--o{ DYNAMIC_QR_SEEDS : has
    STUDENTS ||--o{ GATE_MOVEMENT_EVENTS : performs
    STUDENTS ||--o{ LEAVE_REQUESTS : submits
    STUDENTS ||--o{ MESS_REIMBURSEMENTS : receives
    
    GATE_DEVICES ||--o{ GATE_MOVEMENT_EVENTS : records
    GATE_DEVICES ||--o{ SYNC_BATCHES : uploads
    
    MESS_POLICIES ||--o{ MESS_REIMBURSEMENTS : governs
    LEAVE_REQUESTS ||--o{ MESS_REIMBURSEMENTS : justifies
    MESS_REIMBURSEMENTS ||--o{ REIMBURSEMENT_ADJUSTMENTS : audit_modified

    STUDENTS {
        string id PK
        string rollNumber UK
        string fullName
        string roomId
        string status
        string currentLocationState
    }

    GATE_DEVICES {
        string deviceId PK
        string locationName
        string publicKey
        boolean isActive
        timestamp lastHeartbeat
    }

    GATE_MOVEMENT_EVENTS {
        string id PK
        string deviceId FK
        string studentId FK
        string movementType
        string qrTokenJti
        timestamp deviceReportedAt
        timestamp serverAuthoritativeAt
        string verificationStatus
    }

    MESS_POLICIES {
        string id PK
        string academicYear
        int version
        string calculationBasis
        decimal fullDayRate
        decimal mealRate
        date effectiveFrom
        date effectiveTo
    }

    MESS_REIMBURSEMENTS {
        string id PK
        string studentId FK
        string policyId FK
        string leaveId FK
        string claimType
        decimal totalAmount
        json calculationProvenance
        string auditHash
    }
```

---

## 9. API Endpoint Blueprint

### 9.1 Dynamic Identity Endpoints
* `POST /api/v1/auth/qr/generate`
  * **Role:** Student
  * **Description:** Generates an Ed25519-signed ephemeral dynamic QR code (30s lifetime).
  * **Response:** `{ "token": "...", "expires_at": 1794220830, "refresh_interval_ms": 25000 }`
* `POST /api/v1/auth/qr/revoke`
  * **Role:** Hostel Admin / Warden / Super Admin
  * **Description:** Invalidates dynamic token seeds for a compromised account or disciplinary action.

### 9.2 Gate Scanning & Offline Synchronization Endpoints
* `POST /api/v1/gate/sync-batch`
  * **Role:** Registered Gate Device
  * **Headers:** `X-Device-ID`, `X-Device-Signature`, `X-Idempotency-Key`
  * **Request Body:**
    ```json
    {
      "batch_id": "a6c230e5-7945-4203-911f-5066c071d1e4",
      "device_timestamp": "2026-11-08T11:45:00Z",
      "events": [
        {
          "event_id": "93f4e3c1-b0e9-4e76-8c4d-965824c08e56",
          "jti": "d3b07384-d113-4f9e-b83c-1b6a22f37809",
          "student_id": "550e8400-e29b-41d4-a716-446655440000",
          "movement_type": "EXIT",
          "device_recorded_at": "2026-11-08T11:42:15Z",
          "local_verification_flags": ["SIGNATURE_VALID", "OFFLINE_CACHE_HIT"]
        }
      ]
    }
    ```
  * **Response:** Returns confirmed UUIDs and conflict alerts.
* `GET /api/v1/gate/roster-delta`
  * **Role:** Registered Gate Device
  * **Description:** Fetches differential updates of active students, banned IDs, and public keys since the last synchronization epoch.

### 9.3 Mess Policy & Reimbursement Endpoints
* `POST /api/v1/mess/policies`
  * **Role:** Mess Administrator / Hostel Admin
  * **Description:** Creates or versions a reimbursement policy for an academic year.
* `POST /api/v1/mess/reimbursements/calculate-cycle`
  * **Role:** Mess Administrator / Super Admin
  * **Description:** Executes batch evaluation of approved leaves and gate movements against active policies for a billing period.
* `POST /api/v1/mess/reimbursements/:id/adjust`
  * **Role:** Warden / Hostel Admin
  * **Description:** Submits a manual credit/debit adjustment with audit justifications.

---

## 10. Required Test Scenarios & Edge Cases

| Scenario ID | Test Condition | Expected System Behavior |
|---|---|---|
| **TS-01** | **Expired QR Code** | Guard scanner evaluates `exp_ts < current_time`. Token is rejected locally with an `EXPIRED_CREDENTIAL` audio/visual warning; no passage allowed. |
| **TS-02** | **Reused QR Code** | Guard scanner checks local IndexedDB JTI cache. If JTI exists, rejection is immediate (`DUPLICATE_SCAN_REJECTED`). Online scanner confirms rejection via Redis `SETNX`. |
| **TS-03** | **Simultaneous Dual Gate Scan** | Two guards at connected gates scan identical QR within 1 second. First API request consumes Redis key; second request fails atomically with `409 Conflict`. |
| **TS-04** | **Entry Attempt While Inside** | System detects `current_location_state == 'INSIDE'`. Scanner triggers a `SEQUENCE_ANOMALY` prompt. Guard can manually override if student slipped in unrecorded. |
| **TS-05** | **Exit Attempt While Outside** | System detects `current_location_state == 'OUTSIDE'`. Scanner flags `UNRECORDED_ENTRY_WARNING`; guard validates identity and logs corrective event. |
| **TS-06** | **Network Disconnect Mid-Scan** | PWA gracefully switches to offline mode. Scan is verified via local public key, written to encrypted IndexedDB queue, and badged as `PENDING_SYNC`. |
| **TS-07** | **Multiple Scans While Offline** | All scans are cryptographically verified locally and queued monotonically in IndexedDB. Local UI displays real-time counter of uncommitted scans. |
| **TS-08** | **Disconnected Conflicting Movements**| Disconnected Gate A logs Exit; Disconnected Gate B logs Exit 2 minutes later. On batch sync, server detects duplicate exit, commits first chronological event, flags second event as `CONFLICT_REJECTED`, and files an audit incident. |
| **TS-09** | **Device Clock Manipulation** | Device clock is manually rolled back 2 hours. Monotonic hardware timer detects discrepancy (`performance.now()` vs system time), locks the app, and alerts the operator to reconnect to the network. |
| **TS-10** | **Offline Cache Expiration** | Gate operates offline longer than $T_{\max} = 120\text{ minutes}$. Device blocks automated approvals and requires the guard to verify passes via fallback manual inspection. |
| **TS-11** | **Sync Interrupted Mid-Stream** | Network drops after server processes 20 of 50 batch events. Unacknowledged 30 events remain in device queue. On retry, server idempotency skips the first 20 and processes the remaining 30 without duplication. |
| **TS-12** | **Duplicate Sync Request** | Gate retransmits an entire sync batch due to a client timeout. Server checks `batch_id` and unique `event_id` records, returns `200 OK` with existing confirmation receipts without creating duplicate movement rows. |
| **TS-13** | **Full-Day & Meal Overlap** | Student has an approved leave of 4 days. System applies full-day rebate rate. Individual meal deductions during those 4 days are suppressed, preventing double reimbursement. |
| **TS-14** | **Mid-Year Policy Change** | Policy v1 is updated to Policy v2 in November. Absences in October calculate against v1 rules; absences in November calculate against v2 rules. Provenance trees reference their respective policy IDs. |
| **TS-15** | **Financial Settlement Retry**| A network or worker failure interrupts the final billing settlement. Retrying the job uses deterministic idempotency hashes (`student_id + billing_cycle`) to safely resume without duplicate credit postings. |

---

## 11. Security & Compliance Architecture

### 11.1 Threat Modeling & Countermeasure Matrix
* **Threat 1: QR Screenshot Sharing:** Mitigated by 30-second Ed25519 token rotation combined with active screen animations in the PWA that guards visually verify.
* **Threat 2: Rogue Turnstile Impersonation:** Mitigated by mutual client certificate validation / WebAuthn hardware device attestation during sync batch ingestion.
* **Threat 3: Tampering with IndexedDB Local Stores:** Client databases on shared guard tablets are encrypted using AES-GCM-256 with keys stored in non-extractable WebCrypto keystores bound to the guard's login session.
* **Threat 4: Denial of Service via Flooded Gate Batches:** Rate limiting on the API gateway restricts sync submissions per device ID to a maximum of 1 batch per 5 seconds.

---

## 12. Revised Development Roadmap

```mermaid
gantt
    title HostelFlow Revised Implementation Roadmap
    dateFormat  YYYY-MM-DD
    section Phase 1: Core Foundation
    PWA Application Shell & Workbox SW Setup :2026-11-15, 14d
    Ed25519 Dynamic QR Engine & Key Service  :2026-11-25, 14d
    PostgreSQL & Prisma Schema Foundation    :2026-12-01, 10d
    section Phase 2: Offline Gate System
    Local IndexedDB & Wasm Verifier Engine   :2026-12-10, 16d
    Sync Batch Protocol & Idempotency Layer  :2026-12-20, 14d
    Reconciliation Engine & Conflict Arbiter :2027-01-05, 18d
    section Phase 3: Mess Reimbursement
    Configurable Mess Policy Matrix Engine   :2027-01-20, 15d
    Absence & Gate Correlator Service        :2027-02-01, 14d
    Settlement Ledger & Adjustment Auditing  :2027-02-12, 12d
    section Phase 4: Hardening & Testing
    Multi-Gate Conflict Simulation Testing   :2027-02-25, 15d
    Field Pilot & Disconnected Gate Drills   :2027-03-10, 20d
```

---

## 13. Remaining Unresolved Questions

1. **Biometric Dual-Verification for Curfew Violations:** For high-security hostels, should gate guards be prompted to capture a secondary live photo or biometric verification if an entry occurs after a hard curfew threshold (e.g., past 11:00 PM)?
2. **Offline Photo Asset Footprint:** In hostels with 5,000+ residents, storing compressed student identification photos locally in IndexedDB for visual guard inspection requires approximately 100MB–150MB of storage. We need to determine if target guard devices have sufficient storage quotas allocated to the browser profile.
3. **Automated vs. Manual Settlement Window:** Should monthly mess reimbursement credits automatically offset the subsequent month's mess billing invoice, or should they be held in an escrow ledger pending administrative sign-off?
