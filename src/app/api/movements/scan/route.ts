import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/authorization/guards';
import { hasRole } from '@/lib/authorization/rbac';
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

    let gateDeviceId = body.gateDeviceId as string | undefined;
    if (!gateDeviceId) {
      const assignedGateIds = user.roles
        .filter((r) => r.gateId)
        .map((r) => r.gateId as string);
      const assignedHostelIds = user.roles
        .filter((r) => r.hostelId)
        .map((r) => r.hostelId as string);

      const dev = await prisma.gateDevice.findFirst({
        where: {
          status: 'ACTIVE',
          gate: {
            isActive: true,
            ...(!hasRole(user, ['SUPER_ADMIN']) && assignedGateIds.length > 0
              ? { id: { in: assignedGateIds } }
              : !hasRole(user, ['SUPER_ADMIN']) && assignedHostelIds.length > 0
                ? { hostelId: { in: assignedHostelIds } }
                : {}),
          },
        },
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

    if (!hasRole(user, ['SUPER_ADMIN'])) {
      const device = await prisma.gateDevice.findUnique({
        where: { id: gateDeviceId },
        include: { gate: true },
      });
      if (device) {
        const isAuthorized = user.roles.some((r) => {
          if (r.scopeType === 'GLOBAL') return true;
          if (r.scopeType === 'GATE') return r.gateId === device.gateId;
          if (r.scopeType === 'HOSTEL') {
            return r.hostelId === device.gate.hostelId;
          }
          return false;
        });
        if (!isAuthorized) {
          return NextResponse.json(
            {
              success: false,
              error: {
                code: 'FORBIDDEN',
                message: 'You are not authorized to operate this gate device',
              },
            },
            { status: 403 }
          );
        }
      }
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

    const rawDirection = body.direction || body.movementType || 'ENTRY';
    if (rawDirection !== 'ENTRY' && rawDirection !== 'EXIT') {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'BAD_REQUEST',
            message: 'direction must be ENTRY or EXIT',
          },
        },
        { status: 400 }
      );
    }
    const direction = rawDirection as 'ENTRY' | 'EXIT';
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
