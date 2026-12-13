import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireRole } from '@/lib/authorization/guards';
import { resolveAuthorizedMessScope } from '@/lib/authorization/mess-scope';
import { prisma } from '@/lib/prisma';
import { AppError, formatErrorResponse } from '@/lib/errors';

const updateScheduleSchema = z.object({
  displayName: z.string().trim().min(2).max(64).optional(),
  startTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/, 'Use HH:MM 24-hour format')
    .optional(),
  endTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/, 'Use HH:MM 24-hour format')
    .optional(),
  lateComerGraceMinutes: z.number().int().min(0).max(120).optional(),
  optOutDeadlineHours: z.number().int().min(0).max(48).optional(),
  isActive: z.boolean().optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireRole(request, ['MESS_ADMIN', 'SUPER_ADMIN']);
    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateScheduleSchema.parse(body);

    const existing = await prisma.mealSchedule.findUnique({
      where: { id },
      include: { messFacility: true },
    });
    if (!existing) {
      throw AppError.notFound('Meal schedule not found');
    }

    // Enforce hostel scope for MESS_ADMIN
    await resolveAuthorizedMessScope(user, existing.messFacility.hostelId);

    const nextStart = parsed.startTime ?? existing.startTime;
    const nextEnd = parsed.endTime ?? existing.endTime;
    if (nextStart >= nextEnd) {
      throw AppError.badRequest('End time must be after start time');
    }

    if (parsed.isActive === true && !existing.isActive) {
      const conflict = await prisma.mealSchedule.findFirst({
        where: {
          messFacilityId: existing.messFacilityId,
          mealType: existing.mealType,
          isActive: true,
          id: { not: existing.id },
        },
      });
      if (conflict) {
        throw AppError.conflict(
          `Another active ${existing.mealType} schedule already exists for this facility.`
        );
      }
    }

    const updated = await prisma.mealSchedule.update({
      where: { id },
      data: {
        displayName: parsed.displayName ?? existing.displayName,
        startTime: nextStart,
        endTime: nextEnd,
        lateComerGraceMinutes:
          parsed.lateComerGraceMinutes ?? existing.lateComerGraceMinutes,
        optOutDeadlineHours:
          parsed.optOutDeadlineHours ?? existing.optOutDeadlineHours,
        isActive:
          parsed.isActive !== undefined ? parsed.isActive : existing.isActive,
      },
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
