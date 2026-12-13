import { describe, it, expect, beforeEach, vi } from 'vitest';
import { z } from 'zod';
import { formatErrorResponse } from '@/lib/errors';
import { StudentService } from '@/modules/students/student.service';
import { ComplaintService } from '@/modules/complaints/complaint.service';
import { AuthenticatedUser } from '@/lib/authorization/rbac';
import { prisma } from '@/lib/prisma';

vi.mock('@/lib/events/event-bus', () => ({
  EventBus: {
    publish: vi.fn().mockResolvedValue(undefined),
  },
}));

describe('HostelFlow — Registration & Complaints Service', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('creates a dedicated 1:1 GeneralAccount sub-ledger during StudentService.registerStudent', async () => {
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue(null);
    vi.spyOn(prisma.student, 'findUnique').mockResolvedValue(null);

    const upsertGenAccount = vi
      .fn()
      .mockResolvedValue({ id: 'gen-acc-unique-1' });
    const createSfa = vi.fn().mockResolvedValue({ id: 'sfa-1' });

    vi.spyOn(prisma, '$transaction').mockImplementation((async (
      cb: (tx: unknown) => Promise<unknown>
    ) => {
      const mockTx = {
        user: {
          create: vi.fn().mockResolvedValue({
            id: 'user-1',
            email: 'newstudent@hostelflow.test',
          }),
        },
        role: {
          findUnique: vi.fn().mockResolvedValue({ id: 'role-student' }),
        },
        userRole: { create: vi.fn().mockResolvedValue({}) },
        student: {
          create: vi.fn().mockResolvedValue({
            id: 'student-1',
            rollNumber: 'NEW-2026-001',
          }),
        },
        chartOfAccounts: {
          findFirst: vi.fn().mockResolvedValue({ id: 'chart-1100' }),
        },
        generalAccount: { upsert: upsertGenAccount },
        studentFinancialAccount: { create: createSfa },
      };
      return cb(mockTx);
    }) as never);

    const res = await StudentService.registerStudent({
      fullName: 'Test Resident',
      email: 'newstudent@hostelflow.test',
      rollNumber: 'new-2026-001',
      password: 'Password123',
    });

    expect(res.user.email).toBe('newstudent@hostelflow.test');
    expect(upsertGenAccount).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { accountNumber: 'GA-SFA-NEW-2026-001' },
      })
    );
    expect(createSfa).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          generalAccountId: 'gen-acc-unique-1',
          accountNumber: 'SFA-NEW-2026-001',
        }),
      })
    );
  });

  it('rejects duplicate email on StudentService.registerStudent with conflict error', async () => {
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
      id: 'existing-u',
    } as never);

    await expect(
      StudentService.registerStudent({
        fullName: 'Dup User',
        email: 'dup@hostelflow.test',
        rollNumber: 'DUP-001',
        password: 'Password123',
      })
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it('blocks cross-hostel warden from updating another hostel complaint', async () => {
    vi.spyOn(prisma.complaint, 'findUnique').mockResolvedValue({
      id: 'comp-1',
      hostelId: 'hostel-2',
      status: 'PENDING',
      student: { id: 'stu-1', userId: 'u-stu-1', rollNumber: 'R-01' },
    } as never);

    const wardenUser: AuthenticatedUser = {
      id: 'u-warden-1',
      email: 'warden1@hostelflow.test',
      roles: [
        {
          code: 'WARDEN',
          scopeType: 'HOSTEL',
          hostelId: 'hostel-1',
          gateId: null,
        },
      ],
    };

    await expect(
      ComplaintService.updateComplaintStatus(wardenUser, 'comp-1', {
        status: 'RESOLVED',
        resolutionNotes: 'Fixed',
      })
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it('allows student owner to reopen only a RESOLVED complaint', async () => {
    vi.spyOn(prisma.complaint, 'findUnique').mockResolvedValue({
      id: 'comp-2',
      hostelId: 'hostel-1',
      status: 'PENDING',
      student: { id: 'stu-1', userId: 'u-stu-1', rollNumber: 'R-01' },
    } as never);

    const studentUser: AuthenticatedUser = {
      id: 'u-stu-1',
      email: 'student001@hostelflow.test',
      roles: [
        {
          code: 'STUDENT',
          scopeType: 'HOSTEL',
          hostelId: 'hostel-1',
          gateId: null,
        },
      ],
    };

    await expect(
      ComplaintService.updateComplaintStatus(studentUser, 'comp-2', {
        status: 'RESOLVED',
      })
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it('formats Zod validation errors as HTTP 400 VALIDATION_ERROR instead of 500', () => {
    const schema = z.object({ title: z.string().min(4) });
    let caught: unknown;
    try {
      schema.parse({ title: 'ab' });
    } catch (err) {
      caught = err;
    }
    const formatted = formatErrorResponse(caught);
    expect(formatted.statusCode).toBe(400);
    expect(formatted.body.error.code).toBe('VALIDATION_ERROR');
  });
});
