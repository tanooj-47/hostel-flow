import { prisma } from '@/lib/prisma';
import { Prisma } from '@prisma/client';

export type DomainEventName =
  | 'STUDENT_REGISTERED'
  | 'ALLOCATION_CREATED'
  | 'ALLOCATION_TRANSFERRED'
  | 'ALLOCATION_CHECKED_OUT'
  | 'GATE_MOVEMENT_CONFIRMED'
  | 'LEAVE_SUBMITTED'
  | 'LEAVE_APPROVED'
  | 'LEAVE_REJECTED'
  | 'LEAVE_CANCELLED'
  | 'PERMISSION_ISSUED'
  | 'PERMISSION_PASS_ISSUED'
  | 'RULE_VERSION_PUBLISHED'
  | 'RULE_VERSION_DEPRECATED'
  | 'RULE_DRAFT_CREATED'
  | 'HOSTEL_RULE_CREATED'
  | 'EMERGENCY_CURFEW_OVERRIDE_PUBLISHED'
  | 'RULE_VIOLATION_DETECTED'
  | 'REPEATED_VIOLATION_ESCALATED'
  | 'RULE_VIOLATION_RESOLVED'
  | 'MEAL_REDEEMED'
  | 'MESS_REDEMPTION_LOGGED'
  | 'MESS_REIMBURSEMENT_POSTED'
  | 'FINANCIAL_TRANSACTION_POSTED'
  | 'FINE_ASSESSED'
  | 'FINE_WAIVED'
  | 'PAYMENT_ORDER_CREATED'
  | 'PAYMENT_CAPTURED'
  | 'PAYMENT_FAILED'
  | 'PAYMENT_RECORDED'
  | 'PAYMENT_RECEIVED'
  | 'PAYMENT_ALLOCATED'
  | 'REFUND_INITIATED'
  | 'REFUND_FAILED'
  | 'PAYMENT_REFUNDED'
  | 'REPORT_REQUESTED'
  | 'REPORT_COMPLETED';

export interface DomainEvent<T = Record<string, unknown>> {
  id?: string;
  name: DomainEventName;
  timestamp: Date;
  actorUserId?: string | null;
  actorIdentitySnapshot: string;
  actorRoleSnapshot?: string | null;
  hostelId?: string | null;
  targetEntityType: string;
  targetEntityId?: string | null;
  payload: T;
  correlationId?: string;
}

export interface PublishEventOptions {
  tx?: Prisma.TransactionClient;
  auditCategory?:
    | 'IAM'
    | 'STUDENT_HOSTEL'
    | 'GATE_MOVEMENT'
    | 'LEAVE_RULE'
    | 'MESS'
    | 'FINANCIAL'
    | 'NOTIFICATION'
    | 'REPORTING'
    | 'SYSTEM';
  notifyRecipientUserId?: string;
  notificationCategory?:
    | 'LEAVE'
    | 'PERMISSION'
    | 'GATE_MOVEMENT'
    | 'RULE_VIOLATION'
    | 'EMERGENCY'
    | 'MESS'
    | 'FINANCIAL'
    | 'REIMBURSEMENT'
    | 'HOSTEL_ALLOCATION'
    | 'ACCOUNT'
    | 'SYSTEM';
  notificationTitle?: string;
  notificationMessage?: string;
  notificationPriority?: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
}

export class EventBus {
  /**
   * Publishes a domain event transactionally.
   * If `tx` is provided, the audit log and notification are written within the same atomic transaction.
   */
  static async publish<T extends Record<string, unknown>>(
    event: DomainEvent<T>,
    options: PublishEventOptions = {}
  ): Promise<void> {
    const client = options.tx ?? prisma;

    // 1. Mandatory Audit Logging (if audit category is designated)
    if (options.auditCategory) {
      await client.auditLog.create({
        data: {
          actorUserId: event.actorUserId ?? null,
          actorIdentitySnapshot: event.actorIdentitySnapshot,
          actorRoleSnapshot: event.actorRoleSnapshot ?? null,
          actionCategory: options.auditCategory,
          actionName: event.name,
          targetEntityType: event.targetEntityType,
          targetEntityId: event.targetEntityId ?? null,
          hostelId: event.hostelId ?? null,
          correlationId: event.correlationId ?? null,
          stateAfter: event.payload as Prisma.InputJsonValue,
          metadata: {
            eventName: event.name,
            timestamp: event.timestamp.toISOString(),
          } as Prisma.InputJsonValue,
        },
      });
    }

    // 2. Notification Ingestion & Multi-Channel Outbox Delivery
    if (
      options.notifyRecipientUserId &&
      options.notificationTitle &&
      options.notificationMessage
    ) {
      await client.notification.create({
        data: {
          recipientUserId: options.notifyRecipientUserId,
          category: options.notificationCategory ?? 'SYSTEM',
          priority: options.notificationPriority ?? 'NORMAL',
          title: options.notificationTitle,
          message: options.notificationMessage,
          hostelId: event.hostelId ?? null,
          sourceEntityType: event.targetEntityType,
          sourceEntityId: event.targetEntityId ?? null,
          payload: event.payload as Prisma.InputJsonValue,
          deliveries: {
            create: [
              {
                channel: 'IN_APP',
                status: 'DELIVERED', // IN_APP is immediately visible in inbox
                deliveredAt: new Date(),
              },
              {
                channel: 'EMAIL',
                status: 'PENDING', // EMAIL outbox queue for background dispatch
                maxAttempts: 3,
              },
            ],
          },
        },
      });
    }
  }
}
