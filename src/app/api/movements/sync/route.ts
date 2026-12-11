import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireRole } from '@/lib/authorization/guards';
import { isAuthorizedForGate } from '@/lib/authorization/rbac';
import { GateMovementService } from '@/modules/gate-movement/gate-movement.service';
import { AppError, formatErrorResponse } from '@/lib/errors';
import { prisma } from '@/lib/prisma';

const syncBatchSchema = z.object({
  gateDeviceId: z.string().uuid(),
  batchIdempotencyKey: z.string().min(1),
  keyVersionNumber: z.number().int().positive(),
  events: z
    .array(
      z.object({
        clientEventId: z.string().min(1),
        qrTokenJti: z.string().min(1),
        studentId: z.string().uuid(),
        direction: z.enum(['ENTRY', 'EXIT']),
        deviceReportedAt: z.string(),
        verificationMethod: z
          .enum([
            'ED25519_QR_ONLINE',
            'ED25519_QR_OFFLINE',
            'GUARD_MANUAL_OVERRIDE',
            'BIOMETRIC_FALLBACK',
          ])
          .optional(),
      })
    )
    .max(500),
});

export async function POST(request: NextRequest) {
  try {
    const user = await requireRole(request, ['SUPER_ADMIN', 'SECURITY_GUARD']);
    const body = await request.json();

    let gateDeviceId = body.gateDeviceId;
    if (!gateDeviceId) {
      const activeDevice = await prisma.gateDevice.findFirst({
        where: { status: 'ACTIVE' },
      });
      gateDeviceId = activeDevice?.id;
    }

    if (!gateDeviceId) {
      throw AppError.notFound(
        'No active gate device found for synchronization'
      );
    }

    const device = await prisma.gateDevice.findUnique({
      where: { id: gateDeviceId },
      select: { gateId: true },
    });
    if (device && !isAuthorizedForGate(user, device.gateId)) {
      throw AppError.forbidden(
        'Guard is not authorized to synchronize offline batches for this gate'
      );
    }

    const batchIdempotencyKey =
      body.batchIdempotencyKey || body.batchId || `SYNC-BATCH-${Date.now()}`;
    const keyVersionNumber = body.keyVersionNumber ?? 1;

    let events = body.events;
    if (!events && Array.isArray(body.scans)) {
      events = body.scans.map((s: any) => ({
        clientEventId: s.scanId || s.clientEventId,
        qrTokenJti: s.qrTokenJti,
        studentId: s.studentId,
        direction: s.movementType || s.direction || 'ENTRY',
        deviceReportedAt: s.deviceTimestamp || s.deviceReportedAt,
        verificationMethod: 'ED25519_QR_OFFLINE',
      }));
    }

    const parsed = syncBatchSchema.safeParse({
      gateDeviceId,
      batchIdempotencyKey,
      keyVersionNumber,
      events: events ?? [],
    });

    if (!parsed.success) {
      throw AppError.badRequest(
        'Invalid offline sync batch payload (qrTokenJti and studentId are required)',
        parsed.error.flatten()
      );
    }

    const result = await GateMovementService.syncOfflineBatch({
      gateDeviceId: parsed.data.gateDeviceId,
      batchIdempotencyKey: parsed.data.batchIdempotencyKey,
      keyVersionNumber: parsed.data.keyVersionNumber,
      events: parsed.data.events,
    });

    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
