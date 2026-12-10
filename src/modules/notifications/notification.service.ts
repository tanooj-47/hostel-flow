import { prisma } from '@/lib/prisma';
import { AppError } from '@/lib/errors';
import {
  buildPaginatedResponse,
  PaginatedResult,
} from '@/lib/validation/common';

export interface UpdatePreferencesInput {
  userId: string;
  preferences: Array<{
    category:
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
    channel: 'IN_APP' | 'EMAIL';
    isEnabled: boolean;
  }>;
}

export class NotificationService {
  /**
   * Retrieves paginated inbox notifications for an authenticated user.
   */
  static async listUserNotifications(
    userId: string,
    page = 1,
    limit = 20,
    category?: string,
    unreadOnly = false
  ): Promise<PaginatedResult<unknown>> {
    const skip = (page - 1) * limit;
    const now = new Date();

    const where: any = {
      recipientUserId: userId,
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    };

    if (category) {
      where.category = category;
    }

    if (unreadOnly) {
      where.isRead = false;
    }

    const [total, data] = await Promise.all([
      prisma.notification.count({ where }),
      prisma.notification.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return buildPaginatedResponse(data, total, page, limit);
  }

  /**
   * Retrieves unread notification count badge for a user.
   */
  static async getUnreadCount(userId: string): Promise<number> {
    const now = new Date();
    return await prisma.notification.count({
      where: {
        recipientUserId: userId,
        isRead: false,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
    });
  }

  /**
   * Marks a specific notification as read.
   */
  static async markAsRead(notificationId: string, userId: string) {
    const notif = await prisma.notification.findUnique({
      where: { id: notificationId },
    });

    if (!notif) throw AppError.notFound('Notification not found');

    if (notif.recipientUserId !== userId) {
      throw AppError.forbidden('You cannot access this notification');
    }

    return await prisma.notification.update({
      where: { id: notificationId },
      data: {
        isRead: true,
        readAt: new Date(),
      },
    });
  }

  /**
   * Marks all notifications as read for a user.
   */
  static async markAllAsRead(userId: string) {
    return await prisma.notification.updateMany({
      where: {
        recipientUserId: userId,
        isRead: false,
      },
      data: {
        isRead: true,
        readAt: new Date(),
      },
    });
  }

  /**
   * Retrieves user notification preferences.
   */
  static async getUserPreferences(userId: string) {
    return await prisma.notificationPreference.findMany({
      where: { userId },
      orderBy: [{ category: 'asc' }, { channel: 'asc' }],
    });
  }

  /**
   * Updates user notification preferences.
   * Strictly enforces database check constraint: EMERGENCY notifications cannot be disabled!
   */
  static async updatePreferences(input: UpdatePreferencesInput) {
    for (const p of input.preferences) {
      if (p.category === 'EMERGENCY' && p.isEnabled === false) {
        throw AppError.badRequest(
          'chk_mandatory_emergency_notifications_enabled: Emergency safety notifications cannot be disabled'
        );
      }
    }

    return await prisma.$transaction(async (tx) => {
      const results = [];
      for (const p of input.preferences) {
        const pref = await tx.notificationPreference.upsert({
          where: {
            unique_user_category_channel_preference: {
              userId: input.userId,
              category: p.category,
              channel: p.channel,
            },
          },
          update: { isEnabled: p.isEnabled },
          create: {
            userId: input.userId,
            category: p.category,
            channel: p.channel,
            isEnabled: p.isEnabled,
          },
        });
        results.push(pref);
      }
      return results;
    });
  }

  /**
   * Outbox worker: Processes pending multi-channel deliveries.
   */
  static async processOutboxBatch(batchSize = 10) {
    const now = new Date();

    const pendingDeliveries = await prisma.notificationDelivery.findMany({
      where: {
        channel: 'EMAIL',
        status: { in: ['PENDING', 'RETRY_SCHEDULED'] },
        OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: now } }],
      },
      take: batchSize,
      include: { notification: { include: { recipientUser: true } } },
    });

    let processedCount = 0;

    for (const delivery of pendingDeliveries) {
      try {
        // Mark processing
        await prisma.notificationDelivery.update({
          where: { id: delivery.id },
          data: {
            status: 'PROCESSING',
            lastAttemptAt: new Date(),
            attemptCount: delivery.attemptCount + 1,
          },
        });

        // Simulate safe email adapter dispatch
        const providerMessageId = `msg-dev-${crypto.randomUUID().slice(0, 12)}`;

        // Mark delivered
        await prisma.notificationDelivery.update({
          where: { id: delivery.id },
          data: {
            status: 'DELIVERED',
            deliveredAt: new Date(),
            providerMessageId,
            providerResponse: {
              status: 200,
              recipient: delivery.notification.recipientUser.email,
              timestamp: new Date().toISOString(),
            },
          },
        });

        processedCount++;
      } catch (err: any) {
        const attempt = delivery.attemptCount + 1;
        const isExhausted = attempt >= delivery.maxAttempts;

        await prisma.notificationDelivery.update({
          where: { id: delivery.id },
          data: {
            status: isExhausted ? 'FAILED' : 'RETRY_SCHEDULED',
            failedAt: isExhausted ? new Date() : null,
            nextRetryAt: isExhausted
              ? null
              : new Date(Date.now() + Math.pow(2, attempt) * 60000), // Exponential backoff
            providerResponse: { error: err.message },
          },
        });
      }
    }

    return {
      processedCount,
      remaining: pendingDeliveries.length - processedCount,
    };
  }
}
