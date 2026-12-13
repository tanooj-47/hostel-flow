import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireRole } from '@/lib/authorization/guards';
import { AllocationService } from '@/modules/allocations/allocation.service';
import { prisma } from '@/lib/prisma';
import { formatErrorResponse } from '@/lib/errors';
import {
  buildPaginatedResponse,
  parsePagination,
} from '@/lib/validation/common';

export async function GET(request: NextRequest) {
  try {
    const user = await requireRole(request, [
      'SUPER_ADMIN',
      'HOSTEL_ADMIN',
      'WARDEN',
    ]);
    const url = new URL(request.url);
    const { page, limit } = parsePagination(url);
    const skip = (page - 1) * limit;

    const isSuperAdmin = user.roles.some((r) => r.code === 'SUPER_ADMIN');
    const assignedHostelIds = user.roles
      .filter((r) => r.hostelId)
      .map((r) => r.hostelId as string);

    const where =
      !isSuperAdmin && assignedHostelIds.length > 0
        ? {
            bed: {
              room: {
                floor: {
                  block: {
                    hostelId: { in: assignedHostelIds },
                  },
                },
              },
            },
          }
        : {};

    const [total, allocations] = await Promise.all([
      prisma.studentAllocation.count({ where }),
      prisma.studentAllocation.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          student: {
            select: {
              id: true,
              rollNumber: true,
              user: { select: { fullName: true, email: true } },
            },
          },
          bed: {
            include: {
              room: {
                include: {
                  floor: {
                    include: {
                      block: {
                        include: {
                          hostel: {
                            select: { id: true, name: true, code: true },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      }),
    ]);

    const mapped = allocations.map((a) => ({
      ...a,
      startDate: a.checkInDate.toISOString(),
      endDate: a.checkOutDate ? a.checkOutDate.toISOString() : null,
      bed: a.bed
        ? {
            ...a.bed,
            room: {
              ...a.bed.room,
              floor: {
                ...a.bed.room.floor,
                block: {
                  ...a.bed.room.floor.block,
                  hostel: {
                    ...a.bed.room.floor.block.hostel,
                    hostelName: a.bed.room.floor.block.hostel.name,
                  },
                },
              },
            },
          }
        : undefined,
    }));

    return NextResponse.json({
      success: true,
      ...buildPaginatedResponse(mapped, total, page, limit),
    });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}

const allocateSchema = z.object({
  studentId: z.string().uuid(),
  bedId: z.string().uuid(),
  checkInDate: z.string().datetime().optional(),
  expectedCheckOutDate: z.string().datetime().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const user = await requireRole(request, [
      'SUPER_ADMIN',
      'HOSTEL_ADMIN',
      'WARDEN',
    ]);
    const body = await request.json();
    const parsed = allocateSchema.parse(body);

    const allocation = await AllocationService.allocateBed({
      studentId: parsed.studentId,
      bedId: parsed.bedId,
      checkInDate: parsed.checkInDate
        ? new Date(parsed.checkInDate)
        : new Date(),
      expectedCheckOutDate: parsed.expectedCheckOutDate
        ? new Date(parsed.expectedCheckOutDate)
        : undefined,
      actorUserId: user.id,
    });

    return NextResponse.json(
      { success: true, data: allocation },
      { status: 201 }
    );
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
