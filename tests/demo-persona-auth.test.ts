import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { prisma } from '@/lib/prisma';
import {
  AuthService,
  DEMO_PERSONA_EMAILS,
  isDemoPersonaEmail,
} from '@/modules/auth/auth.service';
import { hashPassword } from '@/lib/auth/password';
import { signToken, verifyToken } from '@/lib/auth/jwt';
import {
  isSafeRedirectPath,
  isPathAuthorizedForRole,
  resolveSafeRedirect,
  RoleCode,
} from '@/lib/authorization/rbac';
import { getRoleDashboardPath, UserRole } from '@/contexts/AuthContext';
import { extractTokenFromRequest } from '@/lib/authorization/guards';
import { formatErrorResponse, AppError } from '@/lib/errors';
import { EventBus } from '@/lib/events/event-bus';
import { NextRequest } from 'next/server';
import { POST as loginRoute } from '@/app/api/auth/login/route';
import { POST as logoutRoute } from '@/app/api/auth/logout/route';

describe('HostelFlow — Demo Persona Authentication & Integrity Test Suite', () => {
  const originalEnv = process.env.NODE_ENV;

  beforeEach(() => {
    vi.restoreAllMocks();
    (process.env as Record<string, string | undefined>).NODE_ENV =
      'development';
    vi.spyOn(EventBus, 'publish').mockResolvedValue(undefined);
  });

  afterEach(() => {
    (process.env as Record<string, string | undefined>).NODE_ENV = originalEnv;
  });

  // ============================================================================
  // 1. Successful demo login for every configured persona
  // ============================================================================
  it('1. Successful demo login for every configured persona maps to correct role & scope', async () => {
    expect(DEMO_PERSONA_EMAILS.length).toBe(6);
    expect(isDemoPersonaEmail('unknown@domain.com')).toBe(false);

    const commonPassword = 'HostelFlow2026!';
    const passwordHash = await hashPassword(commonPassword);

    const personas: Array<{
      email: string;
      role: RoleCode;
      scopeType: 'GLOBAL' | 'HOSTEL' | 'GATE';
      expectedDashboard: string;
    }> = [
      {
        email: 'student@hostelflow.local',
        role: 'STUDENT',
        scopeType: 'HOSTEL',
        expectedDashboard: '/student/dashboard',
      },
      {
        email: 'guard@hostelflow.local',
        role: 'SECURITY_GUARD',
        scopeType: 'GATE',
        expectedDashboard: '/guard/dashboard',
      },
      {
        email: 'warden@hostelflow.local',
        role: 'WARDEN',
        scopeType: 'HOSTEL',
        expectedDashboard: '/warden/dashboard',
      },
      {
        email: 'mess@hostelflow.local',
        role: 'MESS_ADMIN',
        scopeType: 'HOSTEL',
        expectedDashboard: '/mess-admin/dashboard',
      },
      {
        email: 'hosteladmin@hostelflow.local',
        role: 'HOSTEL_ADMIN',
        scopeType: 'HOSTEL',
        expectedDashboard: '/admin/dashboard',
      },
      {
        email: 'superadmin@hostelflow.local',
        role: 'SUPER_ADMIN',
        scopeType: 'GLOBAL',
        expectedDashboard: '/admin/dashboard',
      },
    ];

    for (const persona of personas) {
      vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
        id: `usr-${persona.role.toLowerCase()}`,
        email: persona.email,
        passwordHash,
        fullName: `Demo ${persona.role}`,
        phoneNumber: '+919999999999',
        accountStatus: 'ACTIVE',
        lastLoginAt: null,
        deletedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        roles: [
          {
            id: 'ur-1',
            userId: `usr-${persona.role.toLowerCase()}`,
            roleId: 'role-1',
            scopeType: persona.scopeType,
            hostelId: persona.scopeType === 'HOSTEL' ? 'hostel-1' : null,
            gateId: persona.scopeType === 'GATE' ? 'gate-1' : null,
            assignedAt: new Date(),
            assignedByUserId: null,
            role: {
              id: 'role-1',
              code: persona.role,
              name: persona.role,
              description: null,
              createdAt: new Date(),
              updatedAt: new Date(),
            },
          },
        ],
        studentProfile:
          persona.role === 'STUDENT' ? ({ id: 'std-1' } as any) : null,
        staffProfile:
          persona.role !== 'STUDENT' ? ({ id: 'stf-1' } as any) : null,
      } as any);

      vi.spyOn(prisma.user, 'update').mockResolvedValueOnce({} as any);

      const result = await AuthService.login({
        email: persona.email,
        password: commonPassword,
      });

      expect(result.token).toBeDefined();
      expect(result.user.email).toBe(persona.email);
      expect(result.user.role).toBe(persona.role);
      expect(result.user.scopeType).toBe(persona.scopeType);
      expect(getRoleDashboardPath(result.user.role as UserRole)).toBe(
        persona.expectedDashboard
      );
    }
  });

  // ============================================================================
  // 2. Correct role-to-dashboard redirection
  // ============================================================================
  it('2. Correct role-to-dashboard redirection for valid authorized deep-links', () => {
    expect(isPathAuthorizedForRole('/student/leaves', 'STUDENT')).toBe(true);
    expect(isPathAuthorizedForRole('/student/leaves', 'WARDEN')).toBe(false);

    // When destination is authorized for the role, safe redirect is preserved
    expect(
      resolveSafeRedirect('/student/leaves', 'STUDENT', '/student/dashboard')
    ).toBe('/student/leaves');
    expect(
      resolveSafeRedirect('/warden/movements', 'WARDEN', '/warden/dashboard')
    ).toBe('/warden/movements');
    expect(
      resolveSafeRedirect(
        '/guard/scanner',
        'SECURITY_GUARD',
        '/guard/dashboard'
      )
    ).toBe('/guard/scanner');
    expect(
      resolveSafeRedirect(
        '/mess-admin/attendance',
        'MESS_ADMIN',
        '/mess-admin/dashboard'
      )
    ).toBe('/mess-admin/attendance');
    expect(
      resolveSafeRedirect('/admin/finance', 'SUPER_ADMIN', '/admin/dashboard')
    ).toBe('/admin/finance');
  });

  // ============================================================================
  // 3. Missing demo account
  // ============================================================================
  it('3. Missing demo account in development provides clear, actionable instructions to seed DB', async () => {
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce(null);

    let thrownError: unknown = null;
    try {
      await AuthService.login({
        email: 'student@hostelflow.local',
        password: 'HostelFlow2026!',
      });
    } catch (err) {
      thrownError = err;
    }

    expect(thrownError).toBeInstanceOf(AppError);
    expect((thrownError as AppError).statusCode).toBe(404);
    expect((thrownError as AppError).message).toContain(
      "Run 'npm run db:seed'"
    );
  });

  // ============================================================================
  // 4. Invalid credentials
  // ============================================================================
  it('4. Invalid password for existing demo account rejects with 401 Unauthorized', async () => {
    const passwordHash = await hashPassword('HostelFlow2026!');

    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
      id: 'usr-student',
      email: 'student@hostelflow.local',
      passwordHash,
      fullName: 'Aarav Sharma',
      accountStatus: 'ACTIVE',
      deletedAt: null,
      roles: [],
      studentProfile: null,
      staffProfile: null,
    } as any);

    await expect(
      AuthService.login({
        email: 'student@hostelflow.local',
        password: 'WrongPassword123!',
      })
    ).rejects.toThrow('Invalid email or password');
  });

  // ============================================================================
  // 5. Database unavailable
  // ============================================================================
  it('5. Database unavailable returns HTTP 503 with actionable guidance instead of generic 500', () => {
    const dbError = new Error("Can't reach database server at localhost:5432");
    (dbError as any).name = 'PrismaClientInitializationError';

    const { statusCode, body } = formatErrorResponse(dbError);

    expect(statusCode).toBe(503);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('DATABASE_UNAVAILABLE');
    expect(body.error.message).toContain(
      'Database server is unreachable at localhost:5432'
    );
    expect(body.error.message).toContain('npm run db:seed');
  });

  // ============================================================================
  // 6. Session cookie creation and authentication hydration
  // ============================================================================
  it('6. Session cookie creation and token decoding during authentication hydration', async () => {
    const passwordHash = await hashPassword('HostelFlow2026!');

    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
      id: 'usr-student-01',
      email: 'student@hostelflow.local',
      passwordHash,
      fullName: 'Aarav Sharma',
      accountStatus: 'ACTIVE',
      deletedAt: null,
      roles: [
        {
          id: 'ur-1',
          scopeType: 'HOSTEL',
          hostelId: 'h-1',
          gateId: null,
          role: { code: 'STUDENT' },
        },
      ],
      studentProfile: { id: 'std-1' },
      staffProfile: null,
    } as any);

    vi.spyOn(prisma.user, 'update').mockResolvedValueOnce({} as any);

    const request = new NextRequest('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'student@hostelflow.local',
        password: 'HostelFlow2026!',
      }),
    });

    const response = await loginRoute(request);
    expect(response.status).toBe(200);

    const setCookie = response.headers.get('set-cookie');
    expect(setCookie).toBeDefined();
    expect(setCookie).toContain('hostelflow_session=');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('Path=/');

    // Extract token and verify hydration
    const tokenMatch = setCookie?.match(/hostelflow_session=([^;]+)/);
    const token = tokenMatch ? tokenMatch[1] : '';
    expect(token).toBeTruthy();

    const payload = verifyToken(token);
    expect(payload).not.toBeNull();
    expect(payload?.userId).toBe('usr-student-01');
    expect(payload?.email).toBe('student@hostelflow.local');
    expect(payload?.roles[0].code).toBe('STUDENT');

    // Extract token from mock request with cookie
    const dummyReq = new Request('http://localhost:3000/api/auth/me', {
      headers: { cookie: `hostelflow_session=${token}` },
    });
    expect(extractTokenFromRequest(dummyReq)).toBe(token);
  });

  // ============================================================================
  // 7. Expired or invalid session
  // ============================================================================
  it('7. Expired or invalid session is rejected by token verification', () => {
    // 1. Expired token
    const expiredToken = signToken(
      {
        userId: 'usr-expired',
        email: 'student@hostelflow.local',
        roles: [{ code: 'STUDENT', scopeType: 'HOSTEL' }],
      },
      -10 // Expired 10 seconds ago
    );
    expect(verifyToken(expiredToken)).toBeNull();

    // 2. Tampered signature
    const validToken = signToken(
      {
        userId: 'usr-valid',
        email: 'student@hostelflow.local',
        roles: [{ code: 'STUDENT', scopeType: 'HOSTEL' }],
      },
      3600
    );
    const tamperedToken = validToken.slice(0, -5) + 'xxxxx';
    expect(verifyToken(tamperedToken)).toBeNull();

    // 3. Malformed token
    expect(verifyToken('not.a.valid.jwt.token')).toBeNull();
  });

  // ============================================================================
  // 8. Unauthorized cross-role access
  // ============================================================================
  it('8. Unauthorized cross-role navigation redirects to role dashboard instead of causing 403', () => {
    // A warden logging in while redirect was set to student portal is routed to warden dashboard
    const wardenTarget = resolveSafeRedirect(
      '/student/dashboard',
      'WARDEN',
      '/warden/dashboard'
    );
    expect(wardenTarget).toBe('/warden/dashboard');

    // A student logging in while redirect was set to admin portal is routed to student dashboard
    const studentTarget = resolveSafeRedirect(
      '/admin/finance',
      'STUDENT',
      '/student/dashboard'
    );
    expect(studentTarget).toBe('/student/dashboard');

    // A security guard logging in while redirect was set to mess schedules is routed to guard dashboard
    const guardTarget = resolveSafeRedirect(
      '/mess-admin/schedules',
      'SECURITY_GUARD',
      '/guard/dashboard'
    );
    expect(guardTarget).toBe('/guard/dashboard');
  });

  // ============================================================================
  // 9. Malicious redirect parameter
  // ============================================================================
  it('9. Malicious open redirect parameters are rejected and neutralized', () => {
    expect(isSafeRedirectPath('https://malicious.com')).toBe(false);
    expect(isSafeRedirectPath('http://malicious.com')).toBe(false);
    expect(isSafeRedirectPath('//attacker.com')).toBe(false);
    expect(isSafeRedirectPath('/\\evil.com')).toBe(false);
    expect(isSafeRedirectPath('javascript:alert(1)')).toBe(false);
    expect(isSafeRedirectPath('data:text/html,<script>evil()</script>')).toBe(
      false
    );
    expect(isSafeRedirectPath('')).toBe(false);
    expect(isSafeRedirectPath(null)).toBe(false);

    // Fallback to role default
    expect(
      resolveSafeRedirect(
        'https://malicious.com',
        'STUDENT',
        '/student/dashboard'
      )
    ).toBe('/student/dashboard');
    expect(
      resolveSafeRedirect('//attacker.com', 'WARDEN', '/warden/dashboard')
    ).toBe('/warden/dashboard');
  });

  // ============================================================================
  // 10. Demo login disabled in production
  // ============================================================================
  it('10. Demo account lookup in production does not leak account presence (generic 401)', async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = 'production';

    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce(null);

    // In production, missing demo user throws standard 401, not 404 with seeding hints
    await expect(
      AuthService.login({
        email: 'student@hostelflow.local',
        password: 'HostelFlow2026!',
      })
    ).rejects.toThrow('Invalid email or password');
  });

  // ============================================================================
  // 11. Normal user login remains functional
  // ============================================================================
  it('11. Normal non-demo user login remains fully functional', async () => {
    const normalPassword = 'UserSecurePassword2026!';
    const passwordHash = await hashPassword(normalPassword);

    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
      id: 'usr-real-student',
      email: 'rohit.verma@college.edu',
      passwordHash,
      fullName: 'Rohit Verma',
      accountStatus: 'ACTIVE',
      deletedAt: null,
      roles: [
        {
          id: 'ur-1',
          scopeType: 'HOSTEL',
          hostelId: 'h-1',
          gateId: null,
          role: { code: 'STUDENT' },
        },
      ],
      studentProfile: { id: 'std-real-1' },
      staffProfile: null,
    } as any);

    vi.spyOn(prisma.user, 'update').mockResolvedValueOnce({} as any);

    const result = await AuthService.login({
      email: 'rohit.verma@college.edu',
      password: normalPassword,
    });

    expect(result.token).toBeDefined();
    expect(result.user.email).toBe('rohit.verma@college.edu');
    expect(result.user.role).toBe('STUDENT');
  });

  // ============================================================================
  // 12. Logout clears the session correctly
  // ============================================================================
  it('12. Logout route clears hostelflow_session cookie with maxAge: 0', async () => {
    const response = await logoutRoute();
    expect(response.status).toBe(200);

    const setCookie = response.headers.get('set-cookie');
    expect(setCookie).toBeDefined();
    expect(setCookie).toContain('hostelflow_session=;');
    expect(setCookie).toContain('Max-Age=0');
  });
});
