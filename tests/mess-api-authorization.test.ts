import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as evaluateReimbursement } from '@/app/api/reimbursements/evaluate/route';
import { POST as optInMeal } from '@/app/api/mess/opt-in/route';
import * as guards from '@/lib/authorization/guards';
import { AuthenticatedUser } from '@/lib/authorization/rbac';
import { AppError } from '@/lib/errors';
import { prisma } from '@/lib/prisma';
import { ReimbursementService } from '@/modules/reimbursements/reimbursement.service';
import { MessService } from '@/modules/mess/mess.service';

const HOSTEL_1_ID = '11111111-1111-4111-8111-111111111111';
const HOSTEL_2_ID = '22222222-2222-4222-8222-222222222222';
const STUDENT_1_ID = '33333333-3333-4333-8333-333333333333';
const STUDENT_2_ID = '44444444-4444-4444-8444-444444444444';
const LEAVE_1_ID = '55555555-5555-4555-8555-555555555555';

function makeUser(
  id: string,
  roleCode: AuthenticatedUser['roles'][number]['code'],
  hostelId: string | null = null
): AuthenticatedUser {
  return {
    id,
    email: `${roleCode.toLowerCase()}@hostelflow.test`,
    roles: [
      {
        code: roleCode,
        scopeType: roleCode === 'SUPER_ADMIN' ? 'GLOBAL' : 'HOSTEL',
        hostelId,
        gateId: null,
      },
    ],
  };
}

