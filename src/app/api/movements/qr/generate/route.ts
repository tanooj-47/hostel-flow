import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/authorization/guards';
import { GateMovementService } from '@/modules/gate-movement/gate-movement.service';
import { AppError, formatErrorResponse } from '@/lib/errors';

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    if (!user.studentId) {
      throw AppError.forbidden(
        'Only enrolled students can generate movement QR codes'
      );
    }

    const qrResult = await GateMovementService.generateDynamicQr({
      studentId: user.studentId,
    });

    return NextResponse.json({ success: true, data: qrResult });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
