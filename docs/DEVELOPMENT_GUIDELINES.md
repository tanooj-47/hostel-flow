# HostelFlow — Development Guidelines & Coding Standards

This document outlines the architectural standards, conventions, and engineering practices required for all contributions to **HostelFlow: Smart Hostel Management Platform**.

---

## 1. Naming Conventions

### 1.1 Files & Directories

- **Directories:** `kebab-case` (e.g., `src/modules/gate-movement/`, `src/components/ui/`).
- **React Components:** `PascalCase.tsx` (e.g., `DynamicQrScanner.tsx`, `LeaveApprovalDrawer.tsx`).
- **Utility & Module Files:** `kebab-case.ts` (e.g., `date-utils.ts`, `qr-signer.ts`).
- **Route Handlers:** `route.ts` inside App Router folders (e.g., `src/app/api/v1/auth/qr/route.ts`).
- **Pages & Layouts:** `page.tsx`, `layout.tsx`, `loading.tsx`, `error.tsx` following Next.js App Router conventions.

### 1.2 TypeScript Code Symbols

- **Interfaces & Types:** `PascalCase` (e.g., `GateMovementEvent`, `MessReimbursementPolicy`).
- **Classes:** `PascalCase` (e.g., `AppError`, `ReconciliationEngine`).
- **Functions & Methods:** `camelCase` (e.g., `validateDynamicToken`, `calculateAbsenceRebate`).
- **Variables & Constants:** `camelCase` for scoped variables; `UPPER_SNAKE_CASE` for exported module constants or environment configuration keys (e.g., `MAX_OFFLINE_DURATION_MINUTES`).

---

## 2. Architecture & Module Boundaries

HostelFlow is designed as a **Modular Monolith**. Code must strictly respect domain module boundaries:

### Domain Modules (`src/modules/*`)

- Each module represents a distinct business subdomain:
  - `identity`: User accounts, Ed25519 dynamic QR signing, session management, RBAC.
  - `students`: Student rosters, demographic profiles, guardian contacts.
  - `hostel`: Hostels, blocks, rooms, bed allocations, amenities.
  - `gate-movement`: Turnstile scan ingestion, sync queue processing, reconciliation.
  - `leave`: Leave applications, approval tiers, movement permits.
  - `rules`: Curfew rules, disciplinary records, late penalties.
  - `mess`: Meal planning, dietary rosters, reimbursement rules engine.
  - `finance`: Immutable double-entry financial ledger, student invoices, fine assessments.
  - `reports`: Headcount statistics, audit journals, exportable institutional digests.
  - `notifications`: Push notifications, SMS alerts, automated email broadcasts.

### Module Boundary Rules

1. **No Circular Dependencies:** A module must not import from another module if that module directly or indirectly depends on it.
2. **Public API Exports:** Each module must expose a clean public API via its `index.ts`. Internal implementation details must remain private to that module.
3. **Cross-Module Communication:** Modules should interact via well-defined service interfaces or asynchronous events, avoiding direct database manipulation across foreign domain entities.

---

## 3. TypeScript Practices

1. **Strict Mode Enabled:** `tsconfig.json` enforces `strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true`, and `noImplicitAny: true`.
2. **Avoid `any`:** Never use `any` unless interacting with untyped legacy libraries. Prefer `unknown` combined with type narrowing or Zod schemas.
3. **Explicit Function Return Types:** Publicly exported functions, server actions, and API route handlers must specify explicit return types.
4. **Path Aliases:** Always use `@/` for imports within `src/` (e.g., `import { env } from '@/config/env'`). Avoid nested relative paths like `../../../lib/utils`.

---

## 4. Environment Variables & Central Configuration

1. **Zod Validation:** All environment variables must be declared in `src/config/env.ts` and validated using Zod at application startup.
2. **No Direct `process.env` in Components:** Never read `process.env` directly within UI components or services. Import from `@/config/env` or `@/config/app`.
3. **Client-Side Secret Isolation:** Never prefix secret credentials with `NEXT_PUBLIC_`. Keep server secrets strictly isolated to server contexts.
4. **Template Maintenance:** Any new configuration key must be accompanied by a documented placeholder in `.env.example`.

---

## 5. Error Handling & Logging

### 5.1 Error Standards

- Throw `AppError` subclasses from `@/lib/errors` with standard error codes (`VALIDATION_ERROR`, `NOT_FOUND`, `FORBIDDEN`, `CONFLICT`, etc.).
- Never return raw, unformatted database exceptions or stack traces to HTTP clients.
- Use `formatErrorResponse()` to guarantee standardized JSON error envelopes:

```json
{
  "success": false,
  "error": {
    "code": "CONFLICT",
    "message": "Dynamic QR token has already been consumed"
  }
}
```

### 5.2 Structured Server Logging

- Use the singleton `logger` from `@/lib/logger`.
- Log outputs must be structured JSON format containing ISO timestamps, log level, context domain, and optional payload data.
- Never log plaintext passwords, bearer tokens, or full student PII.

---

## 6. Testing Expectations

1. **Unit Tests:** Pure functions (token signing, calculation provenance hashing, precedence algorithms) require unit tests in `tests/`.
2. **Deterministic Tests:** Tests must not depend on live network connections or unpredictable system times; use test mocks or deterministic fixtures.
3. **Test Tooling:** Use `Vitest` with `jsdom` and `@testing-library/react` for fast, lightweight testing execution.

---

## 7. Git & Version Control Conventions

- **Branch Naming:**
  - `feature/<block>-<short-description>`
  - `fix/<issue-number>-<short-description>`
  - `chore/<description>`
- **Commit Messages:** Follow Conventional Commits:
  - `feat(gate-movement): implement offline sync batch ingestion`
  - `fix(mess): correct double rebate precedence check on departure day`
  - `docs(architecture): update development guidelines`
  - `test(identity): add unit tests for ed25519 token rotation`
