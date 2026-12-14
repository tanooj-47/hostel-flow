import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { NextRequest } from 'next/server';
import { GateMovementService } from '@/modules/gate-movement/gate-movement.service';
import { POST as scanRoute } from '@/app/api/movements/scan/route';
import { RuleEngineService } from '@/modules/rules/rule-engine.service';
import { StudentLockManager } from '@/lib/locking';
import { EventBus } from '@/lib/events/event-bus';
import { prisma } from '@/lib/prisma';
import * as guards from '@/lib/authorization/guards';
import { RuleEngineWorkspace } from '@/components/rules/RuleEngineWorkspace';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { NotificationProvider } from '@/contexts/NotificationContext';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { api } from '@/lib/api-client';

const mockReplace = vi.fn();
let mockPathname = '/warden/dashboard';

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    replace: mockReplace,
    push: vi.fn(),
    refresh: vi.fn(),
  }),
  usePathname: () => mockPathname,
}));

const HOSTEL_1 = '11111111-1111-4111-8111-111111111111';
const HOSTEL_2 = '22222222-2222-4222-8222-222222222222';
const GATE_1 = '33333333-3333-4333-8333-333333333333';
const GATE_2 = '44444444-4444-4444-8444-444444444444';
const DEVICE_1 = '55555555-5555-4555-8555-555555555555';
const STUDENT_1 = '66666666-6666-4666-8666-666666666666';

function makeStudentWithHostel(
  locationState: string,
  hostelId: string = HOSTEL_1
) {
  return {
    id: STUDENT_1,
    userId: 'user-stu-1',
    rollNumber: 'HF2026001',
    currentLocationState: locationState,
    user: {
      id: 'user-stu-1',
      fullName: 'Aarav Reddy',
      accountStatus: 'ACTIVE',
    },
    allocations: hostelId
      ? [
          {
            bed: {
              room: {
                floor: {
                  block: { hostelId },
                },
              },
            },
          },
        ]
      : [],
  };
}