function makeStudentRecord(
  id: string,
  userId: string,
  hostelId: string | null
) {
  return {
    id,
    userId,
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

function makeRequest(url: string, body: unknown) {
  return new NextRequest(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/reimbursements/evaluate — Authorization & Hostel Scope', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  const validPayload = {
    studentId: STUDENT_1_ID,
    leaveRequestId: LEAVE_1_ID,
    claimType: 'FULL_DAY',
  };

  it('rejects unauthenticated requests with 401 without creating claims', async () => {
    vi.spyOn(guards, 'requireAuth').mockRejectedValue(
      AppError.unauthorized('Authentication required')
    );
    const claimSpy = vi.spyOn(ReimbursementService, 'evaluateAndClaim');

    const res = await evaluateReimbursement(
      makeRequest(
        'http://localhost:3005/api/reimbursements/evaluate',
        validPayload
      )
    );
    expect(res.status).toBe(401);
    expect(claimSpy).not.toHaveBeenCalled();
  });

  it('rejects SECURITY_GUARD with 403 without creating claims', async () => {
    vi.spyOn(guards, 'requireAuth').mockResolvedValue(
      makeUser('u-guard', 'SECURITY_GUARD', HOSTEL_1_ID)
    );
    const claimSpy = vi.spyOn(ReimbursementService, 'evaluateAndClaim');

    const res = await evaluateReimbursement(
      makeRequest(
        'http://localhost:3005/api/reimbursements/evaluate',
        validPayload
      )
    );
    expect(res.status).toBe(403);
    expect(claimSpy).not.toHaveBeenCalled();
  });

  it('rejects STUDENT attempting to evaluate reimbursement for another student', async () => {
    vi.spyOn(guards, 'requireAuth').mockResolvedValue(
      makeUser('u-stu-1', 'STUDENT', HOSTEL_1_ID)
    );
    vi.spyOn(prisma.student, 'findUnique').mockResolvedValue(
      makeStudentRecord(STUDENT_1_ID, 'u-stu-1', HOSTEL_1_ID) as never
    );
    const claimSpy = vi.spyOn(ReimbursementService, 'evaluateAndClaim');

    const res = await evaluateReimbursement(
      makeRequest('http://localhost:3005/api/reimbursements/evaluate', {
        ...validPayload,
        studentId: STUDENT_2_ID,
      })
    );
    expect(res.status).toBe(403);
    expect(claimSpy).not.toHaveBeenCalled();
  });

  it('allows STUDENT evaluating their own reimbursement', async () => {
    vi.spyOn(guards, 'requireAuth').mockResolvedValue(
      makeUser('u-stu-1', 'STUDENT', HOSTEL_1_ID)
    );
    vi.spyOn(prisma.student, 'findUnique').mockResolvedValue(
      makeStudentRecord(STUDENT_1_ID, 'u-stu-1', HOSTEL_1_ID) as never
    );
    const claimSpy = vi
      .spyOn(ReimbursementService, 'evaluateAndClaim')
      .mockResolvedValue({ id: 'reimb-1', status: 'PENDING' } as never);

    const res = await evaluateReimbursement(
      makeRequest('http://localhost:3005/api/reimbursements/evaluate', {
        leaveRequestId: LEAVE_1_ID,
        claimType: 'FULL_DAY',
      })
    );
    expect(res.status).toBe(201);
    expect(claimSpy).toHaveBeenCalledWith(
      expect.objectContaining({ studentId: STUDENT_1_ID })
    );
  });

  it('allows MESS_ADMIN for a student in the same assigned hostel', async () => {
    vi.spyOn(guards, 'requireAuth').mockResolvedValue(
      makeUser('u-mess-1', 'MESS_ADMIN', HOSTEL_1_ID)
    );
    vi.spyOn(prisma.student, 'findUnique').mockResolvedValue(
      makeStudentRecord(STUDENT_1_ID, 'u-stu-1', HOSTEL_1_ID) as never
    );
    vi.spyOn(prisma.messFacility, 'findFirst').mockResolvedValue({
      id: 'fac-1',
      hostelId: HOSTEL_1_ID,
    } as never);
    const claimSpy = vi
      .spyOn(ReimbursementService, 'evaluateAndClaim')
      .mockResolvedValue({ id: 'reimb-1', status: 'PENDING' } as never);

    const res = await evaluateReimbursement(
      makeRequest(
        'http://localhost:3005/api/reimbursements/evaluate',
        validPayload
      )
    );
    expect(res.status).toBe(201);
    expect(claimSpy).toHaveBeenCalledTimes(1);
  });

  it('rejects MESS_ADMIN for a student in a different hostel with 403', async () => {
    vi.spyOn(guards, 'requireAuth').mockResolvedValue(
      makeUser('u-mess-1', 'MESS_ADMIN', HOSTEL_1_ID)
    );
    vi.spyOn(prisma.student, 'findUnique').mockResolvedValue(
      makeStudentRecord(STUDENT_2_ID, 'u-stu-2', HOSTEL_2_ID) as never
    );
    vi.spyOn(prisma.messFacility, 'findFirst').mockResolvedValue({
      id: 'fac-1',
      hostelId: HOSTEL_1_ID,
    } as never);
    const claimSpy = vi.spyOn(ReimbursementService, 'evaluateAndClaim');

    const res = await evaluateReimbursement(
      makeRequest('http://localhost:3005/api/reimbursements/evaluate', {
        ...validPayload,
        studentId: STUDENT_2_ID,
      })
    );
    expect(res.status).toBe(403);
    expect(claimSpy).not.toHaveBeenCalled();
  });

  it('allows HOSTEL_ADMIN for a student in the same assigned hostel', async () => {
    vi.spyOn(guards, 'requireAuth').mockResolvedValue(
      makeUser('u-ha-1', 'HOSTEL_ADMIN', HOSTEL_1_ID)
    );
    vi.spyOn(prisma.student, 'findUnique').mockResolvedValue(
      makeStudentRecord(STUDENT_1_ID, 'u-stu-1', HOSTEL_1_ID) as never
    );
    vi.spyOn(prisma.messFacility, 'findFirst').mockResolvedValue({
      id: 'fac-1',
      hostelId: HOSTEL_1_ID,
    } as never);
    const claimSpy = vi
      .spyOn(ReimbursementService, 'evaluateAndClaim')
      .mockResolvedValue({ id: 'reimb-2', status: 'PENDING' } as never);

    const res = await evaluateReimbursement(
      makeRequest(
        'http://localhost:3005/api/reimbursements/evaluate',
        validPayload
      )
    );
    expect(res.status).toBe(201);
    expect(claimSpy).toHaveBeenCalledTimes(1);
  });

  it('rejects HOSTEL_ADMIN for a student in a different hostel with 403', async () => {
    vi.spyOn(guards, 'requireAuth').mockResolvedValue(
      makeUser('u-ha-1', 'HOSTEL_ADMIN', HOSTEL_1_ID)
    );
    vi.spyOn(prisma.student, 'findUnique').mockResolvedValue(
      makeStudentRecord(STUDENT_2_ID, 'u-stu-2', HOSTEL_2_ID) as never
    );
    vi.spyOn(prisma.messFacility, 'findFirst').mockResolvedValue({
      id: 'fac-1',
      hostelId: HOSTEL_1_ID,
    } as never);
    const claimSpy = vi.spyOn(ReimbursementService, 'evaluateAndClaim');

    const res = await evaluateReimbursement(
      makeRequest('http://localhost:3005/api/reimbursements/evaluate', {
        ...validPayload,
        studentId: STUDENT_2_ID,
      })
    );
    expect(res.status).toBe(403);
    expect(claimSpy).not.toHaveBeenCalled();
  });

  it('preserves SUPER_ADMIN platform-wide access across hostels', async () => {
    vi.spyOn(guards, 'requireAuth').mockResolvedValue(
      makeUser('u-super', 'SUPER_ADMIN', null)
    );
    vi.spyOn(prisma.student, 'findUnique').mockResolvedValue(
      makeStudentRecord(STUDENT_2_ID, 'u-stu-2', HOSTEL_2_ID) as never
    );
    const claimSpy = vi
      .spyOn(ReimbursementService, 'evaluateAndClaim')
      .mockResolvedValue({ id: 'reimb-3', status: 'PENDING' } as never);

    const res = await evaluateReimbursement(
      makeRequest('http://localhost:3005/api/reimbursements/evaluate', {
        ...validPayload,
        studentId: STUDENT_2_ID,
      })
    );
    expect(res.status).toBe(201);
    expect(claimSpy).toHaveBeenCalledWith(
      expect.objectContaining({ studentId: STUDENT_2_ID })
    );
  });
});

describe('POST /api/mess/opt-in — Student-Only Self-Service Authorization', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  const optInPayload = {
    mealDate: '2026-12-14',
    mealType: 'DINNER',
    optedIn: false,
  };

  it('rejects unauthenticated requests with 401 without modifying attendance', async () => {
    vi.spyOn(guards, 'requireAuth').mockRejectedValue(
      AppError.unauthorized('Authentication required')
    );
    const optInSpy = vi.spyOn(MessService, 'setMealOptIn');

    const res = await optInMeal(
      makeRequest('http://localhost:3005/api/mess/opt-in', optInPayload)
    );
    expect(res.status).toBe(401);
    expect(optInSpy).not.toHaveBeenCalled();
  });

  it.each([
    'WARDEN',
    'SECURITY_GUARD',
    'MESS_ADMIN',
    'HOSTEL_ADMIN',
    'SUPER_ADMIN',
  ] as const)(
    'rejects %s with 403 without modifying attendance',
    async (roleCode) => {
      vi.spyOn(guards, 'requireAuth').mockResolvedValue(
        makeUser(`u-${roleCode}`, roleCode, HOSTEL_1_ID)
      );
      const optInSpy = vi.spyOn(MessService, 'setMealOptIn');

      const res = await optInMeal(
        makeRequest('http://localhost:3005/api/mess/opt-in', {
          ...optInPayload,
          studentId: STUDENT_1_ID,
        })
      );
      expect(res.status).toBe(403);
      expect(optInSpy).not.toHaveBeenCalled();
    }
  );

  it('rejects STUDENT attempting to target another studentId with 403', async () => {
    vi.spyOn(guards, 'requireAuth').mockResolvedValue(
      makeUser('u-stu-1', 'STUDENT', HOSTEL_1_ID)
    );
    vi.spyOn(prisma.student, 'findUnique').mockResolvedValue(
      makeStudentRecord(STUDENT_1_ID, 'u-stu-1', HOSTEL_1_ID) as never
    );
    const optInSpy = vi.spyOn(MessService, 'setMealOptIn');

    const res = await optInMeal(
      makeRequest('http://localhost:3005/api/mess/opt-in', {
        ...optInPayload,
        studentId: STUDENT_2_ID,
      })
    );
    expect(res.status).toBe(403);
    expect(optInSpy).not.toHaveBeenCalled();
  });

  it('allows STUDENT updating their own meal preference when active allocation exists', async () => {
    vi.spyOn(guards, 'requireAuth').mockResolvedValue(
      makeUser('u-stu-1', 'STUDENT', HOSTEL_1_ID)
    );
    vi.spyOn(prisma.student, 'findUnique').mockResolvedValue(
      makeStudentRecord(STUDENT_1_ID, 'u-stu-1', HOSTEL_1_ID) as never
    );
    const optInSpy = vi.spyOn(MessService, 'setMealOptIn').mockResolvedValue({
      id: 'att-1',
      attendanceState: 'OPTED_OUT',
    } as never);

    const res = await optInMeal(
      makeRequest('http://localhost:3005/api/mess/opt-in', optInPayload)
    );
    expect(res.status).toBe(200);
    expect(optInSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        studentId: STUDENT_1_ID,
        mealType: 'DINNER',
        optedIn: false,
        actorUserId: 'u-stu-1',
      })
    );
  });
});
