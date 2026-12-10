import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/authorization/guards';
import { NotificationService } from '@/modules/notifications/notification.service';
import { formatErrorResponse } from '@/lib/errors';

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    const count = await NotificationService.getUnreadCount(user.id);
    return NextResponse.json({ success: true, count });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
