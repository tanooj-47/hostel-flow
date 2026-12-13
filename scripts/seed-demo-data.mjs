#!/usr/bin/env node
/**
 * HostelFlow — Repeatable Local Demonstration Data Seeder (Block 08.4)
 *
 * STRICT SAFETY GUARDS:
 * - Refuses to run in production (NODE_ENV === 'production')
 * - Refuses to run when DEPLOYMENT_TARGET is set to anything other than 'local'
 * - Requires explicit opt-in: HOSTELFLOW_ALLOW_DEMO_SEED=true
 * - Verifies PostgreSQL database identity is exactly 'hostelflow_local'
 * - Never truncates, drops, resets, or deletes unrelated data
 * - Uses deterministic IDs & upserts for full idempotency
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { PrismaClient } from '@prisma/client';

// Resolve DATABASE_URL from .env.local if not explicitly pointing to hostelflow_local
function resolveLocalDatabaseUrl() {
  if (
    process.env.DATABASE_URL &&
    process.env.DATABASE_URL.includes('/hostelflow_local')
  ) {
    return process.env.DATABASE_URL;
  }
  const envLocalPath = path.resolve(process.cwd(), '.env.local');
  if (fs.existsSync(envLocalPath)) {
    const lines = fs.readFileSync(envLocalPath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      if (trimmed.startsWith('DATABASE_URL=')) {
        let val = trimmed.slice('DATABASE_URL='.length).trim();
        if (
          (val.startsWith('"') && val.endsWith('"')) ||
          (val.startsWith("'") && val.endsWith("'"))
        ) {
          val = val.slice(1, -1);
        }
        return val;
      }
    }
  }
  return process.env.DATABASE_URL || '';
}

const TARGET_DATABASE_URL = resolveLocalDatabaseUrl();

// 1. Pre-flight environment safety checks
if (process.env.NODE_ENV === 'production') {
  console.error(
    'REFUSED: Demo seeding is strictly forbidden when NODE_ENV=production.'
  );
  process.exit(1);
}

const deployTarget = (process.env.DEPLOYMENT_TARGET || '').trim().toLowerCase();
if (deployTarget && deployTarget !== 'local') {
  console.error(
    `REFUSED: Demo seeding is forbidden for DEPLOYMENT_TARGET="${process.env.DEPLOYMENT_TARGET}".`
  );
  process.exit(1);
}

if (process.env.HOSTELFLOW_ALLOW_DEMO_SEED !== 'true') {
  console.error(
    'REFUSED: Set HOSTELFLOW_ALLOW_DEMO_SEED=true to confirm local demonstration seeding.'
  );
  process.exit(1);
}

if (!TARGET_DATABASE_URL) {
  console.error(
    'REFUSED: DATABASE_URL is not configured. Ensure .env.local or DATABASE_URL points to hostelflow_local.'
  );
  process.exit(1);
}

const DEMO_PASSWORD = 'HostelFlow@Demo2026';
const ITERATIONS = 100000;
const KEY_LENGTH = 64;
const DIGEST = 'sha512';
const SALT_BYTES = 16;

function hashPassword(password) {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(SALT_BYTES).toString('hex');
    crypto.pbkdf2(
      password,
      salt,
      ITERATIONS,
      KEY_LENGTH,
      DIGEST,
      (err, derivedKey) => {
        if (err) return reject(err);
        const hash = derivedKey.toString('hex');
        resolve(`$pbkdf2$v=1$${ITERATIONS}$${salt}$${hash}`);
      }
    );
  });
}

function demoUuid(tag) {
  const h = crypto
    .createHash('sha256')
    .update(`hf-demo-v1:${tag}`)
    .digest('hex');
  return [
    h.slice(0, 8),
    h.slice(8, 12),
    '4' + h.slice(13, 16),
    '8' + h.slice(17, 20),
    h.slice(20, 32),
  ].join('-');
}

const prisma = new PrismaClient({
  datasources: { db: { url: TARGET_DATABASE_URL } },
});

const FIRST_NAMES_M = [
  'Aarav',
  'Vivaan',
  'Aditya',
  'Vihaan',
  'Arjun',
  'Sai',
  'Reyansh',
  'Ayaan',
  'Krishna',
  'Ishaan',
  'Shaurya',
  'Atharva',
  'Kabir',
  'Rohan',
  'Karan',
  'Siddharth',
  'Dev',
  'Pranav',
  'Nikhil',
  'Varun',
  'Harsh',
  'Yash',
  'Tanmay',
  'Manav',
  'Gaurav',
];
const FIRST_NAMES_F = [
  'Ananya',
  'Diya',
  'Saanvi',
  'Aadhya',
  'Kiara',
  'Myra',
  'Pari',
  'Ira',
  'Meera',
  'Riya',
  'Kavya',
  'Neha',
  'Pooja',
  'Sneha',
  'Shruti',
  'Nandini',
  'Tanvi',
  'Ishita',
  'Aditi',
  'Niharika',
  'Simran',
  'Kritika',
  'Swati',
  'Bhavya',
  'Zoya',
];
const LAST_NAMES = [
  'Sharma',
  'Verma',
  'Patel',
  'Reddy',
  'Nair',
  'Kulkarni',
  'Iyer',
  'Gupta',
  'Mehta',
  'Joshi',
  'Chopra',
  'Malhotra',
  'Bhatia',
  'Deshmukh',
  'Rao',
  'Chatterjee',
  'Banerjee',
  'Das',
  'Saxena',
  'Agarwal',
];
const DEPARTMENTS = [
  'Computer Science & Engineering',
  'Electronics & Communication',
  'Mechanical Engineering',
  'Civil Engineering',
  'Electrical Engineering',
  'Information Technology',
  'Biotechnology',
];
const ACADEMIC_YEARS = ['2023-2024', '2024-2025', '2025-2026', '2026-2027'];
const BLOOD_GROUPS = ['O+', 'A+', 'B+', 'AB+', 'O-', 'A-', 'B+'];

async function verifyDatabaseIdentity() {
  const rows = await prisma.$queryRawUnsafe(
    'SELECT current_database() AS db, current_user AS usr'
  );
  const info = rows?.[0];
  if (!info || info.db !== 'hostelflow_local') {
    throw new Error(
      `REFUSED: Connected database is "${info?.db ?? 'unknown'}" (user "${info?.usr ?? 'unknown'}"). Expected "hostelflow_local".`
    );
  }
  if (
    info.usr === 'scout_admin' ||
    info.db === 'scout' ||
    info.db === 'hostelflow'
  ) {
    throw new Error('REFUSED: Protected database/role detected.');
  }
  console.log(`✓ Verified target database: ${info.db} (role: ${info.usr})`);
}

async function main() {
  await verifyDatabaseIdentity();

  const passwordHash = await hashPassword(DEMO_PASSWORD);

  // 1. Ensure Roles exist
  const roleDefs = [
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
  const roleMap = {};
  for (const r of roleDefs) {
    const rec = await prisma.role.upsert({
      where: { code: r.code },
      update: { name: r.name, description: r.description },
      create: r,
    });
    roleMap[r.code] = rec.id;
  }

  // 2. Ensure LeaveTypes exist
  const leaveTypeDefs = [
    {
      code: 'HOME',
      name: 'Home Visit',
      category: 'HOME',
      maxDaysAllowed: 14,
      requiresParentConsent: false,
      requiresWardenApproval: true,
    },
    {
      code: 'MEDICAL',
      name: 'Medical Leave',
      category: 'MEDICAL',
      maxDaysAllowed: 30,
      requiresParentConsent: true,
      requiresWardenApproval: true,
    },
    {
      code: 'EMERGENCY',
      name: 'Emergency Leave',
      category: 'EMERGENCY',
      maxDaysAllowed: 7,
      requiresParentConsent: true,
      requiresWardenApproval: true,
    },
    {
      code: 'SPECIAL',
      name: 'Academic / Special Event',
      category: 'SPECIAL',
      maxDaysAllowed: 10,
      requiresParentConsent: false,
      requiresWardenApproval: true,
    },
  ];
  const leaveTypeMap = {};
  for (const lt of leaveTypeDefs) {
    const rec = await prisma.leaveType.upsert({
      where: { code: lt.code },
      update: {
        name: lt.name,
        category: lt.category,
        maxDaysAllowed: lt.maxDaysAllowed,
      },
      create: lt,
    });
    leaveTypeMap[lt.code] = rec.id;
  }

  // 3. Ensure ChartOfAccounts & GeneralAccount exist
  const arChart = await prisma.chartOfAccounts.upsert({
    where: { code: '1100' },
    update: { name: 'Accounts Receivable' },
    create: {
      code: '1100',
      name: 'Accounts Receivable',
      description: 'Student fees and fine obligations receivable',
      accountType: 'ASSET',
      normalBalance: 'DEBIT',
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
      currentBalance: 0,
      isActive: true,
    },
  });

  // 4. Create 4 Demo Hostels with Blocks, Floors, Rooms, Beds, Gates, GateDevices, MessFacilities & MealSchedules
  const hostelSpecs = [
    {
      code: 'DEMO-BH-1',
      name: 'Bhaskara Hall (Demo)',
      gender: 'MALE',
      gateCode: 'DEMO_GATE_1',
      devId: 'DEV-DEMO-01',
      messCode: 'MESS-DEMO-BH1',
      messName: 'Bhaskara Dining Hall',
    },
    {
      code: 'DEMO-GH-1',
      name: 'Gargi Hall (Demo)',
      gender: 'FEMALE',
      gateCode: 'DEMO_GATE_2',
      devId: 'DEV-DEMO-02',
      messCode: 'MESS-DEMO-GH1',
      messName: 'Gargi Dining Hall',
    },
    {
      code: 'DEMO-CH-1',
      name: 'Chanakya Hall (Demo)',
      gender: 'COED',
      gateCode: 'DEMO_GATE_3',
      devId: 'DEV-DEMO-03',
      messCode: 'MESS-DEMO-CH1',
      messName: 'Chanakya Dining Hall',
    },
    {
      code: 'DEMO-VH-1',
      name: 'Vikramaditya Hall (Demo)',
      gender: 'MALE',
      gateCode: 'DEMO_GATE_4',
      devId: 'DEV-DEMO-04',
      messCode: 'MESS-DEMO-VH1',
      messName: 'Vikramaditya Dining Hall',
    },
  ];

  const hostels = [];
  const allBedsByHostel = [];

  for (let hIdx = 0; hIdx < hostelSpecs.length; hIdx++) {
    const spec = hostelSpecs[hIdx];
    const hostel = await prisma.hostel.upsert({
      where: { code: spec.code },
      update: {
        name: spec.name,
        genderDesignation: spec.gender,
        isActive: true,
      },
      create: {
        code: spec.code,
        name: spec.name,
        genderDesignation: spec.gender,
        address: `Sector ${hIdx + 1}, Demo Campus`,
        isActive: true,
      },
    });

    const gate = await prisma.gate.upsert({
      where: { code: spec.gateCode },
      update: {
        name: `${spec.name} Main Gate`,
        hostelId: hostel.id,
        isActive: true,
      },
      create: {
        code: spec.gateCode,
        name: `${spec.name} Main Gate`,
        gateType: 'PEDESTRIAN_TURNSTILE',
        description: `Demo security gate for ${spec.name}`,
        hostelId: hostel.id,
        isActive: true,
      },
    });

    const device = await prisma.gateDevice.upsert({
      where: { deviceIdentifier: spec.devId },
      update: { status: 'ACTIVE', gateId: gate.id },
      create: {
        gateId: gate.id,
        deviceIdentifier: spec.devId,
        deviceName: `${spec.name} Scanner ${hIdx + 1}`,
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

    const hostelBeds = [];
    // 2 floors, 8 rooms per floor: 2 SINGLE (1), 4 DOUBLE (2), 2 TRIPLE (3) => 16 beds/floor => 32 beds/hostel
    const roomPatterns = [
      { type: 'SINGLE', cap: 1 },
      { type: 'SINGLE', cap: 1 },
      { type: 'DOUBLE', cap: 2 },
      { type: 'DOUBLE', cap: 2 },
      { type: 'DOUBLE', cap: 2 },
      { type: 'DOUBLE', cap: 2 },
      { type: 'TRIPLE', cap: 3 },
      { type: 'TRIPLE', cap: 3 },
    ];

    for (let floorNum = 1; floorNum <= 2; floorNum++) {
      const floor = await prisma.floor.upsert({
        where: {
          unique_floor_per_block: { blockId: block.id, floorNumber: floorNum },
        },
        update: { floorName: `Floor ${floorNum}` },
        create: {
          blockId: block.id,
          floorNumber: floorNum,
          floorName: `Floor ${floorNum}`,
        },
      });

      for (let rIdx = 0; rIdx < roomPatterns.length; rIdx++) {
        const pat = roomPatterns[rIdx];
        const roomNumber = `${floorNum}0${rIdx + 1}`;
        const roomId = demoUuid(`room:${spec.code}:${roomNumber}`);
        const room = await prisma.room.upsert({
          where: { id: roomId },
          update: {
            roomNumber,
            capacity: pat.cap,
            roomType: pat.type,
            isUnderMaintenance: false,
          },
          create: {
            id: roomId,
            floorId: floor.id,
            roomNumber,
            capacity: pat.cap,
            roomType: pat.type,
            isUnderMaintenance: false,
          },
        });

        for (let bIdx = 0; bIdx < pat.cap; bIdx++) {
          const bedLetter = String.fromCharCode(65 + bIdx);
          const bedCode = `${roomNumber}-${bedLetter}`;
          const bed = await prisma.bed.upsert({
            where: { unique_bed_per_room: { roomId: room.id, bedCode } },
            update: {},
            create: { roomId: room.id, bedCode, isAvailable: true },
          });
          hostelBeds.push(bed);
        }
      }
    }

    const messFacility = await prisma.messFacility.upsert({
      where: {
        unique_mess_facility_per_hostel: {
          hostelId: hostel.id,
          code: spec.messCode,
        },
      },
      update: { name: spec.messName, capacity: 250, isActive: true },
      create: {
        hostelId: hostel.id,
        code: spec.messCode,
        name: spec.messName,
        description: `Demo dining facility for ${spec.name}`,
        capacity: 250,
        isActive: true,
      },
    });

    const schedules = {};
    const scheduleDefs = [
      {
        mealType: 'BREAKFAST',
        displayName: 'Morning Breakfast',
        startTime: '07:30',
        endTime: '09:30',
      },
      {
        mealType: 'LUNCH',
        displayName: 'Afternoon Lunch',
        startTime: '12:00',
        endTime: '14:30',
      },
      {
        mealType: 'SNACKS',
        displayName: 'Evening Snacks',
        startTime: '17:00',
        endTime: '18:30',
      },
      {
        mealType: 'DINNER',
        displayName: 'Night Dinner',
        startTime: '19:30',
        endTime: '21:30',
      },
    ];
    for (const ms of scheduleDefs) {
      let existing = await prisma.mealSchedule.findFirst({
        where: { messFacilityId: messFacility.id, mealType: ms.mealType },
      });
      if (!existing) {
        existing = await prisma.mealSchedule.create({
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
      schedules[ms.mealType] = existing;
    }

    hostels.push({ hostel, gate, device, messFacility, schedules });
    allBedsByHostel.push(hostelBeds);
  }
  console.log(
    `✓ Seeded 4 demo hostels (${allBedsByHostel.reduce((s, b) => s + b.length, 0)} beds total)`
  );

  // 5. Helper to upsert staff/admin/guard/superadmin users
  async function upsertStaffAccount({
    email,
    fullName,
    phone,
    role,
    scopeType,
    hostelId,
    gateId,
    employeeCode,
    designation,
    department,
  }) {
    const user = await prisma.user.upsert({
      where: { email },
      update: {
        fullName,
        phoneNumber: phone,
        passwordHash,
        accountStatus: 'ACTIVE',
      },
      create: {
        email,
        fullName,
        phoneNumber: phone,
        passwordHash,
        accountStatus: 'ACTIVE',
      },
    });
    const roleId = roleMap[role];
    const existingRole = await prisma.userRole.findFirst({
      where: { userId: user.id, roleId },
    });
    if (!existingRole) {
      await prisma.userRole.create({
        data: { userId: user.id, roleId, scopeType, hostelId, gateId },
      });
    } else {
      await prisma.userRole.update({
        where: { id: existingRole.id },
        data: { scopeType, hostelId, gateId },
      });
    }
    await prisma.staffProfile.upsert({
      where: { userId: user.id },
      update: { designation, department },
      create: { userId: user.id, employeeCode, designation, department },
    });
    return user;
  }

  const superAdminUser = await upsertStaffAccount({
    email: 'superadmin@hostelflow.test',
    fullName: 'Dr. Kavita Krishnan (Demo Super Admin)',
    phone: '+919000200001',
    role: 'SUPER_ADMIN',
    scopeType: 'GLOBAL',
    hostelId: null,
    gateId: null,
    employeeCode: 'DEMO-SAD-001',
    designation: 'Director of Campus Housing',
    department: 'Executive Administration',
  });

  const hostelAdmins = [];
  for (let i = 0; i < 2; i++) {
    const u = await upsertStaffAccount({
      email: `admin${i + 1}@hostelflow.test`,
      fullName: `Demo Hostel Admin ${i + 1}`,
      phone: `+91900020001${i + 1}`,
      role: 'HOSTEL_ADMIN',
      scopeType: 'HOSTEL',
      hostelId: hostels[i].hostel.id,
      gateId: null,
      employeeCode: `DEMO-ADM-00${i + 1}`,
      designation: 'Hostel Facility Administrator',
      department: 'Campus Administration',
    });
    hostelAdmins.push(u);
  }

  const wardens = [];
  for (let i = 0; i < 4; i++) {
    const u = await upsertStaffAccount({
      email: `warden${i + 1}@hostelflow.test`,
      fullName: `Demo Warden ${i + 1} (${hostels[i].hostel.name.replace(' (Demo)', '')})`,
      phone: `+91900020002${i + 1}`,
      role: 'WARDEN',
      scopeType: 'HOSTEL',
      hostelId: hostels[i].hostel.id,
      gateId: null,
      employeeCode: `DEMO-WRD-00${i + 1}`,
      designation: 'Hostel Warden',
      department: 'Student Welfare',
    });
    wardens.push(u);
  }

  const guards = [];
  for (let i = 0; i < 4; i++) {
    const u = await upsertStaffAccount({
      email: `guard${i + 1}@hostelflow.test`,
      fullName: `Demo Security Guard ${i + 1}`,
      phone: `+91900020003${i + 1}`,
      role: 'SECURITY_GUARD',
      scopeType: 'GATE',
      hostelId: null,
      gateId: hostels[i].gate.id,
      employeeCode: `DEMO-GRD-00${i + 1}`,
      designation: 'Gate Security Officer',
      department: 'Campus Security',
    });
    guards.push(u);
  }
  console.log('✓ Seeded 1 Super Admin, 2 Hostel Admins, 4 Wardens, 4 Guards');

  // Seed Mess Admin demo account
  await upsertStaffAccount({
    email: 'mess1@hostelflow.test',
    fullName: 'Demo Mess Administrator 1',
    phone: '+919000200041',
    role: 'MESS_ADMIN',
    scopeType: 'HOSTEL',
    hostelId: hostels[0].hostel.id,
    gateId: null,
    employeeCode: 'DEMO-MSS-001',
    designation: 'Dining Facility Administrator',
    department: 'Dining Services',
  });
  console.log('✓ Seeded 1 Mess Admin (mess1@hostelflow.test)');

  // 6. Create 100 Synthetic Student Accounts (25 per hostel)
  const seededStudents = [];
  const bedCounters = [0, 0, 0, 0];

  for (let i = 1; i <= 100; i++) {
    const padded = String(i).padStart(3, '0');
    const hIdx = (i - 1) % 4;
    const hInfo = hostels[hIdx];
    const hostelSpec = hostelSpecs[hIdx];

    // Respect gender designation for MALE/FEMALE hostels
    const isFemale =
      hostelSpec.gender === 'FEMALE' ||
      (hostelSpec.gender === 'COED' && i % 2 === 0);
    const firstName = isFemale
      ? FIRST_NAMES_F[(i - 1) % FIRST_NAMES_F.length]
      : FIRST_NAMES_M[(i - 1) % FIRST_NAMES_M.length];
    const lastName = LAST_NAMES[(i * 3) % LAST_NAMES.length];
    const fullName = `${firstName} ${lastName}`;
    const email = `student${padded}@hostelflow.test`;
    const phoneNumber = `+919000000${padded}`;
    const rollNumber = `DEMO-2026-${padded}`;
    const registrationNumber = `REG-DEMO-2026-${padded}`;
    const dept = DEPARTMENTS[(i - 1) % DEPARTMENTS.length];
    const academicYear = ACADEMIC_YEARS[(i - 1) % ACADEMIC_YEARS.length];
    const locationState = i % 6 === 0 ? 'OUTSIDE' : 'INSIDE';

    const user = await prisma.user.upsert({
      where: { email },
      update: { fullName, phoneNumber, passwordHash, accountStatus: 'ACTIVE' },
      create: {
        email,
        fullName,
        phoneNumber,
        passwordHash,
        accountStatus: 'ACTIVE',
      },
    });

    const studentRoleId = roleMap['STUDENT'];
    const existingRole = await prisma.userRole.findFirst({
      where: { userId: user.id, roleId: studentRoleId },
    });
    if (!existingRole) {
      await prisma.userRole.create({
        data: {
          userId: user.id,
          roleId: studentRoleId,
          scopeType: 'HOSTEL',
          hostelId: hInfo.hostel.id,
          gateId: null,
        },
      });
    } else {
      await prisma.userRole.update({
        where: { id: existingRole.id },
        data: { scopeType: 'HOSTEL', hostelId: hInfo.hostel.id, gateId: null },
      });
    }

    const student = await prisma.student.upsert({
      where: { userId: user.id },
      update: {
        gender: isFemale ? 'FEMALE' : 'MALE',
        bloodGroup: BLOOD_GROUPS[i % BLOOD_GROUPS.length],
        guardianName: `${lastName} Guardian`,
        guardianPhone: `+919000100${padded}`,
        guardianEmail: `guardian${padded}@hostelflow.test`,
        currentLocationState: locationState,
      },
      create: {
        userId: user.id,
        rollNumber,
        registrationNumber,
        gender: isFemale ? 'FEMALE' : 'MALE',
        bloodGroup: BLOOD_GROUPS[i % BLOOD_GROUPS.length],
        guardianName: `${lastName} Guardian`,
        guardianPhone: `+919000100${padded}`,
        guardianEmail: `guardian${padded}@hostelflow.test`,
        currentLocationState: locationState,
      },
    });

    // Allocate 1 unique bed per student
    const existingAlloc = await prisma.studentAllocation.findFirst({
      where: { studentId: student.id, allocationStatus: 'ACTIVE' },
    });
    const bedIndex = bedCounters[hIdx]++;
    const assignedBed = allBedsByHostel[hIdx][bedIndex];
    if (!existingAlloc && assignedBed) {
      await prisma.studentAllocation.create({
        data: {
          studentId: student.id,
          bedId: assignedBed.id,
          academicYear,
          checkInDate: new Date('2026-07-15'),
          allocationStatus: 'ACTIVE',
        },
      });
      await prisma.bed.update({
        where: { id: assignedBed.id },
        data: { isAvailable: false },
      });
    }

    // Student Financial Account (1:1 GeneralAccount sub-ledger per student)
    const studentGenAcc = await prisma.generalAccount.upsert({
      where: { accountNumber: `GA-SFA-${rollNumber}` },
      update: { name: `${fullName} Receivable` },
      create: {
        chartId: arChart.id,
        accountNumber: `GA-SFA-${rollNumber}`,
        name: `${fullName} Receivable`,
        currency: 'INR',
        currentBalance: 0,
        isActive: true,
      },
    });
    await prisma.studentFinancialAccount.upsert({
      where: { studentId: student.id },
      update: { status: 'ACTIVE' },
      create: {
        studentId: student.id,
        generalAccountId: studentGenAcc.id,
        accountNumber: `SFA-${rollNumber}`,
        status: 'ACTIVE',
        currency: 'INR',
        creditLimit: 0,
      },
    });

    // Mess ID Credential
    const existingCred = await prisma.messIdCredential.findFirst({
      where: { studentId: student.id, status: 'ISSUED' },
    });
    if (!existingCred) {
      const tokenHash = crypto
        .createHash('sha256')
        .update(`DEMO_MESS_TOKEN_${rollNumber}`)
        .digest('hex');
      await prisma.messIdCredential.create({
        data: {
          studentId: student.id,
          credentialIdentifier: `MID-${rollNumber}`,
          tokenHash,
          academicSession: '2026-2027',
          academicYearNumber: ((i - 1) % 4) + 1,
          status: 'ISSUED',
          issueDate: new Date('2026-07-15'),
          expiryDate: new Date('2027-06-30'),
        },
      });
    }

    seededStudents.push({ user, student, hIdx, hInfo, dept, academicYear });
  }
  console.log(
    '✓ Seeded 100 synthetic student accounts with unique bed allocations, financial accounts, and mess IDs'
  );

  // 7. Rule Engine & Curfew Rules
  const rulesSpec = [
    {
      code: 'DEMO-CURFEW-STD',
      name: 'Demo Standard Curfew Policy',
      category: 'CURFEW',
      hostelId: hostels[0].hostel.id,
      curfewTime: '22:30',
      grace: 15,
      scheduleType: 'WEEKDAY',
      priority: 10,
      createdBy: wardens[0].id,
    },
    {
      code: 'DEMO-CURFEW-WKND',
      name: 'Demo Weekend Extended Curfew',
      category: 'CURFEW',
      hostelId: hostels[1].hostel.id,
      curfewTime: '23:30',
      grace: 20,
      scheduleType: 'WEEKEND',
      priority: 15,
      createdBy: wardens[1].id,
    },
    {
      code: 'DEMO-LATE-ESC',
      name: 'Demo Late Entry Escalation Rule',
      category: 'ENTRY_RESTRICTION',
      hostelId: null,
      curfewTime: '22:45',
      grace: 10,
      scheduleType: 'WEEKDAY',
      priority: 20,
      createdBy: superAdminUser.id,
    },
  ];

  const publishedRuleVersions = [];
  for (const rs of rulesSpec) {
    const rule = await prisma.hostelRule.upsert({
      where: { code: rs.code },
      update: { name: rs.name, isActive: true },
      create: {
        hostelId: rs.hostelId,
        code: rs.code,
        name: rs.name,
        category: rs.category,
        description: `Demonstration ${rs.name} (Asia/Kolkata)`,
        isActive: true,
      },
    });

    const rv = await prisma.ruleVersion.upsert({
      where: { unique_rule_version: { ruleId: rule.id, versionNumber: 1 } },
      update: { status: 'PUBLISHED' },
      create: {
        ruleId: rule.id,
        versionNumber: 1,
        status: 'PUBLISHED',
        effectiveFrom: new Date('2026-01-01T00:00:00Z'),
        changeReason: 'Initial demonstration policy baseline',
        createdByUserId: rs.createdBy,
        publishedByUserId: rs.createdBy,
      },
    });

    const existingCond = await prisma.ruleCondition.findFirst({
      where: { ruleVersionId: rv.id },
    });
    if (!existingCond) {
      await prisma.ruleCondition.create({
        data: {
          ruleVersionId: rv.id,
          targetGroup: 'ALL_RESIDENTS',
          metric: 'ENTRY_TIME',
          operator: 'AFTER',
          thresholdValue: rs.curfewTime,
          gracePeriodMinutes: rs.grace,
        },
      });
    }

    const existingSched = await prisma.ruleSchedule.findFirst({
      where: { ruleVersionId: rv.id },
    });
    if (!existingSched) {
      await prisma.ruleSchedule.create({
        data: {
          ruleVersionId: rv.id,
          scheduleType: rs.scheduleType,
          curfewTime: rs.curfewTime,
          timezone: 'Asia/Kolkata',
          gracePeriodMinutes: rs.grace,
          priorityPrecedence: rs.priority,
        },
      });
    }

    publishedRuleVersions.push(rv);
  }
  console.log(
    '✓ Seeded 3 demo curfew & late-entry rules with published versions'
  );

  // 8. Leave Requests & Approvals (24 records across statuses)
  const leaveStatuses = [
    'PENDING_WARDEN',
    'APPROVED',
    'ACTIVE',
    'COMPLETED',
    'REJECTED',
  ];
  const leaveCatKeys = ['HOME', 'MEDICAL', 'EMERGENCY', 'SPECIAL'];
  for (let i = 0; i < 24; i++) {
    const s = seededStudents[i];
    const leaveId = demoUuid(`leave:${i + 1}`);
    const status = leaveStatuses[i % leaveStatuses.length];
    const cat = leaveCatKeys[i % leaveCatKeys.length];
    const baseTime = new Date(Date.now() + (i - 10) * 86400000);
    const endTime = new Date(baseTime.getTime() + 2 * 86400000);

    await prisma.leaveRequest.upsert({
      where: { id: leaveId },
      update: { status },
      create: {
        id: leaveId,
        studentId: s.student.id,
        leaveTypeId: leaveTypeMap[cat],
        departureDatetime: baseTime,
        expectedArrivalDatetime: endTime,
        actualArrivalDatetime: status === 'COMPLETED' ? endTime : null,
        destination: [
          'Home Town',
          'City Hospital',
          'Tech Symposium',
          'Family Residence',
        ][i % 4],
        reason: `Demo ${cat.toLowerCase()} leave request #${i + 1} for ${s.user.fullName}`,
        contactPhoneDuringLeave: s.user.phoneNumber,
        parentConsentGranted: true,
        status,
      },
    });

    if (
      status === 'APPROVED' ||
      status === 'ACTIVE' ||
      status === 'COMPLETED' ||
      status === 'REJECTED'
    ) {
      const approvalId = demoUuid(`leave-approval:${i + 1}`);
      await prisma.leaveApproval.upsert({
        where: { id: approvalId },
        update: {},
        create: {
          id: approvalId,
          leaveRequestId: leaveId,
          approverUserId: wardens[s.hIdx].id,
          approvalRole: 'WARDEN',
          approvalLevel: 1,
          decision: status === 'REJECTED' ? 'REJECTED' : 'APPROVED',
          remarks:
            status === 'REJECTED'
              ? 'Demo rejection: overlapping exam schedule'
              : 'Demo approval by hostel warden',
        },
      });
    }
  }
  console.log('✓ Seeded 24 leave requests & approvals');

  // 9. Permission Passes (12 records)
  const passTypes = ['OUTING', 'NIGHT_OUT', 'SPECIAL_PERMISSION'];
  const passStatuses = ['ISSUED', 'ACTIVE', 'USED', 'EXPIRED'];
  for (let i = 0; i < 12; i++) {
    const s = seededStudents[25 + i];
    const passNumber = `PASS-DEMO-2026-${String(i + 1).padStart(3, '0')}`;
    const validFrom = new Date(Date.now() - 3600 * 1000 * 4);
    const validTo = new Date(Date.now() + 3600 * 1000 * (i % 4 === 3 ? -1 : 8));
    await prisma.permissionPass.upsert({
      where: { passNumber },
      update: {},
      create: {
        studentId: s.student.id,
        issuedByUserId: wardens[s.hIdx].id,
        passNumber,
        passType: passTypes[i % passTypes.length],
        status: passStatuses[i % passStatuses.length],
        validFrom,
        validTo,
        isUsed: passStatuses[i % passStatuses.length] === 'USED',
        usedAt:
          passStatuses[i % passStatuses.length] === 'USED' ? new Date() : null,
      },
    });
  }
  console.log('✓ Seeded 12 permission passes');

  // 10. Gate Movement Events & Verifications (40 records) + 8 Rule Violations
  for (let i = 0; i < 40; i++) {
    const s = seededStudents[i];
    const h = s.hInfo;
    const deviceEventId = `DEMO-EVT-${String(i + 1).padStart(4, '0')}`;
    const movementType = i % 2 === 0 ? 'EXIT' : 'ENTRY';
    const isLateEntry = movementType === 'ENTRY' && i % 5 === 1;
    const reportedAt = new Date(Date.now() - (40 - i) * 1800 * 1000);

    const evt = await prisma.gateMovementEvent.upsert({
      where: {
        unique_device_event_identity: { deviceId: h.device.id, deviceEventId },
      },
      update: {},
      create: {
        gateId: h.gate.id,
        deviceId: h.device.id,
        studentId: s.student.id,
        deviceEventId,
        movementType,
        qrTokenJti: demoUuid(`jti:${i + 1}`),
        deviceReportedAt: reportedAt,
        serverAuthoritativeAt: reportedAt,
        isOfflineCapture: false,
        verificationStatus: 'SERVER_CONFIRMED',
        deviceMetadata: { demo: true, lateEntry: isLateEntry },
      },
    });

    const verifId = demoUuid(`verif:${i + 1}`);
    await prisma.movementVerification.upsert({
      where: { id: verifId },
      update: {},
      create: {
        id: verifId,
        movementEventId: evt.id,
        verifiedByGuardId: guards[s.hIdx].id,
        verificationMethod: 'ED25519_QR_ONLINE',
        isSuccessful: true,
        remarks: isLateEntry
          ? 'Demo late entry past curfew'
          : 'Demo turnstile QR verified',
      },
    });

    if (isLateEntry) {
      const violId = demoUuid(`violation:${i + 1}`);
      await prisma.ruleViolation.upsert({
        where: { id: violId },
        update: {},
        create: {
          id: violId,
          studentId: s.student.id,
          ruleVersionId: publishedRuleVersions[0].id,
          movementEventId: evt.id,
          violationTimestamp: reportedAt,
          severity: 'MEDIUM',
          status: i % 10 === 1 ? 'RESOLVED' : 'DETECTED',
          notes: 'Demo late entry detected after curfew threshold',
        },
      });
    }
  }
  console.log(
    '✓ Seeded 40 gate movement events, verifications, and late-entry rule violations'
  );

  // 11. Mess Attendance & Meal Redemptions (across 3 dates)
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const dates = [
    today,
    new Date(today.getTime() - 86400000),
    new Date(today.getTime() - 2 * 86400000),
  ];
  const mealTypes = ['BREAKFAST', 'LUNCH', 'DINNER'];
  let attendanceCount = 0;
  let redemptionCount = 0;

  for (let dIdx = 0; dIdx < dates.length; dIdx++) {
    const mealDate = dates[dIdx];
    const dateKey = mealDate.toISOString().slice(0, 10);
    for (let i = 0; i < 40; i++) {
      const s = seededStudents[i];
      const mType = mealTypes[(i + dIdx) % mealTypes.length];
      const sched = s.hInfo.schedules[mType];
      const states = ['PRESENT', 'PRESENT', 'ABSENT', 'OPTED_OUT'];
      const attState = states[(i + dIdx) % states.length];

      await prisma.messAttendance.upsert({
        where: {
          unique_student_meal_attendance: {
            studentId: s.student.id,
            messFacilityId: s.hInfo.messFacility.id,
            mealDate,
            mealType: mType,
          },
        },
        update: {},
        create: {
          studentId: s.student.id,
          messFacilityId: s.hInfo.messFacility.id,
          mealScheduleId: sched.id,
          mealDate,
          mealType: mType,
          attendanceState: attState,
          isOptedOut: attState === 'OPTED_OUT',
          attendanceCaptureAt: attState === 'PRESENT' ? mealDate : null,
          captureMethod: 'QR_SCAN',
          recordedByUserId: wardens[s.hIdx].id,
        },
      });
      attendanceCount++;

      if (attState === 'PRESENT') {
        const idempKey = `DEMO-MEAL-${s.student.rollNumber}-${dateKey}-${mType}`;
        await prisma.mealRedemption.upsert({
          where: { idempotencyKey: idempKey },
          update: {},
          create: {
            studentId: s.student.id,
            hostelId: s.hInfo.hostel.id,
            messFacilityId: s.hInfo.messFacility.id,
            mealScheduleId: sched.id,
            mealDate,
            mealType: mType,
            verificationMethod: 'PRINTED_QR',
            recordedByUserId: wardens[s.hIdx].id,
            idempotencyKey: idempKey,
          },
        });
        redemptionCount++;
      }
    }
  }
  console.log(
    `✓ Seeded ${attendanceCount} mess attendance records and ${redemptionCount} meal redemptions`
  );

  // 12. Notifications for Students, Wardens, Hostel Admins, Super Admin
  const notifTargets = [
    ...seededStudents.slice(0, 12).map((s, idx) => ({
      id: demoUuid(`notif:student:${idx + 1}`),
      recipientUserId: s.user.id,
      hostelId: s.hInfo.hostel.id,
      category: idx % 2 === 0 ? 'MESS' : 'LEAVE',
      priority: 'NORMAL',
      title:
        idx % 2 === 0
          ? 'Weekly Mess Menu Updated'
          : 'Leave Request Status Update',
      message:
        idx % 2 === 0
          ? 'New weekly breakfast and dinner menu is now active in your dining hall.'
          : 'Your recent leave application has been reviewed by the hostel warden.',
    })),
    ...wardens.map((w, idx) => ({
      id: demoUuid(`notif:warden:${idx + 1}`),
      recipientUserId: w.id,
      hostelId: hostels[idx].hostel.id,
      category: 'RULE_VIOLATION',
      priority: 'HIGH',
      title: 'Curfew & Leave Queue Summary',
      message:
        'Pending leave approvals and recent late-entry reviews await your attention.',
    })),
    ...hostelAdmins.map((a, idx) => ({
      id: demoUuid(`notif:admin:${idx + 1}`),
      recipientUserId: a.id,
      hostelId: hostels[idx].hostel.id,
      category: 'HOSTEL_ALLOCATION',
      priority: 'NORMAL',
      title: 'Hostel Occupancy Report Ready',
      message:
        '25 resident bed allocations are active in your assigned hostel.',
    })),
    {
      id: demoUuid('notif:superadmin:1'),
      recipientUserId: superAdminUser.id,
      hostelId: null,
      category: 'SYSTEM',
      priority: 'NORMAL',
      title: 'Campus Demonstration Environment Active',
      message:
        'All 4 demonstration hostels and 100 resident accounts are synchronized.',
    },
  ];

  for (const n of notifTargets) {
    await prisma.notification.upsert({
      where: { id: n.id },
      update: {},
      create: n,
    });
  }
  console.log(`✓ Seeded ${notifTargets.length} notifications`);

  // 13. Report Jobs (for /admin/reports)
  const reportSpecs = [
    {
      type: 'HOSTEL_OCCUPANCY',
      format: 'PDF',
      status: 'COMPLETED',
      hostelId: hostels[0].hostel.id,
    },
    {
      type: 'GATE_MOVEMENT_LOG',
      format: 'CSV',
      status: 'COMPLETED',
      hostelId: hostels[0].hostel.id,
    },
    {
      type: 'MESS_ATTENDANCE_AND_CONSUMPTION',
      format: 'XLSX',
      status: 'COMPLETED',
      hostelId: hostels[1].hostel.id,
    },
    {
      type: 'CURFEW_AND_RULE_VIOLATION',
      format: 'PDF',
      status: 'PENDING',
      hostelId: null,
    },
  ];
  for (let i = 0; i < reportSpecs.length; i++) {
    const r = reportSpecs[i];
    const rId = demoUuid(`report:${i + 1}`);
    await prisma.reportJob.upsert({
      where: { id: rId },
      update: {},
      create: {
        id: rId,
        reportType: r.type,
        requestedByUserId: superAdminUser.id,
        hostelId: r.hostelId,
        format: r.format,
        status: r.status,
        timezone: 'Asia/Kolkata',
        completedAt: r.status === 'COMPLETED' ? new Date() : null,
        artifactStorageRef:
          r.status === 'COMPLETED'
            ? `demo-reports/${r.type.toLowerCase()}.${r.format.toLowerCase()}`
            : null,
      },
    });
  }
  console.log('✓ Seeded 4 report jobs');

  // 14. Complaints & Maintenance (12 records across statuses)
  const complaintSpecs = [
    {
      cat: 'ELECTRICAL',
      prio: 'HIGH',
      status: 'PENDING',
      title: 'Ceiling fan regulator sparking',
      desc: 'Regulator knob heats up and sparks when switched to speed 3.',
    },
    {
      cat: 'PLUMBING',
      prio: 'URGENT',
      status: 'IN_PROGRESS',
      title: 'Bathroom tap leaking continuously',
      desc: 'Washbasin cold-water tap washer worn out; water pooling on floor.',
    },
    {
      cat: 'INTERNET',
      prio: 'MEDIUM',
      status: 'ASSIGNED',
      title: 'Weak Wi-Fi signal in Room 104',
      desc: 'Access point drops packets every few minutes during evening study.',
    },
    {
      cat: 'FURNITURE',
      prio: 'LOW',
      status: 'RESOLVED',
      title: 'Study chair armrest loose',
      desc: 'Left armrest bolt missing; needs tightening or replacement.',
    },
    {
      cat: 'HOUSEKEEPING',
      prio: 'MEDIUM',
      status: 'PENDING',
      title: 'Corridor lighting tube flickering',
      desc: 'First-floor east corridor LED tube flickers continuously.',
    },
    {
      cat: 'MESS',
      prio: 'MEDIUM',
      status: 'REOPENED',
      title: 'Water dispenser cooling issue',
      desc: 'Dining hall drinking water dispenser is not cooling properly.',
    },
  ];
  for (let i = 0; i < 12; i++) {
    const s = seededStudents[i];
    const spec = complaintSpecs[i % complaintSpecs.length];
    const cId = demoUuid(`complaint:${i + 1}`);
    const isResolved = spec.status === 'RESOLVED';
    await prisma.complaint.upsert({
      where: { id: cId },
      update: {},
      create: {
        id: cId,
        studentId: s.student.id,
        hostelId: s.hInfo.hostel.id,
        roomNumber: `10${(i % 8) + 1}`,
        category: spec.cat,
        priority: spec.prio,
        status: spec.status,
        title: spec.title,
        description: spec.desc,
        assignedToUserId: spec.status !== 'PENDING' ? wardens[s.hIdx].id : null,
        resolvedByUserId: isResolved ? wardens[s.hIdx].id : null,
        resolvedAt: isResolved ? new Date() : null,
        resolutionNotes: isResolved
          ? 'Maintenance technician replaced fixture and verified.'
          : spec.status === 'REOPENED'
            ? 'Student reported issue recurred after initial check.'
            : null,
      },
    });
  }
  console.log('✓ Seeded 12 maintenance & resident complaints');

  // 15. Published MessPolicy per demo hostel & representative MessReimbursement claims
  const messPolicies = [];
  for (let hIdx = 0; hIdx < hostels.length; hIdx++) {
    const h = hostels[hIdx];
    const polId = demoUuid(`mess-policy:${h.hostel.code}`);
    const pol = await prisma.messPolicy.upsert({
      where: { id: polId },
      update: { status: 'PUBLISHED' },
      create: {
        id: polId,
        hostelId: h.hostel.id,
        messFacilityId: h.messFacility.id,
        name: `${h.hostel.name} Standard Rebate Policy`,
        description: 'Demo academic-year mess reimbursement policy (INR)',
        versionNumber: 1,
        effectiveStartDate: new Date('2026-01-01'),
        status: 'PUBLISHED',
        minConsecutiveAbsenceDays: 1,
        fullDayReimbursementRate: 140,
        breakfastRate: 35,
        lunchRate: 50,
        snacksRate: 20,
        dinnerRate: 45,
        requiresApprovedLeave: true,
        requiresGateExitEvidence: false,
        allowMealWiseReimbursement: true,
        createdByUserId: superAdminUser.id,
        publishedByUserId: superAdminUser.id,
      },
    });
    messPolicies.push(pol);
  }

  // Seed 4 demo reimbursement claims linked to approved/completed leaves (non-redeemed dates)
  const reimbSeeds = [
    {
      stuIdx: 0,
      leaveIdx: 1,
      type: 'FULL_DAY',
      meal: null,
      amt: 140,
      status: 'PENDING',
      note: 'Submitted for approved home leave',
    },
    {
      stuIdx: 4,
      leaveIdx: 5,
      type: 'MEAL_WISE',
      meal: 'LUNCH',
      amt: 50,
      status: 'PENDING',
      note: 'Submitted for medical leave absence',
    },
    {
      stuIdx: 2,
      leaveIdx: 2,
      type: 'MEAL_WISE',
      meal: 'LUNCH',
      amt: 50,
      status: 'APPROVED',
      note: 'Verified absence during lunch window',
    },
    {
      stuIdx: 6,
      leaveIdx: 6,
      type: 'FULL_DAY',
      meal: null,
      amt: 140,
      status: 'REJECTED',
      note: 'Insufficient gate exit evidence',
    },
  ];
  for (let i = 0; i < reimbSeeds.length; i++) {
    const r = reimbSeeds[i];
    const s = seededStudents[r.stuIdx];
    const leaveId = demoUuid(`leave:${r.leaveIdx + 1}`);
    const reimbId = demoUuid(`reimb-v2:${i + 1}`);
    const claimDate = new Date(Date.now() - (15 + i) * 86400000);
    claimDate.setUTCHours(0, 0, 0, 0);
    await prisma.messReimbursement.upsert({
      where: { id: reimbId },
      update: {},
      create: {
        id: reimbId,
        studentId: s.student.id,
        hostelId: s.hInfo.hostel.id,
        messFacilityId: s.hInfo.messFacility.id,
        messPolicyId: messPolicies[s.hIdx].id,
        leaveRequestId: leaveId,
        claimType: r.type,
        mealDate: r.type === 'MEAL_WISE' ? claimDate : null,
        mealType: r.meal,
        periodStart: r.type === 'FULL_DAY' ? claimDate : null,
        periodEnd:
          r.type === 'FULL_DAY'
            ? new Date(claimDate.getTime() + 86400000)
            : null,
        amount: r.amt,
        status: r.status,
        idempotencyKey: `DEMO-REIMB-V2-${i + 1}`,
        calculationProvenance: { reviewRemarks: r.note, demo: true },
      },
    });
  }
  console.log('✓ Seeded 4 MessPolicies and 4 MessReimbursement claims');

  console.log(
    '🎉 HostelFlow Block 08.4 demonstration data seeded successfully!'
  );
}

main()
  .catch((err) => {
    console.error('❌ Demo seeder failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
