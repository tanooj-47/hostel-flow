import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireRole } from '@/lib/authorization/guards';
import { hasRole } from '@/lib/authorization/rbac';
import { ReportingService } from '@/modules/reporting/reporting.service';
import { formatErrorResponse } from '@/lib/errors';

const requestReportSchema = z.object({
  reportType: z.enum([
    'STUDENT_ROSTER',
    'HOSTEL_OCCUPANCY',
    'GATE_MOVEMENT_LOG',
    'GATE_INSIDE_OUTSIDE_HEADCOUNT',
    'LEAVE_AND_PERMISSION_SUMMARY',
    'CURFEW_AND_RULE_VIOLATION',
    'MESS_ATTENDANCE_AND_CONSUMPTION',
    'MESS_REIMBURSEMENT_SUMMARY',
    'FINANCIAL_LEDGER_SUMMARY',
    'FINE_AND_WAIVER_REPORT',
    'STUDENT_BALANCE_SUMMARY',
    'AUDIT_LOG_REPORT',
    'CUSTOM',
  ]),
  format: z.enum(['PDF', 'CSV', 'XLSX']).optional(),
  hostelId: z.string().uuid().optional(),
  parameters: z.record(z.string(), z.any()).optional(),
  dateRangeStart: z.string().datetime().optional(),
  dateRangeEnd: z.string().datetime().optional(),
  isScheduled: z.boolean().optional(),
  scheduleCron: z.string().optional(),
  timezone: z.string().optional(),
  deliveryPreferences: z.record(z.string(), z.any()).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const user = await requireRole(request, [
      'SUPER_ADMIN',
      'HOSTEL_ADMIN',
      'WARDEN',
    ]);
    const body = await request.json();

    // Normalize frontend naming conventions
    if (body.reportType === 'OCCUPANCY_SUMMARY') {
      body.reportType = 'HOSTEL_OCCUPANCY';
    }
    if (body.exportFormat && !body.format) {
      body.format = body.exportFormat === 'JSON' ? 'CSV' : body.exportFormat;
    }

    const parsed = requestReportSchema.parse(body);

    const job = await ReportingService.requestReport({
      reportType: parsed.reportType,
      format: parsed.format,
      hostelId: parsed.hostelId,
      parameters: parsed.parameters,
      dateRangeStart: parsed.dateRangeStart
        ? new Date(parsed.dateRangeStart)
        : undefined,
      dateRangeEnd: parsed.dateRangeEnd
        ? new Date(parsed.dateRangeEnd)
        : undefined,
      isScheduled: parsed.isScheduled,
      scheduleCron: parsed.scheduleCron,
      timezone: parsed.timezone,
      deliveryPreferences: parsed.deliveryPreferences,
      requestedByUserId: user.id,
    });

    return NextResponse.json({ success: true, data: job }, { status: 201 });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}

export async function GET(request: NextRequest) {
  try {
    const user = await requireRole(request, [
      'SUPER_ADMIN',
      'HOSTEL_ADMIN',
      'WARDEN',
    ]);
    const searchParams = request.nextUrl.searchParams;
    const page = Math.max(1, parseInt(searchParams.get('page') ?? '1', 10));
    const limit = Math.min(
      100,
      Math.max(1, parseInt(searchParams.get('limit') ?? '20', 10))
    );
    const reportType = searchParams.get('reportType') as any;
    const status = searchParams.get('status') as any;

    const isSuperAdmin = hasRole(user, ['SUPER_ADMIN']);
    const result = await ReportingService.listReports({
      userId: isSuperAdmin ? undefined : user.id,
      reportType,
      status,
      page,
      limit,
    });

    return NextResponse.json(result);
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
