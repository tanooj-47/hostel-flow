-- ==============================================================================
-- HostelFlow — Migration: Block 03.2.5 Financial Management & Double-Entry Ledger
-- Purpose:
-- 1. Create Enums for Chart of Accounts, Normal Balance, Entry Direction,
--    Financial Transaction Types & Statuses, Fines, Waivers, and Payments.
-- 2. Create 9 Financial Entities:
--    - chart_of_accounts
--    - general_accounts
--    - student_financial_accounts
--    - financial_transactions
--    - ledger_entries
--    - fines
--    - fine_waivers
--    - payments
--    - payment_allocations
-- 3. Create Foreign Keys, Performance Indexes, and Check Constraints.
-- 4. Implement PostgreSQL Functions and Triggers:
--    a) Deferred double-entry zero-sum constraint trigger (DEFERRABLE INITIALLY DEFERRED).
--    b) Financial transaction posting verification & immutability trigger.
--    c) Ledger entry immutability trigger (prevent modification/deletion of posted entries).
--    d) Fine waiver eligibility & limit verification trigger.
--    e) Payment allocation validation trigger.
--    f) Account cached current_balance maintenance trigger.
-- Target Database: PostgreSQL 16+
-- ==============================================================================

-- 1. CREATE ENUMS
CREATE TYPE "AccountType" AS ENUM ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE');
CREATE TYPE "NormalBalance" AS ENUM ('DEBIT', 'CREDIT');
CREATE TYPE "EntryDirection" AS ENUM ('DEBIT', 'CREDIT');
CREATE TYPE "FinancialTransactionType" AS ENUM ('HOSTEL_FEE', 'MESS_FEE', 'MESS_REIMBURSEMENT', 'FINE_ASSESSMENT', 'FINE_WAIVER', 'STUDENT_PAYMENT', 'PAYMENT_REFUND', 'ADJUSTMENT');
CREATE TYPE "FinancialTransactionStatus" AS ENUM ('PENDING', 'POSTED', 'REVERSED', 'FAILED');
CREATE TYPE "FineType" AS ENUM ('CURFEW_VIOLATION', 'DISCIPLINARY', 'PROPERTY_DAMAGE', 'UNAUTHORIZED_ABSENCE', 'MESS_VIOLATION', 'OTHER');
CREATE TYPE "FinePaymentStatus" AS ENUM ('PENDING', 'PARTIALLY_PAID', 'PAID', 'WAIVED', 'CANCELLED');
CREATE TYPE "FineWaiverStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
CREATE TYPE "PaymentMethod" AS ENUM ('UPI', 'NET_BANKING', 'DEBIT_CARD', 'CREDIT_CARD', 'CASH', 'BANK_TRANSFER', 'OTHER');
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'SUCCESS', 'FAILED', 'REFUNDED', 'CANCELLED');
CREATE TYPE "PaymentAllocationStatus" AS ENUM ('ALLOCATED', 'REVERSED');

-- 2. CREATE TABLE: chart_of_accounts
CREATE TABLE "chart_of_accounts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(128) NOT NULL,
    "description" TEXT,
    "account_type" "AccountType" NOT NULL,
    "normal_balance" "NormalBalance" NOT NULL,
    "parent_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chart_of_accounts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chart_of_accounts_code_key" UNIQUE ("code"),
    CONSTRAINT "chk_chart_of_accounts_no_self_parent" CHECK ("parent_id" != "id")
);

-- 3. CREATE TABLE: general_accounts
CREATE TABLE "general_accounts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "chart_id" UUID NOT NULL,
    "account_number" VARCHAR(64) NOT NULL,
    "name" VARCHAR(128) NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "current_balance" DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "general_accounts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "general_accounts_account_number_key" UNIQUE ("account_number")
);

-- 4. CREATE TABLE: student_financial_accounts
CREATE TABLE "student_financial_accounts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "student_id" UUID NOT NULL,
    "general_account_id" UUID NOT NULL,
    "account_number" VARCHAR(64) NOT NULL,
    "status" "AccountStatus" NOT NULL DEFAULT 'ACTIVE',
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "credit_limit" DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "student_financial_accounts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "student_financial_accounts_student_id_key" UNIQUE ("student_id"),
    CONSTRAINT "student_financial_accounts_general_account_id_key" UNIQUE ("general_account_id"),
    CONSTRAINT "student_financial_accounts_account_number_key" UNIQUE ("account_number"),
    CONSTRAINT "chk_student_financial_accounts_credit_limit_non_neg" CHECK ("credit_limit" >= 0.00)
);

