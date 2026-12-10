import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireRole } from '@/lib/authorization/guards';
import { GateMovementService } from '@/modules/gate-movement/gate-movement.service';
import { prisma } from '@/lib/prisma';
import { AppError, formatErrorResponse } from '@/lib/errors';

const manualCorrectionSchema = z.object({
  rollNumber: z.string().min(2),
  movementType: z.enum(['ENTRY', 'EXIT']),
  gateId: z.string().uuid().optional(),
  reason: z.string().min(5),
});

export async function POST(request: NextRequest) {
  try {
    const user = await requireRole(request, [
      'SUPER_ADMIN',
      'HOSTEL_ADMIN',
      'WARDEN',
      'SECURITY_GUARD',
    ]);
    const body = await request.json();
    const parsed = manualCorrectionSchema.parse(body);

    const student = await prisma.student.findUnique({
      where: { rollNumber: parsed.rollNumber.trim() },
    });

    if (!student) {
      throw AppError.notFound(
        `Student with roll number "${parsed.rollNumber}" not found`
      );
    }

    let gateId = parsed.gateId;
    if (!gateId) {
      const activeGate = await prisma.gate.findFirst({
        where: { isActive: true },
      });
      gateId = activeGate?.id;
    }

    if (!gateId) {
      throw AppError.notFound('No active gate found');
    }

    const result = await GateMovementService.recordManualCorrection({
      studentId: student.id,
      gateId,
      movementType: parsed.movementType,
      correctionReason: parsed.reason.trim(),
      wardenUserId: user.id,
    });

    return NextResponse.json({ success: true, data: result }, { status: 201 });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
