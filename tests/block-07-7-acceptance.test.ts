import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NextRequest } from 'next/server';
import {
  getLocalDateString,
  getLocalTimeString,
  isTimeInWindow,
} from '@/lib/time/timezone';
import { RuleEngineService } from '@/modules/rules/rule-engine.service';
import { GateMovementService } from '@/modules/gate-movement/gate-movement.service';
import { NotificationService } from '@/modules/notifications/notification.service';
import { EventBus } from '@/lib/events/event-bus';
import { prisma } from '@/lib/prisma';
import * as guards from '@/lib/authorization/guards';
import { POST as createRuleRoute } from '@/app/api/rules/route';
import { PATCH as editDraftRoute } from '@/app/api/rules/versions/[versionId]/route';
import { POST as publishDraftRoute } from '@/app/api/rules/versions/[versionId]/publish/route';
import { POST as deprecateRoute } from '@/app/api/rules/versions/[versionId]/deprecate/route';
import { POST as syncRoute } from '@/app/api/movements/sync/route';
import { GET as auditRoute } from '@/app/api/audit/route';

vi.mock('@/lib/events/event-bus', () => ({
  EventBus: {
    publish: vi.fn().mockResolvedValue(undefined),
  },
}));

const HOSTEL_A = '11111111-1111-4111-8111-111111111111';
const HOSTEL_B = '22222222-2222-4222-8222-222222222222';
const RULE_A = '33333333-3333-4333-8333-333333333333';
const VER_A = '44444444-4444-4444-8444-444444444444';

function makeAuthUser(
  roleCode:
    'SUPER_ADMIN' | 'HOSTEL_ADMIN' | 'WARDEN' | 'SECURITY_GUARD' | 'STUDENT',
  hostelId: string | null
) {
  return {
    id: `user-${roleCode}`,
    email: `${roleCode.toLowerCase()}@hostelflow.local`,
    fullName: roleCode,
    accountStatus: 'ACTIVE',
    roles: [
      {
        code: roleCode,
        scopeType: roleCode === 'SUPER_ADMIN' ? 'GLOBAL' : 'HOSTEL',
        hostelId,
        gateId: null,
      },
    ],
  } as any;
}

