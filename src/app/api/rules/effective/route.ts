import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/authorization/guards';
import { hasRole } from '@/lib/authorization/rbac';
import { prisma } from '@/lib/prisma';
import { RuleEngineService } from '@/modules/rules/rule-engine.service';
import { formatErrorResponse } from '@/lib/errors';

export async function GET(request: NextRequest) {
  try {
    const user = await requireRole(request, [
      'SUPER_ADMIN',
      'HOSTEL_ADMIN',
      'WARDEN',
      'SECURITY_GUARD',
      'STUDENT',
    ]);

    const requestedHostelId = request.nextUrl.searchParams.get('hostelId');
    let hostelId = requestedHostelId;

    // Students must resolve their own assigned hostel rather than arbitrary hostels
    if (
      hasRole(user, ['STUDENT']) &&
      !hasRole(user, [
        'SUPER_ADMIN',
        'HOSTEL_ADMIN',
        'WARDEN',
        'SECURITY_GUARD',
      ])
    ) {
      const student = await prisma.student.findUnique({
        where: { userId: user.id },
        include: {
          allocations: {
            where: { allocationStatus: 'ACTIVE' },
            include: {
              bed: {
                include: {
                  room: { include: { floor: { include: { block: true } } } },
                },
              },
            },
          },
        },
      });
      hostelId =
        student?.allocations[0]?.bed?.room?.floor?.block?.hostelId ?? null;
    }

    if (!hostelId) {
      const hostelRole = user.roles.find(
        (r) => r.scopeType === 'HOSTEL' && r.hostelId
      );
      hostelId = hostelRole?.hostelId ?? null;
    }

    if (!hostelId) {
      const firstHostel = await prisma.hostel.findFirst({
        where: { isActive: true },
      });
      hostelId = firstHostel?.id ?? null;
    }

    const policyFetchedAt = new Date().toISOString();

    if (!hostelId) {
      return NextResponse.json({
        success: true,
        data: {
          hostelId: null,
          policyFetchedAt,
          maxAgeSeconds: 300,
          effectiveSchedule: null,
          candidates: [],
          explanation: 'No active hostel configured',
        },
      });
    }

    const result = await RuleEngineService.getEffectiveCurfewPolicy(hostelId);
    return NextResponse.json({
      success: true,
      data: {
        hostelId,
        policyFetchedAt,
        maxAgeSeconds: 300,
        ...result,
      },
    });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
