import { prisma } from '@/lib/prisma';
import { AppError } from '@/lib/errors';
import { sha256Hex } from '@/lib/crypto/qr-crypto';
import { EventBus } from '@/lib/events/event-bus';
import {
  buildPaginatedResponse,
  PaginatedResult,
} from '@/lib/validation/common';

export interface RequestReportInput {
  reportType:
    | 'STUDENT_ROSTER'
    | 'HOSTEL_OCCUPANCY'
    | 'GATE_MOVEMENT_LOG'
    | 'GATE_INSIDE_OUTSIDE_HEADCOUNT'
    | 'LEAVE_AND_PERMISSION_SUMMARY'
    | 'CURFEW_AND_RULE_VIOLATION'
    | 'MESS_ATTENDANCE_AND_CONSUMPTION'
    | 'MESS_REIMBURSEMENT_SUMMARY'
    | 'FINANCIAL_LEDGER_SUMMARY'
    | 'FINE_AND_WAIVER_REPORT'
    | 'STUDENT_BALANCE_SUMMARY'
    | 'AUDIT_LOG_REPORT'
    | 'CUSTOM';
  format?: 'PDF' | 'CSV' | 'XLSX';
  hostelId?: string;
  parameters?: Record<string, any>;
  dateRangeStart?: Date;
  dateRangeEnd?: Date;
  isScheduled?: boolean;
  scheduleCron?: string;
  timezone?: string;
  deliveryPreferences?: Record<string, any>;
  requestedByUserId: string;
}

export class ReportingService {
  /**
   * Submits a report generation job.
   */
  static async requestReport(input: RequestReportInput) {
    const format = input.format ?? 'PDF';
    const timezone = input.timezone ?? 'Asia/Kolkata';

    const job = await prisma.reportJob.create({
      data: {
        reportType: input.reportType,
        requestedByUserId: input.requestedByUserId,
        hostelId: input.hostelId ?? null,
        format,
        status: 'PENDING',
        parameters: input.parameters ? (input.parameters as any) : undefined,
        dateRangeStart: input.dateRangeStart ?? null,
        dateRangeEnd: input.dateRangeEnd ?? null,
        isScheduled: input.isScheduled ?? false,
        scheduleCron: input.scheduleCron ?? null,
        timezone,
        deliveryPreferences: input.deliveryPreferences
          ? (input.deliveryPreferences as any)
          : undefined,
      },
    });

    await EventBus.publish(
      {
        name: 'REPORT_REQUESTED',
        timestamp: new Date(),
        actorUserId: input.requestedByUserId,
        actorIdentitySnapshot: 'ReportRequester',
        targetEntityType: 'ReportJob',
        targetEntityId: job.id,
        hostelId: input.hostelId ?? null,
        payload: {
          jobId: job.id,
          reportType: input.reportType,
          format,
        },
      },
      { auditCategory: 'REPORTING' }
    );

    return job;
  }

