-- ==============================================================================
-- HostelFlow — Initial Migration: Foundation (Block 03.2.1)
-- Modules: Identity & Access Management (IAM), Hostel & Room Management
-- Database Engine: PostgreSQL 16+
-- ==============================================================================

-- 1. EXTENSIONS
-- btree_gist is strictly required for GiST exclusion constraints combining UUID equality with range comparisons
CREATE EXTENSION IF NOT EXISTS "btree_gist";

-- 2. ENUMS
CREATE TYPE "AccountStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'LOCKED', 'DEACTIVATED');
CREATE TYPE "RoleCode" AS ENUM ('STUDENT', 'SECURITY_GUARD', 'WARDEN', 'MESS_ADMIN', 'HOSTEL_ADMIN', 'SUPER_ADMIN');
CREATE TYPE "RoleScopeType" AS ENUM ('GLOBAL', 'HOSTEL', 'GATE');
CREATE TYPE "GenderDesignation" AS ENUM ('MALE', 'FEMALE', 'COED');
CREATE TYPE "LocationState" AS ENUM ('INSIDE', 'OUTSIDE', 'UNKNOWN');
CREATE TYPE "RoomType" AS ENUM ('SINGLE', 'DOUBLE', 'TRIPLE', 'DORMITORY');
CREATE TYPE "AllocationStatus" AS ENUM ('ACTIVE', 'TRANSFERRED', 'COMPLETED', 'CANCELLED');

-- 3. IDENTITY & ACCESS MANAGEMENT TABLES
CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "email" VARCHAR(255) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "full_name" VARCHAR(128) NOT NULL,
    "phone_number" VARCHAR(20),
    "account_status" "AccountStatus" NOT NULL DEFAULT 'ACTIVE',
    "last_login_at" TIMESTAMPTZ,
    "deleted_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "roles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" "RoleCode" NOT NULL,
    "name" VARCHAR(64) NOT NULL,
    "description" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "user_roles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "scope_type" "RoleScopeType" NOT NULL DEFAULT 'GLOBAL',
    "hostel_id" UUID,
    "gate_id" UUID,
    "assigned_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "assigned_by_user_id" UUID,
    CONSTRAINT "user_roles_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "students" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "roll_number" VARCHAR(32) NOT NULL,
    "registration_number" VARCHAR(64),
    "gender" VARCHAR(16) NOT NULL,
    "date_of_birth" DATE,
    "blood_group" VARCHAR(8),
    "guardian_name" VARCHAR(128),
    "guardian_phone" VARCHAR(20),
    "guardian_email" VARCHAR(255),
    "current_location_state" "LocationState" NOT NULL DEFAULT 'INSIDE',
    "last_movement_at" TIMESTAMPTZ,
    "deleted_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "students_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "staff_profiles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "employee_code" VARCHAR(32) NOT NULL,
    "designation" VARCHAR(64) NOT NULL,
    "department" VARCHAR(64),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "staff_profiles_pkey" PRIMARY KEY ("id")
);

-- 4. HOSTEL & ROOM MANAGEMENT TABLES
CREATE TABLE "hostels" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(128) NOT NULL,
    "gender_designation" "GenderDesignation" NOT NULL DEFAULT 'COED',
    "address" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "hostels_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "hostel_blocks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "hostel_id" UUID NOT NULL,
    "block_code" VARCHAR(32) NOT NULL,
    "block_name" VARCHAR(128) NOT NULL,
    "deleted_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "hostel_blocks_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "floors" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "block_id" UUID NOT NULL,
    "floor_number" INTEGER NOT NULL,
    "floor_name" VARCHAR(64),
    "deleted_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "floors_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "rooms" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "floor_id" UUID NOT NULL,
    "room_number" VARCHAR(32) NOT NULL,
    "capacity" INTEGER NOT NULL DEFAULT 2,
    "current_occupancy" INTEGER NOT NULL DEFAULT 0,
    "room_type" "RoomType" NOT NULL DEFAULT 'DOUBLE',
    "is_under_maintenance" BOOLEAN NOT NULL DEFAULT false,
    "deleted_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "rooms_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "beds" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "room_id" UUID NOT NULL,
    "bed_code" VARCHAR(16) NOT NULL,
    "is_available" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "beds_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "student_allocations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "student_id" UUID NOT NULL,
    "bed_id" UUID NOT NULL,
    "academic_year" VARCHAR(16) NOT NULL,
    "check_in_date" DATE NOT NULL,
    "check_out_date" DATE,
    "allocation_status" "AllocationStatus" NOT NULL DEFAULT 'ACTIVE',
    "approved_by_user_id" UUID,
    "checkout_remarks" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "student_allocations_pkey" PRIMARY KEY ("id")
);

-- 5. UNIQUE INDEXES & CONSTRAINTS
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");
CREATE INDEX "users_email_idx" ON "users"("email");
CREATE INDEX "users_account_status_idx" ON "users"("account_status");

CREATE UNIQUE INDEX "roles_code_key" ON "roles"("code");

