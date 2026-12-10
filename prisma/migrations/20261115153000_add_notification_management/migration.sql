-- ==============================================================================
-- HostelFlow — Migration: Block 03.2.6 Notification Management Database Foundation
-- Purpose:
-- 1. Create Enums for Notification Category, Priority, Channel, and Delivery Status.
-- 2. Create 3 Notification Entities:
--    - notifications (Core in-app & transactional message entity)
--    - notification_deliveries (Multi-channel outbox tracking & retry management)
--    - notification_preferences (Per-user category & channel preference settings)
-- 3. Create Foreign Keys, Performance Indexes, and Integrity Check Constraints.
--    - Mandatory notification safeguard (EMERGENCY notifications cannot be disabled)
--    - Non-negative attempt count and positive max attempts
--    - Unique channel delivery per notification
--    - Unique preference per user, category, and channel
-- Target Database: PostgreSQL 16+
-- ==============================================================================

-- 1. CREATE ENUMS
CREATE TYPE "NotificationCategory" AS ENUM (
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
    'SYSTEM'
);

CREATE TYPE "NotificationPriority" AS ENUM (
    'LOW',
    'NORMAL',
    'HIGH',
    'URGENT'
);

CREATE TYPE "NotificationChannel" AS ENUM (
    'IN_APP',
    'EMAIL'
);

CREATE TYPE "NotificationDeliveryStatus" AS ENUM (
    'PENDING',
    'PROCESSING',
    'DELIVERED',
    'FAILED',
    'RETRY_SCHEDULED',
    'CANCELLED'
);

-- 2. CREATE TABLE: notifications
CREATE TABLE "notifications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "recipient_user_id" UUID NOT NULL,
    "category" "NotificationCategory" NOT NULL,
    "priority" "NotificationPriority" NOT NULL DEFAULT 'NORMAL',
    "title" VARCHAR(255) NOT NULL,
    "message" TEXT NOT NULL,
    "payload" JSONB,
    "source_entity_type" VARCHAR(64),
    "source_entity_id" UUID,
    "hostel_id" UUID,
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "read_at" TIMESTAMPTZ,
    "expires_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- 3. CREATE TABLE: notification_deliveries
CREATE TABLE "notification_deliveries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "notification_id" UUID NOT NULL,
    "channel" "NotificationChannel" NOT NULL,
    "status" "NotificationDeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "attempt_count" INTEGER NOT NULL DEFAULT 0,
    "max_attempts" INTEGER NOT NULL DEFAULT 3,
    "next_retry_at" TIMESTAMPTZ,
    "last_attempt_at" TIMESTAMPTZ,
    "delivered_at" TIMESTAMPTZ,
    "failed_at" TIMESTAMPTZ,
    "provider_message_id" VARCHAR(128),
    "provider_response" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_deliveries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "unique_notification_channel_delivery" UNIQUE ("notification_id", "channel"),
    CONSTRAINT "chk_notification_deliveries_attempt_count_non_neg" CHECK ("attempt_count" >= 0),
    CONSTRAINT "chk_notification_deliveries_max_attempts_positive" CHECK ("max_attempts" >= 1)
);

-- 4. CREATE TABLE: notification_preferences
CREATE TABLE "notification_preferences" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "category" "NotificationCategory" NOT NULL,
    "channel" "NotificationChannel" NOT NULL,
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_preferences_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "unique_user_category_channel_preference" UNIQUE ("user_id", "category", "channel"),
    CONSTRAINT "chk_mandatory_emergency_notifications_enabled" CHECK (NOT ("category" = 'EMERGENCY' AND "is_enabled" = false))
);

-- 5. CREATE INDEXES: notifications
CREATE INDEX "notifications_recipient_user_id_created_at_idx" ON "notifications" ("recipient_user_id", "created_at" DESC);
CREATE INDEX "notifications_recipient_user_id_is_read_created_at_idx" ON "notifications" ("recipient_user_id", "is_read", "created_at" DESC);
CREATE INDEX "notifications_category_idx" ON "notifications" ("category");
CREATE INDEX "notifications_priority_idx" ON "notifications" ("priority");
CREATE INDEX "notifications_hostel_id_idx" ON "notifications" ("hostel_id");
CREATE INDEX "notifications_source_entity_type_source_entity_id_idx" ON "notifications" ("source_entity_type", "source_entity_id");
CREATE INDEX "notifications_expires_at_idx" ON "notifications" ("expires_at");

-- 6. CREATE INDEXES: notification_deliveries
CREATE INDEX "notification_deliveries_notification_id_idx" ON "notification_deliveries" ("notification_id");
CREATE INDEX "notification_deliveries_status_channel_idx" ON "notification_deliveries" ("status", "channel");
CREATE INDEX "notification_deliveries_status_next_retry_at_idx" ON "notification_deliveries" ("status", "next_retry_at");
CREATE INDEX "notification_deliveries_provider_message_id_idx" ON "notification_deliveries" ("provider_message_id");

-- 7. CREATE INDEXES: notification_preferences
CREATE INDEX "notification_preferences_user_id_idx" ON "notification_preferences" ("user_id");
CREATE INDEX "notification_preferences_category_channel_idx" ON "notification_preferences" ("category", "channel");

-- 8. ADD FOREIGN KEYS
ALTER TABLE "notifications"
    ADD CONSTRAINT "notifications_recipient_user_id_fkey"
    FOREIGN KEY ("recipient_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "notifications"
    ADD CONSTRAINT "notifications_hostel_id_fkey"
    FOREIGN KEY ("hostel_id") REFERENCES "hostels"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "notification_deliveries"
    ADD CONSTRAINT "notification_deliveries_notification_id_fkey"
    FOREIGN KEY ("notification_id") REFERENCES "notifications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "notification_preferences"
    ADD CONSTRAINT "notification_preferences_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