-- 5. CREATE TABLE: financial_transactions
CREATE TABLE "financial_transactions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "transaction_reference" VARCHAR(64) NOT NULL,
    "transaction_type" "FinancialTransactionType" NOT NULL,
    "status" "FinancialTransactionStatus" NOT NULL DEFAULT 'PENDING',
    "posted_at" TIMESTAMPTZ,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "narration" TEXT NOT NULL,
    "source_entity_type" VARCHAR(64),
    "source_entity_id" UUID,
    "reversal_of_transaction_id" UUID,
    "created_by_user_id" UUID NOT NULL,
    "metadata" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "financial_transactions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "financial_transactions_transaction_reference_key" UNIQUE ("transaction_reference"),
    CONSTRAINT "financial_transactions_idempotency_key_key" UNIQUE ("idempotency_key")
);

-- 6. CREATE TABLE: ledger_entries
CREATE TABLE "ledger_entries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "transaction_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "entry_direction" "EntryDirection" NOT NULL,
    "amount" DECIMAL(12, 2) NOT NULL,
    "narration" VARCHAR(255),
    "entry_hash" VARCHAR(128),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ledger_entries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_ledger_entries_amount_positive" CHECK ("amount" > 0.00)
);

-- 7. CREATE TABLE: fines
CREATE TABLE "fines" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "fine_number" VARCHAR(64) NOT NULL,
    "student_id" UUID NOT NULL,
    "hostel_id" UUID,
    "violation_id" UUID,
    "fine_type" "FineType" NOT NULL,
    "reason" TEXT NOT NULL,
    "original_amount" DECIMAL(12, 2) NOT NULL,
    "remaining_payable" DECIMAL(12, 2) NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "payment_status" "FinePaymentStatus" NOT NULL DEFAULT 'PENDING',
    "financial_transaction_id" UUID,
    "issued_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "due_date" TIMESTAMPTZ,
    "assessed_by_user_id" UUID NOT NULL,
    "evidence_ref" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fines_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fines_fine_number_key" UNIQUE ("fine_number"),
    CONSTRAINT "chk_fines_original_amount_positive" CHECK ("original_amount" > 0.00),
    CONSTRAINT "chk_fines_remaining_payable_valid" CHECK ("remaining_payable" >= 0.00 AND "remaining_payable" <= "original_amount")
);

-- 8. CREATE TABLE: fine_waivers
CREATE TABLE "fine_waivers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "waiver_number" VARCHAR(64) NOT NULL,
    "fine_id" UUID NOT NULL,
    "waived_amount" DECIMAL(12, 2) NOT NULL,
    "waiver_reason" TEXT NOT NULL,
    "status" "FineWaiverStatus" NOT NULL DEFAULT 'PENDING',
    "approved_by_warden_id" UUID,
    "financial_transaction_id" UUID,
    "waived_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fine_waivers_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fine_waivers_waiver_number_key" UNIQUE ("waiver_number"),
    CONSTRAINT "fine_waivers_fine_id_key" UNIQUE ("fine_id"),
    CONSTRAINT "chk_fine_waivers_waived_amount_positive" CHECK ("waived_amount" > 0.00)
);

-- 9. CREATE TABLE: payments
CREATE TABLE "payments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "payment_reference" VARCHAR(64) NOT NULL,
    "student_id" UUID NOT NULL,
    "student_financial_account_id" UUID NOT NULL,
    "amount" DECIMAL(12, 2) NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "payment_method" "PaymentMethod" NOT NULL,
    "gateway_transaction_id" VARCHAR(128),
    "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "idempotency_key" VARCHAR(128) NOT NULL,
    "financial_transaction_id" UUID,
    "verified_by_user_id" UUID,
    "received_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "metadata" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "payments_payment_reference_key" UNIQUE ("payment_reference"),
    CONSTRAINT "payments_idempotency_key_key" UNIQUE ("idempotency_key"),
    CONSTRAINT "chk_payments_amount_positive" CHECK ("amount" > 0.00)
);

