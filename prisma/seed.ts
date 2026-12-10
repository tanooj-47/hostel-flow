import {
  PrismaClient,
  RoleCode,
  RoleScopeType,
  GenderDesignation,
  GateType,
  RoomType,
  AllocationStatus,
  LocationState,
  LeaveCategory,
  AccountType,
  NormalBalance,
  AccountStatus,
  MealType,
  MessCredentialStatus,
  Prisma,
} from '@prisma/client';
import { hashPassword } from '../src/lib/auth/password.ts';

const prisma = new PrismaClient();

const DEMO_PASSWORD = 'HostelFlow2026!';

export async function seedDemoData() {
  console.log('🌱 Starting HostelFlow demo persona seeding...');

  // 1. Roles
  const roles: Array<{ code: RoleCode; name: string; description: string }> = [
    {
      code: 'STUDENT',
      name: 'Student Resident',
      description: 'Enrolled resident student',
    },
    {
      code: 'SECURITY_GUARD',
      name: 'Security Guard',
      description: 'Gate & turnstile security officer',
    },
    {
      code: 'WARDEN',
      name: 'Hostel Warden',
      description: 'Hostel operations & student welfare officer',
    },
    {
      code: 'MESS_ADMIN',
      name: 'Mess Administrator',
      description: 'Dining facility & food service manager',
    },
    {
      code: 'HOSTEL_ADMIN',
      name: 'Hostel Administrator',
      description: 'Hostel facility manager',
    },
    {
      code: 'SUPER_ADMIN',
      name: 'Super Administrator',
      description: 'Institutional system administrator',
    },
  ];

  const roleMap: Record<string, string> = {};
  for (const r of roles) {
    const roleRecord = await prisma.role.upsert({
      where: { code: r.code },
      update: { name: r.name, description: r.description },
      create: { code: r.code, name: r.name, description: r.description },
    });
    roleMap[r.code] = roleRecord.id;
  }
  console.log('✓ Roles seeded');

  // 2. Physical Infrastructure (Hostel, Gate, Block, Floor, Room, Bed)
  const hostel = await prisma.hostel.upsert({
    where: { code: 'ABH-01' },
    update: {
      name: 'Aryabhata Hostel',
      genderDesignation: GenderDesignation.COED,
      isActive: true,
    },
    create: {
      code: 'ABH-01',
      name: 'Aryabhata Hostel',
      genderDesignation: GenderDesignation.COED,
      address: 'North Campus, Institutional Area',
      isActive: true,
    },
  });

  const gate = await prisma.gate.upsert({
    where: { code: 'MAIN_GATE_01' },
    update: {
      name: 'Main Campus Turnstile Gate 1',
      gateType: GateType.PEDESTRIAN_TURNSTILE,
      isActive: true,
    },
    create: {
      code: 'MAIN_GATE_01',
      name: 'Main Campus Turnstile Gate 1',
      gateType: GateType.PEDESTRIAN_TURNSTILE,
      description: 'North perimeter turnstile scanner',
      hostelId: hostel.id,
      isActive: true,
    },
  });

  await prisma.gateDevice.upsert({
    where: { deviceIdentifier: 'DEV-GATE-01' },
    update: { status: 'ACTIVE', deviceName: 'Main Turnstile Scanner Device 1' },
    create: {
      gateId: gate.id,
      deviceIdentifier: 'DEV-GATE-01',
      deviceName: 'Main Turnstile Scanner Device 1',
      deviceModel: 'Turnstile-QR-Pro-X',
      status: 'ACTIVE',
    },
  });

  const block = await prisma.hostelBlock.upsert({
    where: {
      unique_block_per_hostel: { hostelId: hostel.id, blockCode: 'BLK-A' },
    },
    update: { blockName: 'Block A' },
    create: { hostelId: hostel.id, blockCode: 'BLK-A', blockName: 'Block A' },
  });

  const floor = await prisma.floor.upsert({
    where: { unique_floor_per_block: { blockId: block.id, floorNumber: 1 } },
    update: { floorName: 'First Floor' },
    create: { blockId: block.id, floorNumber: 1, floorName: 'First Floor' },
  });

  const room = await prisma.room.upsert({
    where: { id: '00000000-0000-0000-0000-000000000101' },
    update: { roomNumber: '101', capacity: 2, roomType: RoomType.DOUBLE },
    create: {
      id: '00000000-0000-0000-0000-000000000101',
      floorId: floor.id,
      roomNumber: '101',
      capacity: 2,
      roomType: RoomType.DOUBLE,
      isUnderMaintenance: false,
    },
  });

  const bed = await prisma.bed.upsert({
    where: { unique_bed_per_room: { roomId: room.id, bedCode: '101-A' } },
    update: { isAvailable: false },
    create: { roomId: room.id, bedCode: '101-A', isAvailable: false },
  });
  console.log('✓ Physical hostel hierarchy seeded');

  // 3. Password Hash
  const passwordHash = await hashPassword(DEMO_PASSWORD);

  // 4. Demo Users Configuration
  const demoUsers = [
    {
      email: 'student@hostelflow.local',
      fullName: 'Aarav Sharma (Student Resident)',
      phoneNumber: '+919876543210',
      role: 'STUDENT' as RoleCode,
      scopeType: 'HOSTEL' as RoleScopeType,
      hostelId: hostel.id,
      gateId: null,
      isStudent: true,
    },
    {
      email: 'guard@hostelflow.local',
      fullName: 'Vikram Singh (Security Officer)',
      phoneNumber: '+919876543220',
      role: 'SECURITY_GUARD' as RoleCode,
      scopeType: 'GATE' as RoleScopeType,
      hostelId: null,
      gateId: gate.id,
      employeeCode: 'EMP-GRD-001',
      designation: 'Senior Gate Security Officer',
      department: 'Campus Security',
    },
    {
      email: 'warden@hostelflow.local',
      fullName: 'Dr. Ramesh Chandra (Chief Warden)',
      phoneNumber: '+919876543230',
      role: 'WARDEN' as RoleCode,
      scopeType: 'HOSTEL' as RoleScopeType,
      hostelId: hostel.id,
      gateId: null,
      employeeCode: 'EMP-WRD-001',
      designation: 'Chief Hostel Warden',
      department: 'Student Affairs & Welfare',
    },
    {
      email: 'mess@hostelflow.local',
      fullName: 'Suresh Kumar (Mess Manager)',
      phoneNumber: '+919876543240',
      role: 'MESS_ADMIN' as RoleCode,
      scopeType: 'HOSTEL' as RoleScopeType,
      hostelId: hostel.id,
      gateId: null,
      employeeCode: 'EMP-MSS-001',
      designation: 'Mess Operations Administrator',
      department: 'Dining Services',
    },
    {
      email: 'hosteladmin@hostelflow.local',
      fullName: 'Ananya Sen (Hostel Administrator)',
      phoneNumber: '+919876543250',
      role: 'HOSTEL_ADMIN' as RoleCode,
      scopeType: 'HOSTEL' as RoleScopeType,
      hostelId: hostel.id,
      gateId: null,
      employeeCode: 'EMP-ADM-001',
      designation: 'Hostel Facility Administrator',
      department: 'Campus Administration',
    },
    {
      email: 'superadmin@hostelflow.local',
      fullName: 'HostelFlow Institutional SuperAdmin',
      phoneNumber: '+919876543260',
      role: 'SUPER_ADMIN' as RoleCode,
      scopeType: 'GLOBAL' as RoleScopeType,
      hostelId: null,
      gateId: null,
      employeeCode: 'EMP-SAD-001',
      designation: 'Director of Student Housing',
      department: 'Executive Administration',
    },
  ];

  for (const u of demoUsers) {
    const user = await prisma.user.upsert({
      where: { email: u.email },
      update: {
        fullName: u.fullName,
        phoneNumber: u.phoneNumber,
        passwordHash,
        accountStatus: 'ACTIVE',
      },
      create: {
        email: u.email,
        fullName: u.fullName,
        phoneNumber: u.phoneNumber,
        passwordHash,
        accountStatus: 'ACTIVE',
      },
    });

    // UserRole
    const roleId = roleMap[u.role];
    if (roleId) {
      const existingRole = await prisma.userRole.findFirst({
        where: { userId: user.id, roleId },
      });

      if (!existingRole) {
        await prisma.userRole.create({
          data: {
            userId: user.id,
            roleId,
            scopeType: u.scopeType,
            hostelId: u.hostelId,
            gateId: u.gateId,
          },
        });
      } else {
        await prisma.userRole.update({
          where: { id: existingRole.id },
          data: {
            scopeType: u.scopeType,
            hostelId: u.hostelId,
            gateId: u.gateId,
          },
        });
      }
    }

    // Profiles
    if (u.isStudent) {
      const student = await prisma.student.upsert({
        where: { userId: user.id },
        update: {
          gender: 'MALE',
          bloodGroup: 'O+',
          guardianName: 'Rajesh Sharma',
          guardianPhone: '+919876543211',
          guardianEmail: 'parent.sharma@example.com',
          currentLocationState: LocationState.INSIDE,
        },
        create: {
          userId: user.id,
          rollNumber: 'CS2026-001',
          gender: 'MALE',
          bloodGroup: 'O+',
          guardianName: 'Rajesh Sharma',
          guardianPhone: '+919876543211',
          guardianEmail: 'parent.sharma@example.com',
          currentLocationState: LocationState.INSIDE,
        },
      });

      // Active allocation
      const existingAlloc = await prisma.studentAllocation.findFirst({
        where: {
          studentId: student.id,
          allocationStatus: AllocationStatus.ACTIVE,
        },
      });
      if (!existingAlloc) {
        await prisma.studentAllocation.create({
          data: {
            studentId: student.id,
            bedId: bed.id,
            academicYear: '2026-2027',
            checkInDate: new Date('2026-01-01'),
            allocationStatus: AllocationStatus.ACTIVE,
          },
        });
      }
    } else if (u.employeeCode) {
      await prisma.staffProfile.upsert({
        where: { userId: user.id },
        update: {
          designation: u.designation ?? 'Staff Officer',
          department: u.department ?? 'General Administration',
        },
        create: {
          userId: user.id,
          employeeCode: u.employeeCode,
          designation: u.designation ?? 'Staff Officer',
          department: u.department ?? 'General Administration',
        },
      });
    }

    console.log(`✓ Seeded demo persona: ${u.email} [${u.role}]`);
  }

  // 5. Leave Types
  const leaveTypes = [
    {
      code: 'HOME',
      name: 'Home Visit',
      category: LeaveCategory.HOME,
      description: 'Scheduled home visit permitted during weekends/breaks',
      requiresParentConsent: false,
      requiresWardenApproval: true,
      maxDaysAllowed: 14,
    },
    {
      code: 'MEDICAL',
      name: 'Medical Leave',
      category: LeaveCategory.MEDICAL,
      description: 'Medical leave with prescription documentation',
      requiresParentConsent: true,
      requiresWardenApproval: true,
      maxDaysAllowed: 30,
    },
    {
      code: 'EMERGENCY',
      name: 'Emergency Leave',
      category: LeaveCategory.EMERGENCY,
      description: 'Urgent family or health emergencies',
      requiresParentConsent: true,
      requiresWardenApproval: true,
      maxDaysAllowed: 7,
    },
    {
      code: 'SPECIAL',
      name: 'Academic / Special Event',
      category: LeaveCategory.SPECIAL,
      description: 'Conferences, competitions, or academic representations',
      requiresParentConsent: false,
      requiresWardenApproval: true,
      maxDaysAllowed: 10,
    },
  ];

  for (const lt of leaveTypes) {
    await prisma.leaveType.upsert({
      where: { code: lt.code },
      update: {
        name: lt.name,
        category: lt.category,
        maxDaysAllowed: lt.maxDaysAllowed,
      },
      create: lt,
    });
  }
  console.log('✓ Leave types seeded');

  // 6. Chart of Accounts & General Accounts
  const arChart = await prisma.chartOfAccounts.upsert({
    where: { code: '1100' },
    update: {
      name: 'Accounts Receivable',
      accountType: AccountType.ASSET,
      normalBalance: NormalBalance.DEBIT,
    },
    create: {
      code: '1100',
      name: 'Accounts Receivable',
      description: 'Student fees and fine obligations receivable',
      accountType: AccountType.ASSET,
      normalBalance: NormalBalance.DEBIT,
      isActive: true,
    },
  });

  const arGeneralAccount = await prisma.generalAccount.upsert({
    where: { accountNumber: 'GA-1100' },
    update: { name: 'Student Accounts Receivable Control' },
    create: {
      chartId: arChart.id,
      accountNumber: 'GA-1100',
      name: 'Student Accounts Receivable Control',
      currency: 'INR',
      currentBalance: new Prisma.Decimal(0),
      isActive: true,
    },
  });

  // Seed demo student financial account
  const demoStudent = await prisma.student.findUnique({
    where: { rollNumber: 'CS2026-001' },
  });

  if (demoStudent) {
    await prisma.studentFinancialAccount.upsert({
      where: { studentId: demoStudent.id },
      update: { status: AccountStatus.ACTIVE },
      create: {
        studentId: demoStudent.id,
        generalAccountId: arGeneralAccount.id,
        accountNumber: `SFA-${demoStudent.rollNumber}`,
        status: AccountStatus.ACTIVE,
        currency: 'INR',
        creditLimit: new Prisma.Decimal(0),
      },
    });
    console.log('✓ Student financial account linked');
  }

  // 7. Mess Facility & Meal Schedules
  const messFacility = await prisma.messFacility.upsert({
    where: {
      unique_mess_facility_per_hostel: {
        hostelId: hostel.id,
        code: 'MESS-ABH-01',
      },
    },
    update: {
      name: 'Aryabhata Central Dining Hall',
      capacity: 500,
      isActive: true,
    },
    create: {
      hostelId: hostel.id,
      code: 'MESS-ABH-01',
      name: 'Aryabhata Central Dining Hall',
      description: 'Hostel central dining facility serving 4 meals daily',
      capacity: 500,
      isActive: true,
    },
  });

  const mealSchedulesData = [
    {
      mealType: MealType.BREAKFAST,
      displayName: 'Continental & Indian Breakfast',
      startTime: '07:30',
      endTime: '09:30',
    },
    {
      mealType: MealType.LUNCH,
      displayName: 'Main Campus Lunch Service',
      startTime: '12:00',
      endTime: '14:30',
    },
    {
      mealType: MealType.SNACKS,
      displayName: 'Evening High Tea & Snacks',
      startTime: '17:00',
      endTime: '18:30',
    },
    {
      mealType: MealType.DINNER,
      displayName: 'Dinner Service',
      startTime: '19:30',
      endTime: '21:30',
    },
  ];

  for (const ms of mealSchedulesData) {
    const existingSchedule = await prisma.mealSchedule.findFirst({
      where: { messFacilityId: messFacility.id, mealType: ms.mealType },
    });
    if (!existingSchedule) {
      await prisma.mealSchedule.create({
        data: {
          messFacilityId: messFacility.id,
          mealType: ms.mealType,
          displayName: ms.displayName,
          startTime: ms.startTime,
          endTime: ms.endTime,
          effectiveStartDate: new Date('2026-01-01'),
          isActive: true,
        },
      });
    }
  }
  console.log('✓ Mess facility and schedules seeded');

  // 8. Mess Credential for Demo Student
  if (demoStudent) {
    const existingCred = await prisma.messIdCredential.findFirst({
      where: { studentId: demoStudent.id, status: MessCredentialStatus.ISSUED },
    });
    if (!existingCred) {
      const crypto = await import('crypto');
      const token = `MESSTOKEN_${demoStudent.id}_2026`;
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
      await prisma.messIdCredential.create({
        data: {
          studentId: demoStudent.id,
          credentialIdentifier: `MID-${demoStudent.rollNumber}`,
          tokenHash,
          academicSession: '2026-2027',
          academicYearNumber: 1,
          status: MessCredentialStatus.ISSUED,
          issueDate: new Date('2026-01-01'),
          expiryDate: new Date('2027-06-30'),
        },
      });
      console.log('✓ Mess ID credential seeded');
    }
  }

  console.log('🎉 HostelFlow demo personas seeded successfully!');
}

async function main() {
  try {
    await seedDemoData();
  } catch (error: unknown) {
    const isConnError =
      typeof error === 'object' &&
      error !== null &&
      (('name' in error &&
        (error as { name: string }).name ===
          'PrismaClientInitializationError') ||
        (error instanceof Error &&
          (error.message.includes("Can't reach database server") ||
            error.message.includes('ECONNREFUSED') ||
            error.message.includes('P1001'))));

    if (isConnError) {
      console.error(
        '\n❌ [HostelFlow Seeder Error] PostgreSQL server is not reachable at localhost:5432.'
      );
      console.error(
        'Please ensure your PostgreSQL database is running and DATABASE_URL in .env is configured correctly.\n'
      );
    } else {
      console.error('\n❌ [HostelFlow Seeder Error]', error);
    }
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1]?.includes('seed.ts')) {
  main();
}
