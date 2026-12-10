# HostelFlow — Block 04 Security & Authorization Architecture

**Product:** HostelFlow — Smart Hostel Management Platform  
**Descriptor:** Smart Hostel Management Platform  
**Tagline:** Manage. Monitor. Simplify.  
**Scope:** Phase 04.1 Core Infrastructure, Cryptography & Authorization Guard Enforcement  
**Timezone:** Asia/Kolkata  

---

## 1. Authentication Architecture

### 1.1 Password Hashing Strategy
All user passwords in HostelFlow are hashed using the institutional-grade **PBKDF2-SHA512** algorithm with:
- 100,000 hash iterations.
- 16-byte cryptographically secure random salt generated via `crypto.randomBytes(16)`.
- 64-byte derived key length.
- Standard storage serialization: `$pbkdf2$iterations$salt$hash`.
- Verification via `crypto.timingSafeEqual` to provide absolute defense against side-channel and timing attacks.

### 1.2 JWT Session Management
- **Format:** Base64Url-encoded RFC 7519 JSON Web Tokens signed with HMAC-SHA256 (`HS256`).
- **Secret Management:** Loaded strictly from `JWT_SECRET` environment variable with length validation.
- **Payload Schema:** Contains `userId`, `email`, array of role assignments (including `scopeType`, `hostelId`, and `gateId`), unique token `jti` (UUID v4), issued-at `iat`, and expiration `exp`.
- **Transmission:** Accepted via `Authorization: Bearer <token>` header or HttpOnly, Secure, SameSite=Lax cookie (`hostelflow_session`).

---

## 2. Role-Based Access Control (RBAC) & Scope Enforcement

### 2.1 Role Matrix
HostelFlow recognizes six standard institutional roles:

| Role Code | Description | Default Scope | Key Capabilities |
|---|---|---|---|
| `SUPER_ADMIN` | Institutional Vice Chancellor / Chief Warden | `GLOBAL` | System-wide administrative override, audit queries, policy publication, all domain mutations. |
| `HOSTEL_ADMIN` | Hostel Warden-in-Chief / Property Manager | `HOSTEL` | Hostel hierarchy management, room allocations, staff profile oversight, block-level configurations. |
| `WARDEN` | Hostel Floor / Resident Warden | `HOSTEL` | Leave approval/rejection, permission pass issuance, curfew evaluation, fine assessment/waiver, roll-call oversight. |
| `SECURITY_GUARD` | Campus Gate & Turnstile Security Staff | `GATE` | Online QR scan processing, offline batch sync, emergency roll-call monitoring, manual override logs. |
| `MESS_ADMIN` | Mess Manager / Caterer Supervisor | `HOSTEL` | Mess ID card credential issuance, meal scan redemptions, demand forecasting, attendance aggregation. |
| `STUDENT` | Enrolled Resident Student | `GLOBAL` (Self) | Dynamic QR generation, leave application, Mess ID card request, statement viewing, notification inbox. |

### 2.2 Scope Types & Multi-Hostel Boundary Enforcement
1. **`GLOBAL` Scope:** Grants authority across all hostels, facilities, and campus gates. Reserved for `SUPER_ADMIN` and self-scoped `STUDENT` profiles.
2. **`HOSTEL` Scope:** Restricted strictly to resources where `entity.hostel_id === user.hostelId`. A warden assigned to Cauvery Hostel cannot view or mutate leave requests, fines, or room allocations for Krishna Hostel.
3. **`GATE` Scope:** Restricted strictly to the physical gate where the guard device is registered (`entity.gate_id === user.gateId`).

### 2.3 Student Resource Ownership Checks
A student is strictly prohibited from viewing or modifying another student's profile, financial statement, leave requests, or notifications. Handlers verify `canAccessStudentResource(user, targetStudentUserId, targetHostelId)`:
- Returns `true` if `user.id === targetStudentUserId`.
- Returns `true` if `user` holds administrative roles with matching hostel scope.
- Throws `AppError.forbidden('Access denied to this student profile')` otherwise.

---

## 3. Cryptographic Implementation

### 3.1 Ed25519 Asymmetric Signatures for Dynamic QR Codes
- **Key Pair:** Master Ed25519 signing keypair (`crypto.generateKeyPairSync('ed25519')`).
- **Signature Algorithm:** Pure Ed25519 signing (`crypto.sign(null, payloadBuffer, privateKeyPem)`).
- **Verification:** Fast public key verification (`crypto.verify(null, payloadBuffer, publicKeyPem, signatureBuffer)`).
- **Token Validity:** Dynamic QR codes have a strict 30 to 45 second lifespan (`exp = now + validitySeconds`), preventing screenshot forwarding and credential sharing.
- **Replay Protection:** Every generated QR code contains a unique UUID `jti`. When scanned, `qr_token_jti` is checked against historical events. Replayed JTIs are rejected immediately.

### 3.2 AES-256-GCM Symmetric Encryption
- Used for sensitive student credentials, parent contact details, and offline synchronization payloads.
- 96-bit (12-byte) initialization vector (IV) generated per encryption operation.
- 128-bit authentication tag verification ensures ciphertext integrity and prevents bit-flipping attacks.
- Serialization: `iv:authTag:ciphertext` in lowercase hexadecimal format.

### 3.3 SHA-256 Hashing
- Applied to opaque credential tokens, printed Mess ID QR tokens, report artifact verification, and transaction audit hashes (`crypto.createHash('sha256').update(data).digest('hex')`).

---

## 4. API Security & Guard Middleware

All Next.js API Route Handlers enforce:
1. `requireAuth(request)`: Extracts session token, verifies JWT signature and expiration, queries database to ensure `accountStatus === 'ACTIVE'` and `deletedAt === null`.
2. `requireRole(request, allowedRoles)`: Enforces role authorization check.
3. `requireHostelScope(request, hostelId)`: Enforces multi-hostel data isolation boundary.
4. `requireGateScope(request, gateId)`: Enforces gate device physical boundary.
5. `formatErrorResponse(error)`: Sanitizes stack traces, returns standard JSON error envelopes with HTTP status codes (400, 401, 403, 404, 409, 500).

---

## 5. Audit Trail & Data Redaction

The `AuditService` records an append-only audit log on every state-altering mutation. Sensitive data is automatically redacted before database ingestion:
- Keys redacted: `password`, `passwordHash`, `token`, `tokenHash`, `secret`, `qrSecret`, `apiKey`, `creditCardNumber`, `cvv`.
- Redacted fields are replaced with `"[REDACTED]"`.
- Database-level `BEFORE UPDATE` and `BEFORE DELETE` PostgreSQL triggers prevent tampering with audit rows.