-- 10. CREATE TABLE: payment_allocations
CREATE TABLE "payment_allocations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "payment_id" UUID NOT NULL,
    "fine_id" UUID,
    "allocated_amount" DECIMAL(12, 2) NOT NULL,
    "status" "PaymentAllocationStatus" NOT NULL DEFAULT 'ALLOCATED',
    "notes" TEXT,
    "allocated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_allocations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_payment_allocations_amount_positive" CHECK ("allocated_amount" > 0.00)
);

-- 11. INDEXES
CREATE INDEX "chart_of_accounts_account_type_idx" ON "chart_of_accounts"("account_type");
CREATE INDEX "chart_of_accounts_parent_id_idx" ON "chart_of_accounts"("parent_id");
CREATE INDEX "chart_of_accounts_code_idx" ON "chart_of_accounts"("code");

CREATE INDEX "general_accounts_chart_id_idx" ON "general_accounts"("chart_id");
CREATE INDEX "general_accounts_account_number_idx" ON "general_accounts"("account_number");
CREATE INDEX "general_accounts_is_active_idx" ON "general_accounts"("is_active");

CREATE INDEX "student_financial_accounts_student_id_idx" ON "student_financial_accounts"("student_id");
CREATE INDEX "student_financial_accounts_general_account_id_idx" ON "student_financial_accounts"("general_account_id");
CREATE INDEX "student_financial_accounts_status_idx" ON "student_financial_accounts"("status");

CREATE INDEX "financial_transactions_transaction_reference_idx" ON "financial_transactions"("transaction_reference");
CREATE INDEX "financial_transactions_transaction_type_idx" ON "financial_transactions"("transaction_type");
CREATE INDEX "financial_transactions_status_idx" ON "financial_transactions"("status");
CREATE INDEX "financial_transactions_idempotency_key_idx" ON "financial_transactions"("idempotency_key");
CREATE INDEX "financial_transactions_source_entity_idx" ON "financial_transactions"("source_entity_type", "source_entity_id");
CREATE INDEX "financial_transactions_reversal_of_transaction_id_idx" ON "financial_transactions"("reversal_of_transaction_id");
CREATE INDEX "financial_transactions_created_by_user_id_idx" ON "financial_transactions"("created_by_user_id");
CREATE INDEX "financial_transactions_posted_at_idx" ON "financial_transactions"("posted_at");

CREATE INDEX "ledger_entries_transaction_id_idx" ON "ledger_entries"("transaction_id");
CREATE INDEX "ledger_entries_account_id_created_at_idx" ON "ledger_entries"("account_id", "created_at" DESC);
CREATE INDEX "ledger_entries_entry_direction_idx" ON "ledger_entries"("entry_direction");

CREATE INDEX "fines_student_id_payment_status_idx" ON "fines"("student_id", "payment_status");
CREATE INDEX "fines_hostel_id_idx" ON "fines"("hostel_id");
CREATE INDEX "fines_violation_id_idx" ON "fines"("violation_id");
CREATE INDEX "fines_financial_transaction_id_idx" ON "fines"("financial_transaction_id");
CREATE INDEX "fines_fine_number_idx" ON "fines"("fine_number");
CREATE INDEX "fines_due_date_idx" ON "fines"("due_date");
CREATE INDEX "fines_assessed_by_user_id_idx" ON "fines"("assessed_by_user_id");

CREATE INDEX "fine_waivers_fine_id_idx" ON "fine_waivers"("fine_id");
CREATE INDEX "fine_waivers_status_idx" ON "fine_waivers"("status");
CREATE INDEX "fine_waivers_approved_by_warden_id_idx" ON "fine_waivers"("approved_by_warden_id");
CREATE INDEX "fine_waivers_financial_transaction_id_idx" ON "fine_waivers"("financial_transaction_id");

CREATE INDEX "payments_student_id_received_at_idx" ON "payments"("student_id", "received_at" DESC);
CREATE INDEX "payments_student_financial_account_id_idx" ON "payments"("student_financial_account_id");
CREATE INDEX "payments_payment_reference_idx" ON "payments"("payment_reference");
CREATE INDEX "payments_gateway_transaction_id_idx" ON "payments"("gateway_transaction_id");
CREATE INDEX "payments_status_idx" ON "payments"("status");
CREATE INDEX "payments_idempotency_key_idx" ON "payments"("idempotency_key");
CREATE INDEX "payments_financial_transaction_id_idx" ON "payments"("financial_transaction_id");
CREATE INDEX "payments_verified_by_user_id_idx" ON "payments"("verified_by_user_id");

