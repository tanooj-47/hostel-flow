-- ==============================================================================
-- HostelFlow — Migration: Block 03.2.5 Final Financial Integrity & Allocation Coverage
-- Purpose:
-- 1. Add 'PARTIALLY_REFUNDED' to enum "PaymentStatus".
-- 2. Create enum "FinancialObligationType" ('FINE', 'HOSTEL_FEE', 'MESS_FEE', 'OTHER').
-- 3. Expand "payments" with "refunded_amount" and check constraint.
-- 4. Relax "fine_waivers"("fine_id") UNIQUE constraint to support multiple partial waivers.
-- 5. Expand "payment_allocations" with "obligation_type", "obligation_transaction_id",
--    and "reversed_allocation_id" (self-referencing reversal tracking).
-- 6. Add Foreign Keys and Indexes for expanded obligation allocations.
-- 7. Implement PostgreSQL Functions and Triggers:
--    a) trg_verify_chart_of_accounts_hierarchy (prevents multi-level circular hierarchy).
--    b) Hardened trg_verify_fine_waiver_eligibility (row-locking & cumulative waiver check).
--    c) Hardened trg_verify_payment_allocation (supports fines & obligation transactions, allocation reversals, unrefunded payment balance check).
--    d) trg_verify_payment_refund (validates refund amount and auto-maintains payment status).
-- Target Database: PostgreSQL 16+
-- ==============================================================================

-- 1. ADD PARTIALLY_REFUNDED TO PaymentStatus
ALTER TYPE "PaymentStatus" ADD VALUE IF NOT EXISTS 'PARTIALLY_REFUNDED';

-- 2. CREATE FinancialObligationType ENUM
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'FinancialObligationType') THEN
        CREATE TYPE "FinancialObligationType" AS ENUM ('FINE', 'HOSTEL_FEE', 'MESS_FEE', 'OTHER');
    END IF;
END $$;

-- 3. EXPAND payments TABLE WITH refunded_amount
ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "refunded_amount" DECIMAL(12, 2) NOT NULL DEFAULT 0.00;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_payments_refunded_amount_valid') THEN
        ALTER TABLE "payments" ADD CONSTRAINT "chk_payments_refunded_amount_valid" 
        CHECK ("refunded_amount" >= 0.00 AND "refunded_amount" <= "amount");
    END IF;
END $$;

-- 4. RELAX fine_waivers fine_id UNIQUE CONSTRAINT
ALTER TABLE "fine_waivers" DROP CONSTRAINT IF EXISTS "fine_waivers_fine_id_key";

-- 5. EXPAND payment_allocations TABLE
ALTER TABLE "payment_allocations" ADD COLUMN IF NOT EXISTS "obligation_type" "FinancialObligationType" NOT NULL DEFAULT 'FINE';
ALTER TABLE "payment_allocations" ADD COLUMN IF NOT EXISTS "obligation_transaction_id" UUID;
ALTER TABLE "payment_allocations" ADD COLUMN IF NOT EXISTS "reversed_allocation_id" UUID;

-- 6. FOREIGN KEYS & INDEXES FOR payment_allocations
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'payment_allocations_obligation_transaction_id_fkey') THEN
        ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_obligation_transaction_id_fkey" 
        FOREIGN KEY ("obligation_transaction_id") REFERENCES "financial_transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'payment_allocations_reversed_allocation_id_fkey') THEN
        ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_reversed_allocation_id_fkey" 
        FOREIGN KEY ("reversed_allocation_id") REFERENCES "payment_allocations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS "payment_allocations_obligation_transaction_id_idx" ON "payment_allocations"("obligation_transaction_id");
CREATE INDEX IF NOT EXISTS "payment_allocations_obligation_type_idx" ON "payment_allocations"("obligation_type");
CREATE INDEX IF NOT EXISTS "payment_allocations_reversed_allocation_id_idx" ON "payment_allocations"("reversed_allocation_id");


-- ==============================================================================
-- 7. DATABASE INTEGRITY TRIGGERS
-- ==============================================================================

