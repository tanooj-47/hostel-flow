import { describe, it, expect, beforeEach, vi } from 'vitest';
import { MessService } from '@/modules/mess/mess.service';
import { resolveAuthorizedMessScope } from '@/lib/authorization/mess-scope';
import { AuthenticatedUser } from '@/lib/authorization/rbac';
import { prisma } from '@/lib/prisma';

describe('HostelFlow — Mess Completion & Scope Authorization', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('persists student meal opt-out into messAttendance', async () => {
    vi.spyOn(prisma.student, 'findUnique').mockResolvedValue({
      id: 'stu-1',
      allocations: [
        {
          bed: {
            room: {
              floor: {
                block: { hostelId: 'hostel-1' },
              },
            },
          },
        },
      ],
    } as never);

    vi.spyOn(prisma.messFacility, 'findFirst').mockResolvedValue({
      id: 'fac-1',
      name: 'Bhaskara Dining Hall',
      hostelId: 'hostel-1',
    } as never);

    vi.spyOn(prisma.mealSchedule, 'findFirst').mockResolvedValue({
      id: 'sched-1',
      mealType: 'DINNER',
    } as never);

    vi.spyOn(prisma.mealRedemption, 'findFirst').mockResolvedValue(null);

    const upsertSpy = vi
      .spyOn(prisma.messAttendance, 'upsert')
      .mockResolvedValue({
        id: 'att-1',
        attendanceState: 'OPTED_OUT',
      } as never);

    const res = await MessService.setMealOptIn({
      studentId: 'stu-1',
      mealDate: new Date('2026-12-13'),
      mealType: 'DINNER',
      optedIn: false,
      actorUserId: 'usr-1',
    });

    expect(res.attendanceState).toBe('OPTED_OUT');
    expect(upsertSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({
          attendanceState: 'OPTED_OUT',
          isOptedOut: true,
        }),
      })
    );
  });

  it('blocks MESS_ADMIN from accessing another hostel mess scope', async () => {
    const messAdmin: AuthenticatedUser = {
      id: 'u-mess-1',
      email: 'mess1@hostelflow.test',
      roles: [
        {
          code: 'MESS_ADMIN',
          scopeType: 'HOSTEL',
          hostelId: 'hostel-1',
          gateId: null,
        },
      ],
    };

    await expect(
      resolveAuthorizedMessScope(messAdmin, 'hostel-2')
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it('resolves assigned hostel mess facility for MESS_ADMIN', async () => {
    const messAdmin: AuthenticatedUser = {
      id: 'u-mess-1',
      email: 'mess1@hostelflow.test',
      roles: [
        {
          code: 'MESS_ADMIN',
          scopeType: 'HOSTEL',
          hostelId: 'hostel-1',
          gateId: null,
        },
      ],
    };

    vi.spyOn(prisma.messFacility, 'findFirst').mockResolvedValue({
      id: 'fac-1',
      hostelId: 'hostel-1',
      name: 'Bhaskara Dining Hall',
      hostel: {
        id: 'hostel-1',
        name: 'Bhaskara Hall (Demo)',
        code: 'DEMO-BH-1',
      },
    } as never);

    const scope = await resolveAuthorizedMessScope(messAdmin);
    expect(scope.hostelId).toBe('hostel-1');
    expect(scope.facility?.id).toBe('fac-1');
  });
});
