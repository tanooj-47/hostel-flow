const { PrismaClient } = require('@prisma/client');
const crypto = require('crypto');

async function main() {
  const prisma = new PrismaClient();
  const results = [];

  console.log(
    '================================================================'
  );
  console.log('HOSTELFLOW — BLOCK 06 LIVE POSTGRESQL INTEGRATION TEST RUNNER');
  console.log(
    '================================================================\n'
  );

  try {
    // 0. Database Connection & Identity Verification
    const dbInfo =
      await prisma.$queryRaw`SELECT current_database() as db_name, current_user as db_user, version() as pg_version;`;
    const dbName = dbInfo[0].db_name;
    const dbUser = dbInfo[0].db_user;
    console.log(`Connected Database : ${dbName}`);
    console.log(`Database User      : ${dbUser}`);
    console.log(
      `PostgreSQL Engine  : ${dbInfo[0].pg_version.split(' ')[0]} ${dbInfo[0].pg_version.split(' ')[1]}\n`
    );

    if (dbName !== 'hostelflow') {
      throw new Error(
        `FATAL: Connection target is "${dbName}", expected "hostelflow"!`
      );
    }

    // Helper for recording test results
    function record(id, testName, passed, details, evidence) {
      results.push({ id, name: testName, passed, details, evidence });
      console.log(`${passed ? '✅ PASS' : '❌ FAIL'} | ${id}. ${testName}`);
      if (details) console.log(`       Details  : ${details}`);
      if (evidence) console.log(`       Evidence : ${evidence}`);
    }

    // Retrieve shared existing fixtures
    const student = await prisma.student.findFirst({
      include: { user: true },
    });
    const hostel = await prisma.hostel.findFirst();
    const bed = await prisma.bed.findFirst();
    const messFacility = await prisma.messFacility.findFirst();
    const mealSchedule = await prisma.mealSchedule.findFirst();
    const gate = await prisma.gate.findFirst();
    const gateDevice = await prisma.gateDevice.findFirst();
    const generalAccount = await prisma.generalAccount.findFirst();
    const studentFinAccount = await prisma.studentFinancialAccount.findFirst();
    const wardenUser = await prisma.user.findFirst({
      where: { email: 'warden@hostelflow.local' },
    });

    if (
      !student ||
      !hostel ||
      !bed ||
      !messFacility ||
      !gate ||
      !gateDevice ||
      !generalAccount ||
      !studentFinAccount ||
      !wardenUser
    ) {
      throw new Error(
        'Missing required baseline test fixtures in hostelflow database.'
      );
    }

    // =========================================================================
    // INVARIANT 1: Student Allocation Temporal Overlap Protection (GiST Constraint)
    // =========================================================================
    try {
      let gistCaught = false;
      let errorMsg = '';
      try {
        await prisma.$transaction(async (tx) => {
          await tx.$executeRaw`
            INSERT INTO "student_allocations" (
              "id", "student_id", "bed_id", "academic_year", "allocation_status",
              "check_in_date", "check_out_date", "updated_at"
            ) VALUES (
              gen_random_uuid(), ${student.id}::uuid, ${bed.id}::uuid, '2026-2027', 'ACTIVE',
              '2026-11-01'::date, '2026-11-30'::date, NOW()
            );
          `;
        });
      } catch (err) {
        errorMsg = err.message;
        if (
          err.message.includes('no_overlapping_bed_allocations') ||
          err.message.includes('no_overlapping_student_allocations') ||
          err.message.includes('exclusion constraint')
        ) {
          gistCaught = true;
        }
      }

      record(
        1,
        'Student Allocation Temporal Overlap Protection (GiST Exclusion)',
        gistCaught,
        gistCaught
          ? 'PostgreSQL GiST exclusion constraint prevented overlapping active bed/student allocation'
          : `Expected GiST exclusion constraint error but got: ${errorMsg}`,
        gistCaught
          ? 'no_overlapping_bed_allocations / GiST exclusion triggered'
          : errorMsg
      );
    } catch (e) {
      record(
        1,
        'Student Allocation Temporal Overlap Protection',
        false,
        e.message
      );
    }

    // =========================================================================
    // INVARIANT 2: Gate Movement Event Immutability (UPDATE & DELETE Trigger)
    // =========================================================================
    try {
      let deleteBlocked = false;
      let updateBlocked = false;
      let evidence = [];

      // Sub-check A: DELETE immutability
      try {
        await prisma.$transaction(async (tx) => {
          const testEventId = crypto.randomUUID();
          const testJti = crypto.randomUUID();
          await tx.$executeRaw`
            INSERT INTO "gate_movement_events" (
              "id", "gate_id", "device_id", "device_event_id", "student_id",
              "movement_type", "qr_token_jti", "verification_status",
              "device_reported_at", "server_authoritative_at", "updated_at"
            ) VALUES (
              ${testEventId}::uuid, ${gate.id}::uuid, ${gateDevice.id}::uuid, ${'DEV-EVT-' + testEventId},
              ${student.id}::uuid, 'ENTRY', ${testJti}::uuid, 'SERVER_CONFIRMED'::"EventVerificationStatus",
              NOW(), NOW(), NOW()
            );
          `;

          // This DELETE must fail and abort the transaction
          await tx.$executeRaw`DELETE FROM "gate_movement_events" WHERE "id" = ${testEventId}::uuid;`;
        });
      } catch (err) {
        if (
          err.message.includes(
            'gate_movement_events records are append-only and cannot be deleted'
          )
        ) {
          deleteBlocked = true;
          evidence.push('DELETE correctly rejected by trigger');
        }
      }

      // Sub-check B: UPDATE immutability
      try {
        await prisma.$transaction(async (tx) => {
          const testEventId = crypto.randomUUID();
          const testJti = crypto.randomUUID();
          await tx.$executeRaw`
            INSERT INTO "gate_movement_events" (
              "id", "gate_id", "device_id", "device_event_id", "student_id",
              "movement_type", "qr_token_jti", "verification_status",
              "device_reported_at", "server_authoritative_at", "updated_at"
            ) VALUES (
              ${testEventId}::uuid, ${gate.id}::uuid, ${gateDevice.id}::uuid, ${'DEV-EVT-' + testEventId},
              ${student.id}::uuid, 'ENTRY', ${testJti}::uuid, 'SERVER_CONFIRMED'::"EventVerificationStatus",
              NOW(), NOW(), NOW()
            );
          `;

          // This UPDATE must fail and abort the transaction
          await tx.$executeRaw`UPDATE "gate_movement_events" SET "movement_type" = 'EXIT'::"MovementType" WHERE "id" = ${testEventId}::uuid;`;
        });
      } catch (err) {
        if (
          err.message.includes(
            'Core attributes of gate_movement_events are immutable'
          )
        ) {
          updateBlocked = true;
          evidence.push('UPDATE correctly rejected by trigger');
        }
      }

      const passed = deleteBlocked && updateBlocked;
      record(
        2,
        'Gate Movement Event Immutability (Trigger Protection)',
        passed,
        passed
          ? 'trg_gate_movement_events_immutable prevented both DELETE and UPDATE of core event attributes'
          : `Delete blocked: ${deleteBlocked}, Update blocked: ${updateBlocked}`,
        evidence.join('; ')
      );
    } catch (e) {
      record(2, 'Gate Movement Event Immutability', false, e.message);
    }

    // =========================================================================
    // INVARIANT 3: Gate Movement Idempotency & Replay Protection (JTI Uniqueness)
    // =========================================================================
    try {
      let replayBlocked = false;
      let evidence = '';

      try {
        await prisma.$transaction(async (tx) => {
          const sharedJti = crypto.randomUUID();
          // First movement
          await tx.$executeRaw`
            INSERT INTO "gate_movement_events" (
              "id", "gate_id", "device_id", "device_event_id", "student_id",
              "movement_type", "qr_token_jti", "verification_status",
              "device_reported_at", "server_authoritative_at", "updated_at"
            ) VALUES (
              gen_random_uuid(), ${gate.id}::uuid, ${gateDevice.id}::uuid, ${'DEV-EVT-' + crypto.randomUUID()},
              ${student.id}::uuid, 'ENTRY'::"MovementType", ${sharedJti}::uuid, 'SERVER_CONFIRMED'::"EventVerificationStatus",
              NOW(), NOW(), NOW()
            );
          `;

          // Replay attempt with exact same qr_token_jti -> Must fail and abort transaction
          await tx.$executeRaw`
            INSERT INTO "gate_movement_events" (
              "id", "gate_id", "device_id", "device_event_id", "student_id",
              "movement_type", "qr_token_jti", "verification_status",
              "device_reported_at", "server_authoritative_at", "updated_at"
            ) VALUES (
              gen_random_uuid(), ${gate.id}::uuid, ${gateDevice.id}::uuid, ${'DEV-EVT-' + crypto.randomUUID()},
              ${student.id}::uuid, 'ENTRY'::"MovementType", ${sharedJti}::uuid, 'SERVER_CONFIRMED'::"EventVerificationStatus",
              NOW(), NOW(), NOW()
            );
          `;
        });
      } catch (err) {
        if (
          err.message.includes('qr_token_jti') &&
          (err.message.includes('already exists') ||
            err.message.includes('23505') ||
            err.message.includes('unique'))
        ) {
          replayBlocked = true;
          evidence =
            'PostgreSQL rejected duplicate qr_token_jti unique constraint (idx_gate_events_unique_jti)';
        }
      }

      record(
        3,
        'Gate Movement Idempotency & Replay Protection (JTI Unique Constraint)',
        replayBlocked,
        replayBlocked
          ? 'PostgreSQL unique constraint on qr_token_jti successfully rejected duplicate QR scan'
          : 'Duplicate QR token JTI was allowed',
        evidence
      );
    } catch (e) {
      record(
        3,
        'Gate Movement Idempotency & Replay Protection',
        false,
        e.message
      );
    }

    // =========================================================================
    // INVARIANT 4: Hostel-Wide Meal Redemption Uniqueness (Unique Index)
    // =========================================================================
    try {
      let duplicateBlocked = false;
      let evidence = '';

      try {
        await prisma.$transaction(async (tx) => {
          const testDate = '2026-11-25';
          const mealType = 'BREAKFAST';

          // First redemption
          await tx.$executeRaw`
            INSERT INTO "meal_redemptions" (
              "id", "student_id", "hostel_id", "mess_facility_id", "meal_schedule_id",
              "meal_date", "meal_type", "verification_method", "recorded_by_user_id",
              "idempotency_key", "created_at"
            ) VALUES (
              gen_random_uuid(), ${student.id}::uuid, ${hostel.id}::uuid, ${messFacility.id}::uuid,
              ${mealSchedule.id}::uuid, ${testDate}::date, ${mealType}::"MealType", 'PRINTED_QR',
              ${wardenUser.id}::uuid, ${'IDEMP-' + crypto.randomUUID()}, NOW()
            );
          `;

          // Second redemption attempt for same student, same date, same meal -> Must fail
          await tx.$executeRaw`
            INSERT INTO "meal_redemptions" (
              "id", "student_id", "hostel_id", "mess_facility_id", "meal_schedule_id",
              "meal_date", "meal_type", "verification_method", "recorded_by_user_id",
              "idempotency_key", "created_at"
            ) VALUES (
              gen_random_uuid(), ${student.id}::uuid, ${hostel.id}::uuid, ${messFacility.id}::uuid,
              ${mealSchedule.id}::uuid, ${testDate}::date, ${mealType}::"MealType", 'PRINTED_QR',
              ${wardenUser.id}::uuid, ${'IDEMP-' + crypto.randomUUID()}, NOW()
            );
          `;
        });
      } catch (err) {
        if (
          (err.message.includes('meal_redemptions') ||
            err.message.includes('student_id')) &&
          (err.message.includes('already exists') ||
            err.message.includes('23505') ||
            err.message.includes('unique'))
        ) {
          duplicateBlocked = true;
          evidence =
            'unique_student_hostel_wide_meal_redemption index enforced';
        }
      }

      record(
        4,
        'Hostel-Wide Meal Redemption Uniqueness (Per Student/Date/Meal)',
        duplicateBlocked,
        duplicateBlocked
          ? 'PostgreSQL unique index unique_student_hostel_wide_meal_redemption strictly prevented double dining'
          : 'Duplicate meal redemption for same student/date/meal was allowed',
        evidence
      );
    } catch (e) {
      record(4, 'Hostel-Wide Meal Redemption Uniqueness', false, e.message);
    }

    // =========================================================================
    // INVARIANT 5: Trusted Hostel Allocation & Mess Facility Consistency (Trigger)
    // =========================================================================
    try {
      let unauthorizedBlocked = false;
      let evidence = '';

      try {
        await prisma.$transaction(async (tx) => {
          const foreignHostelId = crypto.randomUUID();
          const foreignFacilityId = crypto.randomUUID();

          await tx.$executeRaw`
            INSERT INTO "hostels" ("id", "code", "name", "gender_designation", "updated_at")
            VALUES (${foreignHostelId}::uuid, ${'F-' + foreignHostelId.slice(0, 6)}, 'Foreign Non-Allocated Hostel', 'COED', NOW());
          `;
          await tx.$executeRaw`
            INSERT INTO "mess_facilities" ("id", "hostel_id", "code", "name", "capacity", "is_active", "updated_at")
            VALUES (${foreignFacilityId}::uuid, ${foreignHostelId}::uuid, 'F-HALL', 'Foreign Dining Hall', 100, true, NOW());
          `;

          // Attempt meal redemption at the foreign facility where student is NOT allocated -> Must fail
          await tx.$executeRaw`
            INSERT INTO "meal_redemptions" (
              "id", "student_id", "hostel_id", "mess_facility_id", "meal_schedule_id",
              "meal_date", "meal_type", "verification_method", "recorded_by_user_id",
              "idempotency_key", "created_at"
            ) VALUES (
              gen_random_uuid(), ${student.id}::uuid, ${foreignHostelId}::uuid, ${foreignFacilityId}::uuid,
              ${mealSchedule.id}::uuid, '2026-11-26'::date, 'BREAKFAST'::"MealType", 'PRINTED_QR',
              ${wardenUser.id}::uuid, ${'IDEMP-' + crypto.randomUUID()}, NOW()
            );
          `;
        });
      } catch (err) {
        if (
          err.message.includes('Meal redemption authorization rejected') &&
          err.message.includes('belongs to hostel')
        ) {
          unauthorizedBlocked = true;
          evidence = err.message.split('\n')[0];
        }
      }

      record(
        5,
        'Trusted Hostel Allocation & Mess Facility Consistency (Trigger)',
        unauthorizedBlocked,
        unauthorizedBlocked
          ? 'trg_verify_meal_redemption_hostel_authorization prevented redemption at unauthorized hostel facility'
          : 'Redemption at unauthorized foreign hostel facility succeeded',
        evidence
      );
    } catch (e) {
      record(
        5,
        'Trusted Hostel Allocation & Mess Facility Consistency',
        false,
        e.message
      );
    }

    // =========================================================================
    // INVARIANT 6: Concurrent Meal Redemption Protection (Live Parallel Transactions)
    // =========================================================================
    try {
      const clientA = new PrismaClient();
      const clientB = new PrismaClient();
      const concurrentDate = '2026-12-25';
      const concurrentMeal = 'BREAKFAST';

      let successCount = 0;
      let rejectCount = 0;
      let rejectionError = '';

      const tryRedeem = async (client, tag) => {
        try {
          await client.$executeRaw`
            INSERT INTO "meal_redemptions" (
              "id", "student_id", "hostel_id", "mess_facility_id", "meal_schedule_id",
              "meal_date", "meal_type", "verification_method", "recorded_by_user_id",
              "idempotency_key", "created_at"
            ) VALUES (
              gen_random_uuid(), ${student.id}::uuid, ${hostel.id}::uuid, ${messFacility.id}::uuid,
              ${mealSchedule.id}::uuid, ${concurrentDate}::date, ${concurrentMeal}::"MealType", 'PRINTED_QR',
              ${wardenUser.id}::uuid, ${'CONCURRENT-' + tag + '-' + crypto.randomUUID()}, NOW()
            );
          `;
          return { success: true, tag };
        } catch (err) {
          return { success: false, tag, error: err.message };
        }
      };

      // Execute simultaneously
      const [resA, resB] = await Promise.all([
        tryRedeem(clientA, 'A'),
        tryRedeem(clientB, 'B'),
      ]);

      if (resA.success) successCount++;
      else {
        rejectCount++;
        rejectionError = resA.error;
      }

      if (resB.success) successCount++;
      else {
        rejectCount++;
        rejectionError = resB.error;
      }

      // Cleanup test redemption
      await prisma.$executeRaw`
        DELETE FROM "meal_redemptions"
        WHERE "student_id" = ${student.id}::uuid AND "meal_date" = ${concurrentDate}::date;
      `;

      await clientA.$disconnect();
      await clientB.$disconnect();

      const passed = successCount === 1 && rejectCount === 1;
      record(
        6,
        'Concurrent Meal Redemption Race-Condition Protection',
        passed,
        passed
          ? `Exactly 1 transaction succeeded and 1 was serialized/rejected by PostgreSQL unique constraint`
          : `Unexpected race outcome: ${successCount} succeeded, ${rejectCount} rejected`,
        `Rejection: ${rejectionError ? rejectionError.split('\n')[0] : 'None'}`
      );
    } catch (e) {
      record(
        6,
        'Concurrent Meal Redemption Race-Condition Protection',
        false,
        e.message
      );
    }

    // =========================================================================
    // INVARIANT 7: Double-Entry Ledger Balancing (Sum Debits == Sum Credits)
    // =========================================================================
    try {
      let balanceBlocked = false;
      let evidence = '';

      try {
        await prisma.$transaction(async (tx) => {
          const txnId = crypto.randomUUID();

          // Create transaction
          await tx.$executeRaw`
            INSERT INTO "financial_transactions" (
              "id", "transaction_reference", "transaction_type", "status", "narration",
              "created_by_user_id", "idempotency_key", "updated_at"
            ) VALUES (
              ${txnId}::uuid, ${'FT-UNBAL-' + txnId.slice(0, 8)}, 'HOSTEL_FEE', 'PENDING',
              'Unbalanced test transaction', ${wardenUser.id}::uuid, ${'IDEMP-' + crypto.randomUUID()}, NOW()
            );
          `;

          // Insert unbalanced ledger entry
          await tx.$executeRaw`
            INSERT INTO "ledger_entries" (
              "id", "transaction_id", "account_id", "entry_direction", "amount", "narration"
            ) VALUES (
              gen_random_uuid(), ${txnId}::uuid, ${generalAccount.id}::uuid, 'DEBIT'::"EntryDirection", 500.00, 'Unbalanced debit'
            );
          `;

          // Attempt to transition status to POSTED (must fail zero-sum balance trigger)
          await tx.$executeRaw`
            UPDATE "financial_transactions" SET "status" = 'POSTED' WHERE "id" = ${txnId}::uuid;
          `;
        });
      } catch (err) {
        if (
          err.message.includes('Double-entry integrity violation') ||
          err.message.includes('fewer than 2 ledger entries') ||
          err.message.includes('unbalanced debits and credits')
        ) {
          balanceBlocked = true;
          evidence = err.message.split('\n')[0];
        }
      }

      record(
        7,
        'Double-Entry Ledger Balancing (Zero-Sum Invariant Trigger)',
        balanceBlocked,
        balanceBlocked
          ? 'trg_verify_financial_transaction_posting strictly rejected posting unbalanced transaction'
          : 'Unbalanced financial transaction was posted unexpectedly',
        evidence
      );
    } catch (e) {
      record(7, 'Double-Entry Ledger Balancing', false, e.message);
    }

    // =========================================================================
    // INVARIANT 8: Posted Ledger Entry Immutability (Mutation Prevention Trigger)
    // =========================================================================
    try {
      let updateBlocked = false;
      let deleteBlocked = false;
      let evidence = [];

      // Sub-check A: UPDATE immutability
      try {
        await prisma.$transaction(async (tx) => {
          const txnId = crypto.randomUUID();
          const entryId = crypto.randomUUID();

          await tx.$executeRaw`
            INSERT INTO "financial_transactions" (
              "id", "transaction_reference", "transaction_type", "status", "narration",
              "created_by_user_id", "idempotency_key", "updated_at"
            ) VALUES (
              ${txnId}::uuid, ${'FT-BAL-' + txnId.slice(0, 8)}, 'HOSTEL_FEE', 'PENDING',
              'Balanced test transaction', ${wardenUser.id}::uuid, ${'IDEMP-' + crypto.randomUUID()}, NOW()
            );
          `;

          await tx.$executeRaw`
            INSERT INTO "ledger_entries" ("id", "transaction_id", "account_id", "entry_direction", "amount", "narration")
            VALUES (${entryId}::uuid, ${txnId}::uuid, ${generalAccount.id}::uuid, 'DEBIT'::"EntryDirection", 100.00, 'Entry 1');
          `;
          await tx.$executeRaw`
            INSERT INTO "ledger_entries" ("id", "transaction_id", "account_id", "entry_direction", "amount", "narration")
            VALUES (gen_random_uuid(), ${txnId}::uuid, ${generalAccount.id}::uuid, 'CREDIT'::"EntryDirection", 100.00, 'Entry 2');
          `;

          await tx.$executeRaw`
            UPDATE "financial_transactions" SET "status" = 'POSTED' WHERE "id" = ${txnId}::uuid;
          `;

          // This UPDATE must fail
          await tx.$executeRaw`UPDATE "ledger_entries" SET "amount" = 999.00 WHERE "id" = ${entryId}::uuid;`;
        });
      } catch (err) {
        if (err.message.includes('Financial ledger immutability violation')) {
          updateBlocked = true;
          evidence.push('UPDATE blocked by trg_prevent_ledger_entry_mutation');
        }
      }

      // Sub-check B: DELETE immutability
      try {
        await prisma.$transaction(async (tx) => {
          const txnId = crypto.randomUUID();
          const entryId = crypto.randomUUID();

          await tx.$executeRaw`
            INSERT INTO "financial_transactions" (
              "id", "transaction_reference", "transaction_type", "status", "narration",
              "created_by_user_id", "idempotency_key", "updated_at"
            ) VALUES (
              ${txnId}::uuid, ${'FT-BAL2-' + txnId.slice(0, 8)}, 'HOSTEL_FEE', 'PENDING',
              'Balanced test transaction 2', ${wardenUser.id}::uuid, ${'IDEMP-' + crypto.randomUUID()}, NOW()
            );
          `;

          await tx.$executeRaw`
            INSERT INTO "ledger_entries" ("id", "transaction_id", "account_id", "entry_direction", "amount", "narration")
            VALUES (${entryId}::uuid, ${txnId}::uuid, ${generalAccount.id}::uuid, 'DEBIT'::"EntryDirection", 100.00, 'Entry 1');
          `;
          await tx.$executeRaw`
            INSERT INTO "ledger_entries" ("id", "transaction_id", "account_id", "entry_direction", "amount", "narration")
            VALUES (gen_random_uuid(), ${txnId}::uuid, ${generalAccount.id}::uuid, 'CREDIT'::"EntryDirection", 100.00, 'Entry 2');
          `;

          await tx.$executeRaw`
            UPDATE "financial_transactions" SET "status" = 'POSTED' WHERE "id" = ${txnId}::uuid;
          `;

          // This DELETE must fail
          await tx.$executeRaw`DELETE FROM "ledger_entries" WHERE "id" = ${entryId}::uuid;`;
        });
      } catch (err) {
        if (err.message.includes('Financial ledger immutability violation')) {
          deleteBlocked = true;
          evidence.push('DELETE blocked by trg_prevent_ledger_entry_mutation');
        }
      }

      const passed = updateBlocked && deleteBlocked;
      record(
        8,
        'Posted Ledger Entry Immutability (Mutation Prevention Trigger)',
        passed,
        passed
          ? 'trg_prevent_ledger_entry_mutation prevented both UPDATE and DELETE of POSTED ledger entries'
          : `Update blocked: ${updateBlocked}, Delete blocked: ${deleteBlocked}`,
        evidence.join('; ')
      );
    } catch (e) {
      record(8, 'Posted Ledger Entry Immutability', false, e.message);
    }

    // =========================================================================
    // INVARIANT 9: Payment Allocation & Refund Integrity (Triggers & Constraints)
    // =========================================================================
    try {
      let overAllocBlocked = false;
      let overRefundBlocked = false;
      let evidence = [];

      // Sub-check A: Over-allocation
      try {
        await prisma.$transaction(async (tx) => {
          const paymentId = crypto.randomUUID();
          const payAmount = 500.0;

          await tx.$executeRaw`
            INSERT INTO "payments" (
              "id", "payment_reference", "student_id", "student_financial_account_id",
              "amount", "refunded_amount", "currency", "payment_method", "status",
              "idempotency_key", "updated_at"
            ) VALUES (
              ${paymentId}::uuid, ${'PAY-' + paymentId.slice(0, 8)}, ${student.id}::uuid,
              ${studentFinAccount.id}::uuid, ${payAmount}, 0.00, 'INR', 'UPI'::"PaymentMethod", 'SUCCESS'::"PaymentStatus",
              ${'IDEMP-' + crypto.randomUUID()}, NOW()
            );
          `;

          // Allocate 600.00 on a 500.00 payment -> Must fail
          await tx.$executeRaw`
            INSERT INTO "payment_allocations" (
              "id", "payment_id", "obligation_type", "allocated_amount", "status"
            ) VALUES (
              gen_random_uuid(), ${paymentId}::uuid, 'FINE'::"FinancialObligationType", 600.00, 'ALLOCATED'::"PaymentAllocationStatus"
            );
          `;
        });
      } catch (err) {
        if (
          err.message.includes('Payment allocation violation') &&
          (err.message.includes('exceeds') ||
            err.message.includes('unrefunded'))
        ) {
          overAllocBlocked = true;
          evidence.push(
            'Over-allocation blocked by trg_verify_payment_allocation'
          );
        }
      }

      // Sub-check B: Over-refund
      try {
        await prisma.$transaction(async (tx) => {
          const paymentId = crypto.randomUUID();
          const payAmount = 500.0;

          await tx.$executeRaw`
            INSERT INTO "payments" (
              "id", "payment_reference", "student_id", "student_financial_account_id",
              "amount", "refunded_amount", "currency", "payment_method", "status",
              "idempotency_key", "updated_at"
            ) VALUES (
              ${paymentId}::uuid, ${'PAY-' + paymentId.slice(0, 8)}, ${student.id}::uuid,
              ${studentFinAccount.id}::uuid, ${payAmount}, 0.00, 'INR', 'UPI'::"PaymentMethod", 'SUCCESS'::"PaymentStatus",
              ${'IDEMP-' + crypto.randomUUID()}, NOW()
            );
          `;

          // Refund 600.00 on a 500.00 payment -> Must fail
          await tx.$executeRaw`
            UPDATE "payments" SET "refunded_amount" = 600.00 WHERE "id" = ${paymentId}::uuid;
          `;
        });
      } catch (err) {
        if (
          err.message.includes('chk_payments_refunded_amount_valid') ||
          err.message.includes('Payment refund violation') ||
          err.message.includes('trg_verify_payment_refund') ||
          err.message.includes('check constraint')
        ) {
          overRefundBlocked = true;
          evidence.push(
            'Over-refund blocked by trg_verify_payment_refund / chk_payments_refunded_amount_valid'
          );
        }
      }

      const passed = overAllocBlocked && overRefundBlocked;
      record(
        9,
        'Payment Allocation & Refund Integrity (Trigger & Check Constraints)',
        passed,
        passed
          ? 'trg_verify_payment_allocation and chk_payments_refunded_amount_valid enforced limits'
          : `Over-allocation blocked: ${overAllocBlocked}, Over-refund blocked: ${overRefundBlocked}`,
        evidence.join('; ')
      );
    } catch (e) {
      record(9, 'Payment Allocation & Refund Integrity', false, e.message);
    }

    // =========================================================================
    // INVARIANT 10: Audit Log UPDATE / DELETE Immutability (Row-Level Triggers)
    // =========================================================================
    try {
      let updateBlocked = false;
      let deleteBlocked = false;
      let evidence = [];

      // Sub-check A: UPDATE
      try {
        await prisma.$transaction(async (tx) => {
          const auditId = crypto.randomUUID();

          await tx.$executeRaw`
            INSERT INTO "audit_logs" (
              "id", "actor_user_id", "actor_identity_snapshot", "actor_role_snapshot",
              "action_category", "action_name", "target_entity_type", "target_entity_id",
              "performed_at"
            ) VALUES (
              ${auditId}::uuid, ${wardenUser.id}::uuid, ${wardenUser.email}, 'WARDEN',
              'SYSTEM'::"AuditActionCategory", 'TEST_AUDIT_LOG_IMMUTABILITY', 'System', gen_random_uuid(), NOW()
            );
          `;

          // This UPDATE must fail
          await tx.$executeRaw`UPDATE "audit_logs" SET "action_name" = 'TAMPERED' WHERE "id" = ${auditId}::uuid;`;
        });
      } catch (err) {
        if (
          err.message.includes(
            'audit_logs records are strictly append-only and cannot be modified'
          ) ||
          err.message.includes('chk_audit_logs_append_only')
        ) {
          updateBlocked = true;
          evidence.push('UPDATE blocked by trg_prevent_audit_logs_update');
        }
      }

      // Sub-check B: DELETE
      try {
        await prisma.$transaction(async (tx) => {
          const auditId = crypto.randomUUID();

          await tx.$executeRaw`
            INSERT INTO "audit_logs" (
              "id", "actor_user_id", "actor_identity_snapshot", "actor_role_snapshot",
              "action_category", "action_name", "target_entity_type", "target_entity_id",
              "performed_at"
            ) VALUES (
              ${auditId}::uuid, ${wardenUser.id}::uuid, ${wardenUser.email}, 'WARDEN',
              'SYSTEM'::"AuditActionCategory", 'TEST_AUDIT_LOG_IMMUTABILITY', 'System', gen_random_uuid(), NOW()
            );
          `;

          // This DELETE must fail
          await tx.$executeRaw`DELETE FROM "audit_logs" WHERE "id" = ${auditId}::uuid;`;
        });
      } catch (err) {
        if (
          err.message.includes(
            'audit_logs records are strictly append-only and cannot be deleted'
          ) ||
          err.message.includes('chk_audit_logs_append_only')
        ) {
          deleteBlocked = true;
          evidence.push('DELETE blocked by trg_prevent_audit_logs_delete');
        }
      }

      const passed = updateBlocked && deleteBlocked;
      record(
        10,
        'Audit Log UPDATE / DELETE Immutability (Row-Level Triggers)',
        passed,
        passed
          ? 'trg_prevent_audit_logs_update & trg_prevent_audit_logs_delete strictly prevented row mutation'
          : `Update blocked: ${updateBlocked}, Delete blocked: ${deleteBlocked}`,
        evidence.join('; ')
      );
    } catch (e) {
      record(10, 'Audit Log UPDATE / DELETE Immutability', false, e.message);
    }

    // =========================================================================
    // INVARIANT 11: Audit Log TRUNCATE Protection (Statement-Level Trigger)
    // =========================================================================
    try {
      let truncateBlocked = false;
      let evidence = '';

      try {
        await prisma.$transaction(async (tx) => {
          await tx.$executeRaw`TRUNCATE TABLE "audit_logs";`;
        });
      } catch (err) {
        if (
          err.message.includes(
            'audit_logs table is strictly append-only; TRUNCATE operations are forbidden'
          ) ||
          err.message.includes('chk_audit_logs_append_only')
        ) {
          truncateBlocked = true;
          evidence = err.message.split('\n')[0];
        }
      }

      record(
        11,
        'Audit Log TRUNCATE Protection (Statement-Level Trigger)',
        truncateBlocked,
        truncateBlocked
          ? 'trg_prevent_audit_logs_truncate rejected table truncation via statement-level trigger'
          : 'TRUNCATE TABLE audit_logs succeeded unexpectedly',
        evidence
      );
    } catch (e) {
      record(11, 'Audit Log TRUNCATE Protection', false, e.message);
    }

    // =========================================================================
    // SUMMARY
    // =========================================================================
    console.log(
      '\n================================================================'
    );
    const passedCount = results.filter((r) => r.passed).length;
    console.log(`TOTAL CANONICAL INVARIANT TESTS : ${results.length}`);
    console.log(`PASSED                          : ${passedCount}`);
    console.log(
      `FAILED                          : ${results.length - passedCount}`
    );
    console.log(
      '================================================================'
    );

    if (passedCount !== results.length) {
      process.exitCode = 1;
    }
  } catch (err) {
    console.error('Test runner fatal error:', err);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

main();