CREATE INDEX "user_roles_user_id_idx" ON "user_roles"("user_id");
CREATE INDEX "user_roles_role_id_idx" ON "user_roles"("role_id");
CREATE INDEX "user_roles_hostel_id_idx" ON "user_roles"("hostel_id");
CREATE UNIQUE INDEX "user_roles_user_id_role_id_scope_type_hostel_id_gate_id_key" 
ON "user_roles"("user_id", "role_id", "scope_type", "hostel_id", "gate_id");

-- Scope validation check constraint
ALTER TABLE "user_roles" ADD CONSTRAINT "chk_user_roles_scope" CHECK (
    ("scope_type" = 'GLOBAL' AND "hostel_id" IS NULL AND "gate_id" IS NULL) OR
    ("scope_type" = 'HOSTEL' AND "hostel_id" IS NOT NULL AND "gate_id" IS NULL) OR
    ("scope_type" = 'GATE' AND "gate_id" IS NOT NULL AND "hostel_id" IS NULL)
);

CREATE UNIQUE INDEX "students_user_id_key" ON "students"("user_id");
CREATE UNIQUE INDEX "students_roll_number_key" ON "students"("roll_number");
CREATE UNIQUE INDEX "students_registration_number_key" ON "students"("registration_number");
CREATE INDEX "students_roll_number_idx" ON "students"("roll_number");
CREATE INDEX "students_user_id_idx" ON "students"("user_id");
CREATE INDEX "students_current_location_state_idx" ON "students"("current_location_state");

CREATE UNIQUE INDEX "staff_profiles_user_id_key" ON "staff_profiles"("user_id");
CREATE UNIQUE INDEX "staff_profiles_employee_code_key" ON "staff_profiles"("employee_code");
CREATE INDEX "staff_profiles_employee_code_idx" ON "staff_profiles"("employee_code");
CREATE INDEX "staff_profiles_user_id_idx" ON "staff_profiles"("user_id");

CREATE UNIQUE INDEX "hostels_code_key" ON "hostels"("code");
CREATE INDEX "hostels_code_idx" ON "hostels"("code");

CREATE UNIQUE INDEX "hostel_blocks_hostel_id_block_code_key" ON "hostel_blocks"("hostel_id", "block_code");
CREATE INDEX "hostel_blocks_hostel_id_idx" ON "hostel_blocks"("hostel_id");

CREATE UNIQUE INDEX "floors_block_id_floor_number_key" ON "floors"("block_id", "floor_number");
CREATE INDEX "floors_block_id_idx" ON "floors"("block_id");

CREATE UNIQUE INDEX "rooms_floor_id_room_number_key" ON "rooms"("floor_id", "room_number");
CREATE INDEX "rooms_floor_id_idx" ON "rooms"("floor_id");

CREATE UNIQUE INDEX "beds_room_id_bed_code_key" ON "beds"("room_id", "bed_code");
CREATE INDEX "beds_room_id_idx" ON "beds"("room_id");

CREATE INDEX "student_allocations_student_id_idx" ON "student_allocations"("student_id");
CREATE INDEX "student_allocations_bed_id_idx" ON "student_allocations"("bed_id");
CREATE INDEX "student_allocations_allocation_status_idx" ON "student_allocations"("allocation_status");
CREATE INDEX "student_allocations_academic_year_idx" ON "student_allocations"("academic_year");

-- 6. ADVANCED GIST EXCLUSION CONSTRAINTS (CONCURRENCY DEFENSES)

-- Prevent duplicate active bed allocation across overlapping dates
ALTER TABLE "student_allocations"
ADD CONSTRAINT "no_overlapping_bed_allocations"
EXCLUDE USING gist (
    "bed_id" WITH =,
    daterange("check_in_date", COALESCE("check_out_date", 'infinity'::date), '[]') WITH &&
) WHERE ("allocation_status" = 'ACTIVE');

-- Prevent a student from holding multiple active bed allocations concurrently
ALTER TABLE "student_allocations"
ADD CONSTRAINT "no_overlapping_student_allocations"
EXCLUDE USING gist (
    "student_id" WITH =,
    daterange("check_in_date", COALESCE("check_out_date", 'infinity'::date), '[]') WITH &&
) WHERE ("allocation_status" = 'ACTIVE');

-- 7. FOREIGN KEY REFERENCES
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_hostel_id_fkey" FOREIGN KEY ("hostel_id") REFERENCES "hostels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_assigned_by_user_id_fkey" FOREIGN KEY ("assigned_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "students" ADD CONSTRAINT "students_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "staff_profiles" ADD CONSTRAINT "staff_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "hostel_blocks" ADD CONSTRAINT "hostel_blocks_hostel_id_fkey" FOREIGN KEY ("hostel_id") REFERENCES "hostels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "floors" ADD CONSTRAINT "floors_block_id_fkey" FOREIGN KEY ("block_id") REFERENCES "hostel_blocks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "rooms" ADD CONSTRAINT "rooms_floor_id_fkey" FOREIGN KEY ("floor_id") REFERENCES "floors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "beds" ADD CONSTRAINT "beds_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "student_allocations" ADD CONSTRAINT "student_allocations_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "student_allocations" ADD CONSTRAINT "student_allocations_bed_id_fkey" FOREIGN KEY ("bed_id") REFERENCES "beds"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "student_allocations" ADD CONSTRAINT "student_allocations_approved_by_user_id_fkey" FOREIGN KEY ("approved_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
