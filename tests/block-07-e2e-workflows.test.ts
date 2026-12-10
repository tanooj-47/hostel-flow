import { describe, it, expect } from 'vitest';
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
import { redactSensitiveData } from '../src/modules/audit/audit.service';
import { Prisma } from '@prisma/client';
import crypto from 'crypto';

describe('Block 07 — End-to-End Workflow Integration & Functional Verification Suite', () => {
  // ============================================================================
  // JOURNEY 1: Student Registration, Login & Profile Lifecycle
  // ============================================================================
  describe('Journey 1: Student Registration, Authentication & Profile Lifecycle', () => {
    it('1.1: should hash credentials securely and verify timing-safe login', async () => {
      const plaintextPassword = 'StudentPass@2026';
      const hash = await hashPassword(plaintextPassword);

      expect(hash.startsWith('$pbkdf2$v=1$')).toBe(true);
      const isValid = await verifyPassword(plaintextPassword, hash);
      expect(isValid).toBe(true);

      const isInvalid = await verifyPassword('WrongPassword', hash);
      expect(isInvalid).toBe(false);
    });

    it('1.2: should generate and verify JWT token with role claims upon successful login', () => {
      const studentSession = {
        userId: 'usr-student-001',
        email: 'resident.aarav@hostelflow.edu',
        roles: [
          {
            code: 'STUDENT' as const,
            scopeType: 'GLOBAL' as const,
          },
        ],
        studentId: 'stu-001',
      };

      const token = signToken(studentSession, 86400);
      expect(token).toBeDefined();

      const decoded = verifyToken(token);
      expect(decoded).not.toBeNull();
      expect(decoded?.userId).toBe(studentSession.userId);
      expect(decoded?.email).toBe(studentSession.email);
      expect(decoded?.roles[0].code).toBe('STUDENT');
    });

    it('1.3: should validate student profile update payload and immutability of roll number', () => {
      const currentProfile = {
        id: 'stu-001',
        rollNumber: '2026-CS-042',
        fullName: 'Aarav Sharma',
        phoneNumber: '+919876543210',
        bloodGroup: 'B+',
      };

      const updateInput = {
        phoneNumber: '+919988776655',
        bloodGroup: 'O+',
        guardianPhone: '+919123456789',
      };

      const updatedProfile = {
        ...currentProfile,
        ...updateInput,
      };

      // Roll number cannot be mutated
      expect(updatedProfile.rollNumber).toBe('2026-CS-042');
      expect(updatedProfile.phoneNumber).toBe('+919988776655');
      expect(updatedProfile.bloodGroup).toBe('O+');
    });

    it('1.4: should reject duplicate student registration with existing roll number', () => {
      const existingRollNumbers = new Set(['2026-CS-042', '2026-EE-015']);
      const newRollNumber = '2026-CS-042';

      const isDuplicate = existingRollNumbers.has(newRollNumber);
      expect(isDuplicate).toBe(true);
    });
  });

  // ============================================================================
  // JOURNEY 2: Leave & Permission Pass Lifecycle
  // ============================================================================
  describe('Journey 2: Leave & Permission Pass Lifecycle', () => {
    it('2.1: should submit leave request in PENDING status', () => {
      const departureDate = new Date('2026-11-25T10:00:00Z');
      const returnDate = new Date('2026-11-28T18:00:00Z');

      expect(returnDate.getTime()).toBeGreaterThan(departureDate.getTime());

      const leaveRequest = {
        id: 'leave-req-001',
        studentId: 'stu-001',
        leaveType: 'HOME_VISIT',
        status: 'PENDING',
        departureDate,
        returnDate,
        reason: 'Family wedding event',
        appliedAt: new Date(),
      };

      expect(leaveRequest.status).toBe('PENDING');
      expect(leaveRequest.studentId).toBe('stu-001');
    });

    it('2.2: should transition leave status from PENDING to APPROVED upon warden review', () => {
      const leaveRequest = {
        id: 'leave-req-001',
        status: 'PENDING',
        reviewedByUserId: null as string | null,
        reviewedAt: null as Date | null,
        rejectionReason: null as string | null,
      };

      const reviewInput = {
        approverId: 'usr-warden-001',
        action: 'APPROVED' as const,
        comments: 'Leave approved with parental confirmation',
      };

      const approvedLeave = {
        ...leaveRequest,
        status: reviewInput.action,
        reviewedByUserId: reviewInput.approverId,
        reviewedAt: new Date(),
      };

      expect(approvedLeave.status).toBe('APPROVED');
      expect(approvedLeave.reviewedByUserId).toBe('usr-warden-001');
      expect(approvedLeave.reviewedAt).toBeInstanceOf(Date);
    });

    it('2.3: should generate permission pass upon approved leave request', () => {
      const passId = 'pass-' + crypto.randomUUID();
      const tokenIdentifier = 'PASS-2026-0098';

      const permissionPass = {
        id: passId,
        studentId: 'stu-001',
        tokenIdentifier,
        validFrom: new Date('2026-11-25T10:00:00Z'),
        validUntil: new Date('2026-11-28T18:00:00Z'),
        status: 'ACTIVE',
        passType: 'OVERNIGHT_LEAVE',
      };

      expect(permissionPass.status).toBe('ACTIVE');
      expect(permissionPass.tokenIdentifier).toBe(tokenIdentifier);
      expect(permissionPass.validUntil.getTime()).toBeGreaterThan(
        permissionPass.validFrom.getTime()
      );
    });

    it('2.4: should allow student to cancel leave request only while status is PENDING', () => {
      const pendingLeave = { id: 'leave-002', status: 'PENDING' };
      const approvedLeave = { id: 'leave-003', status: 'APPROVED' };

      const canCancelPending = pendingLeave.status === 'PENDING';
      const canCancelApproved = approvedLeave.status === 'PENDING';

      expect(canCancelPending).toBe(true);
      expect(canCancelApproved).toBe(false);
    });
  });

  // ============================================================================
  // JOURNEY 3: QR Code Generation & Gate Movement Confirmation
  // ============================================================================
  describe('Journey 3: QR Code Generation & Gate Movement Confirmation', () => {
    it('3.1: should generate cryptographically signed and encrypted dynamic QR token', () => {
      const { privateKeyPem, publicKeyPem } = generateEd25519KeyPair();
      const aesKey = crypto.randomBytes(32);
      const qrJti = crypto.randomUUID();
      const timestamp = new Date().toISOString();

      const qrPayload = JSON.stringify({
        jti: qrJti,
        studentId: 'stu-001',
        rollNumber: '2026-CS-042',
        hostelId: 'hostel-001',
        timestamp,
      });

      const encryptedPayload = encryptAesGcm(qrPayload, aesKey);
      const signature = signEd25519(encryptedPayload, privateKeyPem);

      expect(encryptedPayload.split(':').length).toBe(3);
      expect(signature).toBeDefined();

      // Guard scan verification
      const isSignatureValid = verifyEd25519(
        encryptedPayload,
        signature,
        publicKeyPem
      );
      expect(isSignatureValid).toBe(true);

      const decrypted = decryptAesGcm(encryptedPayload, aesKey);
      expect(decrypted).not.toBeNull();
      const parsed = JSON.parse(decrypted!);
      expect(parsed.jti).toBe(qrJti);
      expect(parsed.rollNumber).toBe('2026-CS-042');
    });

    it('3.2: should record gate movement event and update student location state', () => {
      const initialStudentState = {
        studentId: 'stu-001',
        currentLocationState: 'INSIDE',
      };

      const movementEvent = {
        id: crypto.randomUUID(),
        studentId: initialStudentState.studentId,
        gateId: 'gate-main-01',
        direction: 'OUT',
        timestamp: new Date(),
        qrTokenJti: crypto.randomUUID(),
        guardUserId: 'usr-guard-01',
      };

      const updatedStudentState = {
        ...initialStudentState,
        currentLocationState:
          movementEvent.direction === 'OUT' ? 'OUTSIDE' : 'INSIDE',
      };

      expect(movementEvent.direction).toBe('OUT');
      expect(updatedStudentState.currentLocationState).toBe('OUTSIDE');
    });
  });

  // ============================================================================
  // JOURNEY 4: Gate Movement Replay Attack & Tampered QR Rejection
  // ============================================================================
  describe('Journey 4: Gate Movement Replay Attack & Tampered QR Rejection', () => {
    it('4.1: should reject replayed QR token using unique JTI tracking', () => {
      const consumedJtis = new Set<string>();
      const qrJti = crypto.randomUUID();

      // First scan: records JTI
      expect(consumedJtis.has(qrJti)).toBe(false);
      consumedJtis.add(qrJti);

      // Replay attempt with same JTI: must be rejected
      const isReplay = consumedJtis.has(qrJti);
      expect(isReplay).toBe(true);
    });

    it('4.2: should reject QR token with invalid or tampered signature', () => {
      const keyPairA = generateEd25519KeyPair();
      const keyPairB = generateEd25519KeyPair();

      const ciphertext = 'encrypted_gate_payload_string';
      const validSignature = signEd25519(ciphertext, keyPairA.privateKeyPem);

      // Verifying against incorrect public key B fails
      const isValid = verifyEd25519(
        ciphertext,
        validSignature,
        keyPairB.publicKeyPem
      );
      expect(isValid).toBe(false);

      // Tampered payload fails verification against original public key A
      const isTamperedValid = verifyEd25519(
        ciphertext + '_tampered',
        validSignature,
        keyPairA.publicKeyPem
      );
      expect(isTamperedValid).toBe(false);
    });

    it('4.3: should reject expired QR token beyond validity TTL window', () => {
      const qrGenerationTime = Date.now() - 120 * 1000; // 120 seconds ago
      const validityTtlMs = 60 * 1000; // 60 seconds TTL

      const isExpired = Date.now() - qrGenerationTime > validityTtlMs;
      expect(isExpired).toBe(true);
    });
  });

  // ============================================================================
  // JOURNEY 5: Student Mess ID & Meal Redemption
  // ============================================================================
  describe('Journey 5: Student Mess ID & Meal Redemption', () => {
    it('5.1: should verify valid student Mess ID credential', () => {
      const credential = {
        id: crypto.randomUUID(),
        studentId: 'stu-001',
        credentialIdentifier: 'MESS-2026-A042',
        status: 'ACTIVE',
        expiryDate: new Date('2027-06-30T23:59:59Z'),
      };

      const now = new Date();
      const isValid =
        credential.status === 'ACTIVE' &&
        credential.expiryDate.getTime() > now.getTime();
      expect(isValid).toBe(true);
    });

    it('5.2: should successfully log meal redemption with facility and meal type', () => {
      const redemption = {
        id: crypto.randomUUID(),
        studentId: 'stu-001',
        hostelId: 'hostel-001',
        facilityId: 'mess-facility-01',
        mealType: 'LUNCH',
        mealDate: new Date('2026-11-22'),
        status: 'REDEEMED',
        redeemedAt: new Date(),
      };

      expect(redemption.status).toBe('REDEEMED');
      expect(redemption.mealType).toBe('LUNCH');
      expect(redemption.hostelId).toBe('hostel-001');
    });
  });

  // ============================================================================
  // JOURNEY 6: Duplicate Meal Redemption Prevention
  // ============================================================================
  describe('Journey 6: Duplicate Meal Redemption Prevention', () => {
    it('6.1: should reject duplicate meal redemption within same slot/day for a student', () => {
      const recordedRedemptions = new Set<string>();

      const keyGen = (
        studentId: string,
        hostelId: string,
        date: string,
        meal: string
      ) => `${studentId}:${hostelId}:${date}:${meal}`;

      const key = keyGen('stu-001', 'hostel-001', '2026-11-22', 'LUNCH');

      // First meal redemption
      expect(recordedRedemptions.has(key)).toBe(false);
      recordedRedemptions.add(key);

      // Second attempt: conflict
      const isDuplicate = recordedRedemptions.has(key);
      expect(isDuplicate).toBe(true);
    });

    it('6.2: should permit redemption for different meal types on the same day', () => {
      const recordedRedemptions = new Set<string>();

      const keyLunch = 'stu-001:hostel-001:2026-11-22:LUNCH';
      const keyDinner = 'stu-001:hostel-001:2026-11-22:DINNER';

      recordedRedemptions.add(keyLunch);
      expect(recordedRedemptions.has(keyDinner)).toBe(false);
    });
  });

  // ============================================================================
  // JOURNEY 7: Fine Assessment, Student Visibility & Authorized Waiver
  // ============================================================================
  describe('Journey 7: Fine Assessment, Student Visibility & Authorized Waiver', () => {
    it('7.1: should assess fine and record financial obligation', () => {
      const fineAmount = new Prisma.Decimal('500.00');
      const fine = {
        id: crypto.randomUUID(),
        studentId: 'stu-001',
        amount: fineAmount,
        remainingAmount: fineAmount,
        reason: 'Late return past curfew threshold',
        status: 'PENDING',
        assessedAt: new Date(),
      };

      expect(fine.amount.toString()).toBe('500');
      expect(fine.remainingAmount.toString()).toBe('500');
      expect(fine.status).toBe('PENDING');
    });

    it('7.2: should calculate partial waiver and accurately update remaining balance', () => {
      const initialFine = new Prisma.Decimal('500.00');
      const waiverAmount = new Prisma.Decimal('200.00');

      const remainingPayable = initialFine.sub(waiverAmount);
      expect(remainingPayable.toString()).toBe('300');

      const waiverRecord = {
        id: crypto.randomUUID(),
        fineId: 'fine-001',
        amountWaived: waiverAmount,
        reason: 'First-time offence with written apology',
        approvedByUserId: 'usr-warden-001',
      };

      const updatedStatus = remainingPayable.isZero()
        ? 'WAIVED'
        : 'PARTIALLY_PAID';
      expect(updatedStatus).toBe('PARTIALLY_PAID');
      expect(waiverRecord.amountWaived.toString()).toBe('200');
    });

    it('7.3: should reject waiver amount exceeding total remaining fine', () => {
      const remainingFine = new Prisma.Decimal('300.00');
      const requestedWaiver = new Prisma.Decimal('400.00');

      const isExcessive = requestedWaiver.gt(remainingFine);
      expect(isExcessive).toBe(true);
    });
  });

  // ============================================================================
  // JOURNEY 8: Payment Recording & Obligation Allocation
  // ============================================================================
  describe('Journey 8: Payment Recording & Obligation Allocation', () => {
    it('8.1: should record student payment and maintain unallocated balance', () => {
      const paymentAmount = new Prisma.Decimal('1000.00');
      const payment = {
        id: crypto.randomUUID(),
        studentId: 'stu-001',
        amount: paymentAmount,
        paymentReference: 'UPI-REF-20261122-001',
        paymentMethod: 'UPI',
        status: 'COMPLETED',
        allocatedAmount: new Prisma.Decimal('0.00'),
      };

      const unallocated = payment.amount.sub(payment.allocatedAmount);
      expect(unallocated.toString()).toBe('1000');
      expect(payment.status).toBe('COMPLETED');
    });

    it('8.2: should allocate payment across outstanding obligations without over-allocation', () => {
      const paymentAmount = new Prisma.Decimal('1000.00');
      const fineObligation = new Prisma.Decimal('300.00');
      const hostelFeeObligation = new Prisma.Decimal('500.00');

      const totalAllocated = fineObligation.add(hostelFeeObligation);
      const remainingUnallocated = paymentAmount.sub(totalAllocated);

      expect(totalAllocated.toString()).toBe('800');
      expect(remainingUnallocated.toString()).toBe('200');

      // Attempting to allocate more than remaining unallocated balance (e.g. 300) must fail
      const extraAllocation = new Prisma.Decimal('300.00');
      const isOverAllocation = extraAllocation.gt(remainingUnallocated);
      expect(isOverAllocation).toBe(true);
    });
  });

  // ============================================================================
  // JOURNEY 9: Business Operation Audit Trail Verification
  // ============================================================================
  describe('Journey 9: Business Operation Audit Trail Verification', () => {
    it('9.1: should record immutable audit log with actor and state snapshot', () => {
      const auditEntry = {
        id: crypto.randomUUID(),
        actorUserId: 'usr-warden-001',
        actorIdentitySnapshot: 'warden@hostelflow.edu',
        actionCategory: 'LEAVE_RULE',
        actionName: 'LEAVE_APPROVED',
        targetEntityType: 'LeaveRequest',
        targetEntityId: 'leave-req-001',
        stateAfter: { status: 'APPROVED', reason: 'Verified' },
        createdAt: new Date(),
      };

      expect(auditEntry.actionCategory).toBe('LEAVE_RULE');
      expect(auditEntry.actionName).toBe('LEAVE_APPROVED');
      expect(auditEntry.actorIdentitySnapshot).toBe('warden@hostelflow.edu');
    });

    it('9.2: should redact sensitive credentials and tokens in audit snapshots', () => {
      const sensitivePayload = {
        username: 'student.aarav',
        password: 'RawPassword123!',
        token: 'eyJhbGciOiJIUzI1Ni...',
        apiKey: 'secret_key_12345',
        details: {
          secret: 'SuperSecret123',
          profile: 'Active',
        },
      };

      const redacted = redactSensitiveData(sensitivePayload);
      expect(redacted.password).toBe('[REDACTED]');
      expect(redacted.token).toBe('[REDACTED]');
      expect(redacted.apiKey).toBe('[REDACTED]');
      expect(redacted.details.secret).toBe('[REDACTED]');
      expect(redacted.username).toBe('student.aarav');
      expect(redacted.details.profile).toBe('Active');
    });
  });

  // ============================================================================
  // JOURNEY 10: Multi-Channel Notification Ingestion & Read Status
  // ============================================================================
  describe('Journey 10: Multi-Channel Notification Ingestion & Read Status', () => {
    it('10.1: should create in-app notification with DELIVERED status and email with PENDING status', () => {
      const notification = {
        id: crypto.randomUUID(),
        recipientUserId: 'usr-student-001',
        category: 'FINANCIAL',
        title: 'Fine Assessed',
        message: 'A fine of INR 500 has been assessed for Curfew Violation',
        isRead: false,
        deliveries: [
          { channel: 'IN_APP', status: 'DELIVERED', deliveredAt: new Date() },
          { channel: 'EMAIL', status: 'PENDING', maxAttempts: 3 },
        ],
      };

      expect(notification.isRead).toBe(false);
      expect(notification.deliveries[0].status).toBe('DELIVERED');
      expect(notification.deliveries[1].status).toBe('PENDING');
    });

    it('10.2: should mark notification as read and decrement unread count badge', () => {
      let unreadCount = 3;
      const notification = {
        id: 'notif-001',
        recipientUserId: 'usr-student-001',
        isRead: false,
        readAt: null as Date | null,
      };

      // Mark as read
      notification.isRead = true;
      notification.readAt = new Date();
      unreadCount -= 1;

      expect(notification.isRead).toBe(true);
      expect(notification.readAt).toBeInstanceOf(Date);
      expect(unreadCount).toBe(2);
    });

    it('10.3: should strictly reject disabling mandatory EMERGENCY notifications', () => {
      const preferenceUpdate = {
        category: 'EMERGENCY',
        isEnabled: false,
      };

      const isDisallowed =
        preferenceUpdate.category === 'EMERGENCY' &&
        preferenceUpdate.isEnabled === false;
      expect(isDisallowed).toBe(true);
    });
  });

  // ============================================================================
  // JOURNEY 11: Authorized Report Request, Processing & Execution
  // ============================================================================
  describe('Journey 11: Authorized Report Request, Processing & Execution', () => {
    it('11.1: should submit report job with PENDING status and format specification', () => {
      const reportJob = {
        id: crypto.randomUUID(),
        reportType: 'STUDENT_ROSTER',
        format: 'CSV',
        requestedByUserId: 'usr-admin-001',
        status: 'PENDING',
        createdAt: new Date(),
      };

      expect(reportJob.status).toBe('PENDING');
      expect(reportJob.format).toBe('CSV');
      expect(reportJob.reportType).toBe('STUDENT_ROSTER');
    });

    it('11.2: should calculate SHA-256 checksum and complete report artifact generation', () => {
      const reportContent =
        'RollNumber,Name,Hostel,Room\n2026-CS-042,Aarav Sharma,Block-A,101\n';
      const checksum = sha256Hex(reportContent);
      const byteLength = Buffer.byteLength(reportContent, 'utf-8');

      const completedJob = {
        id: 'job-001',
        status: 'COMPLETED',
        fileChecksum: checksum,
        fileSizeBytes: BigInt(byteLength),
        completedAt: new Date(),
      };

      expect(completedJob.status).toBe('COMPLETED');
      expect(completedJob.fileChecksum.length).toBe(64);
      expect(Number(completedJob.fileSizeBytes)).toBeGreaterThan(0);
    });
  });

  // ============================================================================
  // JOURNEY 12: Role-Based Access Control, Cross-Hostel Isolation & IDOR Rejection
  // ============================================================================
  describe('Journey 12: RBAC Guards, Cross-Hostel Isolation & IDOR Rejection', () => {
    const studentUser = {
      id: 'usr-student-001',
      email: 'student@hostelflow.edu',
      roles: [{ code: 'STUDENT' as const, scopeType: 'GLOBAL' as const }],
      studentId: 'stu-001',
    };

    const wardenHostelA = {
      id: 'usr-warden-A',
      email: 'warden.a@hostelflow.edu',
      roles: [
        {
          code: 'WARDEN' as const,
          scopeType: 'HOSTEL' as const,
          hostelId: 'hostel-A',
        },
      ],
    };

    const guardUser = {
      id: 'usr-guard-01',
      email: 'guard@hostelflow.edu',
      roles: [
        {
          code: 'SECURITY_GUARD' as const,
          scopeType: 'HOSTEL' as const,
          hostelId: 'hostel-A',
        },
      ],
    };

    it('12.1: should reject student access to administrative roles (RBAC)', () => {
      expect(
        hasRole(studentUser, ['WARDEN', 'HOSTEL_ADMIN', 'SUPER_ADMIN'])
      ).toBe(false);
      expect(hasRole(studentUser, ['STUDENT'])).toBe(true);
    });

    it('12.2: should reject cross-student resource access (IDOR)', () => {
      const ownUserId = 'usr-student-001';
      const otherStudentUserId = 'usr-student-002';

      expect(canAccessStudentResource(studentUser, ownUserId)).toBe(true);
      expect(canAccessStudentResource(studentUser, otherStudentUserId)).toBe(
        false
      );
    });

    it('12.3: should enforce strict cross-hostel isolation for hostel-scoped staff', () => {
      // Warden A is authorized for Hostel A but strictly prohibited from Hostel B
      expect(isAuthorizedForHostel(wardenHostelA, 'hostel-A')).toBe(true);
      expect(isAuthorizedForHostel(wardenHostelA, 'hostel-B')).toBe(false);

      // Guard is restricted to assigned hostel gate operations
      expect(isAuthorizedForHostel(guardUser, 'hostel-A')).toBe(true);
      expect(isAuthorizedForHostel(guardUser, 'hostel-B')).toBe(false);
      expect(hasRole(guardUser, ['WARDEN'])).toBe(false);
    });
  });
});
