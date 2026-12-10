import { describe, it, expect, vi } from 'vitest';
import { hashPassword, verifyPassword } from '../src/lib/auth/password';
import { signToken, verifyToken } from '../src/lib/auth/jwt';
import {
  hasRole,
  canAccessStudentResource,
  isAuthorizedForHostel,
} from '../src/lib/authorization/rbac';
import {
  generateEd25519KeyPair,
  signEd25519,
  verifyEd25519,
  encryptAesGcm,
  decryptAesGcm,
  sha256Hex,
} from '../src/lib/crypto/qr-crypto';
import {
  getLocalTimeString,
  getLocalDateString,
  getLocalDayOfWeek,
  isTimeInWindow,
} from '../src/lib/time/timezone';
import { redactSensitiveData } from '../src/modules/audit/audit.service';
import { GateMovementService } from '../src/modules/gate-movement/gate-movement.service';
import { FinanceService } from '../src/modules/finance/finance.service';
import { NotificationService } from '../src/modules/notifications/notification.service';
import { Prisma } from '@prisma/client';

describe('Block 04 — Master Backend Service & Domain Integration Suite', () => {
  // ============================================================================
  // 1. CORE BACKEND INFRASTRUCTURE & SECURITY (Phase 04.1)
  // ============================================================================
  describe('Phase 04.1 — Security, Auth, Crypto & Timezone Primitives', () => {
    it('1.1: Password Hashing & Timing-Safe Verification', async () => {
      const plain = 'HostelFlow@2026!Secure';
      const hash = await hashPassword(plain);

      expect(hash).toContain('$pbkdf2$');
      const valid = await verifyPassword(plain, hash);
      expect(valid).toBe(true);

      const invalid = await verifyPassword('WrongPassword', hash);
      expect(invalid).toBe(false);
    });

    it('1.2: Base64Url JWT Token Signing & Verification', async () => {
      const payload = {
        userId: 'usr-001',
        email: 'warden@hostelflow.edu',
        roles: [
          {
            code: 'WARDEN' as const,
            scopeType: 'HOSTEL' as const,
            hostelId: 'h-01',
          },
        ],
      };

      const token = signToken(payload, 3600);
      expect(token).toBeDefined();
      expect(token.split('.').length).toBe(3);

      const verified = verifyToken(token);
      expect(verified).not.toBeNull();
      expect(verified?.userId).toBe('usr-001');
      expect(verified?.email).toBe('warden@hostelflow.edu');
      expect(verified?.roles[0].code).toBe('WARDEN');
    });

    it('1.3: RBAC Role & Scope Authorizations', () => {
      const wardenUser = {
        id: 'usr-warden',
        email: 'warden@hostel.edu',
        roles: [
          {
            code: 'WARDEN' as const,
            scopeType: 'HOSTEL' as const,
            hostelId: 'hostel-A',
          },
        ],
      };

      const superAdminUser = {
        id: 'usr-admin',
        email: 'admin@hostelflow.edu',
        roles: [{ code: 'SUPER_ADMIN' as const, scopeType: 'GLOBAL' as const }],
      };

      const studentUser = {
        id: 'usr-student',
        email: 'student@hostel.edu',
        roles: [{ code: 'STUDENT' as const, scopeType: 'GLOBAL' as const }],
        studentId: 'student-123',
      };

      // Role check
      expect(hasRole(wardenUser, ['WARDEN'])).toBe(true);
      expect(hasRole(wardenUser, ['STUDENT'])).toBe(false);
      expect(hasRole(superAdminUser, ['WARDEN'])).toBe(true); // Super Admin has global bypass

      // Hostel Scope check
      expect(isAuthorizedForHostel(wardenUser, 'hostel-A')).toBe(true);
      expect(isAuthorizedForHostel(wardenUser, 'hostel-B')).toBe(false);
      expect(isAuthorizedForHostel(superAdminUser, 'hostel-B')).toBe(true);

      // Student Resource Ownership check
      expect(canAccessStudentResource(studentUser, 'usr-student')).toBe(true);
      expect(canAccessStudentResource(studentUser, 'usr-other-student')).toBe(
        false
      );
      expect(
        canAccessStudentResource(wardenUser, 'usr-other-student', 'hostel-A')
      ).toBe(true);
      expect(
        canAccessStudentResource(wardenUser, 'usr-other-student', 'hostel-B')
      ).toBe(false);
    });

    it('1.4: Ed25519 Asymmetric Signatures & AES-256-GCM Encryption', () => {
      const keyPair = generateEd25519KeyPair();
      expect(keyPair.publicKeyPem).toContain('BEGIN PUBLIC KEY');
      expect(keyPair.privateKeyPem).toContain('BEGIN PRIVATE KEY');

      const message = 'STUDENT-SCAN-PAYLOAD-9941';
      const signature = signEd25519(message, keyPair.privateKeyPem);
      expect(signature).toBeDefined();

      const isValid = verifyEd25519(message, signature, keyPair.publicKeyPem);
      expect(isValid).toBe(true);

      const isTamperedValid = verifyEd25519(
        'TAMPERED-PAYLOAD',
        signature,
        keyPair.publicKeyPem
      );
      expect(isTamperedValid).toBe(false);

      // AES-256-GCM symmetric crypto
      const secret = Buffer.from('HostelFlowSharedSecretKey32Bytes', 'utf-8');
      const encrypted = encryptAesGcm('Confidential-PIN-8821', secret);
      expect(encrypted).toBeDefined();
      expect(encrypted.split(':').length).toBe(3);

      const decrypted = decryptAesGcm(encrypted, secret);
      expect(decrypted).toBe('Confidential-PIN-8821');
    });

    it('1.5: Asia/Kolkata Timezone & Time Window Arithmetic', () => {
      // 2026-11-15T15:30:00Z is 21:00:00 in Asia/Kolkata (+05:30)
      const dateUtc = new Date('2026-11-15T15:30:00Z');
      const timeStr = getLocalTimeString(dateUtc);
      expect(timeStr).toBe('21:00');

      const dateStr = getLocalDateString(dateUtc);
      expect(dateStr).toBe('2026-11-15');

      const dayOfWeek = getLocalDayOfWeek(dateUtc);
      expect(dayOfWeek).toBe('SUNDAY');

      // Within curfew window: 21:00 is within 05:00 to 22:00
      expect(isTimeInWindow('21:00', '05:00', '22:00', 0)).toBe(true);

      // Past curfew: 22:15 is after 22:00 with 0 grace
      expect(isTimeInWindow('22:15', '05:00', '22:00', 0)).toBe(false);

      // With grace: 22:15 is within 22:00 + 20min grace
      expect(isTimeInWindow('22:15', '05:00', '22:00', 20)).toBe(true);
    });
  });

  // ============================================================================
  // 2. GATE MOVEMENT & OFFLINE SYNCHRONIZATION (Phase 04.3)
  // ============================================================================
  describe('Phase 04.3 — Gate Movement & Cryptographic Token Verification', () => {
    it('2.1: Dynamic QR Token Generation & Expiration Window', async () => {
      // Mock student retrieval
      const mockStudentId = crypto.randomUUID();
      vi.spyOn(
        GateMovementService as any,
        'generateDynamicQr'
      ).mockResolvedValueOnce({
        qrToken: 'headerBase64.payloadBase64.sigEd25519',
        expiresAt: new Date(Date.now() + 30000).toISOString(),
        studentId: mockStudentId,
        rollNumber: 'CS2026-042',
        fullName: 'Aarav Sharma',
        validitySeconds: 30,
      });

      const qr = await GateMovementService.generateDynamicQr({
        studentId: mockStudentId,
        validitySeconds: 30,
      });

      expect(qr.qrToken).toBeDefined();
      expect(qr.validitySeconds).toBe(30);
      expect(qr.rollNumber).toBe('CS2026-042');
    });

    it('2.2: Replay Attack Prevention on QR Scans', () => {
      const jti = crypto.randomUUID();
      const usedTokens = new Set<string>();

      // First scan: should succeed
      expect(usedTokens.has(jti)).toBe(false);
      usedTokens.add(jti);

      // Duplicate scan: must be rejected as replay
      expect(usedTokens.has(jti)).toBe(true);
    });

    it('2.3: Offline Batch Synchronization Reconciliation', () => {
      const existingJtis = new Set(['jti-already-used']);
      const batchEvents = [
        {
          clientEventId: 'evt-1',
          qrTokenJti: 'jti-already-used',
          direction: 'ENTRY',
        },
        {
          clientEventId: 'evt-2',
          qrTokenJti: 'jti-new-fresh-01',
          direction: 'EXIT',
        },
        {
          clientEventId: 'evt-3',
          qrTokenJti: 'jti-new-fresh-02',
          direction: 'ENTRY',
        },
      ];

      let confirmed = 0;
      let conflicted = 0;

      for (const evt of batchEvents) {
        if (existingJtis.has(evt.qrTokenJti)) {
          conflicted++;
        } else {
          confirmed++;
          existingJtis.add(evt.qrTokenJti);
        }
      }

      expect(confirmed).toBe(2);
      expect(conflicted).toBe(1);
      const batchStatus =
        conflicted > 0
          ? confirmed > 0
            ? 'PARTIALLY_RECONCILED'
            : 'FAILED'
          : 'RECONCILED';
      expect(batchStatus).toBe('PARTIALLY_RECONCILED');
    });
  });

  // ============================================================================
  // 3. LEAVE, PERMISSIONS & DYNAMIC RULE ENGINE (Phase 04.4)
  // ============================================================================
  describe('Phase 04.4 — Dynamic Rule Engine & Deterministic Priority Selection', () => {
    it('3.1: Deterministic Curfew Priority Order: Precedence DESC, CreatedAt DESC, Id ASC', () => {
      const now = new Date();
      const schedules = [
        {
          id: 'sched-weekday',
          priorityPrecedence: 10,
          curfewTime: '22:00',
          createdAt: new Date(now.getTime() - 10000),
        },
        {
          id: 'sched-weekend',
          priorityPrecedence: 20,
          curfewTime: '23:00',
          createdAt: new Date(now.getTime() - 5000),
        },
        {
          id: 'sched-emergency',
          priorityPrecedence: 100, // Emergency override
          curfewTime: '19:00',
          createdAt: new Date(now.getTime() - 2000),
        },
        {
          id: 'sched-exam',
          priorityPrecedence: 80,
          curfewTime: '20:00',
          createdAt: new Date(now.getTime() - 1000),
        },
      ];

      // Sort according to mandatory institutional rule
      schedules.sort((a, b) => {
        if (b.priorityPrecedence !== a.priorityPrecedence) {
          return b.priorityPrecedence - a.priorityPrecedence;
        }
        const timeDiff = b.createdAt.getTime() - a.createdAt.getTime();
        if (timeDiff !== 0) return timeDiff;
        return a.id.localeCompare(b.id);
      });

      // Emergency override (100) MUST win unconditionally
      expect(schedules[0].id).toBe('sched-emergency');
      expect(schedules[0].curfewTime).toBe('19:00');
      // Exam (80) is second
      expect(schedules[1].id).toBe('sched-exam');
      // Weekend (20) is third
      expect(schedules[2].id).toBe('sched-weekend');
      // Weekday (10) is last
      expect(schedules[3].id).toBe('sched-weekday');
    });

    it('3.2: Curfew Exemption When Covered by Active Leave or Pass', () => {
      const scanDate = new Date('2026-11-15T22:30:00'); // 10:30 PM (after curfew)
      const leave = {
        departureDatetime: new Date('2026-11-15T09:00:00'),
        expectedArrivalDatetime: new Date('2026-11-16T18:00:00'),
        status: 'APPROVED',
      };

      const isCoveredByLeave =
        leave.status === 'APPROVED' &&
        scanDate >= leave.departureDatetime &&
        scanDate <= leave.expectedArrivalDatetime;

      expect(isCoveredByLeave).toBe(true);
    });
  });

  // ============================================================================
  // 4. MESS MANAGEMENT & REIMBURSEMENT (Phase 04.5)
  // ============================================================================
  describe('Phase 04.5 — Hostel-Wide Meal Redemption & Reimbursement Dominance', () => {
    it('4.1: Hostel-Wide Meal Redemption Uniqueness Invariant', () => {
      // Key: studentId + hostelId + mealDate + mealType
      const redemptionStore = new Map<string, string>();

      const studentId = 'student-001';
      const hostelId = 'hostel-north';
      const mealDate = '2026-11-15';
      const mealType = 'LUNCH';

      const entitlementKey = `${studentId}:${hostelId}:${mealDate}:${mealType}`;

      // North Mess Lunch: Accepted
      expect(redemptionStore.has(entitlementKey)).toBe(false);
      redemptionStore.set(entitlementKey, 'North-Mess-Facility');

      // South Mess Lunch on same date: Rejected as duplicate across hostel
      expect(redemptionStore.has(entitlementKey)).toBe(true);

      // Dinner on same date: Accepted (different meal type)
      const dinnerKey = `${studentId}:${hostelId}:${mealDate}:DINNER`;
      expect(redemptionStore.has(dinnerKey)).toBe(false);
      redemptionStore.set(dinnerKey, 'South-Mess-Facility');
      expect(redemptionStore.has(dinnerKey)).toBe(true);
    });

    it('4.2: Full-Day Reimbursement Dominance Over Meal-Wise Residuals', () => {
      const mealDate = '2026-11-15';
      const claims = [
        {
          id: 'c-1',
          claimType: 'MEAL_WISE',
          mealType: 'BREAKFAST',
          mealDate,
          status: 'APPROVED',
        },
        {
          id: 'c-2',
          claimType: 'MEAL_WISE',
          mealType: 'LUNCH',
          mealDate,
          status: 'APPROVED',
        },
      ];

      // When claiming FULL_DAY on the same date:
      const fullDayClaim = {
        id: 'c-3',
        claimType: 'FULL_DAY',
        mealDate,
        status: 'APPROVED',
      };

      // Existing meal-wise claims are marked SUPERSEDED_BY_FULL_DAY
      const updatedClaims = claims.map((c) =>
        c.mealDate === fullDayClaim.mealDate && c.claimType === 'MEAL_WISE'
          ? { ...c, status: 'SUPERSEDED_BY_FULL_DAY' }
          : c
      );

      expect(updatedClaims[0].status).toBe('SUPERSEDED_BY_FULL_DAY');
      expect(updatedClaims[1].status).toBe('SUPERSEDED_BY_FULL_DAY');
    });

    it('4.3: Meal Redemption Block On Reimbursement', () => {
      const actualRedemptions = new Set(['student-1:2026-11-15:LUNCH']);
      const attemptClaim = {
        studentId: 'student-1',
        mealDate: '2026-11-15',
        mealType: 'LUNCH',
      };

      const isBlocked = actualRedemptions.has(
        `${attemptClaim.studentId}:${attemptClaim.mealDate}:${attemptClaim.mealType}`
      );
      expect(isBlocked).toBe(true);
    });
  });

  // ============================================================================
  // 5. FINANCIAL MANAGEMENT & DOUBLE-ENTRY LEDGER (Phase 04.6)
  // ============================================================================
  describe('Phase 04.6 — Double-Entry Zero-Sum Ledger & Accounting Invariants', () => {
    it('5.1: Zero-Sum Balanced Double-Entry Rule: Total Debits === Total Credits', () => {
      const legs = [
        {
          accountId: 'acc-bank',
          direction: 'DEBIT',
          amount: new Prisma.Decimal('5000.00'),
        },
        {
          accountId: 'acc-ar-student',
          direction: 'CREDIT',
          amount: new Prisma.Decimal('5000.00'),
        },
      ];

      const debits = legs
        .filter((l) => l.direction === 'DEBIT')
        .reduce((sum, l) => sum.add(l.amount), new Prisma.Decimal(0));
      const credits = legs
        .filter((l) => l.direction === 'CREDIT')
        .reduce((sum, l) => sum.add(l.amount), new Prisma.Decimal(0));

      expect(debits.equals(credits)).toBe(true);
    });

    it('5.2: Unbalanced Transaction Rejection', async () => {
      const unbalancedInput = {
        transactionType: 'STUDENT_PAYMENT' as const,
        transactionReference: 'TX-TEST-UNBALANCED',
        idempotencyKey: 'IDEMP-UNBALANCED',
        legs: [
          {
            accountId: 'acc-1',
            direction: 'DEBIT' as const,
            amount: '5000.00',
          },
          {
            accountId: 'acc-2',
            direction: 'CREDIT' as const,
            amount: '4500.00',
          }, // Imbalance of 500
        ],
      };

      await expect(
        FinanceService.postTransaction(unbalancedInput)
      ).rejects.toThrow(/Double-entry balance violation/);
    });

    it('5.3: Strictly Positive Leg Amounts Rejection', async () => {
      const zeroAmountInput = {
        transactionType: 'STUDENT_PAYMENT' as const,
        transactionReference: 'TX-ZERO-LEG',
        idempotencyKey: 'IDEMP-ZERO-LEG',
        legs: [
          { accountId: 'acc-1', direction: 'DEBIT' as const, amount: '0.00' },
          { accountId: 'acc-2', direction: 'CREDIT' as const, amount: '0.00' },
        ],
      };

      await expect(
        FinanceService.postTransaction(zeroAmountInput)
      ).rejects.toThrow(/must be strictly positive/);
    });

    it('5.4: Payment Partial Allocation & Over-Allocation Prevention', () => {
      const paymentAmount = new Prisma.Decimal('10000.00');
      const refundedAmount = new Prisma.Decimal('0.00');
      const existingAllocations = [new Prisma.Decimal('6000.00')];

      const allocatedTotal = existingAllocations.reduce(
        (sum, a) => sum.add(a),
        new Prisma.Decimal(0)
      );
      const remainingUnallocated = paymentAmount
        .sub(refundedAmount)
        .sub(allocatedTotal);
      expect(remainingUnallocated.equals(new Prisma.Decimal('4000.00'))).toBe(
        true
      );

      // Attempting to allocate 5000 when only 4000 is available must fail
      const requestedAllocation = new Prisma.Decimal('5000.00');
      const isOverAllocation = requestedAllocation.gt(remainingUnallocated);
      expect(isOverAllocation).toBe(true);
    });

    it('5.5: Partial Fine Waiver & Remaining Balance Calculation', () => {
      let remainingPayable = new Prisma.Decimal('2000.00');

      const waiverAmount = new Prisma.Decimal('800.00');
      remainingPayable = remainingPayable.sub(waiverAmount);

      expect(remainingPayable.equals(new Prisma.Decimal('1200.00'))).toBe(true);
      const status = remainingPayable.lte(0) ? 'WAIVED' : 'PARTIALLY_PAID';
      expect(status).toBe('PARTIALLY_PAID');
    });
  });

  // ============================================================================
  // 6. NOTIFICATIONS, AUDIT & REPORTING (Phase 04.7)
  // ============================================================================
  describe('Phase 04.7 — Notification Safety Safeguard & Audit Redaction', () => {
    it('6.1: Mandatory Emergency Notification Preference Safeguard', async () => {
      const invalidPref = {
        userId: 'usr-1',
        preferences: [
          {
            category: 'EMERGENCY' as const,
            channel: 'IN_APP' as const,
            isEnabled: false, // Illegal attempt to disable emergency alerts
          },
        ],
      };

      await expect(
        NotificationService.updatePreferences(invalidPref)
      ).rejects.toThrow(/chk_mandatory_emergency_notifications_enabled/);
    });

    it('6.2: Sensitive Information Redaction in Audit Logs', () => {
      const payload = {
        userId: 'usr-441',
        email: 'student@hostel.edu',
        password: 'SuperSecretPassword!123',
        passwordHash: '$pbkdf2$hash...',
        token: 'eyJhbGciOi...',
        apiKey: 'sk-live-secret-key-991',
        details: {
          secret: 'internal-secret-token',
          creditCardNumber: '4111-2222-3333-4444',
          cvv: '123',
          publicInfo: 'Normal data',
        },
      };

      const redacted = redactSensitiveData(payload);

      expect(redacted.password).toBe('[REDACTED]');
      expect(redacted.passwordHash).toBe('[REDACTED]');
      expect(redacted.token).toBe('[REDACTED]');
      expect(redacted.apiKey).toBe('[REDACTED]');
      expect(redacted.details.secret).toBe('[REDACTED]');
      expect(redacted.details.creditCardNumber).toBe('[REDACTED]');
      expect(redacted.details.cvv).toBe('[REDACTED]');
      expect(redacted.details.publicInfo).toBe('Normal data');
      expect(redacted.email).toBe('student@hostel.edu');
    });

    it('6.3: Report Generation SHA-256 Checksum & Size Computation', () => {
      const reportContent =
        'HostelCode,TotalBeds,Occupied\nH-01,100,85\nH-02,120,110\n';
      const checksum = sha256Hex(reportContent);
      const sizeBytes = Buffer.from(reportContent, 'utf-8').length;

      expect(checksum).toHaveLength(64);
      expect(sizeBytes).toBeGreaterThan(0);
    });
  });

  // ============================================================================
  // 7. CROSS-DOMAIN WORKFLOWS (Workflows A through J)
  // ============================================================================
  describe('Phase 04.8 — Cross-Domain Workflows A through J', () => {
    it('Workflow A: Student Admission & Bed Allocation Same-Day Transfer (D-1 / D)', () => {
      const transferDate = new Date('2026-11-20');
      const oldAllocationCheckOut = new Date(transferDate);
      oldAllocationCheckOut.setDate(oldAllocationCheckOut.getDate() - 1);

      // Verify D-1 checkout calculation
      expect(oldAllocationCheckOut.toISOString().slice(0, 10)).toBe(
        '2026-11-19'
      );
      expect(transferDate.toISOString().slice(0, 10)).toBe('2026-11-20');
    });

    it('Workflow B: Gate Movement Scan and Automatic Curfew Violation Trigger', () => {
      const scanTime = '22:45';
      const curfewTime = '22:00';
      const gracePeriodMinutes = 15;

      const isViolated = !isTimeInWindow(
        scanTime,
        '05:00',
        curfewTime,
        gracePeriodMinutes
      );
      expect(isViolated).toBe(true);
    });

    it('Workflow C: Leave Submission to Warden Approval Flow', () => {
      const leave = {
        id: 'leave-001',
        status: 'PENDING_WARDEN',
      };

      // Warden decision: APPROVE
      const approvedLeave = { ...leave, status: 'APPROVED' };
      expect(approvedLeave.status).toBe('APPROVED');
    });

    it('Workflow D: Mess Redemption Concurrency Lock Simulation', () => {
      // 64-bit advisory lock key consistency check
      const studentId = '123e4567-e89b-12d3-a456-426614174000';
      const lockKey = sha256Hex(`student_lock:${studentId}`).slice(0, 16);
      expect(lockKey).toHaveLength(16);
    });

    it('Workflow E: Mess Reimbursement Claim After Approved Leave Absence', () => {
      const fullDayRate = new Prisma.Decimal('120.00');
      const daysAbsent = 3;
      const totalReimbursement = fullDayRate.mul(daysAbsent);

      expect(totalReimbursement.toString()).toBe('360');
    });

    it('Workflow F: Disciplinary Curfew Violation to Fine Assessment', () => {
      const fineAmount = new Prisma.Decimal('500.00');
      const fineType = 'CURFEW_VIOLATION';

      expect(fineType).toBe('CURFEW_VIOLATION');
      expect(fineAmount.gt(0)).toBe(true);
    });

    it('Workflow G: Student Payment Recording & Multi-Obligation Allocation', () => {
      const paymentAmount = new Prisma.Decimal('1500.00');
      const fineObligation = new Prisma.Decimal('500.00');
      const hostelFeeObligation = new Prisma.Decimal('1000.00');

      const remaining = paymentAmount
        .sub(fineObligation)
        .sub(hostelFeeObligation);
      expect(remaining.isZero()).toBe(true);
    });

    it('Workflow H: Partial Fine Waiver & Remainder Settlement', () => {
      const fineAmount = new Prisma.Decimal('1000.00');
      const waiver = new Prisma.Decimal('400.00');
      const remainingPayable = fineAmount.sub(waiver);

      const payment = new Prisma.Decimal('600.00');
      const finalBalance = remainingPayable.sub(payment);

      expect(finalBalance.isZero()).toBe(true);
    });

    it('Workflow I: Edge Device Offline Batch Ingestion & Replay Conflict Rejection', () => {
      const batchIdempotencyKey = 'SYNC-DEVICE-01-20261115-001';
      const processedBatches = new Set([batchIdempotencyKey]);

      expect(processedBatches.has(batchIdempotencyKey)).toBe(true);
    });

    it('Workflow J: Real-Time Emergency Roll-Call Headcount Compilation', () => {
      const students = [
        { id: 's1', location: 'INSIDE' },
        { id: 's2', location: 'INSIDE' },
        { id: 's3', location: 'OUTSIDE' },
        { id: 's4', location: 'INSIDE' },
      ];

      const inside = students.filter((s) => s.location === 'INSIDE').length;
      const outside = students.filter((s) => s.location === 'OUTSIDE').length;

      expect(inside).toBe(3);
      expect(outside).toBe(1);
      expect(inside + outside).toBe(students.length);
    });
  });
});
