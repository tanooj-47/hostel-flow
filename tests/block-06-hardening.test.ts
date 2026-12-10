import { describe, it, expect, vi } from 'vitest';
import { verifyPassword, hashPassword } from '@/lib/auth/password';
import { Logger } from '@/lib/logger';
import { MessService } from '@/modules/mess/mess.service';
import { prisma } from '@/lib/prisma';
import { isAuthorizedForHostel, RoleCode } from '@/lib/authorization/rbac';

describe('HostelFlow — Block 06 Production Hardening & Integration Suite', () => {
  describe('1. Authentication Hardening & Production Backdoor Elimination', () => {
    it('1.1 should verify PBKDF2 password hashes successfully in all environments', async () => {
      const plaintext = 'TestPassword123!';
      const hash = await hashPassword(plaintext);
      expect(hash.startsWith('$pbkdf2$v=1$')).toBe(true);

      const isValid = await verifyPassword(plaintext, hash);
      expect(isValid).toBe(true);

      const isInvalid = await verifyPassword('WrongPassword!', hash);
      expect(isInvalid).toBe(false);
    });

    it('1.2 should strictly reject unhashed plaintext passwords when NODE_ENV is production', async () => {
      const originalEnv = process.env.NODE_ENV;
      try {
        (process.env as Record<string, string | undefined>).NODE_ENV =
          'production';
        const unhashedPlaintext = 'PlaintextPasswordWithoutHash';

        // In production, unhashed comparison must be rejected unconditionally
        const result = await verifyPassword(
          unhashedPlaintext,
          unhashedPlaintext
        );
        expect(result).toBe(false);
      } finally {
        (process.env as Record<string, string | undefined>).NODE_ENV =
          originalEnv;
      }
    });

    it('1.3 should allow legacy seed passwords only in non-production environments', async () => {
      const originalEnv = process.env.NODE_ENV;
      try {
        (process.env as Record<string, string | undefined>).NODE_ENV =
          'development';
        const legacyPlaintext = 'HostelFlow2026!';
        const result = await verifyPassword(legacyPlaintext, legacyPlaintext);
        expect(result).toBe(true);
      } finally {
        (process.env as Record<string, string | undefined>).NODE_ENV =
          originalEnv;
      }
    });
  });

  describe('2. Sensitive Data Redaction in Logging Infrastructure', () => {
    it('2.1 should recursively redact sensitive fields (password, secret, token, jwt, cookie, privateKey)', () => {
      const sensitivePayload = {
        userId: 'usr-123',
        email: 'resident@hostelflow.local',
        password: 'SuperSecretPassword',
        passwordHash: '$pbkdf2$v=1$100000$salt$hash',
        token: 'jwt-header.payload.signature',
        sessionCookie: 'hostelflow_session=abc',
        nested: {
          jwtSecret: 'topsecret32charsminimumforjwtkey',
          privateKeyPem: '-----BEGIN PRIVATE KEY-----',
          safeField: 'harmless data',
        },
        items: [{ token: 'nested-token' }, { name: 'Item 1' }],
      };

      const testLogger = new Logger('info');
      const consoleSpy = vi.spyOn(console, 'info').mockImplementation(() => {});

      testLogger.info('User login payload', 'AuthService', sensitivePayload);

      expect(consoleSpy).toHaveBeenCalled();
      const loggedJson = consoleSpy.mock.calls[0][0];
      const parsed = JSON.parse(loggedJson);

      expect(parsed.data.password).toBe('[REDACTED]');
      expect(parsed.data.passwordHash).toBe('[REDACTED]');
      expect(parsed.data.token).toBe('[REDACTED]');
      expect(parsed.data.sessionCookie).toBe('[REDACTED]');
      expect(parsed.data.nested.jwtSecret).toBe('[REDACTED]');
      expect(parsed.data.nested.privateKeyPem).toBe('[REDACTED]');
      expect(parsed.data.nested.safeField).toBe('harmless data');
      expect(parsed.data.items[0].token).toBe('[REDACTED]');
      expect(parsed.data.items[1].name).toBe('Item 1');

      consoleSpy.mockRestore();
    });
  });

  describe('3. Mess ID Opaque Credential Standard (No PII / Roll Numbers in QR)', () => {
    it('3.1 should generate opaque random credential identifier without embedding student roll number', async () => {
      const mockStudentId = 'std-uuid-123';
      const mockRollNumber = 'CS2026-999';

      vi.spyOn(prisma.student, 'findUnique').mockResolvedValueOnce({
        id: mockStudentId,
        rollNumber: mockRollNumber,
        userId: 'usr-123',
        user: { accountStatus: 'ACTIVE', fullName: 'Demo Resident' },
      } as any);

      vi.spyOn(prisma, '$transaction').mockImplementationOnce(
        async (callback: any) => {
          const txMock = {
            messIdCredential: {
              updateMany: vi.fn().mockResolvedValue({ count: 1 }),
              create: vi
                .fn()
                .mockImplementation(({ data }: { data: any }) =>
                  Promise.resolve({ id: 'cred-123', ...data })
                ),
            },
          };
          return await callback(txMock);
        }
      );

      const credential = await MessService.requestMessCredential({
        studentId: mockStudentId,
        academicSession: '2026-2027',
      });

      expect(credential.credentialIdentifier).toBeDefined();
      expect(credential.credentialIdentifier.startsWith('MID-')).toBe(true);

      // CRITICAL CHECK: Personal demographic identifiers (roll number) must NOT be embedded in credentialIdentifier
      expect(credential.credentialIdentifier).not.toContain(mockRollNumber);
      expect(credential.credentialIdentifier).toMatch(/^MID-[A-F0-9]{16}$/);

      vi.restoreAllMocks();
    });
  });

  describe('4. Scoped RBAC & Cross-Hostel Isolation', () => {
    it('4.1 should allow GLOBAL and SUPER_ADMIN roles access to any hostel', () => {
      const superAdminUser = {
        id: 'adm-001',
        email: 'superadmin@hostelflow.local',
        roles: [
          { code: 'SUPER_ADMIN' as RoleCode, scopeType: 'GLOBAL' as const },
        ],
      };
      expect(isAuthorizedForHostel(superAdminUser, 'HOSTEL-A')).toBe(true);
      expect(isAuthorizedForHostel(superAdminUser, 'HOSTEL-B')).toBe(true);
    });

    it('4.2 should strictly isolate HOSTEL-scoped roles to their assigned hostelId', () => {
      const wardenHostelA = {
        id: 'wrd-001',
        email: 'warden.a@hostelflow.local',
        roles: [
          {
            code: 'WARDEN' as RoleCode,
            scopeType: 'HOSTEL' as const,
            hostelId: 'HOSTEL-A',
          },
        ],
      };

      // Authorized for assigned hostel
      expect(isAuthorizedForHostel(wardenHostelA, 'HOSTEL-A')).toBe(true);

      // Strictly rejected for another hostel (Cross-Hostel Access Denied)
      expect(isAuthorizedForHostel(wardenHostelA, 'HOSTEL-B')).toBe(false);
    });

    it('4.3 should reject user with no roles or empty role assignment', () => {
      const emptyUser = {
        id: 'usr-none',
        email: 'none@hostelflow.local',
        roles: [],
      };
      expect(isAuthorizedForHostel(emptyUser, 'HOSTEL-A')).toBe(false);
    });
  });
});