describe('DEF-P5-01: Gate Movement State Validation & Concurrency', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(EventBus, 'publish').mockResolvedValue(undefined as never);
    vi.spyOn(RuleEngineService, 'evaluateCurfew').mockResolvedValue({
      isViolation: false,
      outcome: 'ENTRY_PERMITTED',
    } as never);
    vi.spyOn(StudentLockManager, 'acquireStudentLock').mockResolvedValue(
      undefined
    );
  });

  async function generateValidToken() {
    vi.spyOn(prisma.student, 'findUnique').mockResolvedValueOnce({
      id: STUDENT_1,
      rollNumber: 'HF2026001',
      user: { accountStatus: 'ACTIVE' },
    } as never);
    const qr = await GateMovementService.generateDynamicQr({
      studentId: STUDENT_1,
    });
    return qr.qrToken;
  }

  function mockScanEnvironment(
    currentLocationState: string,
    studentHostelId: string = HOSTEL_1,
    gateHostelId: string = HOSTEL_1
  ) {
    vi.spyOn(prisma.gateDevice, 'findUnique').mockResolvedValue({
      id: DEVICE_1,
      gateId: GATE_1,
      status: 'ACTIVE',
      gate: {
        id: GATE_1,
        name: 'Bhaskara Main Gate',
        hostelId: gateHostelId,
        isActive: true,
      },
    } as never);
    vi.spyOn(prisma.student, 'findUnique').mockResolvedValue({
      id: STUDENT_1,
      userId: 'user-stu-1',
      rollNumber: 'HF2026001',
      currentLocationState,
      user: { fullName: 'Aarav Reddy', accountStatus: 'ACTIVE' },
    } as never);

    const eventCreate = vi.fn().mockImplementation(async ({ data }) => ({
      id: 'evt-1',
      ...data,
      serverAuthoritativeAt: new Date(),
    }));
    const verifCreate = vi.fn().mockResolvedValue({ id: 'verif-1' });
    const studentUpdate = vi.fn().mockResolvedValue({ id: STUDENT_1 });

    vi.spyOn(prisma, '$transaction').mockImplementation((async (
      cb: (tx: unknown) => Promise<unknown>
    ) => {
      const tx = {
        student: {
          findUnique: vi
            .fn()
            .mockResolvedValue(
              makeStudentWithHostel(currentLocationState, studentHostelId)
            ),
          update: studentUpdate,
        },
        gateMovementEvent: {
          findFirst: vi.fn().mockResolvedValue(null),
          create: eventCreate,
        },
        movementVerification: { create: verifCreate },
      };
      return cb(tx);
    }) as never);

    return { eventCreate, studentUpdate };
  }

  it('allows valid ENTRY when student is OUTSIDE', async () => {
    const token = await generateValidToken();
    const { eventCreate, studentUpdate } = mockScanEnvironment('OUTSIDE');

    const res = await GateMovementService.processScan({
      qrToken: token,
      gateDeviceId: DEVICE_1,
      direction: 'ENTRY',
      guardUserId: 'guard-1',
    });

    expect(res.student.locationState).toBe('INSIDE');
    expect(eventCreate).toHaveBeenCalledTimes(1);
    expect(studentUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ currentLocationState: 'INSIDE' }),
      })
    );
  });

  it('allows valid EXIT when student is INSIDE', async () => {
    const token = await generateValidToken();
    const { eventCreate, studentUpdate } = mockScanEnvironment('INSIDE');

    const res = await GateMovementService.processScan({
      qrToken: token,
      gateDeviceId: DEVICE_1,
      direction: 'EXIT',
      guardUserId: 'guard-1',
    });

    expect(res.student.locationState).toBe('OUTSIDE');
    expect(eventCreate).toHaveBeenCalledTimes(1);
    expect(studentUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ currentLocationState: 'OUTSIDE' }),
      })
    );
  });

  it('rejects duplicate ENTRY when student is already INSIDE without writing events', async () => {
    const token = await generateValidToken();
    const { eventCreate, studentUpdate } = mockScanEnvironment('INSIDE');

    await expect(
      GateMovementService.processScan({
        qrToken: token,
        gateDeviceId: DEVICE_1,
        direction: 'ENTRY',
        guardUserId: 'guard-1',
      })
    ).rejects.toMatchObject({ statusCode: 409 });

    expect(eventCreate).not.toHaveBeenCalled();
    expect(studentUpdate).not.toHaveBeenCalled();
  });

  it('rejects duplicate EXIT when student is already OUTSIDE without writing events', async () => {
    const token = await generateValidToken();
    const { eventCreate, studentUpdate } = mockScanEnvironment('OUTSIDE');

    await expect(
      GateMovementService.processScan({
        qrToken: token,
        gateDeviceId: DEVICE_1,
        direction: 'EXIT',
        guardUserId: 'guard-1',
      })
    ).rejects.toMatchObject({ statusCode: 409 });

    expect(eventCreate).not.toHaveBeenCalled();
    expect(studentUpdate).not.toHaveBeenCalled();
  });

  it('rejects invalid current gate state without writing events', async () => {
    const token = await generateValidToken();
    const { eventCreate, studentUpdate } = mockScanEnvironment('UNKNOWN');

    await expect(
      GateMovementService.processScan({
        qrToken: token,
        gateDeviceId: DEVICE_1,
        direction: 'ENTRY',
        guardUserId: 'guard-1',
      })
    ).rejects.toMatchObject({ statusCode: 400 });

    expect(eventCreate).not.toHaveBeenCalled();
    expect(studentUpdate).not.toHaveBeenCalled();
  });

  it('rejects expired QR token', async () => {
    vi.spyOn(prisma.student, 'findUnique').mockResolvedValueOnce({
      id: STUDENT_1,
      rollNumber: 'HF2026001',
      user: { accountStatus: 'ACTIVE' },
    } as never);
    const { qrToken } = await GateMovementService.generateDynamicQr({
      studentId: STUDENT_1,
      validitySeconds: -10,
    });

    await expect(
      GateMovementService.processScan({
        qrToken,
        gateDeviceId: DEVICE_1,
        direction: 'EXIT',
      })
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('rejects invalid cryptographic QR signature', async () => {
    const token = await generateValidToken();
    const [payload] = token.split('.');

    await expect(
      GateMovementService.processScan({
        qrToken: `${payload}.tampered_invalid_signature`,
        gateDeviceId: DEVICE_1,
        direction: 'EXIT',
      })
    ).rejects.toMatchObject({ statusCode: 401 });
  });

  it('rejects cross-hostel student scan and unauthorized guard gate scan', async () => {
    const token = await generateValidToken();
    const { eventCreate } = mockScanEnvironment('INSIDE', HOSTEL_2, HOSTEL_1);

    await expect(
      GateMovementService.processScan({
        qrToken: token,
        gateDeviceId: DEVICE_1,
        direction: 'EXIT',
      })
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(eventCreate).not.toHaveBeenCalled();

    // Route-level guard gate scope check
    vi.spyOn(guards, 'requireRole').mockResolvedValue({
      id: 'guard-2',
      email: 'guard2@hostelflow.test',
      roles: [
        {
          code: 'SECURITY_GUARD',
          scopeType: 'GATE',
          hostelId: null,
          gateId: GATE_2,
        },
      ],
    });
    vi.spyOn(prisma.gateDevice, 'findUnique').mockResolvedValue({
      id: DEVICE_1,
      gateId: GATE_1,
      gate: { id: GATE_1, hostelId: HOSTEL_1 },
    } as never);

    const req = new NextRequest('http://localhost:3005/api/movements/scan', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        qrToken: token,
        gateDeviceId: DEVICE_1,
        direction: 'EXIT',
      }),
    });
    const res = await scanRoute(req);
    expect(res.status).toBe(403);
  });

  it('allows GATE-scoped SECURITY_GUARD to scan at their assigned gate via POST /api/movements/scan', async () => {
    const token = await generateValidToken();
    const { eventCreate } = mockScanEnvironment('INSIDE', HOSTEL_1, HOSTEL_1);

    vi.spyOn(guards, 'requireRole').mockResolvedValue({
      id: 'guard-1',
      email: 'guard1@hostelflow.test',
      roles: [
        {
          code: 'SECURITY_GUARD',
          scopeType: 'GATE',
          hostelId: null,
          gateId: GATE_1,
        },
      ],
    });
    vi.spyOn(prisma.gateDevice, 'findFirst').mockResolvedValue({
      id: DEVICE_1,
      gateId: GATE_1,
    } as never);

    const req = new NextRequest('http://localhost:3005/api/movements/scan', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        qrToken: token,
        direction: 'EXIT',
      }),
    });
    const res = await scanRoute(req);
    expect(res.status).toBe(200);
    expect(eventCreate).toHaveBeenCalledTimes(1);
  });

  it('serializes concurrent duplicate-direction EXIT requests so only one succeeds', async () => {
    const t1 = await generateValidToken();
    const t2 = await generateValidToken();

    let state = 'INSIDE';
    let inLock = Promise.resolve();
    vi.spyOn(prisma.gateDevice, 'findUnique').mockResolvedValue({
      id: DEVICE_1,
      gateId: GATE_1,
      status: 'ACTIVE',
      gate: {
        id: GATE_1,
        name: 'Bhaskara Main Gate',
        hostelId: HOSTEL_1,
        isActive: true,
      },
    } as never);
    vi.spyOn(prisma.student, 'findUnique').mockResolvedValue({
      id: STUDENT_1,
      userId: 'user-stu-1',
      rollNumber: 'HF2026001',
      currentLocationState: 'INSIDE',
      user: { fullName: 'Aarav Reddy', accountStatus: 'ACTIVE' },
    } as never);

    vi.spyOn(prisma, '$transaction').mockImplementation((async (
      cb: (tx: unknown) => Promise<unknown>
    ) => {
      const prev = inLock;
      let release!: () => void;
      inLock = new Promise<void>((r) => {
        release = r;
      });
      await prev;
      try {
        const tx = {
          student: {
            findUnique: vi.fn(async () =>
              makeStudentWithHostel(state, HOSTEL_1)
            ),
            update: vi.fn(
              async ({ data }: { data: { currentLocationState: string } }) => {
                state = data.currentLocationState;
                return { id: STUDENT_1 };
              }
            ),
          },
          gateMovementEvent: {
            findFirst: vi.fn().mockResolvedValue(null),
            create: vi.fn(async ({ data }) => ({
              id: `evt-${Math.random()}`,
              ...data,
              serverAuthoritativeAt: new Date(),
            })),
          },
          movementVerification: {
            create: vi.fn().mockResolvedValue({ id: 'v-1' }),
          },
        };
        return await cb(tx);
      } finally {
        release();
      }
    }) as never);

    const results = await Promise.allSettled([
      GateMovementService.processScan({
        qrToken: t1,
        gateDeviceId: DEVICE_1,
        direction: 'EXIT',
      }),
      GateMovementService.processScan({
        qrToken: t2,
        gateDeviceId: DEVICE_1,
        direction: 'EXIT',
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({
      statusCode: 409,
    });
  });
});

describe('DEF-P5-02: Rule Engine Immediate Refresh Without Reload', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockPathname = '/warden/rules';
    mockReplace.mockReset();
  });

  it('updates displayed rules immediately after creating a rule and requests no-store data', async () => {
    const initialRules = [
      {
        id: 'rule-1',
        code: 'CURFEW-1',
        name: 'Existing Curfew',
        category: 'CURFEW',
        isActive: true,
        hostelId: HOSTEL_1,
        ruleVersions: [],
      },
    ];
    const createdRule = {
      id: 'rule-2',
      code: 'P5-NEW-RULE',
      name: 'New Immediate Rule',
      category: 'CURFEW',
      isActive: true,
      hostelId: HOSTEL_1,
      ruleVersions: [],
    };

    let rulesFetchCount = 0;
    const getSpy = vi.spyOn(api, 'get').mockImplementation((async (
      url: string
    ) => {
      if (url === '/api/auth/me') {
        return {
          id: 'w-1',
          email: 'warden1@hostelflow.test',
          fullName: 'Warden',
          accountStatus: 'ACTIVE',
          role: 'WARDEN',
          scopeType: 'HOSTEL',
          scopeId: HOSTEL_1,
        };
      }
      if (url.startsWith('/api/notifications')) {
        return { notifications: [], unreadCount: 0 };
      }
      if (url.startsWith('/api/rules/effective')) return null;
      if (url.startsWith('/api/rules/violations')) return { items: [] };
      if (url.startsWith('/api/rules')) {
        rulesFetchCount += 1;
        return rulesFetchCount === 1
          ? initialRules
          : [createdRule, ...initialRules];
      }
      return [];
    }) as never);

    vi.spyOn(api, 'post').mockResolvedValue(createdRule as never);

    render(
      <AuthProvider>
        <NotificationProvider>
          <RuleEngineWorkspace allowedRoles={['WARDEN']} />
        </NotificationProvider>
      </AuthProvider>
    );

    await screen.findByText('Existing Curfew');

    fireEvent.click(
      screen.getByRole('button', { name: /Create Hostel Rule/i })
    );
    const codeInput = screen.getByPlaceholderText('e.g. CURFEW-EXAM-2026');
    fireEvent.change(codeInput, {
      target: { value: 'P5-NEW-RULE' },
    });
    fireEvent.change(
      screen.getByPlaceholderText('e.g. Semester Examination Curfew'),
      {
        target: { value: 'New Immediate Rule' },
      }
    );
    fireEvent.submit(codeInput.closest('form')!);

    await screen.findByText('New Immediate Rule');
    expect(getSpy).toHaveBeenCalledWith(
      '/api/rules',
      expect.objectContaining({ cache: 'no-store' })
    );
  });
});

