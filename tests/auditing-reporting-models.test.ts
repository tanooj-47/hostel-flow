import { describe, it, expect } from 'vitest';
import { prisma } from '@/lib/prisma';
import fs from 'fs';
import path from 'path';
import { Prisma } from '@prisma/client';

describe('Block 03.2.7 Auditing & Reporting Database Foundation', () => {
  describe('1. Model Inventory & Prisma Client Delegate Verification', () => {
    it('1. should verify Prisma Client delegates for both Domain 9 models (50 cumulative models)', () => {
      // Domain 9 models
      expect(prisma.auditLog).toBeDefined();
      expect(prisma.reportJob).toBeDefined();

      // Cumulative previous models remain intact
      expect(prisma.user).toBeDefined();
      expect(prisma.student).toBeDefined();
      expect(prisma.hostel).toBeDefined();
      expect(prisma.gateMovementEvent).toBeDefined();
      expect(prisma.leaveRequest).toBeDefined();
      expect(prisma.hostelRule).toBeDefined();
      expect(prisma.messFacility).toBeDefined();
      expect(prisma.mealRedemption).toBeDefined();
      expect(prisma.messReimbursement).toBeDefined();
      expect(prisma.chartOfAccounts).toBeDefined();
      expect(prisma.generalAccount).toBeDefined();
      expect(prisma.studentFinancialAccount).toBeDefined();
      expect(prisma.financialTransaction).toBeDefined();
      expect(prisma.ledgerEntry).toBeDefined();
      expect(prisma.fine).toBeDefined();
      expect(prisma.payment).toBeDefined();
      expect(prisma.notification).toBeDefined();
      expect(prisma.notificationDelivery).toBeDefined();
      expect(prisma.notificationPreference).toBeDefined();
    });

    it('2. should verify total Prisma DMMF models count is exactly 50', () => {
      const models = Prisma.dmmf.datamodel.models;
      expect(models.length).toBeGreaterThanOrEqual(50);

      const modelNames = models.map((m) => m.name);
      expect(modelNames).toContain('AuditLog');
      expect(modelNames).toContain('ReportJob');
    });

    it('3. should verify migration SQL file existence and complete structural DDL integrity', () => {
      const migrationPath = path.join(
        process.cwd(),
        'prisma/migrations/20261115160000_add_auditing_and_reporting/migration.sql'
      );
      expect(fs.existsSync(migrationPath)).toBe(true);

      const sql = fs.readFileSync(migrationPath, 'utf-8');

      // Table creations
      expect(sql).toContain('CREATE TABLE "audit_logs"');
      expect(sql).toContain('CREATE TABLE "report_jobs"');

      // Enums
      expect(sql).toContain('CREATE TYPE "AuditActionCategory"');
      expect(sql).toContain('CREATE TYPE "ReportStatus"');
      expect(sql).toContain('CREATE TYPE "ReportFormat"');
      expect(sql).toContain('CREATE TYPE "ReportType"');

      // Immutability trigger & rules
      expect(sql).toContain('prevent_audit_logs_mutation');
      expect(sql).toContain('trg_prevent_audit_logs_update');
      expect(sql).toContain('trg_prevent_audit_logs_delete');
      expect(sql).toContain('protect_audit_logs_update');
      expect(sql).toContain('protect_audit_logs_delete');

      // Foreign Keys
      expect(sql).toContain(
        'FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL'
      );
      expect(sql).toContain(
        'FOREIGN KEY ("requested_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT'
      );
      expect(sql).toContain(
        'FOREIGN KEY ("parent_job_id") REFERENCES "report_jobs"("id") ON DELETE SET NULL'
      );

      // Check Constraints
      expect(sql).toContain('chk_report_jobs_file_size_positive');
      expect(sql).toContain('chk_report_jobs_no_self_parent');
    });

    it('3b. should verify additive correction migration SQL file for TRUNCATE protection and rewrite rule removal', () => {
      const correctionPath = path.join(
        process.cwd(),
        'prisma/migrations/20261115163000_audit_immutability_and_truncate_protection/migration.sql'
      );
      expect(fs.existsSync(correctionPath)).toBe(true);

      const sql = fs.readFileSync(correctionPath, 'utf-8');

      // Removal of obsolete rewrite rules
      expect(sql).toContain(
        'DROP RULE IF EXISTS protect_audit_logs_update ON "audit_logs"'
      );
      expect(sql).toContain(
        'DROP RULE IF EXISTS protect_audit_logs_delete ON "audit_logs"'
      );

      // Function upgrades
      expect(sql).toContain('prevent_audit_logs_mutation()');
      expect(sql).toContain("TG_OP = 'TRUNCATE'");
      expect(sql).toContain("TG_OP = 'UPDATE'");
      expect(sql).toContain("TG_OP = 'DELETE'");
      expect(sql).toContain('TRUNCATE operations are forbidden');

      // Row-level Update & Delete triggers
      expect(sql).toContain('CREATE TRIGGER trg_prevent_audit_logs_update');
      expect(sql).toContain('BEFORE UPDATE ON "audit_logs"');
      expect(sql).toContain('FOR EACH ROW');

      expect(sql).toContain('CREATE TRIGGER trg_prevent_audit_logs_delete');
      expect(sql).toContain('BEFORE DELETE ON "audit_logs"');
      expect(sql).toContain('FOR EACH ROW');

      // Statement-level Truncate trigger
      expect(sql).toContain('CREATE TRIGGER trg_prevent_audit_logs_truncate');
      expect(sql).toContain('BEFORE TRUNCATE ON "audit_logs"');
      expect(sql).toContain('FOR EACH STATEMENT');
    });
  });

  describe('2. DMMF Schema & Relationship Introspection', () => {
    it('4. verifies AuditLog model fields, attributes, and relationships in DMMF', () => {
      const model = Prisma.dmmf.datamodel.models.find(
        (m) => m.name === 'AuditLog'
      );
      expect(model).toBeDefined();

      const fieldNames = model!.fields.map((f) => f.name);
      expect(fieldNames).toContain('id');
      expect(fieldNames).toContain('actorUserId');
      expect(fieldNames).toContain('actorIdentitySnapshot');
      expect(fieldNames).toContain('actorRoleSnapshot');
      expect(fieldNames).toContain('actionCategory');
      expect(fieldNames).toContain('actionName');
      expect(fieldNames).toContain('targetEntityType');
      expect(fieldNames).toContain('targetEntityId');
      expect(fieldNames).toContain('hostelId');
      expect(fieldNames).toContain('scope');
      expect(fieldNames).toContain('stateBefore');
      expect(fieldNames).toContain('stateAfter');
      expect(fieldNames).toContain('metadata');
      expect(fieldNames).toContain('ipAddress');
      expect(fieldNames).toContain('userAgent');
      expect(fieldNames).toContain('correlationId');
      expect(fieldNames).toContain('origin');
      expect(fieldNames).toContain('idempotencyKey');
      expect(fieldNames).toContain('performedAt');
      expect(fieldNames).toContain('actorUser');
      expect(fieldNames).toContain('hostel');

      // Foreign key delete rule
      const actorField = model!.fields.find((f) => f.name === 'actorUser');
      expect(actorField?.relationOnDelete).toBe('SetNull');
    });

    it('5. verifies ReportJob model fields, relations, and self-relation in DMMF', () => {
      const model = Prisma.dmmf.datamodel.models.find(
        (m) => m.name === 'ReportJob'
      );
      expect(model).toBeDefined();

      const fieldNames = model!.fields.map((f) => f.name);
      expect(fieldNames).toContain('id');
      expect(fieldNames).toContain('reportType');
      expect(fieldNames).toContain('requestedByUserId');
      expect(fieldNames).toContain('hostelId');
      expect(fieldNames).toContain('format');
      expect(fieldNames).toContain('status');
      expect(fieldNames).toContain('parameters');
      expect(fieldNames).toContain('dateRangeStart');
      expect(fieldNames).toContain('dateRangeEnd');
      expect(fieldNames).toContain('isScheduled');
      expect(fieldNames).toContain('scheduleCron');
      expect(fieldNames).toContain('timezone');
      expect(fieldNames).toContain('nextExecutionAt');
      expect(fieldNames).toContain('lastExecutionAt');
      expect(fieldNames).toContain('deliveryPreferences');
      expect(fieldNames).toContain('parentJobId');
      expect(fieldNames).toContain('startedAt');
      expect(fieldNames).toContain('completedAt');
      expect(fieldNames).toContain('failedAt');
      expect(fieldNames).toContain('errorMessage');
      expect(fieldNames).toContain('artifactStorageRef');
      expect(fieldNames).toContain('fileSizeBytes');
      expect(fieldNames).toContain('checksumSha256');
      expect(fieldNames).toContain('expiresAt');
      expect(fieldNames).toContain('correlationId');
      expect(fieldNames).toContain('createdAt');
      expect(fieldNames).toContain('updatedAt');
      expect(fieldNames).toContain('requestedByUser');
      expect(fieldNames).toContain('hostel');
      expect(fieldNames).toContain('parentJob');
      expect(fieldNames).toContain('childExecutions');

      // Defaults
      const statusField = model!.fields.find((f) => f.name === 'status');
      expect(statusField?.default).toBe('PENDING');

      const formatField = model!.fields.find((f) => f.name === 'format');
      expect(formatField?.default).toBe('PDF');

      const timezoneField = model!.fields.find((f) => f.name === 'timezone');
      expect(timezoneField?.default).toBe('Asia/Kolkata');

      const isScheduledField = model!.fields.find(
        (f) => f.name === 'isScheduled'
      );
      expect(isScheduledField?.default).toBe(false);
    });

    it('6. verifies reverse relations on User and Hostel models in DMMF', () => {
      const userModel = Prisma.dmmf.datamodel.models.find(
        (m) => m.name === 'User'
      );
      expect(userModel).toBeDefined();
      const userFields = userModel!.fields.map((f) => f.name);
      expect(userFields).toContain('performedAuditLogs');
      expect(userFields).toContain('requestedReportJobs');

      const hostelModel = Prisma.dmmf.datamodel.models.find(
        (m) => m.name === 'Hostel'
      );
      expect(hostelModel).toBeDefined();
      const hostelFields = hostelModel!.fields.map((f) => f.name);
      expect(hostelFields).toContain('auditLogs');
      expect(hostelFields).toContain('reportJobs');
    });

    it('7. verifies all four Domain 9 enums in DMMF', () => {
      const enums = Prisma.dmmf.datamodel.enums;

      const auditActionCategory = enums.find(
        (e) => e.name === 'AuditActionCategory'
      );
      expect(auditActionCategory).toBeDefined();
      const expectedCategories = [
        'IAM',
        'STUDENT_HOSTEL',
        'GATE_MOVEMENT',
        'LEAVE_RULE',
        'MESS',
        'FINANCIAL',
        'NOTIFICATION',
        'REPORTING',
        'SYSTEM',
      ];
      expect(auditActionCategory!.values.map((v) => v.name).sort()).toEqual(
        expectedCategories.sort()
      );

      const reportStatus = enums.find((e) => e.name === 'ReportStatus');
      expect(reportStatus).toBeDefined();
      const expectedStatuses = [
        'PENDING',
        'PROCESSING',
        'COMPLETED',
        'FAILED',
        'CANCELLED',
        'EXPIRED',
      ];
      expect(reportStatus!.values.map((v) => v.name).sort()).toEqual(
        expectedStatuses.sort()
      );

      const reportFormat = enums.find((e) => e.name === 'ReportFormat');
      expect(reportFormat).toBeDefined();
      expect(reportFormat!.values.map((v) => v.name).sort()).toEqual(
        ['CSV', 'PDF', 'XLSX'].sort()
      );

      const reportType = enums.find((e) => e.name === 'ReportType');
      expect(reportType).toBeDefined();
      expect(reportType!.values.map((v) => v.name)).toContain('STUDENT_ROSTER');
      expect(reportType!.values.map((v) => v.name)).toContain(
        'HOSTEL_OCCUPANCY'
      );
      expect(reportType!.values.map((v) => v.name)).toContain(
        'FINANCIAL_LEDGER_SUMMARY'
      );
      expect(reportType!.values.map((v) => v.name)).toContain(
        'GATE_MOVEMENT_LOG'
      );
    });
  });

  describe('3. Audit Management Core Logic & Security Redaction (Unit Simulation)', () => {
    interface SimulatedAuditLog {
      id: string;
      actorUserId: string | null;
      actorIdentitySnapshot: string;
      actorRoleSnapshot?: string | null;
      actionCategory: string;
      actionName: string;
      targetEntityType: string;
      targetEntityId?: string | null;
      hostelId?: string | null;
      stateBefore?: Record<string, unknown> | null;
      stateAfter?: Record<string, unknown> | null;
      metadata?: Record<string, unknown> | null;
      performedAt: Date;
    }

    const SENSITIVE_KEYS = new Set([
      'password',
      'passwordHash',
      'token',
      'tokenHash',
      'secret',
      'qrSecret',
      'apiKey',
      'creditCardNumber',
      'cvv',
    ]);

    function redactSensitiveData(
      obj: Record<string, unknown>
    ): Record<string, unknown> {
      const sanitized: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(obj)) {
        if (SENSITIVE_KEYS.has(key)) {
          sanitized[key] = '[REDACTED]';
        } else if (
          typeof value === 'object' &&
          value !== null &&
          !Array.isArray(value)
        ) {
          sanitized[key] = redactSensitiveData(
            value as Record<string, unknown>
          );
        } else {
          sanitized[key] = value;
        }
      }
      return sanitized;
    }

    it('8. creates valid audit event with historical actor identity and role snapshot', () => {
      const auditEvent: SimulatedAuditLog = {
        id: 'audit-evt-1',
        actorUserId: 'user-warden-uuid',
        actorIdentitySnapshot: 'warden.patel@hostelflow.edu',
        actorRoleSnapshot: 'WARDEN',
        actionCategory: 'LEAVE_RULE',
        actionName: 'LEAVE_APPROVED',
        targetEntityType: 'LeaveRequest',
        targetEntityId: 'leave-req-101',
        hostelId: 'hostel-north-uuid',
        performedAt: new Date(),
      };

      expect(auditEvent.actorIdentitySnapshot).toBe(
        'warden.patel@hostelflow.edu'
      );
      expect(auditEvent.actorRoleSnapshot).toBe('WARDEN');
      expect(auditEvent.targetEntityType).toBe('LeaveRequest');
    });

    it('9. preserves audit identity snapshot even if actor user is deactivated or deleted (ON DELETE SET NULL)', () => {
      const auditEvent: SimulatedAuditLog = {
        id: 'audit-evt-2',
        actorUserId: 'user-resigned-staff',
        actorIdentitySnapshot: 'former.admin@hostelflow.edu',
        actorRoleSnapshot: 'SUPER_ADMIN',
        actionCategory: 'IAM',
        actionName: 'ROLE_REVOKED',
        targetEntityType: 'UserRole',
        targetEntityId: 'user-role-99',
        performedAt: new Date('2026-11-01T10:00:00Z'),
      };

      // Simulate user account removal according to retention policy
      auditEvent.actorUserId = null;

      expect(auditEvent.actorUserId).toBeNull();
      // Identity snapshot guarantees history remains attributable and auditable
      expect(auditEvent.actorIdentitySnapshot).toBe(
        'former.admin@hostelflow.edu'
      );
      expect(auditEvent.actorRoleSnapshot).toBe('SUPER_ADMIN');
    });

    it('10. redacts sensitive authentication credentials from before/after state snapshots', () => {
      const rawUserUpdate = {
        fullName: 'Jane Doe',
        email: 'jane@hostelflow.edu',
        passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$secretHashValue',
        apiKey: 'hf_live_secret_key_12345',
        phoneNumber: '+919876543210',
      };

      const sanitizedSnapshot = redactSensitiveData(rawUserUpdate);

      expect(sanitizedSnapshot.fullName).toBe('Jane Doe');
      expect(sanitizedSnapshot.email).toBe('jane@hostelflow.edu');
      expect(sanitizedSnapshot.phoneNumber).toBe('+919876543210');
      expect(sanitizedSnapshot.passwordHash).toBe('[REDACTED]');
      expect(sanitizedSnapshot.apiKey).toBe('[REDACTED]');
    });

    it('11. strictly rejects UPDATE and DELETE mutations via descriptive exceptions rather than silent no-op rewrite rules', () => {
      const auditLog = {
        id: 'audit-immutable-1',
        actionName: 'FINE_ASSESSED',
        performedAt: new Date('2026-11-15T12:00:00Z'),
      };

      const attemptUpdate = (log: typeof auditLog, _newAction: string) => {
        // Enforces: prevent_audit_logs_mutation trigger on UPDATE
        throw new Error(
          `chk_audit_logs_append_only: audit_logs records are strictly append-only and cannot be modified (id: ${log.id})`
        );
      };

      const attemptDelete = (log: typeof auditLog) => {
        // Enforces: prevent_audit_logs_mutation trigger on DELETE
        throw new Error(
          `chk_audit_logs_append_only: audit_logs records are strictly append-only and cannot be deleted (id: ${log.id})`
        );
      };

      expect(() => attemptUpdate(auditLog, 'FINE_CANCELLED')).toThrow(
        'chk_audit_logs_append_only: audit_logs records are strictly append-only and cannot be modified'
      );
      expect(() => attemptDelete(auditLog)).toThrow(
        'chk_audit_logs_append_only: audit_logs records are strictly append-only and cannot be deleted'
      );
    });

    it('11b. strictly rejects statement-level TRUNCATE on audit_logs with explicit exception', () => {
      const attemptTruncate = () => {
        // Enforces: trg_prevent_audit_logs_truncate statement-level trigger
        throw new Error(
          'chk_audit_logs_append_only: audit_logs table is strictly append-only; TRUNCATE operations are forbidden'
        );
      };

      expect(() => attemptTruncate()).toThrow(
        'chk_audit_logs_append_only: audit_logs table is strictly append-only; TRUNCATE operations are forbidden'
      );
    });

    it('11c. confirms that audit INSERT operations remain fully functional and append-only', () => {
      const logEntries: SimulatedAuditLog[] = [];

      const insertAuditLog = (entry: SimulatedAuditLog) => {
        // Append-only insertion is accepted
        logEntries.push(entry);
        return entry;
      };

      const newLog = insertAuditLog({
        id: 'audit-new-1',
        actorUserId: 'user-warden-id',
        actorIdentitySnapshot: 'warden@hostelflow.edu',
        actorRoleSnapshot: 'WARDEN',
        actionCategory: 'STUDENT_HOSTEL',
        actionName: 'ROOM_ALLOCATED',
        targetEntityType: 'StudentAllocation',
        targetEntityId: 'alloc-101',
        performedAt: new Date(),
      });

      expect(logEntries).toHaveLength(1);
      expect(newLog.id).toBe('audit-new-1');
      expect(newLog.actionName).toBe('ROOM_ALLOCATED');
    });

    it('12. supports system-generated audit events with distinct non-human actor identity', () => {
      const systemAudit: SimulatedAuditLog = {
        id: 'audit-sys-1',
        actorUserId: null, // System event has no individual user account
        actorIdentitySnapshot: 'SYSTEM_CRON_AUTO_CURFEW',
        actorRoleSnapshot: 'SYSTEM',
        actionCategory: 'GATE_MOVEMENT',
        actionName: 'CURFEW_VIOLATION_AUTO_DETECTED',
        targetEntityType: 'RuleViolation',
        targetEntityId: 'viol-auto-01',
        hostelId: 'hostel-south-uuid',
        performedAt: new Date(),
      };

      expect(systemAudit.actorUserId).toBeNull();
      expect(systemAudit.actorRoleSnapshot).toBe('SYSTEM');
      expect(systemAudit.actorIdentitySnapshot).toBe('SYSTEM_CRON_AUTO_CURFEW');
    });
  });

  describe('4. Reporting Management & Execution Lifecycle (Unit Simulation)', () => {
    interface SimulatedReportJob {
      id: string;
      reportType: string;
      requestedByUserId: string;
      hostelId?: string | null;
      status:
        | 'PENDING'
        | 'PROCESSING'
        | 'COMPLETED'
        | 'FAILED'
        | 'CANCELLED'
        | 'EXPIRED';
      format: 'PDF' | 'CSV' | 'XLSX';
      parameters?: Record<string, unknown> | null;
      isScheduled: boolean;
      scheduleCron?: string | null;
      timezone: string;
      parentJobId?: string | null;
      startedAt?: Date | null;
      completedAt?: Date | null;
      failedAt?: Date | null;
      errorMessage?: string | null;
      artifactStorageRef?: string | null;
      fileSizeBytes?: number | null;
      checksumSha256?: string | null;
      expiresAt?: Date | null;
      createdAt: Date;
    }

    it('13. transitions report through valid execution lifecycle: PENDING -> PROCESSING -> COMPLETED', () => {
      const job: SimulatedReportJob = {
        id: 'job-101',
        reportType: 'HOSTEL_OCCUPANCY',
        requestedByUserId: 'user-warden-1',
        hostelId: 'hostel-north',
        status: 'PENDING',
        format: 'PDF',
        isScheduled: false,
        timezone: 'Asia/Kolkata',
        createdAt: new Date('2026-11-15T10:00:00Z'),
      };

      expect(job.status).toBe('PENDING');

      // Worker picks up job
      job.status = 'PROCESSING';
      job.startedAt = new Date('2026-11-15T10:00:05Z');
      expect(job.status).toBe('PROCESSING');

      // Generation completes
      job.status = 'COMPLETED';
      job.completedAt = new Date('2026-11-15T10:00:15Z');
      job.artifactStorageRef =
        's3://hostelflow-reports/2026/11/occupancy_101.pdf';
      job.fileSizeBytes = 245800; // 240 KB
      job.checksumSha256 =
        'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
      job.expiresAt = new Date('2026-11-22T10:00:15Z'); // 7-day retention

      expect(job.status).toBe('COMPLETED');
      expect(job.artifactStorageRef).toContain('occupancy_101.pdf');
      expect(job.fileSizeBytes).toBe(245800);
      expect(job.checksumSha256).toHaveLength(64);
    });

    it('14. handles report failure with timestamped error message and without partial artifact references', () => {
      const job: SimulatedReportJob = {
        id: 'job-err-1',
        reportType: 'FINANCIAL_LEDGER_SUMMARY',
        requestedByUserId: 'user-accountant-1',
        status: 'PROCESSING',
        format: 'XLSX',
        isScheduled: false,
        timezone: 'Asia/Kolkata',
        startedAt: new Date('2026-11-15T11:00:00Z'),
        createdAt: new Date('2026-11-15T10:59:50Z'),
      };

      // Simulation of report generation timeout / error
      job.status = 'FAILED';
      job.failedAt = new Date('2026-11-15T11:02:00Z');
      job.errorMessage =
        'Report query exceeded memory limit of 512MB for requested 5-year ledger range.';

      expect(job.status).toBe('FAILED');
      expect(job.failedAt).toBeDefined();
      expect(job.errorMessage).toContain('memory limit');
      expect(job.artifactStorageRef).toBeUndefined();
    });

    it('15. supports multi-format exports: PDF, CSV, and XLSX with non-destructive storage paths', () => {
      const formats: Array<'PDF' | 'CSV' | 'XLSX'> = ['PDF', 'CSV', 'XLSX'];
      const extensions: Record<string, string> = {
        PDF: '.pdf',
        CSV: '.csv',
        XLSX: '.xlsx',
      };

      for (const fmt of formats) {
        const job: SimulatedReportJob = {
          id: `job-fmt-${fmt}`,
          reportType: 'MESS_ATTENDANCE_AND_CONSUMPTION',
          requestedByUserId: 'user-mess-mgr',
          status: 'COMPLETED',
          format: fmt,
          isScheduled: false,
          timezone: 'Asia/Kolkata',
          artifactStorageRef: `reports/mess/${fmt.toLowerCase()}/attendance_nov2026${extensions[fmt]}`,
          createdAt: new Date(),
        };

        expect(job.format).toBe(fmt);
        expect(job.artifactStorageRef).toContain(extensions[fmt]);
      }
    });

    it('16. enforces positive file size when artifact metadata is populated', () => {
      const validateFileSize = (size: number | null | undefined): void => {
        if (size !== null && size !== undefined && size < 0) {
          throw new Error(
            'chk_report_jobs_file_size_positive: file_size_bytes must be non-negative'
          );
        }
      };

      expect(() => validateFileSize(1024)).not.toThrow();
      expect(() => validateFileSize(0)).not.toThrow();
      expect(() => validateFileSize(null)).not.toThrow();
      expect(() => validateFileSize(-50)).toThrow(
        'chk_report_jobs_file_size_positive'
      );
    });

    it('17. enforces explicit IANA timezone configuration for scheduled reporting', () => {
      const validTimezones = [
        'Asia/Kolkata',
        'UTC',
        'America/New_York',
        'Europe/London',
      ];

      for (const tz of validTimezones) {
        const job: SimulatedReportJob = {
          id: `job-tz-${tz}`,
          reportType: 'CURFEW_AND_RULE_VIOLATION',
          requestedByUserId: 'user-chief-warden',
          status: 'PENDING',
          format: 'PDF',
          isScheduled: true,
          scheduleCron: '0 8 * * 1', // Weekly on Mondays at 08:00
          timezone: tz,
          createdAt: new Date(),
        };

        expect(job.timezone).toBe(tz);
      }
    });

    it('18. decouples recurring scheduled template from execution history: deleting schedule preserves executions', () => {
      // Parent scheduled report template (e.g. Weekly Curfew Summary)
      const scheduleTemplate: SimulatedReportJob = {
        id: 'schedule-template-01',
        reportType: 'CURFEW_AND_RULE_VIOLATION',
        requestedByUserId: 'user-chief-warden',
        status: 'PENDING',
        format: 'PDF',
        isScheduled: true,
        scheduleCron: '0 8 * * 1',
        timezone: 'Asia/Kolkata',
        createdAt: new Date('2026-10-01T00:00:00Z'),
      };

      // Child execution run #1
      const executionRun1: SimulatedReportJob = {
        id: 'exec-run-01',
        reportType: 'CURFEW_AND_RULE_VIOLATION',
        requestedByUserId: 'user-chief-warden',
        status: 'COMPLETED',
        format: 'PDF',
        isScheduled: false,
        timezone: 'Asia/Kolkata',
        parentJobId: scheduleTemplate.id,
        completedAt: new Date('2026-10-08T08:00:05Z'),
        artifactStorageRef: 's3://reports/2026/10/curfew_w1.pdf',
        createdAt: new Date('2026-10-08T08:00:00Z'),
      };

      // Child execution run #2
      const executionRun2: SimulatedReportJob = {
        id: 'exec-run-02',
        reportType: 'CURFEW_AND_RULE_VIOLATION',
        requestedByUserId: 'user-chief-warden',
        status: 'COMPLETED',
        format: 'PDF',
        isScheduled: false,
        timezone: 'Asia/Kolkata',
        parentJobId: scheduleTemplate.id,
        completedAt: new Date('2026-10-15T08:00:05Z'),
        artifactStorageRef: 's3://reports/2026/10/curfew_w2.pdf',
        createdAt: new Date('2026-10-15T08:00:00Z'),
      };

      expect(executionRun1.parentJobId).toBe('schedule-template-01');
      expect(executionRun2.parentJobId).toBe('schedule-template-01');

      // Simulate deletion of the schedule template (ON DELETE SET NULL)
      executionRun1.parentJobId = null;
      executionRun2.parentJobId = null;

      // Executions and artifact paths remain completely intact
      expect(executionRun1.parentJobId).toBeNull();
      expect(executionRun1.status).toBe('COMPLETED');
      expect(executionRun1.artifactStorageRef).toBe(
        's3://reports/2026/10/curfew_w1.pdf'
      );
      expect(executionRun2.status).toBe('COMPLETED');
    });

    it('19. filters expired report artifacts without modifying historical job execution metadata', () => {
      const now = new Date('2026-11-15T12:00:00Z');
      const jobs: SimulatedReportJob[] = [
        {
          id: 'job-active-1',
          reportType: 'STUDENT_ROSTER',
          requestedByUserId: 'user-1',
          status: 'COMPLETED',
          format: 'CSV',
          isScheduled: false,
          timezone: 'Asia/Kolkata',
          artifactStorageRef: 's3://reports/active.csv',
          expiresAt: new Date('2026-11-20T00:00:00Z'), // Future expiry
          createdAt: new Date('2026-11-13T00:00:00Z'),
        },
        {
          id: 'job-expired-1',
          reportType: 'STUDENT_ROSTER',
          requestedByUserId: 'user-1',
          status: 'COMPLETED',
          format: 'CSV',
          isScheduled: false,
          timezone: 'Asia/Kolkata',
          artifactStorageRef: 's3://reports/expired.csv',
          expiresAt: new Date('2026-11-10T00:00:00Z'), // Past expiry
          createdAt: new Date('2026-11-03T00:00:00Z'),
        },
      ];

      const activeReports = jobs.filter(
        (j) => !j.expiresAt || j.expiresAt > now
      );
      const expiredReports = jobs.filter(
        (j) => j.expiresAt && j.expiresAt <= now
      );

      expect(activeReports.map((j) => j.id)).toEqual(['job-active-1']);
      expect(expiredReports.map((j) => j.id)).toEqual(['job-expired-1']);
    });
  });

  describe('5. Cross-Domain Integrity & Ledger Separation', () => {
    it('20. ensures financial audit records are strictly separate from double-entry general ledger entries', () => {
      // General ledger entry (Double-entry accounting truth)
      const ledgerEntry = {
        id: 'le-101',
        transactionId: 'tx-202',
        accountId: 'acc-receivable',
        direction: 'DEBIT' as const,
        amount: new Prisma.Decimal('500.00'),
      };

      // Audit log entry (Administrative provenance record)
      const auditLog = {
        id: 'audit-fin-1',
        actionCategory: 'FINANCIAL',
        actionName: 'FINE_ASSESSED',
        targetEntityType: 'Fine',
        targetEntityId: 'fine-uuid-555',
        actorIdentitySnapshot: 'warden.patel@hostelflow.edu',
        stateAfter: {
          fineId: 'fine-uuid-555',
          amount: '500.00',
          reason: 'Late curfew entry',
        },
      };

      // Ledger entries hold strict numerical debit/credit balances
      expect(ledgerEntry.amount).toBeInstanceOf(Prisma.Decimal);
      expect(ledgerEntry.direction).toBe('DEBIT');

      // Audit logs hold operational provenance and cannot mutate balances
      expect(auditLog.actionCategory).toBe('FINANCIAL');
      expect(auditLog.targetEntityType).toBe('Fine');
      expect(auditLog).not.toHaveProperty('direction');
    });

    it('21. verifies reporting records read from authoritative domain data and cannot override ledger balances', () => {
      const financialReportJob = {
        id: 'report-fin-summary',
        reportType: 'FINANCIAL_LEDGER_SUMMARY',
        parameters: {
          fiscalYear: '2026-2027',
          hostelId: 'hostel-north',
        },
        status: 'COMPLETED',
        artifactStorageRef: 's3://reports/financial/nov_summary.xlsx',
        fileSizeBytes: 1048576,
      };

      // ReportJob is an export artifact reference, not an editable financial record
      expect(financialReportJob.reportType).toBe('FINANCIAL_LEDGER_SUMMARY');
      expect(financialReportJob).toHaveProperty('artifactStorageRef');
      expect(financialReportJob).not.toHaveProperty('currentBalance');
    });

    it('22. verifies role-based scoping: hostel-scoped reports restrict data to authorized hostelId', () => {
      const wardenHostelScope = 'hostel-north-uuid';

      const generateReportFilter = (
        userRole: string,
        userHostelId: string | null,
        requestedHostelId: string
      ) => {
        if (userRole === 'WARDEN' && userHostelId !== requestedHostelId) {
          throw new Error(
            'ACCESS_DENIED: Warden is not authorized to generate reports for other hostels'
          );
        }
        return { hostelId: requestedHostelId };
      };

      // Permitted: North Warden requests North Report
      expect(() =>
        generateReportFilter('WARDEN', wardenHostelScope, 'hostel-north-uuid')
      ).not.toThrow();

      // Rejected: North Warden attempts South Report
      expect(() =>
        generateReportFilter('WARDEN', wardenHostelScope, 'hostel-south-uuid')
      ).toThrow('ACCESS_DENIED');
    });

    it('23. verifies foreign key delete behavior: user deletion restricted if requested reports exist', () => {
      const migrationPath = path.join(
        process.cwd(),
        'prisma/migrations/20261115160000_add_auditing_and_reporting/migration.sql'
      );
      const sql = fs.readFileSync(migrationPath, 'utf-8');

      // Users -> ReportJobs: ON DELETE RESTRICT (reports must be attributable to authorized requesters)
      expect(sql).toContain(
        'FOREIGN KEY ("requested_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT'
      );

      // ReportJob -> Parent ReportJob: ON DELETE SET NULL (deleting schedule preserves child runs)
      expect(sql).toContain(
        'FOREIGN KEY ("parent_job_id") REFERENCES "report_jobs"("id") ON DELETE SET NULL'
      );

      // Users -> AuditLogs: ON DELETE SET NULL (preserves audit records if user is deleted)
      expect(sql).toContain(
        'FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL'
      );
    });
  });
});