CREATE INDEX "payment_allocations_payment_id_idx" ON "payment_allocations"("payment_id");
CREATE INDEX "payment_allocations_fine_id_idx" ON "payment_allocations"("fine_id");
CREATE INDEX "payment_allocations_status_idx" ON "payment_allocations"("status");

-- 12. FOREIGN KEY CONSTRAINTS
ALTER TABLE "chart_of_accounts" ADD CONSTRAINT "chart_of_accounts_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "chart_of_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "general_accounts" ADD CONSTRAINT "general_accounts_chart_id_fkey" FOREIGN KEY ("chart_id") REFERENCES "chart_of_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "student_financial_accounts" ADD CONSTRAINT "student_financial_accounts_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "student_financial_accounts" ADD CONSTRAINT "student_financial_accounts_general_account_id_fkey" FOREIGN KEY ("general_account_id") REFERENCES "general_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_reversal_of_transaction_id_fkey" FOREIGN KEY ("reversal_of_transaction_id") REFERENCES "financial_transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "financial_transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "general_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "fines" ADD CONSTRAINT "fines_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fines" ADD CONSTRAINT "fines_hostel_id_fkey" FOREIGN KEY ("hostel_id") REFERENCES "hostels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fines" ADD CONSTRAINT "fines_violation_id_fkey" FOREIGN KEY ("violation_id") REFERENCES "rule_violations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "fines" ADD CONSTRAINT "fines_assessed_by_user_id_fkey" FOREIGN KEY ("assessed_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fines" ADD CONSTRAINT "fines_financial_transaction_id_fkey" FOREIGN KEY ("financial_transaction_id") REFERENCES "financial_transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "fine_waivers" ADD CONSTRAINT "fine_waivers_fine_id_fkey" FOREIGN KEY ("fine_id") REFERENCES "fines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fine_waivers" ADD CONSTRAINT "fine_waivers_approved_by_warden_id_fkey" FOREIGN KEY ("approved_by_warden_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fine_waivers" ADD CONSTRAINT "fine_waivers_financial_transaction_id_fkey" FOREIGN KEY ("financial_transaction_id") REFERENCES "financial_transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "payments" ADD CONSTRAINT "payments_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "payments" ADD CONSTRAINT "payments_student_financial_account_id_fkey" FOREIGN KEY ("student_financial_account_id") REFERENCES "student_financial_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "payments" ADD CONSTRAINT "payments_financial_transaction_id_fkey" FOREIGN KEY ("financial_transaction_id") REFERENCES "financial_transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "payments" ADD CONSTRAINT "payments_verified_by_user_id_fkey" FOREIGN KEY ("verified_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_fine_id_fkey" FOREIGN KEY ("fine_id") REFERENCES "fines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Link existing tables to financial models
ALTER TABLE "violation_resolutions" ADD CONSTRAINT "violation_resolutions_penalty_fine_id_fkey" FOREIGN KEY ("penalty_fine_id") REFERENCES "fines"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "mess_reimbursements" ADD CONSTRAINT "mess_reimbursements_financial_reference_id_fkey" FOREIGN KEY ("financial_reference_id") REFERENCES "financial_transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "reimbursement_adjustments" ADD CONSTRAINT "reimbursement_adjustments_financial_adjustment_id_fkey" FOREIGN KEY ("financial_adjustment_id") REFERENCES "financial_transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "violation_resolutions_penalty_fine_id_idx" ON "violation_resolutions"("penalty_fine_id");
CREATE INDEX "mess_reimbursements_financial_reference_id_idx" ON "mess_reimbursements"("financial_reference_id");
CREATE INDEX "reimbursement_adjustments_financial_adjustment_id_idx" ON "reimbursement_adjustments"("financial_adjustment_id");


-- ==============================================================================
-- 13. TRIGGERS & CONSTRAINTS: DOUBLE-ENTRY, IMMUTABILITY & AUDITING
-- ==============================================================================

-- A. DEFERRED DOUBLE-ENTRY ZERO-SUM VERIFICATION TRIGGER
CREATE OR REPLACE FUNCTION verify_transaction_balance() RETURNS TRIGGER AS $$
DECLARE
    net_balance NUMERIC(12, 2);
    txn_status "FinancialTransactionStatus";
BEGIN
    SELECT status INTO txn_status
    FROM "financial_transactions"
    WHERE id = NEW.transaction_id;

    -- If transaction is POSTED, verify net balance is exactly zero
    IF txn_status = 'POSTED' THEN
        SELECT COALESCE(SUM(CASE WHEN entry_direction = 'DEBIT' THEN amount ELSE -amount END), 0.00)
        INTO net_balance
        FROM "ledger_entries"
        WHERE transaction_id = NEW.transaction_id;

        IF net_balance != 0.00 THEN
            RAISE EXCEPTION 'Double-entry integrity violation: Transaction % has unbalanced debits and credits (Net: %).', NEW.transaction_id, net_balance;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER trg_verify_double_entry
AFTER INSERT OR UPDATE ON "ledger_entries"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION verify_transaction_balance();


-- B. FINANCIAL TRANSACTION POSTING VERIFICATION & CORE IMMUTABILITY TRIGGER
CREATE OR REPLACE FUNCTION verify_financial_transaction_posting() RETURNS TRIGGER AS $$
DECLARE
    net_balance NUMERIC(12, 2);
    entry_count INTEGER;
BEGIN
    -- Immutability: Posted transactions cannot have core financial attributes altered
    IF OLD.status = 'POSTED' THEN
        IF NEW.transaction_type != OLD.transaction_type OR
           NEW.idempotency_key != OLD.idempotency_key OR
           NEW.source_entity_type != OLD.source_entity_type OR
           NEW.source_entity_id != OLD.source_entity_id THEN
            RAISE EXCEPTION 'Financial transaction integrity violation: Posted transaction % core attributes are immutable.', OLD.id;
        END IF;
        IF NEW.status = 'PENDING' THEN
            RAISE EXCEPTION 'Financial transaction integrity violation: Posted transaction % cannot be reverted to PENDING. Post a reversal transaction instead.', OLD.id;
        END IF;
    END IF;

    -- Transitioning to POSTED: enforce at least 2 entries and zero-sum balance
    IF NEW.status = 'POSTED' AND (OLD.status IS NULL OR OLD.status != 'POSTED') THEN
        SELECT COUNT(*), COALESCE(SUM(CASE WHEN entry_direction = 'DEBIT' THEN amount ELSE -amount END), 0.00)
        INTO entry_count, net_balance
        FROM "ledger_entries"
        WHERE transaction_id = NEW.id;

        IF entry_count < 2 THEN
            RAISE EXCEPTION 'Financial transaction integrity violation: Transaction % cannot be POSTED with fewer than 2 ledger entries (Found: %).', NEW.id, entry_count;
        END IF;

        IF net_balance != 0.00 THEN
            RAISE EXCEPTION 'Double-entry integrity violation: Transaction % cannot be POSTED with unbalanced debits and credits (Net: %).', NEW.id, net_balance;
        END IF;

        IF NEW.posted_at IS NULL THEN
            NEW.posted_at := CLOCK_TIMESTAMP();
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_verify_financial_transaction_posting
BEFORE UPDATE ON "financial_transactions"
FOR EACH ROW EXECUTE FUNCTION verify_financial_transaction_posting();


-- C. LEDGER ENTRY IMMUTABILITY TRIGGER
CREATE OR REPLACE FUNCTION prevent_ledger_entry_mutation() RETURNS TRIGGER AS $$
DECLARE
    txn_status "FinancialTransactionStatus";
BEGIN
    SELECT status INTO txn_status
    FROM "financial_transactions"
    WHERE id = COALESCE(OLD.transaction_id, NEW.transaction_id);

    IF txn_status = 'POSTED' THEN
        RAISE EXCEPTION 'Financial ledger immutability violation: Ledger entries for POSTED transaction % cannot be modified or deleted. Create a reversal transaction instead.', COALESCE(OLD.transaction_id, NEW.transaction_id);
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    ELSE
        RETURN NEW;
    END IF;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_prevent_ledger_entry_mutation
BEFORE UPDATE OR DELETE ON "ledger_entries"
FOR EACH ROW EXECUTE FUNCTION prevent_ledger_entry_mutation();


-- D. FINE WAIVER ELIGIBILITY & LIMIT VERIFICATION TRIGGER
CREATE OR REPLACE FUNCTION verify_fine_waiver_eligibility() RETURNS TRIGGER AS $$
DECLARE
    fine_remaining NUMERIC(12, 2);
    fine_status "FinePaymentStatus";
BEGIN
    SELECT remaining_payable, payment_status
    INTO fine_remaining, fine_status
    FROM "fines"
    WHERE id = NEW.fine_id;

    IF fine_status IN ('PAID', 'WAIVED', 'CANCELLED') THEN
        RAISE EXCEPTION 'Fine waiver violation: Fine % has status % and is not eligible for waiver.', NEW.fine_id, fine_status;
    END IF;

    IF NEW.waived_amount > fine_remaining THEN
        RAISE EXCEPTION 'Fine waiver violation: Waived amount (%) exceeds remaining payable fine amount (%) on fine %.', NEW.waived_amount, fine_remaining, NEW.fine_id;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_verify_fine_waiver_eligibility
BEFORE INSERT OR UPDATE ON "fine_waivers"
FOR EACH ROW EXECUTE FUNCTION verify_fine_waiver_eligibility();


-- E. PAYMENT ALLOCATION VALIDATION TRIGGER
CREATE OR REPLACE FUNCTION verify_payment_allocation() RETURNS TRIGGER AS $$
DECLARE
    pay_amount NUMERIC(12, 2);
    pay_status "PaymentStatus";
    allocated_so_far NUMERIC(12, 2);
    fine_remaining NUMERIC(12, 2);
BEGIN
    -- 1. Check payment status
    SELECT amount, status INTO pay_amount, pay_status
    FROM "payments"
    WHERE id = NEW.payment_id;

    IF pay_status != 'SUCCESS' THEN
        RAISE EXCEPTION 'Payment allocation violation: Payment % has status % (must be SUCCESS to allocate funds).', NEW.payment_id, pay_status;
    END IF;

    -- 2. Verify total allocations do not exceed payment amount
    SELECT COALESCE(SUM(allocated_amount), 0.00)
    INTO allocated_so_far
    FROM "payment_allocations"
    WHERE payment_id = NEW.payment_id
      AND id != COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid)
      AND status = 'ALLOCATED';

    IF (allocated_so_far + NEW.allocated_amount) > pay_amount THEN
        RAISE EXCEPTION 'Payment allocation violation: Total allocated amount (%) exceeds payment amount (%).', (allocated_so_far + NEW.allocated_amount), pay_amount;
    END IF;

    -- 3. If allocating against a fine, verify remaining payable
    IF NEW.fine_id IS NOT NULL THEN
        SELECT remaining_payable INTO fine_remaining
        FROM "fines"
        WHERE id = NEW.fine_id;

        IF NEW.allocated_amount > fine_remaining THEN
            RAISE EXCEPTION 'Payment allocation violation: Allocated amount (%) exceeds remaining payable fine amount (%) on fine %.', NEW.allocated_amount, fine_remaining, NEW.fine_id;
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_verify_payment_allocation
BEFORE INSERT OR UPDATE ON "payment_allocations"
FOR EACH ROW EXECUTE FUNCTION verify_payment_allocation();


-- F. GENERAL ACCOUNT CACHED BALANCE MAINTENANCE TRIGGER
CREATE OR REPLACE FUNCTION update_account_cached_balance() RETURNS TRIGGER AS $$
DECLARE
    chart_normal_bal "NormalBalance";
    delta NUMERIC(12, 2);
BEGIN
    SELECT c.normal_balance INTO chart_normal_bal
    FROM "general_accounts" g
    JOIN "chart_of_accounts" c ON g.chart_id = c.id
    WHERE g.id = NEW.account_id;

    IF chart_normal_bal = NEW.entry_direction THEN
        delta := NEW.amount;
    ELSE
        delta := -NEW.amount;
    END IF;

    UPDATE "general_accounts"
    SET current_balance = current_balance + delta,
        updated_at = CLOCK_TIMESTAMP()
    WHERE id = NEW.account_id;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_update_account_cached_balance
AFTER INSERT ON "ledger_entries"
FOR EACH ROW EXECUTE FUNCTION update_account_cached_balance();