-- A. CIRCULAR HIERARCHY DETECTION TRIGGER FOR chart_of_accounts
CREATE OR REPLACE FUNCTION verify_chart_of_accounts_hierarchy() RETURNS TRIGGER AS $$
DECLARE
    curr_parent UUID := NEW.parent_id;
    depth INTEGER := 0;
BEGIN
    IF NEW.parent_id IS NULL THEN
        RETURN NEW;
    END IF;

    IF NEW.id IS NOT NULL AND NEW.parent_id = NEW.id THEN
        RAISE EXCEPTION 'Chart of accounts hierarchy error: Account % cannot be its own parent.', NEW.id;
    END IF;

    -- Traverse up the tree to detect any circular reference back to NEW.id
    WHILE curr_parent IS NOT NULL LOOP
        depth := depth + 1;
        IF depth > 100 THEN
            RAISE EXCEPTION 'Chart of accounts hierarchy error: Maximum hierarchy depth exceeded (possible circular reference).';
        END IF;

        IF NEW.id IS NOT NULL AND curr_parent = NEW.id THEN
            RAISE EXCEPTION 'Chart of accounts hierarchy error: Circular hierarchy detected. Account % is an ancestor of parent %.', NEW.id, NEW.parent_id;
        END IF;

        SELECT parent_id INTO curr_parent
        FROM "chart_of_accounts"
        WHERE id = curr_parent;
    END LOOP;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_verify_chart_of_accounts_hierarchy ON "chart_of_accounts";
CREATE TRIGGER trg_verify_chart_of_accounts_hierarchy
BEFORE INSERT OR UPDATE OF parent_id ON "chart_of_accounts"
FOR EACH ROW EXECUTE FUNCTION verify_chart_of_accounts_hierarchy();


-- B. HARDENED FINE WAIVER ELIGIBILITY & CUMULATIVE LIMIT TRIGGER
CREATE OR REPLACE FUNCTION verify_fine_waiver_eligibility() RETURNS TRIGGER AS $$
DECLARE
    fine_remaining NUMERIC(12, 2);
    fine_original NUMERIC(12, 2);
    fine_status "FinePaymentStatus";
    pending_waiver_total NUMERIC(12, 2);
BEGIN
    -- Acquire row-level lock on the fine to serialize concurrent waiver requests
    SELECT remaining_payable, original_amount, payment_status
    INTO fine_remaining, fine_original, fine_status
    FROM "fines"
    WHERE id = NEW.fine_id
    FOR UPDATE;

    IF fine_status IN ('PAID', 'WAIVED', 'CANCELLED') THEN
        RAISE EXCEPTION 'Fine waiver violation: Fine % has status % and is not eligible for waiver.', NEW.fine_id, fine_status;
    END IF;

    IF NEW.waived_amount > fine_remaining THEN
        RAISE EXCEPTION 'Fine waiver violation: Waived amount (%) exceeds remaining payable fine amount (%) on fine %.', NEW.waived_amount, fine_remaining, NEW.fine_id;
    END IF;

    -- Check cumulative pending and approved waivers to prevent race condition over-waiver
    SELECT COALESCE(SUM(waived_amount), 0.00)
    INTO pending_waiver_total
    FROM "fine_waivers"
    WHERE fine_id = NEW.fine_id
      AND id != COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid)
      AND status IN ('PENDING', 'APPROVED');

    IF (pending_waiver_total + NEW.waived_amount) > fine_original THEN
        RAISE EXCEPTION 'Fine waiver violation: Cumulative waivers (%) exceed original fine amount (%) on fine %.', (pending_waiver_total + NEW.waived_amount), fine_original, NEW.fine_id;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_verify_fine_waiver_eligibility ON "fine_waivers";
CREATE TRIGGER trg_verify_fine_waiver_eligibility
BEFORE INSERT OR UPDATE ON "fine_waivers"
FOR EACH ROW EXECUTE FUNCTION verify_fine_waiver_eligibility();


-- C. HARDENED PAYMENT ALLOCATION VALIDATION TRIGGER (FINES & OBLIGATIONS)
CREATE OR REPLACE FUNCTION verify_payment_allocation() RETURNS TRIGGER AS $$
DECLARE
    pay_amount NUMERIC(12, 2);
    pay_refunded NUMERIC(12, 2);
    pay_status "PaymentStatus";
    net_allocated_so_far NUMERIC(12, 2);
    fine_remaining NUMERIC(12, 2);
