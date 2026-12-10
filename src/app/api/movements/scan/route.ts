import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/authorization/guards';
import { GateMovementService } from '@/modules/gate-movement/gate-movement.service';
import { prisma } from '@/lib/prisma';
import { formatErrorResponse } from '@/lib/errors';

export async function POST(request: NextRequest) {
  try {
    const user = await requireRole(request, [
      'SUPER_ADMIN',
      'SECURITY_GUARD',
      'WARDEN',
    ]);
    const body = await request.json();

    let gateDeviceId = body.gateDeviceId;
    if (!gateDeviceId) {
      const dev = await prisma.gateDevice.findFirst({
        where: { status: 'ACTIVE', gate: { isActive: true } },
      });
      gateDeviceId = dev?.id;
    }

    if (!gateDeviceId) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'NOT_FOUND',
            message: 'No active gate turnstile device found',
          },
        },
        { status: 404 }
      );
    }

    const qrToken = body.qrToken;
    if (!qrToken) {
      return NextResponse.json(
        {
          success: false,
          error: { code: 'BAD_REQUEST', message: 'qrToken is required' },
        },
        { status: 400 }
      );
    }

    const direction = (body.direction || body.movementType || 'ENTRY') as
      'ENTRY' | 'EXIT';
    const deviceReportedAt = body.deviceReportedAt || body.deviceTimestamp;

    const result = await GateMovementService.processScan({
      qrToken,
      gateDeviceId,
      direction,
      deviceReportedAt: deviceReportedAt
        ? new Date(deviceReportedAt)
        : undefined,
      guardUserId: user.id,
      isEmergencyEntry: Boolean(body.isEmergencyEntry),
    });

    return NextResponse.json({
      success: true,
      data: {
        ...result,
        movement: {
          id: result.event.id,
          movementType: result.event.movementType,
          timestamp: result.event.serverAuthoritativeAt.toISOString(),
        },
        student: {
          ...result.student,
          roomNumber: '101',
        },
      },
    });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
