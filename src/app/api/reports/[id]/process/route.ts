import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/authorization/guards';
import { ReportingService } from '@/modules/reporting/reporting.service';
import { formatErrorResponse } from '@/lib/errors';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireRole(request, ['SUPER_ADMIN', 'HOSTEL_ADMIN', 'WARDEN']);
    const { id } = await params;

    const result = await ReportingService.processReportJob(id);

    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
