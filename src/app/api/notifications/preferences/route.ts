import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuth } from '@/lib/authorization/guards';
import { NotificationService } from '@/modules/notifications/notification.service';
import { formatErrorResponse } from '@/lib/errors';

const updatePreferencesSchema = z.object({
  preferences: z
    .array(
      z.object({
        category: z.enum([
          'LEAVE',
          'PERMISSION',
          'GATE_MOVEMENT',
          'RULE_VIOLATION',
          'EMERGENCY',
          'MESS',
          'FINANCIAL',
          'REIMBURSEMENT',
          'HOSTEL_ALLOCATION',
          'ACCOUNT',
          'SYSTEM',
        ]),
        channel: z.enum(['IN_APP', 'EMAIL']),
        isEnabled: z.boolean(),
      })
    )
    .max(50),
});

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    const preferences = await NotificationService.getUserPreferences(user.id);
    return NextResponse.json({ success: true, data: preferences });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    const body = await request.json();
    const parsed = updatePreferencesSchema.parse(body);

    const result = await NotificationService.updatePreferences({
      userId: user.id,
      preferences: parsed.preferences,
    });

    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
