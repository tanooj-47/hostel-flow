import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireRole } from '@/lib/authorization/guards';
import { MessService } from '@/modules/mess/mess.service';
import { formatErrorResponse } from '@/lib/errors';

const redeemSchema = z.object({
  credentialToken: z.string().min(1),
  messFacilityId: z.string().uuid(),
  mealType: z.enum(['BREAKFAST', 'LUNCH', 'SNACKS', 'DINNER']),
  mealDate: z.string().optional(),
  scanTime: z.string().datetime().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const user = await requireRole(request, ['SUPER_ADMIN', 'MESS_ADMIN']);
    const body = await request.json();
    const parsed = redeemSchema.parse(body);

    const result = await MessService.redeemMeal({
      credentialToken: parsed.credentialToken,
      messFacilityId: parsed.messFacilityId,
      mealType: parsed.mealType,
      mealDate: parsed.mealDate ? new Date(parsed.mealDate) : undefined,
      scanTime: parsed.scanTime ? new Date(parsed.scanTime) : undefined,
      actorUserId: user.id,
    });

    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
