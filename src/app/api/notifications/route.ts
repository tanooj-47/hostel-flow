import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/authorization/guards';
import { NotificationService } from '@/modules/notifications/notification.service';
import { formatErrorResponse } from '@/lib/errors';

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    const searchParams = request.nextUrl.searchParams;
    const page = Math.max(1, parseInt(searchParams.get('page') ?? '1', 10));
    const limit = Math.min(
      100,
      Math.max(1, parseInt(searchParams.get('limit') ?? '20', 10))
    );
    const category = searchParams.get('category') ?? undefined;
    const unreadOnly = searchParams.get('unreadOnly') === 'true';

    const result = await NotificationService.listUserNotifications(
      user.id,
      page,
      limit,
      category,
      unreadOnly
    );

    return NextResponse.json(result);
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
