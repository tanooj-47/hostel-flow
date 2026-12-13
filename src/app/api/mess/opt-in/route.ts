import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuth } from '@/lib/authorization/guards';
import { MessService } from '@/modules/mess/mess.service';
import { prisma } from '@/lib/prisma';
import { formatErrorResponse } from '@/lib/errors';

const optInSchema = z.object({
  studentId: z.string().uuid().optional(),
  mealDate: z.string().min(1).optional(),
  date: z.string().min(1).optional(),
  mealType: z.enum(['BREAKFAST', 'LUNCH', 'SNACKS', 'DINNER']),
  optedIn: z.boolean().optional(),
  optIn: z.boolean().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth(request);

    // Self-service meal opt-in is strictly restricted to users holding the STUDENT role
    // (explicit check avoids SUPER_ADMIN bypass in hasRole).
    if (!user.roles.some((r) => r.code === 'STUDENT')) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'FORBIDDEN',
            message:
              'Only students can update their own meal opt-in preference',
          },
        },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = optInSchema.parse(body);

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
          take: 1,
        },
      },
    });

    if (!student) {
      return NextResponse.json(
        {
          success: false,
          error: { code: 'FORBIDDEN', message: 'Student profile not found' },
        },
        { status: 403 }
      );
    }

    if (parsed.studentId && parsed.studentId !== student.id) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'FORBIDDEN',
            message: 'You can only update meal opt-in for yourself',
          },
        },
        { status: 403 }
      );
    }

    const hostelId =
      student.allocations[0]?.bed?.room?.floor?.block?.hostelId ?? null;
    if (!hostelId) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'BAD_REQUEST',
            message: 'No active hostel allocation found',
          },
        },
        { status: 400 }
      );
    }

    const mealDateStr =
      parsed.mealDate || parsed.date || new Date().toISOString().split('T')[0];
    const parsedDate = new Date(mealDateStr);
    if (Number.isNaN(parsedDate.getTime())) {
      return NextResponse.json(
        {
          success: false,
          error: { code: 'BAD_REQUEST', message: 'Invalid mealDate' },
        },
        { status: 400 }
      );
    }

    const optedIn =
      typeof parsed.optedIn === 'boolean'
        ? parsed.optedIn
        : (parsed.optIn ?? true);

    const result = await MessService.setMealOptIn({
      studentId: student.id,
      mealDate: parsedDate,
      mealType: parsed.mealType,
      optedIn,
      actorUserId: user.id,
    });

    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
