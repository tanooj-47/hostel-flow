-- CreateEnum
CREATE TYPE "ComplaintCategory" AS ENUM ('ELECTRICAL', 'PLUMBING', 'HOUSEKEEPING', 'FURNITURE', 'INTERNET', 'MESS', 'SECURITY', 'OTHER');

-- CreateEnum
CREATE TYPE "ComplaintPriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'URGENT');

-- CreateEnum
CREATE TYPE "ComplaintStatus" AS ENUM ('PENDING', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'REOPENED', 'CLOSED');

-- AlterTable
ALTER TABLE "chart_of_accounts" ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "financial_transactions" ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "fine_waivers" ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "fines" ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "general_accounts" ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "notification_deliveries" ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "notification_preferences" ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "payment_refunds" ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "payment_webhook_events" ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "payments" ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "report_jobs" ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "student_financial_accounts" ALTER COLUMN "updated_at" DROP DEFAULT;

-- CreateTable
CREATE TABLE "complaints" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "student_id" UUID NOT NULL,
    "hostel_id" UUID NOT NULL,
    "room_number" VARCHAR(32),
    "category" "ComplaintCategory" NOT NULL DEFAULT 'OTHER',
    "priority" "ComplaintPriority" NOT NULL DEFAULT 'MEDIUM',
    "status" "ComplaintStatus" NOT NULL DEFAULT 'PENDING',
    "title" VARCHAR(160) NOT NULL,
    "description" TEXT NOT NULL,
    "assigned_to_user_id" UUID,
    "resolved_by_user_id" UUID,
    "resolution_notes" TEXT,
    "resolved_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "complaints_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "complaints_student_id_created_at_idx" ON "complaints"("student_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "complaints_hostel_id_status_created_at_idx" ON "complaints"("hostel_id", "status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "complaints_status_idx" ON "complaints"("status");

-- CreateIndex
CREATE INDEX "complaints_category_idx" ON "complaints"("category");

-- CreateIndex
CREATE INDEX "user_roles_gate_id_idx" ON "user_roles"("gate_id");

-- AddForeignKey
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_hostel_id_fkey" FOREIGN KEY ("hostel_id") REFERENCES "hostels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_assigned_to_user_id_fkey" FOREIGN KEY ("assigned_to_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_resolved_by_user_id_fkey" FOREIGN KEY ("resolved_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- RenameIndex
ALTER INDEX "financial_transactions_source_entity_idx" RENAME TO "financial_transactions_source_entity_type_source_entity_id_idx";

-- RenameIndex
ALTER INDEX "leave_requests_departure_datetime_expected_arrival_dateti_idx" RENAME TO "leave_requests_departure_datetime_expected_arrival_datetime_idx";

-- RenameIndex
ALTER INDEX "unique_student_hostel_scoped_meal_redemption" RENAME TO "meal_redemptions_student_id_hostel_id_meal_date_meal_type_key";

-- RenameIndex
ALTER INDEX "unique_student_meal_attendance" RENAME TO "mess_attendance_student_id_mess_facility_id_meal_date_meal__key";

-- RenameIndex
ALTER INDEX "unique_mess_facility_per_hostel" RENAME TO "mess_facilities_hostel_id_code_key";

-- RenameIndex
ALTER INDEX "unique_mess_policy_version" RENAME TO "mess_policies_hostel_id_mess_facility_id_version_number_key";

-- RenameIndex
ALTER INDEX "unique_notification_channel_delivery" RENAME TO "notification_deliveries_notification_id_channel_key";

-- RenameIndex
ALTER INDEX "unique_user_category_channel_preference" RENAME TO "notification_preferences_user_id_category_channel_key";

-- RenameIndex
ALTER INDEX "unique_rule_version" RENAME TO "rule_versions_rule_id_version_number_key";