BEGIN
    -- 1. Check payment status and lock payment row
    SELECT amount, refunded_amount, status
    INTO pay_amount, pay_refunded, pay_status
    FROM "payments"
    WHERE id = NEW.payment_id
    FOR UPDATE;

    IF pay_status NOT IN ('SUCCESS', 'PARTIALLY_REFUNDED') THEN
        RAISE EXCEPTION 'Payment allocation violation: Payment % has status % (must be SUCCESS or PARTIALLY_REFUNDED to allocate funds).', NEW.payment_id, pay_status;
    END IF;

    -- 2. Verify net active allocations do not exceed net unrefunded payment amount
    SELECT COALESCE(SUM(CASE WHEN status = 'ALLOCATED' THEN allocated_amount ELSE -allocated_amount END), 0.00)
    INTO net_allocated_so_far
    FROM "payment_allocations"
    WHERE payment_id = NEW.payment_id
      AND id != COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid);

    IF NEW.status = 'ALLOCATED' THEN
        IF (net_allocated_so_far + NEW.allocated_amount) > (pay_amount - pay_refunded) THEN
            RAISE EXCEPTION 'Payment allocation violation: Net allocated amount (%) exceeds available unrefunded payment amount (%).', (net_allocated_so_far + NEW.allocated_amount), (pay_amount - pay_refunded);
        END IF;
    END IF;

    -- 3. If allocating against a fine, lock fine row and verify remaining payable
    IF NEW.fine_id IS NOT NULL AND NEW.status = 'ALLOCATED' THEN
        SELECT remaining_payable INTO fine_remaining
        FROM "fines"
        WHERE id = NEW.fine_id
        FOR UPDATE;

        IF NEW.allocated_amount > fine_remaining THEN
            RAISE EXCEPTION 'Payment allocation violation: Allocated amount (%) exceeds remaining payable fine amount (%) on fine %.', NEW.allocated_amount, fine_remaining, NEW.fine_id;
        END IF;
    END IF;

    -- 4. If allocating against an obligation transaction, ensure transaction exists and is not reversed
    IF NEW.obligation_transaction_id IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1 FROM "financial_transactions"
            WHERE id = NEW.obligation_transaction_id
              AND status = 'POSTED'
        ) THEN
            RAISE EXCEPTION 'Payment allocation violation: Obligation transaction % does not exist or is not POSTED.', NEW.obligation_transaction_id;
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_verify_payment_allocation ON "payment_allocations";
CREATE TRIGGER trg_verify_payment_allocation
BEFORE INSERT OR UPDATE ON "payment_allocations"
FOR EACH ROW EXECUTE FUNCTION verify_payment_allocation();


-- D. PAYMENT REFUND VERIFICATION & STATUS AUTOMATION TRIGGER
CREATE OR REPLACE FUNCTION verify_payment_refund() RETURNS TRIGGER AS $$
BEGIN
    IF NEW.refunded_amount > OLD.refunded_amount THEN
        IF OLD.status NOT IN ('SUCCESS', 'PARTIALLY_REFUNDED') THEN
            RAISE EXCEPTION 'Payment refund violation: Cannot refund payment % with status %.', OLD.id, OLD.status;
        END IF;

        IF NEW.refunded_amount > NEW.amount THEN
            RAISE EXCEPTION 'Payment refund violation: Total refunded amount (%) exceeds original payment amount (%).', NEW.refunded_amount, NEW.amount;
        END IF;

        -- Automatically synchronize status with refunded amount
        IF NEW.refunded_amount = NEW.amount THEN
            NEW.status := 'REFUNDED';
        ELSIF NEW.refunded_amount > 0.00 THEN
            NEW.status := 'PARTIALLY_REFUNDED';
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_verify_payment_refund ON "payments";
CREATE TRIGGER trg_verify_payment_refund
BEFORE UPDATE OF refunded_amount, status ON "payments"
FOR EACH ROW EXECUTE FUNCTION verify_payment_refund();
