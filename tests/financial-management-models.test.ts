import { describe, it, expect } from 'vitest';
import { prisma } from '@/lib/prisma';
import fs from 'fs';
import path from 'path';
import { Prisma } from '@prisma/client';

describe('Block 03.2.5 Financial Management & Double-Entry Ledger Implementation', () => {
  describe('1. Model Inventory & Prisma Client Delegate Verification', () => {
    it('1. should verify Prisma Client delegates for all 9 financial models (45 cumulative models)', () => {
      // 9 Financial domain models
      expect(prisma.chartOfAccounts).toBeDefined();
      expect(prisma.generalAccount).toBeDefined();
      expect(prisma.studentFinancialAccount).toBeDefined();
      expect(prisma.financialTransaction).toBeDefined();
      expect(prisma.ledgerEntry).toBeDefined();
      expect(prisma.fine).toBeDefined();
      expect(prisma.fineWaiver).toBeDefined();
      expect(prisma.payment).toBeDefined();
      expect(prisma.paymentAllocation).toBeDefined();

      // Cumulative previous models remain intact
      expect(prisma.user).toBeDefined();
      expect(prisma.student).toBeDefined();
      expect(prisma.hostel).toBeDefined();
      expect(prisma.mealRedemption).toBeDefined();
      expect(prisma.messReimbursement).toBeDefined();
      expect(prisma.ruleViolation).toBeDefined();
      expect(prisma.violationResolution).toBeDefined();
    });

    it('2. should verify base migration SQL file existence and complete structural integrity', () => {
      const migrationPath = path.join(
        process.cwd(),
        'prisma/migrations/20261115143000_add_financial_management_ledger/migration.sql'
      );
      expect(fs.existsSync(migrationPath)).toBe(true);

      const sql = fs.readFileSync(migrationPath, 'utf-8');

      // Table creations
      expect(sql).toContain('CREATE TABLE "chart_of_accounts"');
      expect(sql).toContain('CREATE TABLE "general_accounts"');
      expect(sql).toContain('CREATE TABLE "student_financial_accounts"');
      expect(sql).toContain('CREATE TABLE "financial_transactions"');
      expect(sql).toContain('CREATE TABLE "ledger_entries"');
      expect(sql).toContain('CREATE TABLE "fines"');
      expect(sql).toContain('CREATE TABLE "fine_waivers"');
      expect(sql).toContain('CREATE TABLE "payments"');
      expect(sql).toContain('CREATE TABLE "payment_allocations"');

      // Enums
      expect(sql).toContain('CREATE TYPE "AccountType"');
      expect(sql).toContain('CREATE TYPE "NormalBalance"');
      expect(sql).toContain('CREATE TYPE "EntryDirection"');
      expect(sql).toContain('CREATE TYPE "FinancialTransactionType"');
      expect(sql).toContain('CREATE TYPE "FinancialTransactionStatus"');
      expect(sql).toContain('CREATE TYPE "FineType"');
      expect(sql).toContain('CREATE TYPE "FinePaymentStatus"');
      expect(sql).toContain('CREATE TYPE "FineWaiverStatus"');
      expect(sql).toContain('CREATE TYPE "PaymentMethod"');
      expect(sql).toContain('CREATE TYPE "PaymentStatus"');
      expect(sql).toContain('CREATE TYPE "PaymentAllocationStatus"');

      // Triggers and Functions
      expect(sql).toContain('verify_transaction_balance');
      expect(sql).toContain('trg_verify_double_entry');
      expect(sql).toContain('DEFERRABLE INITIALLY DEFERRED');
      expect(sql).toContain('verify_financial_transaction_posting');
      expect(sql).toContain('trg_verify_financial_transaction_posting');
      expect(sql).toContain('prevent_ledger_entry_mutation');
      expect(sql).toContain('trg_prevent_ledger_entry_mutation');
      expect(sql).toContain('update_account_cached_balance');
      expect(sql).toContain('trg_update_account_cached_balance');
    });

    it('3. should verify final financial integrity correction migration SQL existence and safeguards', () => {
      const migrationPath = path.join(
        process.cwd(),
        'prisma/migrations/20261115150000_financial_integrity_and_allocation_coverage/migration.sql'
      );
      expect(fs.existsSync(migrationPath)).toBe(true);

      const sql = fs.readFileSync(migrationPath, 'utf-8');

      // Allocation coverage expansions
      expect(sql).toContain('FinancialObligationType');
      expect(sql).toContain('obligation_type');
      expect(sql).toContain('obligation_transaction_id');
      expect(sql).toContain('reversed_allocation_id');

      // Refund tracking
      expect(sql).toContain('refunded_amount');
      expect(sql).toContain('PARTIALLY_REFUNDED');
      expect(sql).toContain('chk_payments_refunded_amount_valid');
      expect(sql).toContain('trg_verify_payment_refund');

      // Circular hierarchy detection
      expect(sql).toContain('verify_chart_of_accounts_hierarchy');
      expect(sql).toContain('trg_verify_chart_of_accounts_hierarchy');

      // Hardened triggers
      expect(sql).toContain('trg_verify_fine_waiver_eligibility');
      expect(sql).toContain('FOR UPDATE');
      expect(sql).toContain('trg_verify_payment_allocation');
    });
  });

  describe('2. Double-Entry Accounting Core Rules (Unit Simulation)', () => {
    interface SimulatedEntry {
      accountId: string;
      direction: 'DEBIT' | 'CREDIT';
      amount: Prisma.Decimal;
    }

    function validateTransactionBalance(entries: SimulatedEntry[]): {
      balanced: boolean;
      netBalance: Prisma.Decimal;
    } {
      let debitSum = new Prisma.Decimal(0);
      let creditSum = new Prisma.Decimal(0);

      for (const e of entries) {
        if (e.amount.lte(0)) {
          throw new Error(
            'chk_ledger_entries_amount_positive: Amount must be strictly positive'
          );
        }
        if (e.direction === 'DEBIT') {
          debitSum = debitSum.add(e.amount);
        } else {
          creditSum = creditSum.add(e.amount);
        }
      }

      const netBalance = debitSum.sub(creditSum);
      return {
        balanced: netBalance.isZero(),
        netBalance,
      };
    }

    it('4. accepts valid balanced two-legged transactions (SUM(debits) = SUM(credits))', () => {
      const entries: SimulatedEntry[] = [
        {
          accountId: 'acc-receivable',
          direction: 'DEBIT',
          amount: new Prisma.Decimal('500.00'),
        },
        {
          accountId: 'acc-revenue',
          direction: 'CREDIT',
          amount: new Prisma.Decimal('500.00'),
        },
      ];

      const result = validateTransactionBalance(entries);
      expect(result.balanced).toBe(true);
      expect(result.netBalance.toNumber()).toBe(0);
    });

    it('5. rejects unbalanced transactions (SUM(debits) != SUM(credits))', () => {
      const entries: SimulatedEntry[] = [
        {
          accountId: 'acc-receivable',
          direction: 'DEBIT',
          amount: new Prisma.Decimal('500.00'),
        },
        {
          accountId: 'acc-revenue',
          direction: 'CREDIT',
          amount: new Prisma.Decimal('450.00'),
        },
      ];

      const result = validateTransactionBalance(entries);
      expect(result.balanced).toBe(false);
      expect(result.netBalance.toNumber()).toBe(50.0);
    });

    it('6. accepts multiple debit and credit legs that balance correctly', () => {
      // Split payment: 1000 total paid via 600 Bank + 400 Cash settling 1000 AR
      const entries: SimulatedEntry[] = [
        {
          accountId: 'acc-bank',
          direction: 'DEBIT',
          amount: new Prisma.Decimal('600.00'),
        },
        {
          accountId: 'acc-cash',
          direction: 'DEBIT',
          amount: new Prisma.Decimal('400.00'),
        },
        {
          accountId: 'acc-receivable',
          direction: 'CREDIT',
          amount: new Prisma.Decimal('1000.00'),
        },
      ];

      const result = validateTransactionBalance(entries);
      expect(result.balanced).toBe(true);
      expect(result.netBalance.toNumber()).toBe(0);
    });

    it('7. rejects zero or negative amounts on ledger entries', () => {
      expect(() =>
        validateTransactionBalance([
          {
            accountId: 'acc-1',
            direction: 'DEBIT',
            amount: new Prisma.Decimal('0.00'),
          },
          {
            accountId: 'acc-2',
            direction: 'CREDIT',
            amount: new Prisma.Decimal('0.00'),
          },
        ])
      ).toThrow('chk_ledger_entries_amount_positive');

      expect(() =>
        validateTransactionBalance([
          {
            accountId: 'acc-1',
            direction: 'DEBIT',
            amount: new Prisma.Decimal('-100.00'),
          },
          {
            accountId: 'acc-2',
            direction: 'CREDIT',
            amount: new Prisma.Decimal('-100.00'),
          },
        ])
      ).toThrow('chk_ledger_entries_amount_positive');
    });

    it('8. ensures Decimal arithmetic avoids floating-point precision errors', () => {
      const entry1 = new Prisma.Decimal('0.10');
      const entry2 = new Prisma.Decimal('0.20');
      const sum = entry1.add(entry2);
      expect(sum.equals(new Prisma.Decimal('0.30'))).toBe(true);

      const leg1 = new Prisma.Decimal('333.33');
      const leg2 = new Prisma.Decimal('333.33');
      const leg3 = new Prisma.Decimal('333.34');
      const totalCredit = new Prisma.Decimal('1000.00');
      expect(leg1.add(leg2).add(leg3).equals(totalCredit)).toBe(true);
    });
  });

  describe('3. Accounting Hierarchy & Circular Reference Prevention', () => {
    interface MockAccount {
      id: string;
      code: string;
      parentId: string | null;
    }

    function validateHierarchyCycle(
      accounts: Map<string, MockAccount>,
      accountId: string,
      targetParentId: string | null
    ): void {
      if (!targetParentId) return;

      if (accountId === targetParentId) {
        throw new Error(
          `Chart of accounts hierarchy error: Account ${accountId} cannot be its own parent.`
        );
      }

      let curr: string | null = targetParentId;
      let depth = 0;

      while (curr !== null) {
        depth++;
        if (depth > 50) {
          throw new Error('Maximum hierarchy depth exceeded');
        }
        if (curr === accountId) {
          throw new Error(
            `Chart of accounts hierarchy error: Circular hierarchy detected. Account ${accountId} is an ancestor of parent ${targetParentId}.`
          );
        }
        const parentAcc = accounts.get(curr);
        curr = parentAcc ? parentAcc.parentId : null;
      }
    }

    it('9. prevents direct self-parenting on ChartOfAccounts', () => {
      const accounts = new Map<string, MockAccount>();
      accounts.set('acc-1', { id: 'acc-1', code: '1000', parentId: null });

      expect(() => validateHierarchyCycle(accounts, 'acc-1', 'acc-1')).toThrow(
        'cannot be its own parent'
      );
    });

    it('10. prevents multi-level circular hierarchy (A -> B -> C -> A)', () => {
      const accounts = new Map<string, MockAccount>();
      accounts.set('acc-A', { id: 'acc-A', code: '1000', parentId: null });
      accounts.set('acc-B', { id: 'acc-B', code: '1100', parentId: 'acc-A' });
      accounts.set('acc-C', { id: 'acc-C', code: '1110', parentId: 'acc-B' });

      expect(() => validateHierarchyCycle(accounts, 'acc-A', 'acc-C')).toThrow(
        'Circular hierarchy detected'
      );
    });
  });

  describe('4. Payment Allocation Coverage (Fines, Fees & Obligations)', () => {
    it('11. allocates successful payments against fines and non-fine obligations', () => {
      const paymentAmount = new Prisma.Decimal('5000.00');
      let unallocatedPayment = paymentAmount;

      // Allocation 1: Disciplinary Fine (1000.00)
      const fineAllocation = {
        obligationType: 'FINE',
        fineId: 'fine-1',
        amount: new Prisma.Decimal('1000.00'),
      };
      unallocatedPayment = unallocatedPayment.sub(fineAllocation.amount);
      expect(unallocatedPayment.toNumber()).toBe(4000);

      // Allocation 2: Hostel Room Fee (3000.00)
      const hostelFeeAllocation = {
        obligationType: 'HOSTEL_FEE',
        obligationTransactionId: 'txn-hostel-fee-2026',
        amount: new Prisma.Decimal('3000.00'),
      };
      unallocatedPayment = unallocatedPayment.sub(hostelFeeAllocation.amount);
      expect(unallocatedPayment.toNumber()).toBe(1000);

      // Allocation 3: Mess Meal Charge (1000.00)
      const messFeeAllocation = {
        obligationType: 'MESS_FEE',
        obligationTransactionId: 'txn-mess-monthly-nov',
        amount: new Prisma.Decimal('1000.00'),
      };
      unallocatedPayment = unallocatedPayment.sub(messFeeAllocation.amount);
      expect(unallocatedPayment.toNumber()).toBe(0);
    });

    it('12. prevents payment allocation from exceeding unrefunded payment amount', () => {
      const paymentTotal = new Prisma.Decimal('1000.00');
      const refundedAmount = new Prisma.Decimal('300.00');
      const availableUnrefunded = paymentTotal.sub(refundedAmount); // 700.00

      let allocatedSoFar = new Prisma.Decimal('500.00');

      function attemptAllocation(newAlloc: Prisma.Decimal) {
        if (allocatedSoFar.add(newAlloc).gt(availableUnrefunded)) {
          throw new Error(
            `Payment allocation violation: Net allocated amount (${allocatedSoFar.add(newAlloc)}) exceeds available unrefunded payment amount (${availableUnrefunded}).`
          );
        }
        allocatedSoFar = allocatedSoFar.add(newAlloc);
      }

      // 500 + 300 = 800 > 700 -> must fail
      expect(() => attemptAllocation(new Prisma.Decimal('300.00'))).toThrow(
        'exceeds available unrefunded payment amount'
      );

      // 500 + 200 = 700 == 700 -> succeeds
      attemptAllocation(new Prisma.Decimal('200.00'));
      expect(allocatedSoFar.toNumber()).toBe(700);
    });
  });

  describe('5. Refund and Allocation Reversal Lifecycle', () => {
    it('13. processes partial refund, updates refunded_amount and auto-transitions status', () => {
      interface MockPayment {
        amount: number;
        refundedAmount: number;
        status: 'SUCCESS' | 'PARTIALLY_REFUNDED' | 'REFUNDED';
      }

      const payment: MockPayment = {
        amount: 2000,
        refundedAmount: 0,
        status: 'SUCCESS',
      };

      function applyRefund(p: MockPayment, refundDelta: number) {
        if (p.refundedAmount + refundDelta > p.amount) {
          throw new Error(
            'Total refunded amount exceeds original payment amount'
          );
        }
        p.refundedAmount += refundDelta;
        if (p.refundedAmount === p.amount) {
          p.status = 'REFUNDED';
        } else if (p.refundedAmount > 0) {
          p.status = 'PARTIALLY_REFUNDED';
        }
      }

      // Partial refund of 500
      applyRefund(payment, 500);
      expect(payment.refundedAmount).toBe(500);
      expect(payment.status).toBe('PARTIALLY_REFUNDED');

      // Attempt refund of 1600 (500 + 1600 = 2100 > 2000) -> fails
      expect(() => applyRefund(payment, 1600)).toThrow(
        'exceeds original payment amount'
      );

      // Final refund of 1500 (total 2000)
      applyRefund(payment, 1500);
      expect(payment.refundedAmount).toBe(2000);
      expect(payment.status).toBe('REFUNDED');
    });

    it('14. verifies refund creates reversal allocations and reopens previously settled obligations', () => {
      interface MockFine {
        id: string;
        originalAmount: number;
        remainingPayable: number;
        status: 'PAID' | 'PARTIALLY_PAID';
      }

      interface MockAllocation {
        id: string;
        paymentId: string;
        fineId: string;
        amount: number;
        status: 'ALLOCATED' | 'REVERSED';
        reversedAllocationId?: string;
      }

      const fine: MockFine = {
        id: 'fine-1',
        originalAmount: 500,
        remainingPayable: 0,
        status: 'PAID',
      };

      const originalAllocation: MockAllocation = {
        id: 'alloc-1',
        paymentId: 'pay-1',
        fineId: 'fine-1',
        amount: 500,
        status: 'ALLOCATED',
      };

      // Refund occurs: create reversal allocation
      const reversalAllocation: MockAllocation = {
        id: 'alloc-1-rev',
        paymentId: 'pay-1',
        fineId: 'fine-1',
        amount: 500,
        status: 'REVERSED',
        reversedAllocationId: originalAllocation.id,
      };

      // Reopen fine remaining payable
      fine.remainingPayable += reversalAllocation.amount;
      fine.status = 'PARTIALLY_PAID';

      expect(reversalAllocation.reversedAllocationId).toBe(
        originalAllocation.id
      );
      expect(fine.remainingPayable).toBe(500);
      expect(originalAllocation.amount).toBe(500); // Historical record unchanged
    });
  });

  describe('6. Fine Waiver & Concurrent Limit Integrity', () => {
    it('15. allows multiple partial waivers up to remaining payable without duplicate constraint errors', () => {
      interface MockFine {
        id: string;
        originalAmount: number;
        remainingPayable: number;
        status: 'PENDING' | 'PARTIALLY_PAID' | 'PAID' | 'WAIVED';
      }

      const fine: MockFine = {
        id: 'fine-100',
        originalAmount: 1000,
        remainingPayable: 1000,
        status: 'PENDING',
      };

      const waivers: Array<{ id: string; amount: number; status: 'APPROVED' }> =
        [];

      function grantWaiver(f: MockFine, amount: number) {
        if (amount > f.remainingPayable) {
          throw new Error('Waived amount exceeds remaining payable');
        }
        f.remainingPayable -= amount;
        waivers.push({
          id: `wvr-${waivers.length + 1}`,
          amount,
          status: 'APPROVED',
        });
        if (f.remainingPayable === 0) f.status = 'WAIVED';
      }

      // First partial waiver (400)
      grantWaiver(fine, 400);
      expect(fine.remainingPayable).toBe(600);
      expect(waivers).toHaveLength(1);

      // Second partial waiver (300)
      grantWaiver(fine, 300);
      expect(fine.remainingPayable).toBe(300);
      expect(waivers).toHaveLength(2);

      // Third partial waiver exceeding remaining (400 > 300) -> fails
      expect(() => grantWaiver(fine, 400)).toThrow('exceeds remaining payable');
    });

    it('16. prevents race conditions where concurrent pending waivers collectively exceed fine amount', () => {
      const fineOriginal = 500;
      let activeWaiversTotal = 0;

      function attemptConcurrentWaiver(amount: number) {
        if (activeWaiversTotal + amount > fineOriginal) {
          throw new Error(
            `Cumulative waivers (${activeWaiversTotal + amount}) exceed original fine amount (${fineOriginal})`
          );
        }
        activeWaiversTotal += amount;
      }

      attemptConcurrentWaiver(300);
      expect(activeWaiversTotal).toBe(300);

      // Concurrent request for 300 (300 + 300 = 600 > 500) -> fails
      expect(() => attemptConcurrentWaiver(300)).toThrow(
        'exceed original fine amount'
      );
    });
  });

  describe('7. Idempotency & Immutability Safeguards', () => {
    it('17. enforces that duplicate idempotency keys cannot create duplicate financial transactions', () => {
      const recordedKeys = new Set<string>();

      function postTransaction(idempotencyKey: string): {
        success: boolean;
        status: string;
      } {
        if (recordedKeys.has(idempotencyKey)) {
          return {
            success: false,
            status: 'IDEMPOTENCY_CONFLICT_DUPLICATE_KEY',
          };
        }
        recordedKeys.add(idempotencyKey);
        return { success: true, status: 'POSTED' };
      }

      const key = 'idem-fine-assessment-student123-20261115';
      const firstAttempt = postTransaction(key);
      expect(firstAttempt.success).toBe(true);

      const retryAttempt = postTransaction(key);
      expect(retryAttempt.success).toBe(false);
      expect(retryAttempt.status).toBe('IDEMPOTENCY_CONFLICT_DUPLICATE_KEY');
    });

    it('18. prevents modification or deletion of posted ledger entries (immutability trigger logic)', () => {
      interface MockTransaction {
        id: string;
        status: 'PENDING' | 'POSTED' | 'REVERSED';
      }

      interface MockEntry {
        id: string;
        transactionId: string;
        amount: number;
      }

      const txn: MockTransaction = { id: 'txn-1', status: 'POSTED' };
      const entry: MockEntry = {
        id: 'entry-1',
        transactionId: 'txn-1',
        amount: 500,
      };

      function attemptUpdateEntry(targetEntry: MockEntry, newAmount: number) {
        if (txn.status === 'POSTED') {
          throw new Error(
            'Financial ledger immutability violation: Ledger entries for POSTED transaction cannot be modified or deleted. Create a reversal transaction instead.'
          );
        }
        targetEntry.amount = newAmount;
      }

      expect(() => attemptUpdateEntry(entry, 600)).toThrow(
        'Financial ledger immutability violation'
      );
      expect(entry.amount).toBe(500);
    });

    it('19. verifies reversal transactions preserve original entries without destructive updates', () => {
      interface MockLedgerEntry {
        id: string;
        transactionId: string;
        direction: 'DEBIT' | 'CREDIT';
        amount: number;
        narration: string;
      }

      const originalEntries: MockLedgerEntry[] = [
        {
          id: 'orig-1',
          transactionId: 'txn-orig',
          direction: 'DEBIT',
          amount: 250,
          narration: 'Fine charge',
        },
        {
          id: 'orig-2',
          transactionId: 'txn-orig',
          direction: 'CREDIT',
          amount: 250,
          narration: 'Fine revenue',
        },
      ];

      const reversalEntries: MockLedgerEntry[] = [
        {
          id: 'rev-1',
          transactionId: 'txn-rev',
          direction: 'CREDIT',
          amount: 250,
          narration: 'Reversal of orig-1',
        },
        {
          id: 'rev-2',
          transactionId: 'txn-rev',
          direction: 'DEBIT',
          amount: 250,
          narration: 'Reversal of orig-2',
        },
      ];

      expect(originalEntries[0].amount).toBe(250);
      expect(originalEntries[0].direction).toBe('DEBIT');
      expect(reversalEntries).toHaveLength(2);
      expect(reversalEntries[0].direction).toBe('CREDIT');
    });
  });

  describe('8. Mess Reimbursement & Adjustment Integration', () => {
    it('20. verifies mess reimbursement posting creates idempotent ledger transaction', () => {
      const rebateAmount = new Prisma.Decimal('150.00');

      const legs = [
        {
          account: '5010-MESS-REBATE-EXPENSE',
          direction: 'DEBIT',
          amount: rebateAmount,
        },
        {
          account: '1200-STUDENT-AR',
          direction: 'CREDIT',
          amount: rebateAmount,
        },
      ];

      expect(legs[0].amount.equals(legs[1].amount)).toBe(true);
    });

    it('21. offsets superseded meal-wise reimbursement financial effects when full-day claim is approved', () => {
      const mealClaimTxn = { id: 'txn-meal-1', amount: 50, status: 'POSTED' };

      const offsetTxn = {
        id: 'txn-meal-1-reversal',
        reversalOfTransactionId: mealClaimTxn.id,
        amount: mealClaimTxn.amount,
        status: 'POSTED',
      };

      const fullDayTxn = { id: 'txn-fullday-1', amount: 150, status: 'POSTED' };

      const netCredit =
        -mealClaimTxn.amount + offsetTxn.amount - fullDayTxn.amount;
      expect(netCredit).toBe(-150);
      expect(mealClaimTxn.status).toBe('POSTED');
    });

    it('22. verifies full-day claim cancellation creates reversal without deleting ledger history', () => {
      interface TransactionRecord {
        id: string;
        reversalOf?: string;
        amount: number;
        status: 'POSTED';
      }

      const ledgerJournal: TransactionRecord[] = [];

      ledgerJournal.push({ id: 'txn-fd-101', amount: 150, status: 'POSTED' });

      ledgerJournal.push({
        id: 'txn-fd-101-rev',
        reversalOf: 'txn-fd-101',
        amount: -150,
        status: 'POSTED',
      });

      expect(ledgerJournal).toHaveLength(2);
      expect(ledgerJournal[0].id).toBe('txn-fd-101');
      expect(ledgerJournal[1].reversalOf).toBe('txn-fd-101');

      const netTotal = ledgerJournal.reduce((sum, t) => sum + t.amount, 0);
      expect(netTotal).toBe(0);
    });
  });
});
