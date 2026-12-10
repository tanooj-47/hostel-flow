import { prisma } from '@/lib/prisma';
import {
  buildPaginatedResponse,
  PaginatedResult,
} from '@/lib/validation/common';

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

export function redactSensitiveData(obj: any): any {
  if (!obj || typeof obj !== 'object') return obj;

  if (Array.isArray(obj)) {
    return obj.map(redactSensitiveData);
  }

  const sanitized: Record<string, any> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (SENSITIVE_KEYS.has(key)) {
      sanitized[key] = '[REDACTED]';
    } else if (typeof value === 'object' && value !== null) {
      sanitized[key] = redactSensitiveData(value);
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized;
}

export interface AuditQueryFilters {
  actorUserId?: string;
  targetEntityType?: string;
  targetEntityId?: string;
  actionCategory?: string;
  hostelId?: string;
  startDate?: string;
  endDate?: string;
  page?: number;
  limit?: number;
}

export class AuditService {
  /**
   * Records an audit log entry.
   * Redacts sensitive data before writing.
   */
  static async record(params: {
    actorUserId?: string | null;
    actorIdentitySnapshot: string;
    actorRoleSnapshot?: string | null;
    actionCategory:
      | 'IAM'
      | 'STUDENT_HOSTEL'
      | 'GATE_MOVEMENT'
      | 'LEAVE_RULE'
      | 'MESS'
      | 'FINANCIAL'
      | 'NOTIFICATION'
      | 'REPORTING'
      | 'SYSTEM';
    actionName: string;
    targetEntityType: string;
    targetEntityId?: string | null;
    hostelId?: string | null;
    scope?: string | null;
    stateBefore?: Record<string, any> | null;
    stateAfter?: Record<string, any> | null;
    metadata?: Record<string, any> | null;
    ipAddress?: string | null;
    userAgent?: string | null;
    correlationId?: string | null;
    origin?: string | null;
  }) {
    return await prisma.auditLog.create({
      data: {
        actorUserId: params.actorUserId ?? null,
        actorIdentitySnapshot: params.actorIdentitySnapshot,
        actorRoleSnapshot: params.actorRoleSnapshot ?? null,
        actionCategory: params.actionCategory,
        actionName: params.actionName,
        targetEntityType: params.targetEntityType,
        targetEntityId: params.targetEntityId ?? null,
        hostelId: params.hostelId ?? null,
        scope: params.scope ?? null,
        stateBefore: params.stateBefore
          ? redactSensitiveData(params.stateBefore)
          : null,
        stateAfter: params.stateAfter
          ? redactSensitiveData(params.stateAfter)
          : null,
        metadata: params.metadata ? redactSensitiveData(params.metadata) : null,
        ipAddress: params.ipAddress ?? null,
        userAgent: params.userAgent ?? null,
        correlationId: params.correlationId ?? null,
        origin: params.origin ?? null,
      },
    });
  }

  /**
   * Retrieves paginated audit log stream for authorized administrators.
   */
  static async queryLogs(
    filters: AuditQueryFilters
  ): Promise<PaginatedResult<unknown>> {
    const page = filters.page || 1;
    const limit = filters.limit || 20;
    const skip = (page - 1) * limit;

    const where: any = {};

    if (filters.actorUserId) where.actorUserId = filters.actorUserId;
    if (filters.targetEntityType)
      where.targetEntityType = filters.targetEntityType;
    if (filters.targetEntityId) where.targetEntityId = filters.targetEntityId;
    if (filters.actionCategory) where.actionCategory = filters.actionCategory;
    if (filters.hostelId) where.hostelId = filters.hostelId;

    if (filters.startDate || filters.endDate) {
      where.performedAt = {};
      if (filters.startDate)
        where.performedAt.gte = new Date(filters.startDate);
      if (filters.endDate) where.performedAt.lte = new Date(filters.endDate);
    }

    const [total, data] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        skip,
        take: limit,
        orderBy: { performedAt: 'desc' },
        include: {
          actorUser: { select: { id: true, email: true, fullName: true } },
          hostel: { select: { id: true, name: true, code: true } },
        },
      }),
    ]);

    return buildPaginatedResponse(data, total, page, limit);
  }
}
