import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/authorization/guards';
import { GateMovementService } from '@/modules/gate-movement/gate-movement.service';
import { prisma } from '@/lib/prisma';
import { formatErrorResponse } from '@/lib/errors';

export async function GET(request: NextRequest) {
  try {
    const user = await requireRole(request, [
      'SUPER_ADMIN',
      'WARDEN',
      'HOSTEL_ADMIN',
      'SECURITY_GUARD',
    ]);
    const searchParams = request.nextUrl.searchParams;
    let hostelId = searchParams.get('hostelId');

    if (!hostelId) {
      const userHostelRole = user.roles.find((r) => r.hostelId);
      if (userHostelRole?.hostelId) {
        hostelId = userHostelRole.hostelId;
      } else {
        const userGateRole = user.roles.find((r) => r.gateId);
        if (userGateRole?.gateId) {
          const gate = await prisma.gate.findUnique({
            where: { id: userGateRole.gateId },
            select: { hostelId: true },
          });
          hostelId = gate?.hostelId ?? null;
        }
      }
    }

    const isSuperAdmin = user.roles.some((r) => r.code === 'SUPER_ADMIN');

    if (!hostelId && isSuperAdmin) {
      const activeHostels = await prisma.hostel.findMany({
        where: { isActive: true },
        select: { id: true },
      });
      const results = await Promise.all(
        activeHostels.map((h) => GateMovementService.getEmergencyRollCall(h.id))
      );
      const counts = results.reduce(
        (acc, r) => ({
          total: acc.total + r.counts.total,
          inside: acc.inside + r.counts.inside,
          outside: acc.outside + r.counts.outside,
          unknown: acc.unknown + r.counts.unknown,
        }),
        { total: 0, inside: 0, outside: 0, unknown: 0 }
      );
      const insideStudents = results.flatMap((r) => r.insideStudents);
      const outsideStudents = results.flatMap((r) => r.outsideStudents);
      const unknownStudents = results.flatMap((r) => r.unknownStudents);
      const allStudents = [
        ...insideStudents.map((s: any) => ({
          ...s,
          id: s.studentId,
          currentLocationState: 'INSIDE',
          roomNumber: s.room,
        })),
        ...outsideStudents.map((s: any) => ({
          ...s,
          id: s.studentId,
          currentLocationState: 'OUTSIDE',
          roomNumber: s.room,
        })),
        ...unknownStudents.map((s: any) => ({
          ...s,
          id: s.studentId,
          currentLocationState: 'OUTSIDE',
          roomNumber: s.room,
        })),
      ];
      return NextResponse.json({
        success: true,
        data: {
          counts,
          insideStudents,
          outsideStudents,
          unknownStudents,
          totalAllocated: counts.total,
          insideCount: counts.inside,
          outsideCount: counts.outside,
          students: allStudents,
        },
      });
    }

    if (!hostelId) {
      const firstHostel = await prisma.hostel.findFirst({
        where: { isActive: true },
        select: { id: true },
      });
      hostelId = firstHostel?.id ?? null;
    }

    if (!hostelId) {
      return NextResponse.json({
        success: true,
        data: {
          totalAllocated: 0,
          insideCount: 0,
          outsideCount: 0,
          students: [],
          counts: { total: 0, inside: 0, outside: 0, unknown: 0 },
          insideStudents: [],
          outsideStudents: [],
          unknownStudents: [],
        },
      });
    }

    const result = await GateMovementService.getEmergencyRollCall(hostelId);
    const counts = result.counts;
    const allStudents = [
      ...result.insideStudents.map((s: any) => ({
        ...s,
        id: s.studentId,
        currentLocationState: 'INSIDE',
        roomNumber: s.room,
      })),
      ...result.outsideStudents.map((s: any) => ({
        ...s,
        id: s.studentId,
        currentLocationState: 'OUTSIDE',
        roomNumber: s.room,
      })),
      ...result.unknownStudents.map((s: any) => ({
        ...s,
        id: s.studentId,
        currentLocationState: 'OUTSIDE',
        roomNumber: s.room,
      })),
    ];

    return NextResponse.json({
      success: true,
      data: {
        ...result,
        totalAllocated: counts.total,
        insideCount: counts.inside,
        outsideCount: counts.outside,
        students: allStudents,
      },
    });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