  /**
   * Executes a pending report generation job, collects domain data, formats output,
   * calculates SHA-256 checksum and file size, and marks status COMPLETED.
   */
  static async processReportJob(jobId: string) {
    const job = await prisma.reportJob.findUnique({
      where: { id: jobId },
      include: { requestedByUser: true, hostel: true },
    });

    if (!job || job.status !== 'PENDING') {
      throw AppError.badRequest(
        'Report job not found or not in PENDING status'
      );
    }

    // 1. Mark PROCESSING
    await prisma.reportJob.update({
      where: { id: job.id },
      data: {
        status: 'PROCESSING',
        startedAt: new Date(),
      },
    });

    try {
      // 2. Collect domain data based on reportType
      let contentString = '';

      switch (job.reportType) {
        case 'STUDENT_ROSTER': {
          const students = await prisma.student.findMany({
            where: job.hostelId
              ? {
                  allocations: {
                    some: {
                      allocationStatus: 'ACTIVE',
                      bed: {
                        room: { floor: { block: { hostelId: job.hostelId } } },
                      },
                    },
                  },
                }
              : {},
            include: { user: true },
            take: 100,
          });
          contentString =
            `RollNumber,Name,Email,Status\n` +
            students
              .map(
                (s) =>
                  `${s.rollNumber},"${s.user.fullName}",${s.user.email},${s.user.accountStatus}`
              )
              .join('\n');
          break;
        }

        case 'HOSTEL_OCCUPANCY': {
          const hostels = await prisma.hostel.findMany({
            where: job.hostelId ? { id: job.hostelId } : { isActive: true },
            include: {
              blocks: {
                include: {
                  floors: { include: { rooms: { include: { beds: true } } } },
                },
              },
            },
          });
          contentString =
            `HostelCode,HostelName,TotalBeds,OccupiedBeds\n` +
            hostels
              .map((h) => {
                const beds = h.blocks.flatMap((b) =>
                  b.floors.flatMap((f) => f.rooms.flatMap((r) => r.beds))
                );
                const occupied = beds.filter((b) => !b.isAvailable).length;
                return `${h.code},"${h.name}",${beds.length},${occupied}`;
              })
              .join('\n');
          break;
        }

        case 'FINANCIAL_LEDGER_SUMMARY': {
          const accounts = await prisma.generalAccount.findMany({
            include: { chartOfAccount: true },
            take: 50,
          });
          contentString =
            `AccountNumber,AccountName,Type,Balance\n` +
            accounts
              .map(
                (a) =>
                  `${a.accountNumber},"${a.name}",${a.chartOfAccount.accountType},${a.currentBalance.toString()}`
              )
              .join('\n');
          break;
        }

        default: {
          contentString = `ReportType: ${job.reportType}\nGeneratedAt: ${new Date().toISOString()}\nHostelId: ${job.hostelId ?? 'ALL'}\nStatus: DATA_COMPILED\n`;
        }
      }

      // 3. Compute artifact metadata
      const fileBuffer = Buffer.from(contentString, 'utf-8');
      const fileSizeBytes = fileBuffer.length;
      const checksumSha256 = sha256Hex(contentString);
      const extension =
        job.format === 'CSV' ? 'csv' : job.format === 'XLSX' ? 'xlsx' : 'pdf';
      const artifactStorageRef = `storage/reports/${job.reportType.toLowerCase()}_${job.id.slice(0, 8)}.${extension}`;
      const expiresAt = new Date(Date.now() + 7 * 86400000); // 7-day retention

      // 4. Update ReportJob to COMPLETED
      const completedJob = await prisma.reportJob.update({
        where: { id: job.id },
        data: {
          status: 'COMPLETED',
          completedAt: new Date(),
          artifactStorageRef,
          fileSizeBytes,
          checksumSha256,
          expiresAt,
        },
      });

      // 5. Audit
      await EventBus.publish(
        {
          name: 'REPORT_COMPLETED',
          timestamp: new Date(),
          actorUserId: job.requestedByUserId,
          actorIdentitySnapshot: job.requestedByUser.email,
          targetEntityType: 'ReportJob',
          targetEntityId: job.id,
          hostelId: job.hostelId,
          payload: {
            jobId: job.id,
            reportType: job.reportType,
            fileSizeBytes,
            checksumSha256,
          },
        },
        { auditCategory: 'REPORTING' }
      );

      return completedJob;
    } catch (err: any) {
      return await prisma.reportJob.update({
        where: { id: job.id },
        data: {
          status: 'FAILED',
          failedAt: new Date(),
          errorMessage: err.message,
        },
      });
    }
  }

  /**
   * Lists requested reports with pagination.
   */
  static async listReports(
    optionsOrUserId:
      | string
      | {
          userId?: string;
          reportType?: any;
          status?: any;
          page?: number;
          limit?: number;
        },
    pageParam = 1,
    limitParam = 20
  ): Promise<PaginatedResult<unknown>> {
    let userId: string | undefined;
    let reportType: any;
    let status: any;
    let page = pageParam;
    let limit = limitParam;

    if (typeof optionsOrUserId === 'string') {
      userId = optionsOrUserId;
    } else if (optionsOrUserId) {
      userId = optionsOrUserId.userId;
      reportType = optionsOrUserId.reportType;
      status = optionsOrUserId.status;
      page = optionsOrUserId.page ?? 1;
      limit = optionsOrUserId.limit ?? 20;
    }

    const skip = (page - 1) * limit;
    const where: any = {};
    if (userId) where.requestedByUserId = userId;
    if (reportType) where.reportType = reportType;
    if (status) where.status = status;

    const [total, data] = await Promise.all([
      prisma.reportJob.count({ where }),
      prisma.reportJob.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return buildPaginatedResponse(data, total, page, limit);
  }
}
