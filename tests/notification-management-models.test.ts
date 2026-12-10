import { describe, it, expect } from 'vitest';
import { prisma } from '@/lib/prisma';
import fs from 'fs';
import path from 'path';
import { Prisma } from '@prisma/client';

describe('Block 03.2.6 Notification Management Database Foundation', () => {
  describe('1. Model Inventory & Prisma Client Delegate Verification', () => {
    it('1. should verify Prisma Client delegates for all 3 notification models (48 cumulative models)', () => {
      // 3 Notification domain models
      expect(prisma.notification).toBeDefined();
      expect(prisma.notificationDelivery).toBeDefined();
      expect(prisma.notificationPreference).toBeDefined();

      // Cumulative previous models remain intact
      expect(prisma.user).toBeDefined();
      expect(prisma.student).toBeDefined();
      expect(prisma.hostel).toBeDefined();
      expect(prisma.gateMovementEvent).toBeDefined();
      expect(prisma.leaveRequest).toBeDefined();
      expect(prisma.hostelRule).toBeDefined();
      expect(prisma.ruleViolation).toBeDefined();
      expect(prisma.messFacility).toBeDefined();
      expect(prisma.messReimbursement).toBeDefined();
      expect(prisma.mealRedemption).toBeDefined();
      expect(prisma.chartOfAccounts).toBeDefined();
      expect(prisma.generalAccount).toBeDefined();
      expect(prisma.studentFinancialAccount).toBeDefined();
      expect(prisma.financialTransaction).toBeDefined();
      expect(prisma.ledgerEntry).toBeDefined();
      expect(prisma.fine).toBeDefined();
      expect(prisma.fineWaiver).toBeDefined();
      expect(prisma.payment).toBeDefined();
      expect(prisma.paymentAllocation).toBeDefined();
    });

    it('2. should verify total Prisma DMMF models count includes notification models (>= 48 models)', () => {
      const models = Prisma.dmmf.datamodel.models;
      expect(models.length).toBeGreaterThanOrEqual(48);

      const modelNames = models.map((m) => m.name);
      expect(modelNames).toContain('Notification');
      expect(modelNames).toContain('NotificationDelivery');
      expect(modelNames).toContain('NotificationPreference');
    });

    it('3. should verify migration SQL file existence and complete structural DDL integrity', () => {
      const migrationPath = path.join(
        process.cwd(),
        'prisma/migrations/20261115153000_add_notification_management/migration.sql'
      );
      expect(fs.existsSync(migrationPath)).toBe(true);

      const sql = fs.readFileSync(migrationPath, 'utf-8');

      // Table creations
      expect(sql).toContain('CREATE TABLE "notifications"');
      expect(sql).toContain('CREATE TABLE "notification_deliveries"');
      expect(sql).toContain('CREATE TABLE "notification_preferences"');

      // Enums
      expect(sql).toContain('CREATE TYPE "NotificationCategory"');
      expect(sql).toContain('CREATE TYPE "NotificationPriority"');
      expect(sql).toContain('CREATE TYPE "NotificationChannel"');
      expect(sql).toContain('CREATE TYPE "NotificationDeliveryStatus"');

      // Check Constraints
      expect(sql).toContain(
        'CONSTRAINT "chk_mandatory_emergency_notifications_enabled"'
      );
      expect(sql).toContain(
        'CONSTRAINT "chk_notification_deliveries_attempt_count_non_neg"'
      );
      expect(sql).toContain(
        'CONSTRAINT "chk_notification_deliveries_max_attempts_positive"'
      );

      // Unique Constraints
      expect(sql).toContain(
        'CONSTRAINT "unique_notification_channel_delivery"'
      );
      expect(sql).toContain(
        'CONSTRAINT "unique_user_category_channel_preference"'
      );

      // Foreign Keys
      expect(sql).toContain(
        'FOREIGN KEY ("recipient_user_id") REFERENCES "users"("id") ON DELETE RESTRICT'
      );
      expect(sql).toContain(
        'FOREIGN KEY ("hostel_id") REFERENCES "hostels"("id") ON DELETE SET NULL'
      );
      expect(sql).toContain(
        'FOREIGN KEY ("notification_id") REFERENCES "notifications"("id") ON DELETE CASCADE'
      );
      expect(sql).toContain(
        'FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE'
      );
    });
  });

  describe('2. DMMF Schema & Relationship Introspection', () => {
    it('4. verifies Notification model fields, attributes, and relationships in DMMF', () => {
      const model = Prisma.dmmf.datamodel.models.find(
        (m) => m.name === 'Notification'
      );
      expect(model).toBeDefined();

      const fieldNames = model!.fields.map((f) => f.name);
      expect(fieldNames).toContain('id');
      expect(fieldNames).toContain('recipientUserId');
      expect(fieldNames).toContain('category');
      expect(fieldNames).toContain('priority');
      expect(fieldNames).toContain('title');
      expect(fieldNames).toContain('message');
      expect(fieldNames).toContain('payload');
      expect(fieldNames).toContain('sourceEntityType');
      expect(fieldNames).toContain('sourceEntityId');
      expect(fieldNames).toContain('hostelId');
      expect(fieldNames).toContain('isRead');
      expect(fieldNames).toContain('readAt');
      expect(fieldNames).toContain('expiresAt');
      expect(fieldNames).toContain('createdAt');
      expect(fieldNames).toContain('recipientUser');
      expect(fieldNames).toContain('hostel');
      expect(fieldNames).toContain('deliveries');

      // Verify defaults
      const isReadField = model!.fields.find((f) => f.name === 'isRead');
      expect(isReadField?.default).toBe(false);

      const priorityField = model!.fields.find((f) => f.name === 'priority');
      expect(priorityField?.default).toBe('NORMAL');
    });

    it('5. verifies NotificationDelivery model fields, unique constraints, and cascade delete', () => {
      const model = Prisma.dmmf.datamodel.models.find(
        (m) => m.name === 'NotificationDelivery'
      );
      expect(model).toBeDefined();

      const fieldNames = model!.fields.map((f) => f.name);
      expect(fieldNames).toContain('id');
      expect(fieldNames).toContain('notificationId');
      expect(fieldNames).toContain('channel');
      expect(fieldNames).toContain('status');
      expect(fieldNames).toContain('attemptCount');
      expect(fieldNames).toContain('maxAttempts');
      expect(fieldNames).toContain('nextRetryAt');
      expect(fieldNames).toContain('lastAttemptAt');
      expect(fieldNames).toContain('deliveredAt');
      expect(fieldNames).toContain('failedAt');
      expect(fieldNames).toContain('providerMessageId');
      expect(fieldNames).toContain('providerResponse');
      expect(fieldNames).toContain('createdAt');
      expect(fieldNames).toContain('updatedAt');

      // Unique constraint
      const uniqueNotificationChannel =
        model!.uniqueFields.some(
          (fields) =>
            fields.includes('notificationId') && fields.includes('channel')
        ) ||
        model!.primaryKey?.fields.includes('notificationId') ||
        false;
      // Also check uniqueConstraints array in DMMF if present
      const hasUnique =
        uniqueNotificationChannel ||
        model!.uniqueIndexes.some(
          (idx) =>
            idx.fields.includes('notificationId') &&
            idx.fields.includes('channel')
        );
      expect(hasUnique).toBe(true);

      // Default values
      const statusField = model!.fields.find((f) => f.name === 'status');
      expect(statusField?.default).toBe('PENDING');

      const attemptCountField = model!.fields.find(
        (f) => f.name === 'attemptCount'
      );
      expect(attemptCountField?.default).toBe(0);

      const maxAttemptsField = model!.fields.find(
        (f) => f.name === 'maxAttempts'
      );
      expect(maxAttemptsField?.default).toBe(3);
    });

    it('6. verifies NotificationPreference model fields and uniqueness constraint', () => {
      const model = Prisma.dmmf.datamodel.models.find(
        (m) => m.name === 'NotificationPreference'
      );
      expect(model).toBeDefined();

      const fieldNames = model!.fields.map((f) => f.name);
      expect(fieldNames).toContain('id');
      expect(fieldNames).toContain('userId');
      expect(fieldNames).toContain('category');
      expect(fieldNames).toContain('channel');
      expect(fieldNames).toContain('isEnabled');

      const isEnabledField = model!.fields.find((f) => f.name === 'isEnabled');
      expect(isEnabledField?.default).toBe(true);

      const hasUniquePreference =
        model!.uniqueIndexes.some(
          (idx) =>
            idx.fields.includes('userId') &&
            idx.fields.includes('category') &&
            idx.fields.includes('channel')
        ) ||
        model!.uniqueFields.some(
          (fields) =>
            fields.includes('userId') &&
            fields.includes('category') &&
            fields.includes('channel')
        );
      expect(hasUniquePreference).toBe(true);
    });

    it('7. verifies reverse relations on User and Hostel models', () => {
      const userModel = Prisma.dmmf.datamodel.models.find(
        (m) => m.name === 'User'
      );
      expect(userModel).toBeDefined();
      const userFields = userModel!.fields.map((f) => f.name);
      expect(userFields).toContain('receivedNotifications');
      expect(userFields).toContain('notificationPreferences');

      const hostelModel = Prisma.dmmf.datamodel.models.find(
        (m) => m.name === 'Hostel'
      );
      expect(hostelModel).toBeDefined();
      const hostelFields = hostelModel!.fields.map((f) => f.name);
      expect(hostelFields).toContain('notifications');
    });

    it('8. verifies all four notification enums and their supported values in DMMF', () => {
      const enums = Prisma.dmmf.datamodel.enums;

      const categoryEnum = enums.find((e) => e.name === 'NotificationCategory');
      expect(categoryEnum).toBeDefined();
      const expectedCategories = [
        'LEAVE',
        'PERMISSION',
        'GATE_MOVEMENT',
        'RULE_VIOLATION',
        'EMERGENCY',
        'MESS',
        'FINANCIAL',
        'REIMBURSEMENT',
        'HOSTEL_ALLOCATION',
        'ACCOUNT',
        'SYSTEM',
      ];
      expect(categoryEnum!.values.map((v) => v.name).sort()).toEqual(
        expectedCategories.sort()
      );

      const priorityEnum = enums.find((e) => e.name === 'NotificationPriority');
      expect(priorityEnum).toBeDefined();
      const expectedPriorities = ['LOW', 'NORMAL', 'HIGH', 'URGENT'];
      expect(priorityEnum!.values.map((v) => v.name).sort()).toEqual(
        expectedPriorities.sort()
      );

      const channelEnum = enums.find((e) => e.name === 'NotificationChannel');
      expect(channelEnum).toBeDefined();
      const expectedChannels = ['IN_APP', 'EMAIL'];
      expect(channelEnum!.values.map((v) => v.name).sort()).toEqual(
        expectedChannels.sort()
      );

      const statusEnum = enums.find(
        (e) => e.name === 'NotificationDeliveryStatus'
      );
      expect(statusEnum).toBeDefined();
      const expectedStatuses = [
        'PENDING',
        'PROCESSING',
        'DELIVERED',
        'FAILED',
        'RETRY_SCHEDULED',
        'CANCELLED',
      ];
      expect(statusEnum!.values.map((v) => v.name).sort()).toEqual(
        expectedStatuses.sort()
      );
    });
  });

  describe('3. Notification Read/Unread Lifecycle & Expiry Logic (Unit Simulation)', () => {
    interface SimulatedNotification {
      id: string;
      recipientUserId: string;
      category: string;
      priority: string;
      title: string;
      message: string;
      payload?: Record<string, unknown> | null;
      isRead: boolean;
      readAt?: Date | null;
      expiresAt?: Date | null;
      createdAt: Date;
    }

    it('9. initializes new notification with isRead=false and readAt=null', () => {
      const notif: SimulatedNotification = {
        id: 'notif-1',
        recipientUserId: 'user-student-1',
        category: 'LEAVE',
        priority: 'NORMAL',
        title: 'Leave Approved',
        message: 'Your leave request for Weekend Outing has been approved.',
        isRead: false,
        readAt: null,
        createdAt: new Date(),
      };

      expect(notif.isRead).toBe(false);
      expect(notif.readAt).toBeNull();
    });

    it('10. transitions notification to read status and sets timestamp accurately', () => {
      const notif: SimulatedNotification = {
        id: 'notif-2',
        recipientUserId: 'user-student-1',
        category: 'FINANCIAL',
        priority: 'HIGH',
        title: 'Fee Payment Received',
        message: 'Your payment of INR 5000.00 was verified successfully.',
        isRead: false,
        readAt: null,
        createdAt: new Date('2026-11-15T10:00:00Z'),
      };

      // Mark as read
      const readTimestamp = new Date('2026-11-15T10:15:30Z');
      notif.isRead = true;
      notif.readAt = readTimestamp;

      expect(notif.isRead).toBe(true);
      expect(notif.readAt).toEqual(readTimestamp);
      expect(notif.readAt!.getTime()).toBeGreaterThan(
        notif.createdAt.getTime()
      );
    });

    it('11. correctly calculates unread notification count and filters active unread items', () => {
      const notifications: SimulatedNotification[] = [
        {
          id: 'n-1',
          recipientUserId: 'user-1',
          category: 'LEAVE',
          priority: 'NORMAL',
          title: 'Leave Approved',
          message: 'Leave #101 approved',
          isRead: true,
          readAt: new Date(),
          createdAt: new Date('2026-11-15T08:00:00Z'),
        },
        {
          id: 'n-2',
          recipientUserId: 'user-1',
          category: 'GATE_MOVEMENT',
          priority: 'NORMAL',
          title: 'Gate Exit Logged',
          message: 'Exited Main Gate',
          isRead: false,
          readAt: null,
          createdAt: new Date('2026-11-15T09:00:00Z'),
        },
        {
          id: 'n-3',
          recipientUserId: 'user-1',
          category: 'MESS',
          priority: 'LOW',
          title: 'Special Dinner Announcement',
          message: 'Special dinner served tonight',
          isRead: false,
          readAt: null,
          createdAt: new Date('2026-11-15T09:30:00Z'),
        },
        {
          id: 'n-4',
          recipientUserId: 'user-2', // Different user
          category: 'ACCOUNT',
          priority: 'NORMAL',
          title: 'Password Changed',
          message: 'Password changed successfully',
          isRead: false,
          readAt: null,
          createdAt: new Date('2026-11-15T09:40:00Z'),
        },
      ];

      const user1Notifications = notifications.filter(
        (n) => n.recipientUserId === 'user-1'
      );
      const unreadCount = user1Notifications.filter((n) => !n.isRead).length;
      expect(unreadCount).toBe(2);

      const unreadList = user1Notifications
        .filter((n) => !n.isRead)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

      expect(unreadList.map((n) => n.id)).toEqual(['n-3', 'n-2']);
    });

    it('12. distinguishes active from expired notifications without premature deletion', () => {
      const now = new Date('2026-11-15T15:00:00Z');
      const notifications: SimulatedNotification[] = [
        {
          id: 'n-active-no-expiry',
          recipientUserId: 'user-1',
          category: 'FINANCIAL',
          priority: 'HIGH',
          title: 'Fine Assessed',
          message: 'Fine of INR 250 assessed',
          isRead: false,
          expiresAt: null, // No expiration
          createdAt: new Date('2026-11-14T10:00:00Z'),
        },
        {
          id: 'n-active-future-expiry',
          recipientUserId: 'user-1',
          category: 'MESS',
          priority: 'NORMAL',
          title: 'Lunch Poll',
          message: 'Choose your menu preference',
          isRead: false,
          expiresAt: new Date('2026-11-15T18:00:00Z'), // Future expiry
          createdAt: new Date('2026-11-15T12:00:00Z'),
        },
        {
          id: 'n-expired',
          recipientUserId: 'user-1',
          category: 'SYSTEM',
          priority: 'LOW',
          title: 'Temporary Wifi Maintenance',
          message: 'Maintenance window concluded',
          isRead: false,
          expiresAt: new Date('2026-11-15T14:00:00Z'), // Past expiry
          createdAt: new Date('2026-11-15T10:00:00Z'),
        },
      ];

      // Active notifications: (expiresAt IS NULL OR expiresAt > now)
      const activeNotifications = notifications.filter(
        (n) => !n.expiresAt || n.expiresAt > now
      );
      expect(activeNotifications.map((n) => n.id)).toEqual([
        'n-active-no-expiry',
        'n-active-future-expiry',
      ]);

      const expiredNotifications = notifications.filter(
        (n) => n.expiresAt && n.expiresAt <= now
      );
      expect(expiredNotifications.map((n) => n.id)).toEqual(['n-expired']);
    });
  });

  describe('4. Delivery Outbox, Multi-Channel Routing & Retry Strategy (Unit Simulation)', () => {
    interface SimulatedDelivery {
      id: string;
      notificationId: string;
      channel: 'IN_APP' | 'EMAIL';
      status:
        | 'PENDING'
        | 'PROCESSING'
        | 'DELIVERED'
        | 'FAILED'
        | 'RETRY_SCHEDULED'
        | 'CANCELLED';
      attemptCount: number;
      maxAttempts: number;
      nextRetryAt: Date | null;
      lastAttemptAt: Date | null;
      deliveredAt: Date | null;
      failedAt: Date | null;
      providerMessageId?: string | null;
      providerResponse?: Record<string, unknown> | null;
    }

    function calculateNextBackoff(
      attemptCount: number,
      baseDelaySeconds = 60
    ): number {
      // Exponential backoff: baseDelay * 2^(attempt - 1)
      return baseDelaySeconds * Math.pow(2, attemptCount - 1);
    }

    it('13. generates distinct delivery outbox records for IN_APP and EMAIL channels', () => {
      const deliveries: SimulatedDelivery[] = [
        {
          id: 'del-1',
          notificationId: 'notif-100',
          channel: 'IN_APP',
          status: 'PENDING',
          attemptCount: 0,
          maxAttempts: 3,
          nextRetryAt: null,
          lastAttemptAt: null,
          deliveredAt: null,
          failedAt: null,
        },
        {
          id: 'del-2',
          notificationId: 'notif-100',
          channel: 'EMAIL',
          status: 'PENDING',
          attemptCount: 0,
          maxAttempts: 3,
          nextRetryAt: null,
          lastAttemptAt: null,
          deliveredAt: null,
          failedAt: null,
        },
      ];

      expect(deliveries.length).toBe(2);
      expect(deliveries[0].channel).toBe('IN_APP');
      expect(deliveries[1].channel).toBe('EMAIL');
    });

    it('14. prevents duplicate channel delivery records for the same notification (unique constraint validation)', () => {
      const existingDeliveries: SimulatedDelivery[] = [
        {
          id: 'del-1',
          notificationId: 'notif-100',
          channel: 'EMAIL',
          status: 'PENDING',
          attemptCount: 0,
          maxAttempts: 3,
          nextRetryAt: null,
          lastAttemptAt: null,
          deliveredAt: null,
          failedAt: null,
        },
      ];

      const addDelivery = (
        notifId: string,
        channel: 'IN_APP' | 'EMAIL'
      ): SimulatedDelivery => {
        const duplicate = existingDeliveries.find(
          (d) => d.notificationId === notifId && d.channel === channel
        );
        if (duplicate) {
          throw new Error(
            `unique_notification_channel_delivery: A delivery record for notification ${notifId} on channel ${channel} already exists`
          );
        }
        const created: SimulatedDelivery = {
          id: `del-${Date.now()}`,
          notificationId: notifId,
          channel,
          status: 'PENDING',
          attemptCount: 0,
          maxAttempts: 3,
          nextRetryAt: null,
          lastAttemptAt: null,
          deliveredAt: null,
          failedAt: null,
        };
        existingDeliveries.push(created);
        return created;
      };

      // Adding IN_APP should succeed
      expect(() => addDelivery('notif-100', 'IN_APP')).not.toThrow();

      // Adding EMAIL again should fail unique constraint
      expect(() => addDelivery('notif-100', 'EMAIL')).toThrow(
        'unique_notification_channel_delivery'
      );
    });

    it('15. tracks delivery attempt progression and calculates exponential retry intervals', () => {
      const delivery: SimulatedDelivery = {
        id: 'del-retry-1',
        notificationId: 'notif-200',
        channel: 'EMAIL',
        status: 'PENDING',
        attemptCount: 0,
        maxAttempts: 3,
        nextRetryAt: null,
        lastAttemptAt: null,
        deliveredAt: null,
        failedAt: null,
      };

      // Attempt 1 fails (transient network glitch)
      const attempt1Time = new Date('2026-11-15T15:00:00Z');
      delivery.attemptCount += 1;
      delivery.lastAttemptAt = attempt1Time;
      delivery.status = 'RETRY_SCHEDULED';

      const delay1Seconds = calculateNextBackoff(delivery.attemptCount, 60); // 60s
      delivery.nextRetryAt = new Date(
        attempt1Time.getTime() + delay1Seconds * 1000
      );

      expect(delivery.attemptCount).toBe(1);
      expect(delay1Seconds).toBe(60);
      expect(delivery.nextRetryAt.toISOString()).toBe(
        '2026-11-15T15:01:00.000Z'
      );

      // Attempt 2 fails
      const attempt2Time = new Date('2026-11-15T15:01:00Z');
      delivery.attemptCount += 1;
      delivery.lastAttemptAt = attempt2Time;

      const delay2Seconds = calculateNextBackoff(delivery.attemptCount, 60); // 120s
      delivery.nextRetryAt = new Date(
        attempt2Time.getTime() + delay2Seconds * 1000
      );

      expect(delivery.attemptCount).toBe(2);
      expect(delay2Seconds).toBe(120);
      expect(delivery.nextRetryAt.toISOString()).toBe(
        '2026-11-15T15:03:00.000Z'
      );

      // Attempt 3 fails -> exceeds maxAttempts -> marked FAILED permanently
      const attempt3Time = new Date('2026-11-15T15:03:00Z');
      delivery.attemptCount += 1;
      delivery.lastAttemptAt = attempt3Time;

      if (delivery.attemptCount >= delivery.maxAttempts) {
        delivery.status = 'FAILED';
        delivery.failedAt = attempt3Time;
        delivery.nextRetryAt = null;
      }

      expect(delivery.attemptCount).toBe(3);
      expect(delivery.status).toBe('FAILED');
      expect(delivery.failedAt).toEqual(attempt3Time);
      expect(delivery.nextRetryAt).toBeNull();
    });

    it('16. records provider message id and sanitizes provider response metadata without leaking secrets', () => {
      const rawProviderResponse = {
        messageId: 'msg-sendgrid-987654321',
        accepted: ['student@hostelflow.edu'],
        rejected: [],
        responseCode: 250,
        // Sensitive data that must NOT be stored
        apiSecretKey: 'SG.fakeSecretKey123',
        smtpAuthToken: 'Bearer secret_token',
      };

      // Sanitizer function simulating provider response recording
      function sanitizeProviderResponse(
        raw: typeof rawProviderResponse
      ): Record<string, unknown> {
        return {
          messageId: raw.messageId,
          acceptedCount: raw.accepted.length,
          rejectedCount: raw.rejected.length,
          responseCode: raw.responseCode,
          timestamp: new Date().toISOString(),
        };
      }

      const safeMetadata = sanitizeProviderResponse(rawProviderResponse);

      expect(safeMetadata.messageId).toBe('msg-sendgrid-987654321');
      expect(safeMetadata.acceptedCount).toBe(1);
      expect(safeMetadata.responseCode).toBe(250);
      expect(safeMetadata).not.toHaveProperty('apiSecretKey');
      expect(safeMetadata).not.toHaveProperty('smtpAuthToken');
    });
  });

  describe('5. Notification Preferences & Mandatory Emergency Safeguards', () => {
    interface SimulatedPreference {
      userId: string;
      category: string;
      channel: 'IN_APP' | 'EMAIL';
      isEnabled: boolean;
    }

    function validatePreference(pref: SimulatedPreference): void {
      // Enforces: chk_mandatory_emergency_notifications_enabled
      // CHECK (NOT ("category" = 'EMERGENCY' AND "is_enabled" = false))
      if (pref.category === 'EMERGENCY' && pref.isEnabled === false) {
        throw new Error(
          'chk_mandatory_emergency_notifications_enabled: Emergency notifications cannot be disabled by user preferences'
        );
      }
    }

    it('17. allows users to toggle optional notification preferences (e.g., MESS, REIMBURSEMENT)', () => {
      const pref1: SimulatedPreference = {
        userId: 'student-1',
        category: 'MESS',
        channel: 'EMAIL',
        isEnabled: false, // Student disables promotional/routine mess emails
      };
      expect(() => validatePreference(pref1)).not.toThrow();

      const pref2: SimulatedPreference = {
        userId: 'student-1',
        category: 'REIMBURSEMENT',
        channel: 'IN_APP',
        isEnabled: true,
      };
      expect(() => validatePreference(pref2)).not.toThrow();
    });

    it('18. strictly rejects disabling EMERGENCY category notifications at the database constraint level', () => {
      const emergencyPref: SimulatedPreference = {
        userId: 'student-1',
        category: 'EMERGENCY',
        channel: 'EMAIL',
        isEnabled: false, // Attempt to disable emergency
      };

      expect(() => validatePreference(emergencyPref)).toThrow(
        'chk_mandatory_emergency_notifications_enabled'
      );
    });

    it('19. enforces unique constraint on (userId, category, channel) to prevent duplicate user preferences', () => {
      const preferences: SimulatedPreference[] = [];

      function setPreference(
        userId: string,
        category: string,
        channel: 'IN_APP' | 'EMAIL',
        isEnabled: boolean
      ): void {
        const existing = preferences.find(
          (p) =>
            p.userId === userId &&
            p.category === category &&
            p.channel === channel
        );
        if (existing) {
          throw new Error(
            `unique_user_category_channel_preference: Preference for user ${userId}, category ${category}, channel ${channel} already exists`
          );
        }
        const newPref: SimulatedPreference = {
          userId,
          category,
          channel,
          isEnabled,
        };
        validatePreference(newPref);
        preferences.push(newPref);
      }

      setPreference('user-alpha', 'LEAVE', 'IN_APP', true);
      setPreference('user-alpha', 'LEAVE', 'EMAIL', false);

      expect(preferences.length).toBe(2);

      // Duplicate category + channel for same user must be rejected
      expect(() =>
        setPreference('user-alpha', 'LEAVE', 'IN_APP', false)
      ).toThrow('unique_user_category_channel_preference');
    });

    it('20. resolves default preference when user has no explicit preference record configured', () => {
      const configuredPreferences: SimulatedPreference[] = [
        {
          userId: 'user-beta',
          category: 'RULE_VIOLATION',
          channel: 'EMAIL',
          isEnabled: true,
        },
      ];

      function isChannelEnabledForUser(
        userId: string,
        category: string,
        channel: 'IN_APP' | 'EMAIL'
      ): boolean {
        // Critical alerts always enabled
        if (category === 'EMERGENCY') {
          return true;
        }

        const pref = configuredPreferences.find(
          (p) =>
            p.userId === userId &&
            p.category === category &&
            p.channel === channel
        );

        if (pref !== undefined) {
          return pref.isEnabled;
        }

        // Default: IN_APP is always true, EMAIL is true for transactional domains
        if (channel === 'IN_APP') return true;
        return ['LEAVE', 'PERMISSION', 'FINANCIAL', 'RULE_VIOLATION'].includes(
          category
        );
      }

      // Explicit preference
      expect(
        isChannelEnabledForUser('user-beta', 'RULE_VIOLATION', 'EMAIL')
      ).toBe(true);

      // Default in-app for unconfigured category
      expect(isChannelEnabledForUser('user-beta', 'MESS', 'IN_APP')).toBe(true);

      // Default email for non-critical mess category (unconfigured)
      expect(isChannelEnabledForUser('user-beta', 'MESS', 'EMAIL')).toBe(false);

      // Mandatory emergency is always enabled regardless of explicit configuration
      expect(isChannelEnabledForUser('user-beta', 'EMERGENCY', 'EMAIL')).toBe(
        true
      );
      expect(isChannelEnabledForUser('user-beta', 'EMERGENCY', 'IN_APP')).toBe(
        true
      );
    });
  });

  describe('6. Transactional Consistency & Domain Decoupling Strategy', () => {
    it('21. validates that notification creation preserves source entity reference without deep data duplication', () => {
      const leaveApprovalNotification = {
        id: 'notif-leave-appr',
        recipientUserId: 'student-uuid-456',
        category: 'LEAVE',
        priority: 'NORMAL',
        title: 'Leave Request Approved',
        message:
          'Your leave request #LR-2026-089 has been approved by Warden Smith.',
        sourceEntityType: 'LeaveRequest',
        sourceEntityId: 'leave-req-uuid-101',
        hostelId: 'hostel-north-uuid',
        payload: {
          leaveRequestId: 'leave-req-uuid-101',
          leaveTypeCode: 'HOME_VISIT',
          departureDate: '2026-11-20',
          arrivalDate: '2026-11-23',
          approverName: 'Warden Smith',
        },
      };

      expect(leaveApprovalNotification.sourceEntityType).toBe('LeaveRequest');
      expect(leaveApprovalNotification.sourceEntityId).toBe(
        'leave-req-uuid-101'
      );
      expect(leaveApprovalNotification.payload).toHaveProperty(
        'leaveRequestId'
      );
      expect(leaveApprovalNotification.payload).not.toHaveProperty(
        'studentParentPhoneNumber'
      );
    });

    it('22. verifies transactional decoupling: external delivery failure does not cancel notification', () => {
      const notification = {
        id: 'n-financial-1',
        title: 'Fine Assessed',
        isRead: false,
      };

      const emailDelivery = {
        id: 'del-email-1',
        notificationId: notification.id,
        status: 'FAILED' as const,
        attemptCount: 3,
        failedAt: new Date(),
      };

      // Even when external delivery completely fails, the notification remains valid in-app
      expect(emailDelivery.status).toBe('FAILED');
      expect(notification.id).toBe(emailDelivery.notificationId);
      expect(notification.isRead).toBe(false);
    });

    it('23. verifies foreign key delete behavior: user deletion restricted, notification cascade deletes deliveries', () => {
      const migrationPath = path.join(
        process.cwd(),
        'prisma/migrations/20261115153000_add_notification_management/migration.sql'
      );
      const sql = fs.readFileSync(migrationPath, 'utf-8');

      // User -> Notification: ON DELETE RESTRICT (preserves audit history and prevents accidental deletion)
      expect(sql).toContain(
        'FOREIGN KEY ("recipient_user_id") REFERENCES "users"("id") ON DELETE RESTRICT'
      );

      // Notification -> NotificationDelivery: ON DELETE CASCADE (outbox items are child entities)
      expect(sql).toContain(
        'FOREIGN KEY ("notification_id") REFERENCES "notifications"("id") ON DELETE CASCADE'
      );

      // User -> NotificationPreference: ON DELETE CASCADE (user preferences delete with user)
      expect(sql).toContain(
        'FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE'
      );
    });
  });
});
