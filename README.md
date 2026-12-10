# HostelFlow — Smart Hostel Management Platform

**Tagline:** Manage. Monitor. Simplify.  
**Version:** 0.1.0 (Block 02.1 Repository Foundation)

---

## 1. Project Overview

**HostelFlow** is an enterprise-grade hostel management platform designed for universities, colleges, and residential academic institutions. Built as a high-performance **modular monolith**, HostelFlow delivers zero-downtime offline gate operations, dynamic time-bound QR authentication, and verifiable financial automation for hostel messes and student accounts.

### Architectural Core Pillars

- **Dynamic QR Identity:** Cryptographically signed (Ed25519), 30-second expiring QR credentials with local TOTP animation, encrypted student identities, and strict replay nonces.
- **Configurable Mess Reimbursement Engine:** Academic-year policy engine providing both full-day absence rebates and meal-wise deductions with deterministic precedence rules and immutable calculation provenance.
- **Secure Offline Gate Scanning:** Offline-first turnstile operations with local IndexedDB queuing, cached public verification keys, monotonic device clock anomaly detection, and asynchronous reconciliation.
- **Unified Progressive Web App (PWA):** Responsive Next.js App Router shell tailored for Students, Security Guards, Wardens, Mess Staff, and Institutional Administrators.

---

## 2. Technology Stack

- **Framework:** [Next.js 14 (App Router)](https://nextjs.org/)
- **Language:** [TypeScript 5 (Strict Mode)](https://www.typescriptlang.org/)
- **UI & Styling:** [React 18](https://react.dev/), [Tailwind CSS 3](https://tailwindcss.com/), [Lucide React](https://lucide.dev/)
- **Database & ORM:** [PostgreSQL 16](https://www.postgresql.org/), [Prisma ORM 5](https://www.prisma.io/)
- **Cache & Nonce Store:** [Redis 7](https://redis.io/)
- **Validation:** [Zod](https://zod.dev/)
- **Code Quality:** [ESLint](https://eslint.org/), [Prettier](https://prettier.io/)
- **Testing:** [Vitest](https://vitest.dev/), [Testing Library](https://testing-library.com/)

---

## 3. Repository Structure

```
.
├── .env.example                # Documented environment variable template
├── .eslintrc.js                # ESLint configuration (TypeScript + Next.js + Prettier)
├── .gitignore                  # Git ignore rules for node_modules, build artifacts, secrets
├── .prettierrc.js              # Prettier code formatting rules with Tailwind plugin
├── HOSTELFLOW_ARCHITECTURE_BLUEPRINT.md # Master architectural blueprint (Block 01)
├── next.config.js              # Next.js configuration with security headers
├── package.json                # Project dependencies and script targets
├── postcss.config.js           # PostCSS configuration for Tailwind CSS
├── tailwind.config.js          # Tailwind CSS design system and color palette
├── tsconfig.json               # TypeScript configuration in strict mode with path aliases
├── vitest.config.ts            # Vitest unit & integration test configuration
├── docs/                       # Technical guidelines and architecture reports
│   ├── BLOCK_02_FOUNDATION_REPORT.md
│   └── DEVELOPMENT_GUIDELINES.md
├── prisma/                     # Database schema definitions
│   └── schema.prisma           # Prisma PostgreSQL datasource setup
├── src/
│   ├── app/                    # Next.js App Router (pages, layouts, API routes)
│   │   ├── api/health/         # Healthcheck API endpoint
│   │   ├── layout.tsx          # Root application layout
│   │   └── page.tsx            # Foundation landing & dashboard shell
│   ├── components/             # Reusable UI components
│   ├── config/                 # Centralized configuration & validated environment
│   │   ├── app.ts              # Static application metadata
│   │   └── env.ts              # Zod-validated environment schema
│   ├── hooks/                  # Reusable React client hooks
│   ├── lib/                    # Shared infrastructure utilities
│   │   ├── errors.ts           # Unified AppError classes & HTTP response formatting
│   │   ├── logger.ts           # Structured JSON server logging
│   │   ├── prisma.ts           # Singleton Prisma client instance
│   │   └── utils.ts            # Class merging utility (clsx + tailwind-merge)
│   ├── modules/                # Domain module boundaries (business domains)
│   │   ├── finance/            # Ledger, adjustments, and fines
│   │   ├── gate-movement/      # Turnstile ingestion & sync queue
│   │   ├── hostel/             # Hostels, blocks, and room inventory
│   │   ├── identity/           # Auth, dynamic QR credentials, and RBAC
│   │   ├── leave/              # Leave request approval workflows
│   │   ├── mess/               # Mess policies & reimbursement engine
│   │   ├── notifications/      # Push notifications and SMS broadcasts
│   │   ├── reports/            # Audit logs and institutional reporting
│   │   ├── rules/              # Curfew & discipline engine
│   │   └── students/           # Student profiles and demographics
│   ├── styles/                 # Global styles
│   │   └── globals.css         # Tailwind base and design tokens
│   └── types/                  # Shared TypeScript type definitions
└── tests/                      # Automated test suite
    ├── foundation.test.ts      # Core foundation verification test
    └── setup.ts                # Testing setup & matchers
```

---

## 4. Prerequisites

- **Node.js:** `v20.x` or `v22.x` (LTS recommended)
- **Package Manager:** `npm` (`v10.x`+)
- **Git**

---

## 5. Getting Started

### 1. Clone & Install Dependencies

```bash
git clone <repository_url>
cd "Smart Hostel"
npm install
```

### 2. Environment Setup

Copy the environment template and review variables:

```bash
cp .env.example .env
```

Ensure `.env` contains:

```env
NODE_ENV="development"
PORT=3000
APP_URL="http://localhost:3000"
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/hostelflow_dev?schema=public"
REDIS_URL="redis://localhost:6379"
JWT_SECRET="dev_secret_key_minimum_32_characters_long_for_hostelflow_app"
LOG_LEVEL="debug"
```

### 3. Generate Prisma Client & Database Migrations

```bash
# Generate the typed Prisma Client
npx prisma generate

# Apply migrations to PostgreSQL (requires running PostgreSQL 16+ instance)
npx prisma migrate deploy
```

### 4. Run Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 6. Available Scripts

| Command                | Description                                                   |
| ---------------------- | ------------------------------------------------------------- |
| `npm run dev`          | Starts the Next.js local development server                   |
| `npm run build`        | Builds the production application bundle                      |
| `npm run start`        | Runs the compiled production server                           |
| `npm run typecheck`    | Executes TypeScript strict type verification (`tsc --noEmit`) |
| `npm run lint`         | Runs ESLint across all TypeScript and React files             |
| `npm run lint:fix`     | Runs ESLint and auto-fixes formatting issues                  |
| `npm run format`       | Runs Prettier across the entire codebase                      |
| `npm run format:check` | Verifies code adherence to Prettier formatting rules          |
| `npm test`             | Runs automated unit and integration tests via Vitest          |

---

## 7. License

Proprietary & Confidential. Internal Institutional Use Only.