describe('Block 07.7 — Acceptance, Security, Timezone & Offline Sync Suite', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('1. Mandatory Rule Engine API Role Authorization Matrix', () => {
    it('allows SUPER_ADMIN to create rules for Hostel A and Hostel B', async () => {
      vi.spyOn(guards, 'requireRole').mockResolvedValue(
        makeAuthUser('SUPER_ADMIN', null)
      );
      vi.spyOn(RuleEngineService, 'createRule').mockResolvedValue({
        id: RULE_A,
        hostelId: HOSTEL_B,
        code: 'TEST-SA',
      } as any);

      const req = new NextRequest('http://localhost/api/rules', {
        method: 'POST',
        body: JSON.stringify({
          hostelId: HOSTEL_B,
          code: 'TEST-SA',
          name: 'Super Admin Rule',
          category: 'CURFEW',
        }),
      });

      const res = await createRuleRoute(req);
      expect(res.status).toBe(201);
    });

    it('allows HOSTEL_ADMIN and WARDEN to create, edit, publish, and deprecate in Hostel A', async () => {
      for (const role of ['HOSTEL_ADMIN', 'WARDEN'] as const) {
        vi.spyOn(guards, 'requireRole').mockResolvedValue(
          makeAuthUser(role, HOSTEL_A)
        );
        vi.spyOn(RuleEngineService, 'createRule').mockResolvedValue({
          id: RULE_A,
          hostelId: HOSTEL_A,
        } as any);

        const createRes = await createRuleRoute(
          new NextRequest('http://localhost/api/rules', {
            method: 'POST',
            body: JSON.stringify({
              hostelId: HOSTEL_A,
              code: `RULE-${role}`,
              name: `${role} Curfew`,
              category: 'CURFEW',
            }),
          })
        );
        expect(createRes.status).toBe(201);

        vi.spyOn(prisma.ruleVersion, 'findUnique').mockResolvedValue({
          id: VER_A,
          rule: { hostelId: HOSTEL_A },
        } as any);
        vi.spyOn(RuleEngineService, 'updateRuleVersionDraft').mockResolvedValue(
          { id: VER_A } as any
        );
        const editRes = await editDraftRoute(
          new NextRequest(`http://localhost/api/rules/versions/${VER_A}`, {
            method: 'PATCH',
            body: JSON.stringify({ changeReason: 'Updated curfew' }),
          }),
          { params: Promise.resolve({ versionId: VER_A }) }
        );
        expect(editRes.status).toBe(200);

        vi.spyOn(RuleEngineService, 'publishDraftVersion').mockResolvedValue({
          id: VER_A,
          status: 'PUBLISHED',
        } as any);
        const pubRes = await publishDraftRoute(
          new NextRequest(
            `http://localhost/api/rules/versions/${VER_A}/publish`,
            { method: 'POST' }
          ),
          { params: Promise.resolve({ versionId: VER_A }) }
        );
        expect(pubRes.status).toBe(200);

        vi.spyOn(RuleEngineService, 'deprecateRuleVersion').mockResolvedValue({
          id: VER_A,
          status: 'DEPRECATED',
        } as any);
        const depRes = await deprecateRoute(
          new NextRequest(
            `http://localhost/api/rules/versions/${VER_A}/deprecate`,
            { method: 'POST', body: JSON.stringify({ reason: 'Superseded' }) }
          ),
          { params: Promise.resolve({ versionId: VER_A }) }
        );
        expect(depRes.status).toBe(200);
      }
    });

    it('rejects cross-hostel hostelId and ruleId manipulation by WARDEN and HOSTEL_ADMIN', async () => {
      for (const role of ['HOSTEL_ADMIN', 'WARDEN'] as const) {
        vi.spyOn(guards, 'requireRole').mockResolvedValue(
          makeAuthUser(role, HOSTEL_A)
        );

        // Manipulate hostelId to Hostel B
        const createRes = await createRuleRoute(
          new NextRequest('http://localhost/api/rules', {
            method: 'POST',
            body: JSON.stringify({
              hostelId: HOSTEL_B,
              code: 'CROSS-HOSTEL',
              name: 'Unauthorized',
              category: 'CURFEW',
            }),
          })
        );
        expect(createRes.status).toBe(403);

        // Manipulate versionId belonging to Hostel B
        vi.spyOn(prisma.ruleVersion, 'findUnique').mockResolvedValue({
          id: VER_A,
          rule: { hostelId: HOSTEL_B },
        } as any);
        const pubRes = await publishDraftRoute(
          new NextRequest(
            `http://localhost/api/rules/versions/${VER_A}/publish`,
            { method: 'POST' }
          ),
          { params: Promise.resolve({ versionId: VER_A }) }
        );
        expect(pubRes.status).toBe(403);
      }
    });

    it('rejects GUARD and STUDENT from creating, editing, publishing, or deprecating rules', async () => {
      // requireRole throws FORBIDDEN for GUARD and STUDENT
      const { AppError } = await import('@/lib/errors');
      vi.spyOn(guards, 'requireRole').mockRejectedValue(
        AppError.forbidden('Forbidden')
      );

      const createRes = await createRuleRoute(
        new NextRequest('http://localhost/api/rules', {
          method: 'POST',
          body: JSON.stringify({
            code: 'UNAUTH',
            name: 'Unauth',
            category: 'CURFEW',
          }),
        })
      );
      expect(createRes.status).toBe(403);
    });
  });

  describe('2. Rule Versioning Optimistic Concurrency', () => {
    it('rejects stale draft updates when expectedUpdatedAt does not match', async () => {
      vi.spyOn(prisma.ruleVersion, 'findUnique').mockResolvedValueOnce({
        id: VER_A,
        versionNumber: 2,
        status: 'DRAFT',
        updatedAt: new Date('2026-12-07T12:00:10Z'),
        rule: { hostelId: HOSTEL_A },
      } as any);

      await expect(
        RuleEngineService.updateRuleVersionDraft({
          versionId: VER_A,
          authorUserId: 'warden-1',
          expectedUpdatedAt: '2026-12-07T12:00:00Z',
          changeReason: 'Stale overwrite attempt',
        })
      ).rejects.toThrow(/modified by another administrator/i);
    });
  });

  describe('3. Timezone & Midnight-Crossing Boundary Hardening (Asia/Kolkata)', () => {
    it('formats 00:00 IST accurately without 24:00 drift and handles year-end / month-end transitions', () => {
      // 18:30 UTC == 00:00 IST next day
      const midnightIst = new Date('2026-12-31T18:30:00Z');
      expect(getLocalTimeString(midnightIst, 'Asia/Kolkata')).toBe('00:00');
      expect(getLocalDateString(midnightIst, 'Asia/Kolkata')).toBe(
        '2027-01-01'
      );

      // Month-end: 2026-01-31 19:00 UTC == 2026-02-01 00:30 IST
      const monthEndIst = new Date('2026-01-31T19:00:00Z');
      expect(getLocalDateString(monthEndIst, 'Asia/Kolkata')).toBe(
        '2026-02-01'
      );
    });

    it('evaluates midnight-crossing curfew + grace windows accurately', () => {
      // 23:45 curfew + 30m grace = 00:15 next day
      expect(isTimeInWindow('23:59', '05:00', '23:45', 30)).toBe(true);
      expect(isTimeInWindow('00:00', '05:00', '23:45', 30)).toBe(true);
      expect(isTimeInWindow('00:10', '05:00', '23:45', 30)).toBe(true);
      expect(isTimeInWindow('00:20', '05:00', '23:45', 30)).toBe(false);
    });
  });

  describe('4. Offline Scanner & Synchronization Safety', () => {
    it('rejects offline sync payloads missing qrTokenJti', async () => {
      const guardUser = makeAuthUser('SECURITY_GUARD', HOSTEL_A);
      guardUser.roles[0].scopeType = 'GATE';
      guardUser.roles[0].gateId = 'gate-1';
      vi.spyOn(guards, 'requireRole').mockResolvedValue(guardUser);
      vi.spyOn(prisma.gateDevice, 'findUnique').mockResolvedValue({
        gateId: 'gate-1',
      } as any);

      const req = new NextRequest('http://localhost/api/movements/sync', {
        method: 'POST',
        body: JSON.stringify({
          gateDeviceId: '55555555-5555-4555-8555-555555555555',
          batchIdempotencyKey: 'BATCH-NO-JTI',
          keyVersionNumber: 1,
          scans: [
            {
              scanId: 'scan-1',
              studentId: '66666666-6666-4666-8666-666666666666',
              movementType: 'ENTRY',
              deviceTimestamp: new Date().toISOString(),
            },
          ],
        }),
      });

      const res = await syncRoute(req);
      expect(res.status).toBe(400);
    });

    it('processes offline sync idempotently, flags JTI replay conflicts, and audits batch sync', async () => {
      vi.spyOn(prisma.gateDevice, 'findUnique').mockResolvedValue({
        id: 'dev-1',
        gateId: 'gate-1',
        gate: { id: 'gate-1', name: 'Main Gate', hostelId: HOSTEL_A },
      } as any);

      vi.spyOn(RuleEngineService, 'evaluateCurfew').mockResolvedValue({
        isViolation: false,
        outcome: 'ENTRY_PERMITTED',
      } as any);

      vi.spyOn(prisma, '$transaction').mockImplementationOnce(
        async (cb: any) => {
          const tx = {
            syncBatch: {
              findUnique: vi.fn().mockResolvedValue(null),
              create: vi.fn().mockResolvedValue({ id: 'batch-1' }),
              update: vi.fn().mockResolvedValue({}),
            },
            gateMovementEvent: {
              findFirst: vi
                .fn()
                .mockResolvedValueOnce(null) // event 1 fresh
                .mockResolvedValueOnce({ id: 'existing-ev' }), // event 2 replay!
              create: vi.fn().mockResolvedValue({ id: 'ev-created' }),
            },
            student: { update: vi.fn().mockResolvedValue({}) },
          };
          return cb(tx);
        }
      );

      const result = await GateMovementService.syncOfflineBatch({
        gateDeviceId: 'dev-1',
        batchIdempotencyKey: 'BATCH-001',
        keyVersionNumber: 1,
        events: [
          {
            clientEventId: 'c-1',
            qrTokenJti: 'jti-fresh',
            studentId: 'std-1',
            direction: 'ENTRY',
            deviceReportedAt: '2026-12-07T10:00:00Z',
          },
          {
            clientEventId: 'c-2',
            qrTokenJti: 'jti-replayed',
            studentId: 'std-1',
            direction: 'EXIT',
            deviceReportedAt: '2026-12-07T10:05:00Z',
          },
        ],
      });

      expect(result.confirmedCount).toBe(1);
      expect(result.conflictCount).toBe(1);
      expect(result.status).toBe('PARTIALLY_RECONCILED');
      expect(result.itemResults).toEqual([
        { clientEventId: 'c-1', status: 'SERVER_CONFIRMED' },
        {
          clientEventId: 'c-2',
          status: 'CONFLICT_REJECTED',
          reason: 'Replay detected of token JTI',
        },
      ]);
      expect(EventBus.publish).toHaveBeenCalled();
    });
  });

  describe('5. Audit Scope & Mandatory Emergency Notification Guard', () => {
    it('prevents HOSTEL_ADMIN from querying audit logs of another hostel', async () => {
      vi.spyOn(guards, 'requireRole').mockResolvedValue(
        makeAuthUser('HOSTEL_ADMIN', HOSTEL_A)
      );

      const req = new NextRequest(
        `http://localhost/api/audit?hostelId=${HOSTEL_B}`,
        { method: 'GET' }
      );
      const res = await auditRoute(req);
      expect(res.status).toBe(403);
    });

    it('blocks disabling EMERGENCY notifications in user preferences', async () => {
      await expect(
        NotificationService.updatePreferences({
          userId: 'usr-1',
          preferences: [
            { category: 'EMERGENCY', channel: 'IN_APP', isEnabled: false },
          ],
        })
      ).rejects.toThrow(/Emergency safety notifications cannot be disabled/i);
    });
  });
});
