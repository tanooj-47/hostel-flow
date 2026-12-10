import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/authorization/guards';
import { HostelService } from '@/modules/hostel/hostel.service';
import { formatErrorResponse } from '@/lib/errors';

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    await requireAuth(request);
    const summary = await HostelService.getOccupancySummary(params.id);
    return NextResponse.json({ success: true, data: summary });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
