#!/usr/bin/env node
/**
 * HostelFlow — Phase 3 Cloud Demonstration Data Seeder
 *
 * STRICT SAFETY GUARDS:
 * - Requires HOSTELFLOW_CLOUD_DEMO_SEED=true
 * - Requires EXPECTED_DATABASE_NAME=hostelflow
 * - Refuses localhost / 127.0.0.1 / hostelflow_local / neondb / scout
 * - Requires Neon host (*.neon.tech) and direct (non-pooler) URL
 * - Verifies PostgreSQL current_database() === 'hostelflow' and >= 15 applied migrations
 * - Never prints plaintext passwords or connection strings
 * - Idempotent across repeated executions (deterministic UUIDs & upserts)
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { PrismaClient } from '@prisma/client';

// 1. Pre-flight cloud-only safety checks
if (process.env.HOSTELFLOW_CLOUD_DEMO_SEED !== 'true') {
  console.error(
    'REFUSED: Set HOSTELFLOW_CLOUD_DEMO_SEED=true to confirm cloud demo seeding.'
  );
  process.exit(1);
}

if (process.env.EXPECTED_DATABASE_NAME !== 'hostelflow') {
  console.error(
    'REFUSED: EXPECTED_DATABASE_NAME must be explicitly set to "hostelflow".'
  );
  process.exit(1);
}

const TARGET_DATABASE_URL = process.env.DATABASE_URL || '';
if (!TARGET_DATABASE_URL) {
  console.error('REFUSED: DATABASE_URL is not set.');
  process.exit(1);
}

let parsedDbUrl;
try {
  parsedDbUrl = new URL(TARGET_DATABASE_URL);
} catch {
  console.error('REFUSED: DATABASE_URL is not a valid URL.');
  process.exit(1);
}

if (
  parsedDbUrl.hostname === 'localhost' ||
  parsedDbUrl.hostname === '127.0.0.1' ||
  parsedDbUrl.hostname.includes('-pooler') ||
  !parsedDbUrl.hostname.endsWith('.neon.tech') ||
  parsedDbUrl.pathname !== '/hostelflow'
) {
  console.error(
    'REFUSED: DATABASE_URL must be a direct (non-pooler) *.neon.tech URL targeting /hostelflow.'
  );
  process.exit(1);
}

// 2. Secure local-only demo password resolution (never hardcoded in source or printed)
function resolveOrCreateDemoPassword() {
  if (process.env.HOSTELFLOW_DEMO_PASSWORD?.trim()) {
    return process.env.HOSTELFLOW_DEMO_PASSWORD.trim();
  }
  const credFile = path.resolve(process.cwd(), '.env.cloud-demo-credentials');
  if (fs.existsSync(credFile)) {
    const lines = fs.readFileSync(credFile, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      if (line.startsWith('HOSTELFLOW_DEMO_PASSWORD=')) {
        const val = line
          .slice('HOSTELFLOW_DEMO_PASSWORD='.length)
          .trim()
          .replace(/^["']|["']$/g, '');
        if (val.length >= 12) return val;
      }
    }
  }
  const generated = `HF-Demo-${crypto.randomBytes(9).toString('base64url')}!`;
  fs.writeFileSync(
    credFile,
    `# Git-ignored local-only cloud demo credentials (never commit)\nHOSTELFLOW_DEMO_PASSWORD="${generated}"\n`,
    { encoding: 'utf8', mode: 0o600 }
  );
  return generated;
}

const DEMO_PASSWORD = resolveOrCreateDemoPassword();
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
        resolve(
          `$pbkdf2$v=1$${ITERATIONS}$${salt}$${derivedKey.toString('hex')}`
        );
      }
    );
  });
}

function demoUuid(key) {
  const hash = crypto
    .createHash('sha256')
    .update(`hostelflow-cloud-demo:${key}`)
    .digest();
  const bytes = Buffer.from(hash.subarray(0, 16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

const prisma = new PrismaClient({
  datasources: { db: { url: TARGET_DATABASE_URL } },
});

const FIRST_NAMES = [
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
  'Ananya',
  'Diya',
  'Saanvi',
  'Aadhya',
  'Kiara',
  'Myra',
  'Pari',
  'Ira',
  'Riya',
  'Meera',
  'Rohan',
  'Kabir',
  'Karan',
  'Siddharth',
  'Nikhil',
  'Pranav',
  'Harsh',
  'Varun',
  'Dev',
  'Yash',
  'Neha',
  'Priya',
  'Sneha',
  'Kavya',
  'Pooja',
  'Tanvi',
  'Shreya',
  'Aditi',
  'Nandini',
  'Simran',
];
const LAST_NAMES = [
  'Sharma',
  'Verma',
  'Patel',
  'Reddy',
  'Nair',
  'Kulkarni',
  'Gupta',
  'Mehta',
  'Joshi',
  'Iyer',
  'Rao',
  'Singh',
  'Das',
  'Bose',
  'Chopra',
  'Malhotra',
  'Kapoor',
  'Agarwal',
  'Bhat',
  'Menon',
];
const DEPARTMENTS = ['CSE', 'ECE', 'ME', 'CE', 'EEE'];
const COURSES = ['B.Tech', 'M.Tech', 'B.Sc (Hons)'];

async function main() {
  // 3. Database identity & migration verification
  const dbCheck = await prisma.$queryRaw`
    SELECT current_database() AS db, current_user AS usr,
           (SELECT count(*)::int FROM _prisma_migrations WHERE finished_at IS NOT NULL) AS migrations
  `;
  const info = dbCheck[0];
  if (!info || info.db !== 'hostelflow') {
    throw new Error(
      `REFUSED: Expected database "hostelflow", got "${info?.db}".`
    );
  }
  if (info.migrations < 15) {
    throw new Error(
      `REFUSED: Expected >= 15 applied migrations, found ${info.migrations}.`
    );
  }
  console.log(
    `✓ Verified Neon target: db=${info.db}, user=${info.usr}, migrations=${info.migrations}`
  );

  const passwordHash = await hashPassword(DEMO_PASSWORD);

  // 4. Canonical 6 Roles
  const roleDefs = [
    {
      code: 'STUDENT',
      name: 'Student Resident',
      description: 'Enrolled hostel student resident',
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
      description: 'Dining facility & meal operations manager',
    },
    {
      code: 'HOSTEL_ADMIN',
      name: 'Hostel Administrator',
      description: 'Hostel facility & finance administrator',
    },
    {
      code: 'SUPER_ADMIN',
      name: 'Super Administrator',
      description: 'Institutional platform administrator',
    },
  ];
  const roleMap = {};
  for (const r of roleDefs) {
    const rec = await prisma.role.upsert({
      where: { code: r.code },
      update: { name: r.name, description: r.description },
      create: { code: r.code, name: r.name, description: r.description },
    });
    roleMap[r.code] = rec.id;
  }

  // 5. Leave Types
  const leaveTypeDefs = [
    {
      code: 'HOME',
      name: 'Home / Personal Leave',
      category: 'HOME',
      maxDaysAllowed: 14,
      requiresParentConsent: false,
      requiresWardenApproval: true,
      isActive: true,
    },
    {
      code: 'MEDICAL',
      name: 'Medical Leave',
      category: 'MEDICAL',
      maxDaysAllowed: 30,
      requiresParentConsent: true,
      requiresWardenApproval: true,
      isActive: true,
    },
    {
      code: 'EMERGENCY',
      name: 'Emergency Leave',
      category: 'EMERGENCY',
      maxDaysAllowed: 7,
      requiresParentConsent: true,
      requiresWardenApproval: true,
      isActive: true,
    },
    {
      code: 'SPECIAL',
      name: 'Academic / Special Event',
      category: 'SPECIAL',
      maxDaysAllowed: 10,
      requiresParentConsent: false,
      requiresWardenApproval: true,
      isActive: true,
    },
  ];
  const leaveTypes = [];
  for (const lt of leaveTypeDefs) {
    const rec = await prisma.leaveType.upsert({
      where: { code: lt.code },
      update: { name: lt.name, isActive: true },
      create: { ...lt, isActive: true },
    });
    leaveTypes.push(rec);
  }

  // 6. Chart of Accounts & General Accounts
  const coaDefs = [
    {
      code: '1100',
      name: 'Student Accounts Receivable',
      type: 'ASSET',
      normal: 'DEBIT',
    },
    {
      code: '1010',
      name: 'Institutional Cash & Bank',
      type: 'ASSET',
      normal: 'DEBIT',
    },
    {
      code: '4100',
      name: 'Hostel Fine & Penalty Revenue',
      type: 'REVENUE',
      normal: 'CREDIT',
    },
    {
      code: '5100',
      name: 'Fine Waiver Expense',
      type: 'EXPENSE',
      normal: 'DEBIT',
    },
  ];
  const coaMap = {};
  const genAccMap = {};
  for (const c of coaDefs) {
    const chart = await prisma.chartOfAccounts.upsert({
      where: { code: c.code },
      update: { name: c.name },
      create: {
        code: c.code,
        name: c.name,
        accountType: c.type,
        normalBalance: c.normal,
        isActive: true,
      },
    });
    coaMap[c.code] = chart;
    const ga = await prisma.generalAccount.upsert({
      where: { accountNumber: `GL-CLOUD-${c.code}` },
      update: { name: c.name },
      create: {
        chartId: chart.id,
        accountNumber: `GL-CLOUD-${c.code}`,
        name: c.name,
        currency: 'INR',
        currentBalance: 0,
        isActive: true,
      },
    });
    genAccMap[c.code] = ga;
  }

  // 7. 5 Hostels, Gates, Devices, Blocks, 3 Floors, Rooms, Beds, Mess Facilities & Schedules
  const hostelSpecs = [
    {
      code: 'DEMO-BH-1',
      name: 'Bhaskara Hall',
      gender: 'MALE',
      gateCode: 'DEMO_GATE_1',
      devId: 'DEV-DEMO-01',
      messCode: 'MESS-DEMO-BH1',
      messName: 'Bhaskara Dining Hall',
    },
    {
      code: 'DEMO-GH-1',
      name: 'Gargi Hall',
      gender: 'FEMALE',
      gateCode: 'DEMO_GATE_2',
      devId: 'DEV-DEMO-02',
      messCode: 'MESS-DEMO-GH1',
      messName: 'Gargi Dining Hall',
    },
    {
      code: 'DEMO-CH-1',
      name: 'Chanakya Hall',
      gender: 'COED',
      gateCode: 'DEMO_GATE_3',
      devId: 'DEV-DEMO-03',
      messCode: 'MESS-DEMO-CH1',
      messName: 'Chanakya Dining Hall',
    },
    {
      code: 'DEMO-VH-1',
      name: 'Vikramaditya Hall',
      gender: 'MALE',
      gateCode: 'DEMO_GATE_4',
      devId: 'DEV-DEMO-04',
      messCode: 'MESS-DEMO-VH1',
      messName: 'Vikramaditya Dining Hall',
    },
    {
      code: 'DEMO-SH-1',
      name: 'Sarojini Hall',
      gender: 'FEMALE',
      gateCode: 'DEMO_GATE_5',
      devId: 'DEV-DEMO-05',
      messCode: 'MESS-DEMO-SH1',
      messName: 'Sarojini Dining Hall',
    },
  ];

  const hostels = [];
  const allBedsByHostel = [];
  const roomTypes = ['SINGLE', 'DOUBLE', 'TRIPLE', 'DOUBLE'];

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
        address: `Campus Sector ${hIdx + 1}, University Enclave`,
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
        gateType: 'HOSTEL_BLOCK_GATE',
        hostelId: hostel.id,
        isActive: true,
      },
    });

    const device = await prisma.gateDevice.upsert({
      where: { deviceIdentifier: spec.devId },
      update: { gateId: gate.id, status: 'ACTIVE' },
      create: {
        gateId: gate.id,
        deviceIdentifier: spec.devId,
        deviceName: `${spec.name} Turnstile 1`,
        deviceModel: 'Turnstile-QR-Pro-X',
        status: 'ACTIVE',
      },
    });

    const block = await prisma.hostelBlock.upsert({
      where: {
        unique_block_per_hostel: { hostelId: hostel.id, blockCode: 'BLK-A' },
      },
      update: { blockName: 'Block A' },
      create: {
        hostelId: hostel.id,
        blockCode: 'BLK-A',
        blockName: 'Block A',
      },
    });

    const hostelBeds = [];
    for (let fNum = 0; fNum < 3; fNum++) {
      const floor = await prisma.floor.upsert({
        where: {
          unique_floor_per_block: { blockId: block.id, floorNumber: fNum },
        },
        update: { floorName: fNum === 0 ? 'Ground Floor' : `Floor ${fNum}` },
        create: {
          blockId: block.id,
          floorNumber: fNum,
          floorName: fNum === 0 ? 'Ground Floor' : `Floor ${fNum}`,
        },
      });

      // 4 rooms per floor (total 12 rooms, 24 beds per hostel = 120 beds across 5 hostels)
      for (let rIdx = 1; rIdx <= 4; rIdx++) {
        const roomNo = `${fNum + 1}0${rIdx}`;
        const rType = roomTypes[(rIdx - 1) % roomTypes.length];
        const capacity = rType === 'SINGLE' ? 1 : rType === 'TRIPLE' ? 3 : 2;
        const roomId = demoUuid(`room:${spec.code}:${roomNo}`);
        const room = await prisma.room.upsert({
          where: { id: roomId },
          update: { capacity, roomType: rType, isUnderMaintenance: false },
          create: {
            id: roomId,
            floorId: floor.id,
            roomNumber: roomNo,
            roomType: rType,
            capacity,
            isUnderMaintenance: false,
          },
        });
        for (let bIdx = 1; bIdx <= capacity; bIdx++) {
          const bedLetter = String.fromCharCode(64 + bIdx);
          const bedCode = `${roomNo}-${bedLetter}`;
          const bed = await prisma.bed.upsert({
            where: { unique_bed_per_room: { roomId: room.id, bedCode } },
            update: {},
            create: { roomId: room.id, bedCode, isAvailable: true },
          });
          hostelBeds.push({ bed, room, floor });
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
        description: `Dining facility serving ${spec.name}`,
        capacity: 250,
        isActive: true,
      },
    });

    const schedules = {};
    const schedDefs = [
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
    for (const ms of schedDefs) {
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

    hostels.push({ hostel, gate, device, block, messFacility, schedules });
    allBedsByHostel.push(hostelBeds);
  }
  console.log(
    '✓ Seeded 5 hostels, gates, blocks, floors, rooms, beds, mess facilities & schedules'
  );

  // 8. Six-Role Staff Accounts
  async function upsertStaff({
    email,
    fullName,
    phone,
    roleCode,
    scopeType,
    hostelId = null,
    gateId = null,
    employeeCode,
    designation,
    department = 'Hostel Operations',
  }) {
    const user = await prisma.user.upsert({
      where: { email },
      update: {
        fullName,
        phoneNumber: phone,
        accountStatus: 'ACTIVE',
        passwordHash,
      },
      create: {
        email,
        fullName,
        phoneNumber: phone,
        passwordHash,
        accountStatus: 'ACTIVE',
      },
    });
    const existingRole = await prisma.userRole.findFirst({
      where: { userId: user.id, roleId: roleMap[roleCode], hostelId, gateId },
    });
    if (!existingRole) {
      await prisma.userRole.create({
        data: {
          userId: user.id,
          roleId: roleMap[roleCode],
          scopeType,
          hostelId,
          gateId,
        },
      });
    }
    await prisma.staffProfile.upsert({
      where: { userId: user.id },
      update: { designation, department },
      create: { userId: user.id, employeeCode, designation, department },
    });
    return user;
  }

  const superAdmin = await upsertStaff({
    email: 'superadmin@hostelflow.test',
    fullName: 'Dr. Vikram Sethi',
    phone: '+919000000001',
    roleCode: 'SUPER_ADMIN',
    scopeType: 'GLOBAL',
    employeeCode: 'EMP-SA-001',
    designation: 'Chief Hostel Administrator',
  });

  const hostelAdmins = [
    await upsertStaff({
      email: 'admin1@hostelflow.test',
      fullName: 'Rajeshwari Nair',
      phone: '+919000000011',
      roleCode: 'HOSTEL_ADMIN',
      scopeType: 'HOSTEL',
      hostelId: hostels[0].hostel.id,
      employeeCode: 'EMP-HA-001',
      designation: 'Bhaskara Hostel Admin',
    }),
    await upsertStaff({
      email: 'admin2@hostelflow.test',
      fullName: 'Sandeep Kulkarni',
      phone: '+919000000012',
      roleCode: 'HOSTEL_ADMIN',
      scopeType: 'HOSTEL',
      hostelId: hostels[1].hostel.id,
      employeeCode: 'EMP-HA-002',
      designation: 'Gargi Hostel Admin',
    }),
  ];

  const wardens = [];
  const guards = [];
  for (let i = 0; i < hostels.length; i++) {
    wardens.push(
      await upsertStaff({
        email: `warden${i + 1}@hostelflow.test`,
        fullName: `Warden ${['Arvind Menon', 'Kavita Iyer', 'Manoj Tiwari', 'Deepak Verma', 'Sunita Rao'][i]}`,
        phone: `+91900000002${i + 1}`,
        roleCode: 'WARDEN',
        scopeType: 'HOSTEL',
        hostelId: hostels[i].hostel.id,
        employeeCode: `EMP-WD-00${i + 1}`,
        designation: `${hostels[i].hostel.name} Warden`,
      })
    );
    guards.push(
      await upsertStaff({
        email: `guard${i + 1}@hostelflow.test`,
        fullName: `Guard ${['Ramesh Yadav', 'Suresh Chauhan', 'Mahesh Patil', 'Dinesh Kumar', 'Prakash Singh'][i]}`,
        phone: `+91900000003${i + 1}`,
        roleCode: 'SECURITY_GUARD',
        scopeType: 'GATE',
        hostelId: null,
        gateId: hostels[i].gate.id,
        employeeCode: `EMP-GD-00${i + 1}`,
        designation: `${hostels[i].hostel.name} Gate Security`,
        department: 'Campus Security',
      })
    );
  }

  const messAdmins = [
    await upsertStaff({
      email: 'mess1@hostelflow.test',
      fullName: 'Anil Deshmukh',
      phone: '+919000000041',
      roleCode: 'MESS_ADMIN',
      scopeType: 'HOSTEL',
      hostelId: hostels[0].hostel.id,
      employeeCode: 'EMP-MS-001',
      designation: 'Bhaskara Mess Manager',
      department: 'Dining & Mess Services',
    }),
    await upsertStaff({
      email: 'mess2@hostelflow.test',
      fullName: 'Lakshmi Krishnan',
      phone: '+919000000042',
      roleCode: 'MESS_ADMIN',
      scopeType: 'HOSTEL',
      hostelId: hostels[1].hostel.id,
      employeeCode: 'EMP-MS-002',
      designation: 'Gargi Mess Manager',
      department: 'Dining & Mess Services',
    }),
  ];
  console.log(
    '✓ Seeded 6-role staff (1 Super Admin, 2 Hostel Admins, 5 Wardens, 5 Guards, 2 Mess Admins)'
  );

  // 9. 100 Synthetic Students + Active, Transferred & Vacated Allocations
  const seededStudents = [];
  const bedCursorByHostel = [0, 0, 0, 0, 0];

  for (let i = 1; i <= 100; i++) {
    const pad = String(i).padStart(3, '0');
    const email = `student${pad}@hostelflow.test`;
    const rollNumber = `HF2026${pad}`;
    const regNumber = `REG2026-${pad}`;
    const fullName = `${FIRST_NAMES[(i - 1) % FIRST_NAMES.length]} ${LAST_NAMES[(i * 3) % LAST_NAMES.length]}`;
    const hIdx = (i - 1) % hostels.length;
    const hInfo = hostels[hIdx];
    const isVacatedOnly = i > 96; // 97..100 vacated/historical
    const isTransferred = i >= 93 && i <= 96; // 93..96 transferred
    const locState = i % 5 === 0 ? 'OUTSIDE' : 'INSIDE';

    const isFemale =
      hInfo.hostel.gender === 'FEMALE' ||
      (hInfo.hostel.gender === 'COED' && i % 2 === 0);
    const user = await prisma.user.upsert({
      where: { email },
      update: { fullName, passwordHash, accountStatus: 'ACTIVE' },
      create: {
        email,
        fullName,
        phoneNumber: `+9198000${String(i).padStart(5, '0')}`,
        passwordHash,
        accountStatus: 'ACTIVE',
      },
    });

    const existingStuRole = await prisma.userRole.findFirst({
      where: { userId: user.id, roleId: roleMap['STUDENT'] },
    });
    if (!existingStuRole) {
      await prisma.userRole.create({
        data: {
          userId: user.id,
          roleId: roleMap['STUDENT'],
          scopeType: 'HOSTEL',
          hostelId: hInfo.hostel.id,
        },
      });
    }

    const student = await prisma.student.upsert({
      where: { userId: user.id },
      update: { currentLocationState: locState },
      create: {
        userId: user.id,
        rollNumber,
        registrationNumber: regNumber,
        gender: isFemale ? 'FEMALE' : 'MALE',
        bloodGroup: ['O+', 'A+', 'B+', 'AB+'][i % 4],
        guardianName: `Guardian of ${fullName}`,
        guardianPhone: `+9197000${String(i).padStart(5, '0')}`,
        guardianEmail: `guardian${pad}@hostelflow.test`,
        currentLocationState: locState,
      },
    });

    const existingAllocs = await prisma.studentAllocation.findMany({
      where: { studentId: student.id },
    });
    if (existingAllocs.length === 0) {
      if (isVacatedOnly) {
        const bedSlot = allBedsByHostel[hIdx][bedCursorByHostel[hIdx]++];
        await prisma.studentAllocation.create({
          data: {
            studentId: student.id,
            bedId: bedSlot.bed.id,
            academicYear: '2025-2026',
            allocationStatus: 'COMPLETED',
            checkInDate: new Date('2025-08-01'),
            checkOutDate: new Date('2026-06-01'),
          },
        });
      } else if (isTransferred) {
        const oldBed = allBedsByHostel[hIdx][bedCursorByHostel[hIdx]++];
        const newBed = allBedsByHostel[hIdx][bedCursorByHostel[hIdx]++];
        await prisma.studentAllocation.create({
          data: {
            studentId: student.id,
            bedId: oldBed.bed.id,
            academicYear: '2026-2027',
            allocationStatus: 'TRANSFERRED',
            checkInDate: new Date('2026-01-10'),
            checkOutDate: new Date('2026-03-01'),
          },
        });
        await prisma.studentAllocation.create({
          data: {
            studentId: student.id,
            bedId: newBed.bed.id,
            academicYear: '2026-2027',
            allocationStatus: 'ACTIVE',
            checkInDate: new Date('2026-03-01'),
          },
        });
        await prisma.bed.update({
          where: { id: newBed.bed.id },
          data: { isAvailable: false },
        });
      } else {
        const bedSlot = allBedsByHostel[hIdx][bedCursorByHostel[hIdx]++];
        await prisma.studentAllocation.create({
          data: {
            studentId: student.id,
            bedId: bedSlot.bed.id,
            academicYear: '2026-2027',
            allocationStatus: 'ACTIVE',
            checkInDate: new Date('2026-07-15'),
          },
        });
        await prisma.bed.update({
          where: { id: bedSlot.bed.id },
          data: { isAvailable: false },
        });
      }
    }

    const stuGenAcc = await prisma.generalAccount.upsert({
      where: { accountNumber: `STU-CLOUD-${pad}` },
      update: {},
      create: {
        chartId: coaMap['1100'].id,
        accountNumber: `STU-CLOUD-${pad}`,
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
        generalAccountId: stuGenAcc.id,
        accountNumber: `SFA-CLOUD-${rollNumber}`,
        status: 'ACTIVE',
        currency: 'INR',
        creditLimit: 0,
      },
    });

    const existingCred = await prisma.messIdCredential.findFirst({
      where: { studentId: student.id, status: 'ISSUED' },
    });
    if (!existingCred) {
      await prisma.messIdCredential.create({
        data: {
          studentId: student.id,
          credentialIdentifier: `MID-CLOUD-${rollNumber}`,
          tokenHash: crypto
            .createHash('sha256')
            .update(`CLOUD-MESS-TOKEN-${rollNumber}`)
            .digest('hex'),
          academicSession: '2026-2027',
          academicYearNumber: ((i - 1) % 4) + 1,
          status: 'ISSUED',
          issueDate: new Date('2026-07-15'),
          expiryDate: new Date('2027-06-30'),
        },
      });
    }

    seededStudents.push({
      user,
      student,
      hIdx,
      hInfo,
      stuGenAcc,
      locState,
      isVacatedOnly,
    });
  }
  console.log(
    '✓ Seeded 100 synthetic students with active, transferred, and vacated allocations'
  );

  // 10. Rule Engine (Published, Draft, Deprecated, Versions, Conditions, Schedules)
  const publishedRuleVersions = [];
  for (let hIdx = 0; hIdx < hostels.length; hIdx++) {
    const h = hostels[hIdx];
    const ruleCode = `CURFEW-${h.hostel.code}`;
    const rule = await prisma.hostelRule.upsert({
      where: { code: ruleCode },
      update: { isActive: true },
      create: {
        hostelId: h.hostel.id,
        code: ruleCode,
        name: `${h.hostel.name} Night Curfew Policy`,
        category: 'CURFEW',
        description: `Curfew policy for ${h.hostel.name} (Asia/Kolkata)`,
        isActive: true,
      },
    });

    // v1 DEPRECATED, v2 PUBLISHED, v3 DRAFT (for version comparison!)
    await prisma.ruleVersion.upsert({
      where: { unique_rule_version: { ruleId: rule.id, versionNumber: 1 } },
      update: {},
      create: {
        ruleId: rule.id,
        versionNumber: 1,
        status: 'DEPRECATED',
        effectiveFrom: new Date('2026-01-01'),
        changeReason: 'Initial baseline curfew (22:00 IST)',
        createdByUserId: superAdmin.id,
        publishedByUserId: superAdmin.id,
      },
    });
    const v2 = await prisma.ruleVersion.upsert({
      where: { unique_rule_version: { ruleId: rule.id, versionNumber: 2 } },
      update: { status: 'PUBLISHED' },
      create: {
        ruleId: rule.id,
        versionNumber: 2,
        status: 'PUBLISHED',
        effectiveFrom: new Date('2026-06-01'),
        changeReason: 'Extended curfew to 22:30 IST with 15-min grace',
        createdByUserId: wardens[hIdx].id,
        publishedByUserId: superAdmin.id,
      },
    });
    await prisma.ruleVersion.upsert({
      where: { unique_rule_version: { ruleId: rule.id, versionNumber: 3 } },
      update: {},
      create: {
        ruleId: rule.id,
        versionNumber: 3,
        status: 'DRAFT',
        effectiveFrom: new Date('2027-01-01'),
        changeReason: 'Proposed 23:00 IST curfew draft',
        createdByUserId: wardens[hIdx].id,
      },
    });
    if (
      (await prisma.ruleCondition.count({
        where: { ruleVersionId: v2.id },
      })) === 0
    ) {
      await prisma.ruleCondition.create({
        data: {
          ruleVersionId: v2.id,
          targetGroup: 'ALL_RESIDENTS',
          metric: 'ENTRY_TIME',
          operator: 'AFTER',
          thresholdValue: '22:30:00',
          gracePeriodMinutes: 15,
        },
      });
    }
    if (
      (await prisma.ruleSchedule.count({ where: { ruleVersionId: v2.id } })) ===
      0
    ) {
      await prisma.ruleSchedule.create({
        data: {
          ruleVersionId: v2.id,
          scheduleType: 'WEEKDAY',
          curfewTime: '22:30:00',
          timezone: 'Asia/Kolkata',
          gracePeriodMinutes: 15,
          priorityPrecedence: 100 - hIdx * 5,
        },
      });
    }
    publishedRuleVersions.push(v2);
  }
  console.log(
    '✓ Seeded Rule Engine rules, versions (DEPRECATED/PUBLISHED/DRAFT), conditions & schedules'
  );

  // 11. Leave Requests (30 across PENDING, APPROVED, REJECTED, CANCELLED, COMPLETED) & Permission Passes
  const leaveStatuses = [
    'PENDING_WARDEN',
    'APPROVED',
    'REJECTED',
    'CANCELLED',
    'COMPLETED',
  ];
  const leaveReasons = [
    'Family wedding in hometown',
    'Medical consultation & checkup',
    'Inter-college robotics hackathon',
    'Weekend home visit',
    'Urgent family commitment',
  ];
  for (let i = 0; i < 30; i++) {
    const s = seededStudents[i];
    const status = leaveStatuses[i % leaveStatuses.length];
    const lt = leaveTypes[i % leaveTypes.length];
    const dep = new Date(Date.now() + (i % 5 === 0 ? 2 : -10 - i) * 86400000);
    const arr = new Date(dep.getTime() + 3 * 86400000);
    const leaveId = demoUuid(`leave:${i + 1}`);
    await prisma.leaveRequest.upsert({
      where: { id: leaveId },
      update: {},
      create: {
        id: leaveId,
        studentId: s.student.id,
        leaveTypeId: lt.id,
        departureDatetime: dep,
        expectedArrivalDatetime: arr,
        actualArrivalDatetime: status === 'COMPLETED' ? arr : null,
        destination: ['Pune', 'Bengaluru', 'Hyderabad', 'Jaipur', 'Chennai'][
          i % 5
        ],
        reason: leaveReasons[i % leaveReasons.length],
        status,
      },
    });
    if (
      status === 'APPROVED' ||
      status === 'REJECTED' ||
      status === 'COMPLETED'
    ) {
      await prisma.leaveApproval.upsert({
        where: { id: demoUuid(`leave-approval:${i + 1}`) },
        update: {},
        create: {
          id: demoUuid(`leave-approval:${i + 1}`),
          leaveRequestId: leaveId,
          approverUserId: wardens[s.hIdx].id,
          approvalRole: 'WARDEN',
          approvalLevel: 1,
          decision: status === 'REJECTED' ? 'REJECTED' : 'APPROVED',
          remarks:
            status === 'REJECTED'
              ? 'Insufficient notice period'
              : 'Approved by hostel warden',
        },
      });
    }
  }

  const passTypes = ['OUTING', 'NIGHT_OUT', 'SPECIAL_PERMISSION'];
  const passStatuses = ['ISSUED', 'ACTIVE', 'USED', 'EXPIRED'];
  for (let i = 0; i < 15; i++) {
    const s = seededStudents[30 + i];
    const passNumber = `PASS-CLOUD-2026-${String(i + 1).padStart(3, '0')}`;
    const validFrom = new Date(Date.now() - 3600 * 1000 * 4);
    const validTo = new Date(Date.now() + 3600 * 1000 * (i % 4 === 3 ? -1 : 8));
    const st = passStatuses[i % passStatuses.length];
    await prisma.permissionPass.upsert({
      where: { passNumber },
      update: {},
      create: {
        studentId: s.student.id,
        issuedByUserId: wardens[s.hIdx].id,
        passNumber,
        passType: passTypes[i % passTypes.length],
        status: st,
        validFrom,
        validTo,
        isUsed: st === 'USED',
        usedAt: st === 'USED' ? new Date() : null,
      },
    });
  }
  console.log(
    '✓ Seeded 30 leave requests (all 5 statuses) and 15 permission passes'
  );

  // 12. 60 Gate Movement Events (consistent with currentLocationState) & Curfew Violations
  const seededViolations = [];
  for (let i = 0; i < 60; i++) {
    const s = seededStudents[i];
    const h = s.hInfo;
    const deviceEventId = `CLOUD-EVT-${String(i + 1).padStart(4, '0')}`;
    const movementType = s.locState === 'OUTSIDE' ? 'EXIT' : 'ENTRY';
    const isLateEntry = movementType === 'ENTRY' && i % 4 === 1;
    const reportedAt = new Date(Date.now() - (60 - i) * 1500 * 1000);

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
        isOfflineCapture: i % 10 === 0,
        verificationStatus: 'SERVER_CONFIRMED',
        deviceMetadata: { cloudDemo: true, lateEntry: isLateEntry },
      },
    });

    await prisma.movementVerification.upsert({
      where: { id: demoUuid(`verif:${i + 1}`) },
      update: {},
      create: {
        id: demoUuid(`verif:${i + 1}`),
        movementEventId: evt.id,
        verifiedByGuardId: guards[s.hIdx].id,
        verificationMethod: 'ED25519_QR_ONLINE',
        isSuccessful: true,
        remarks: isLateEntry
          ? 'Late entry past hostel curfew'
          : 'Turnstile QR verified',
      },
    });

    if (isLateEntry) {
      const vId = demoUuid(`violation:${i + 1}`);
      const viol = await prisma.ruleViolation.upsert({
        where: { id: vId },
        update: {},
        create: {
          id: vId,
          studentId: s.student.id,
          ruleVersionId: publishedRuleVersions[s.hIdx].id,
          movementEventId: evt.id,
          violationTimestamp: reportedAt,
          severity: 'MEDIUM',
          status: i % 8 === 1 ? 'RESOLVED' : 'DETECTED',
          notes: 'Late entry detected after 22:30 IST curfew threshold',
        },
      });
      seededViolations.push({ viol, student: s });
    }
  }
  console.log(
    '✓ Seeded 60 gate movement events, verifications & curfew violations'
  );

  // 13. 30 Days of Historical Mess Attendance + Meal Redemptions
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const mealTypes = ['BREAKFAST', 'LUNCH', 'SNACKS', 'DINNER'];
  const attRows = [];
  const redRows = [];
  for (let dayOffset = 0; dayOffset < 30; dayOffset++) {
    const mealDate = new Date(today.getTime() - dayOffset * 86400000);
    const dateKey = mealDate.toISOString().slice(0, 10);
    for (let j = 0; j < 15; j++) {
      const s = seededStudents[(dayOffset * 3 + j) % 90];
      const mType = mealTypes[(dayOffset + j) % mealTypes.length];
      const sched = s.hInfo.schedules[mType];
      const states = ['PRESENT', 'PRESENT', 'PRESENT', 'ABSENT', 'OPTED_OUT'];
      const attState = states[(dayOffset + j) % states.length];
      attRows.push({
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
      });
      if (attState === 'PRESENT') {
        redRows.push({
          studentId: s.student.id,
          hostelId: s.hInfo.hostel.id,
          messFacilityId: s.hInfo.messFacility.id,
          mealScheduleId: sched.id,
          mealDate,
          mealType: mType,
          verificationMethod: 'PRINTED_QR',
          recordedByUserId: wardens[s.hIdx].id,
          idempotencyKey: `CLOUD-MEAL-${s.student.rollNumber}-${dateKey}-${mType}`,
        });
      }
    }
  }
  await prisma.messAttendance.createMany({
    data: attRows,
    skipDuplicates: true,
  });
  await prisma.mealRedemption.createMany({
    data: redRows,
    skipDuplicates: true,
  });
  console.log(
    `✓ Seeded 30-day mess history: ${attRows.length} attendance records, ${redRows.length} redemptions`
  );

  // 14. MessPolicies & 10 MessReimbursement Claims (PENDING, APPROVED, REJECTED)
  const messPolicies = [];
  for (let hIdx = 0; hIdx < hostels.length; hIdx++) {
    const h = hostels[hIdx];
    const pol = await prisma.messPolicy.upsert({
      where: { id: demoUuid(`mess-policy:${h.hostel.code}`) },
      update: { status: 'PUBLISHED' },
      create: {
        id: demoUuid(`mess-policy:${h.hostel.code}`),
        hostelId: h.hostel.id,
        messFacilityId: h.messFacility.id,
        name: `${h.hostel.name} Rebate Policy`,
        description: 'Standard INR mess reimbursement policy',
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
        createdByUserId: superAdmin.id,
        publishedByUserId: superAdmin.id,
      },
    });
    messPolicies.push(pol);
  }

  const reimbStatuses = [
    'PENDING',
    'PENDING',
    'APPROVED',
    'APPROVED',
    'REJECTED',
  ];
  for (let i = 0; i < 10; i++) {
    const leaveIdx = i * 3 + 1; // points to APPROVED/COMPLETED leaves
    const s = seededStudents[leaveIdx % 30];
    const st = reimbStatuses[i % reimbStatuses.length];
    const isFullDay = i % 2 === 0;
    const claimDate = new Date(Date.now() - (35 + i) * 86400000);
    claimDate.setUTCHours(0, 0, 0, 0);
    await prisma.messReimbursement.upsert({
      where: { id: demoUuid(`reimb:${i + 1}`) },
      update: {},
      create: {
        id: demoUuid(`reimb:${i + 1}`),
        studentId: s.student.id,
        hostelId: s.hInfo.hostel.id,
        messFacilityId: s.hInfo.messFacility.id,
        messPolicyId: messPolicies[s.hIdx].id,
        leaveRequestId: demoUuid(`leave:${leaveIdx + 1}`),
        claimType: isFullDay ? 'FULL_DAY' : 'MEAL_WISE',
        mealDate: isFullDay ? null : claimDate,
        mealType: isFullDay ? null : 'LUNCH',
        periodStart: isFullDay ? claimDate : null,
        periodEnd: isFullDay ? new Date(claimDate.getTime() + 86400000) : null,
        amount: isFullDay ? 140 : 50,
        status: st,
        idempotencyKey: `CLOUD-REIMB-${i + 1}`,
        calculationProvenance: {
          reviewRemarks:
            st === 'APPROVED'
              ? 'Verified leave & non-redemption'
              : st === 'REJECTED'
                ? 'Insufficient absence evidence'
                : 'Awaiting mess admin review',
        },
      },
    });
  }
  console.log('✓ Seeded 5 MessPolicies and 10 MessReimbursement claims');

  // 15. 35 Complaints across 8 Categories & 6 Statuses
  const complaintTemplates = [
    {
      cat: 'ELECTRICAL',
      prio: 'HIGH',
      title: 'Ceiling fan regulator sparking',
      desc: 'Regulator heats up on speed 3.',
    },
    {
      cat: 'PLUMBING',
      prio: 'URGENT',
      title: 'Washbasin tap leaking',
      desc: 'Continuous water drip on floor.',
    },
    {
      cat: 'INTERNET',
      prio: 'MEDIUM',
      title: 'Weak Wi-Fi in wing corridor',
      desc: 'Frequent packet loss during study hours.',
    },
    {
      cat: 'FURNITURE',
      prio: 'LOW',
      title: 'Study chair armrest loose',
      desc: 'Bolt missing on left armrest.',
    },
    {
      cat: 'HOUSEKEEPING',
      prio: 'MEDIUM',
      title: 'Corridor cleaning needed',
      desc: 'Dust accumulation near staircase.',
    },
    {
      cat: 'MESS',
      prio: 'MEDIUM',
      title: 'Water cooler not cooling',
      desc: 'Drinking water dispenser warm at lunch.',
    },
    {
      cat: 'SECURITY',
      prio: 'HIGH',
      title: 'Side gate latch misaligned',
      desc: 'Latch requires alignment by maintenance.',
    },
    {
      cat: 'OTHER',
      prio: 'LOW',
      title: 'Notice board glass cracked',
      desc: 'Corner glass pane needs replacement.',
    },
  ];
  const compStatuses = [
    'PENDING',
    'ASSIGNED',
    'IN_PROGRESS',
    'RESOLVED',
    'REOPENED',
    'CLOSED',
  ];
  for (let i = 0; i < 35; i++) {
    const s = seededStudents[i];
    const tpl = complaintTemplates[i % complaintTemplates.length];
    const st = compStatuses[i % compStatuses.length];
    const isDone = st === 'RESOLVED' || st === 'CLOSED';
    await prisma.complaint.upsert({
      where: { id: demoUuid(`complaint:${i + 1}`) },
      update: {},
      create: {
        id: demoUuid(`complaint:${i + 1}`),
        studentId: s.student.id,
        hostelId: s.hInfo.hostel.id,
        roomNumber: `10${(i % 4) + 1}`,
        category: tpl.cat,
        priority: tpl.prio,
        status: st,
        title: `${tpl.title} (#${i + 1})`,
        description: tpl.desc,
        assignedToUserId: st !== 'PENDING' ? wardens[s.hIdx].id : null,
        resolvedByUserId: isDone ? wardens[s.hIdx].id : null,
        resolvedAt: isDone ? new Date(Date.now() - (i % 5) * 86400000) : null,
        resolutionNotes: isDone
          ? 'Maintenance technician completed repair and verified.'
          : null,
      },
    });
  }
  console.log('✓ Seeded 35 maintenance & resident complaints');

  // 16. 15 Fines & Balanced Ledger Entries (PENDING, PAID, WAIVED)
  const fineTypes = [
    'CURFEW_VIOLATION',
    'DISCIPLINARY',
    'PROPERTY_DAMAGE',
    'MESS_VIOLATION',
  ];
  const fineStatuses = ['PENDING', 'PAID', 'WAIVED'];
  for (let i = 0; i < 15; i++) {
    const s = seededStudents[i];
    const fStatus = fineStatuses[i % fineStatuses.length];
    const amt = 250 + (i % 3) * 250;
    const fineId = demoUuid(`fine:${i + 1}`);
    const txRef = `CLOUD-TX-FINE-${String(i + 1).padStart(3, '0')}`;

    let tx = await prisma.financialTransaction.findUnique({
      where: { transactionReference: txRef },
    });
    if (!tx) {
      tx = await prisma.financialTransaction.create({
        data: {
          id: demoUuid(`tx:fine:${i + 1}`),
          transactionReference: txRef,
          transactionType: 'FINE_ASSESSMENT',
          status: 'POSTED',
          postedAt: new Date(),
          idempotencyKey: `CLOUD-IDEMP-FINE-${i + 1}`,
          narration: `Cloud demo fine issuance #${i + 1}`,
          sourceEntityType: 'Fine',
          sourceEntityId: fineId,
          createdByUserId: wardens[s.hIdx].id,
        },
      });
      // Balanced double-entry: Debit Student AR, Credit Fine Revenue
      await prisma.ledgerEntry.createMany({
        data: [
          {
            transactionId: tx.id,
            accountId: s.stuGenAcc.id,
            entryDirection: 'DEBIT',
            amount: amt,
            narration: `Fine charged (${fineTypes[i % fineTypes.length]})`,
          },
          {
            transactionId: tx.id,
            accountId: genAccMap['4100'].id,
            entryDirection: 'CREDIT',
            amount: amt,
            narration: `Fine revenue recognized`,
          },
        ],
      });
      if (fStatus === 'PENDING') {
        await prisma.generalAccount.update({
          where: { id: s.stuGenAcc.id },
          data: { currentBalance: { increment: amt } },
        });
      }
    }

    const fineNumber = `CLOUD-FINE-${String(i + 1).padStart(4, '0')}`;
    let fine = await prisma.fine.findUnique({ where: { fineNumber } });
    if (!fine) {
      fine = await prisma.fine.create({
        data: {
          id: fineId,
          fineNumber,
          studentId: s.student.id,
          hostelId: s.hInfo.hostel.id,
          violationId:
            seededViolations[i % seededViolations.length]?.viol.id ?? null,
          fineType: fineTypes[i % fineTypes.length],
          reason: `Demo fine for ${fineTypes[i % fineTypes.length].toLowerCase().replace('_', ' ')}`,
          originalAmount: amt,
          remainingPayable: fStatus === 'PAID' ? 0 : amt,
          paymentStatus: fStatus === 'WAIVED' ? 'PENDING' : fStatus,
          financialTransactionId: tx.id,
          assessedByUserId: wardens[s.hIdx].id,
          dueDate: new Date(Date.now() + 14 * 86400000),
        },
      });
    }

    if (fStatus === 'WAIVED' && fine.paymentStatus === 'PENDING') {
      const waiverId = demoUuid(`waiver:${i + 1}`);
      const existingWaiver = await prisma.fineWaiver.findUnique({
        where: { id: waiverId },
      });
      if (!existingWaiver) {
        await prisma.fineWaiver.create({
          data: {
            id: waiverId,
            waiverNumber: `CLOUD-WAIVER-${String(i + 1).padStart(4, '0')}`,
            fineId: fine.id,
            waivedAmount: amt,
            waiverReason: 'First-time courtesy waiver approved',
            status: 'APPROVED',
            approvedByWardenId: wardens[s.hIdx].id,
            waivedAt: new Date(),
          },
        });
        await prisma.fine.update({
          where: { id: fine.id },
          data: { paymentStatus: 'WAIVED', remainingPayable: 0 },
        });
      }
    }
  }
  console.log('✓ Seeded 15 fines, waivers & balanced financial ledger entries');

  // 17. Notifications & Append-Only Audit Logs
  for (let i = 0; i < 20; i++) {
    const s = seededStudents[i];
    await prisma.notification.upsert({
      where: { id: demoUuid(`notif:${i + 1}`) },
      update: {},
      create: {
        id: demoUuid(`notif:${i + 1}`),
        recipientUserId: s.user.id,
        title: [
          'Leave Request Update',
          'Complaint Status Updated',
          'Mess Rebate Update',
          'Curfew Reminder',
        ][i % 4],
        message:
          'Check your HostelFlow portal for updated operational details.',
        category: ['LEAVE', 'ACCOUNT', 'MESS', 'GATE_MOVEMENT'][i % 4],
        priority: 'NORMAL',
        readAt: i % 3 === 0 ? new Date() : null,
      },
    });
  }

  for (let i = 0; i < 15; i++) {
    const auditId = demoUuid(`audit:${i + 1}`);
    const exists = await prisma.auditLog.findUnique({ where: { id: auditId } });
    if (!exists) {
      await prisma.auditLog.create({
        data: {
          id: auditId,
          actorUserId:
            i % 2 === 0 ? superAdmin.id : wardens[i % wardens.length].id,
          actorIdentitySnapshot:
            i % 2 === 0
              ? 'superadmin@hostelflow.test'
              : `warden${(i % wardens.length) + 1}@hostelflow.test`,
          actorRoleSnapshot: i % 2 === 0 ? 'SUPER_ADMIN' : 'WARDEN',
          actionCategory: ['IAM', 'MESS', 'LEAVE_RULE', 'FINANCIAL'][i % 4],
          actionName: [
            'DEMO_RULE_PUBLISHED',
            'MESS_REIMBURSEMENT_REVIEWED',
            'LEAVE_APPROVED',
            'FINE_ISSUED',
          ][i % 4],
          targetEntityType: 'HostelFlowDemo',
          targetEntityId: demoUuid(`audit-target:${i + 1}`),
          hostelId: hostels[i % hostels.length].hostel.id,
          scope: 'HOSTEL',
        },
      });
    }
  }
  console.log('✓ Seeded 20 notifications and 15 append-only audit logs');
  console.log('🎉 Phase 3 Cloud Demo Seeding Complete!');
}

main()
  .catch((err) => {
    console.error('❌ Cloud demo seeder failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