describe('DEF-P5-03: Logout Redirects Cleanly to /login', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockPathname = '/warden/dashboard';
    mockReplace.mockReset();
  });

  function LogoutHarness() {
    const { logout } = useAuth();
    return (
      <ProtectedRoute allowedRoles={['WARDEN']}>
        <button type="button" onClick={() => logout()}>
          Sign Out
        </button>
      </ProtectedRoute>
    );
  }

  it('redirects to /login without appending ?redirect= on explicit logout', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      id: 'w-1',
      email: 'warden1@hostelflow.test',
      fullName: 'Warden',
      accountStatus: 'ACTIVE',
      role: 'WARDEN',
      scopeType: 'HOSTEL',
      scopeId: HOSTEL_1,
    } as never);
    vi.spyOn(api, 'post').mockResolvedValue({ success: true } as never);

    render(
      <AuthProvider>
        <LogoutHarness />
      </AuthProvider>
    );

    const signOutBtn = await screen.findByRole('button', { name: 'Sign Out' });
    fireEvent.click(signOutBtn);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/login');
    });
    expect(mockReplace).not.toHaveBeenCalledWith(
      expect.stringContaining('?redirect=')
    );
  });

  it('still appends ?redirect= when an unauthenticated user visits a protected route directly', async () => {
    vi.spyOn(api, 'get').mockRejectedValue(new Error('Unauthorized'));

    render(
      <AuthProvider>
        <LogoutHarness />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith(
        '/login?redirect=%2Fwarden%2Fdashboard'
      );
    });
  });
});
