import { prisma } from '@/lib/prisma';
import { AppError } from '@/lib/errors';
import { StudentLockManager } from '@/lib/locking';
import { EventBus } from '@/lib/events/event-bus';
import { sha256Hex } from '@/lib/crypto/qr-crypto';
import {
  getLocalTimeString,
  getLocalDateString,
  isTimeInWindow,
} from '@/lib/time/timezone';

export interface RequestMessCredentialInput {
  studentId: string;
  academicSession: string;
}

export interface RedeemMealInput {
  credentialToken: string; // Plain token from QR card
  messFacilityId: string;
  mealType: 'BREAKFAST' | 'LUNCH' | 'SNACKS' | 'DINNER';
  mealDate?: Date; // Defaults to today in Asia/Kolkata
  scanTime?: Date;
  actorUserId: string; // Mess staff
}

export class MessService {
  /**
   * Requests or replaces a printed Mess ID QR credential.
   */
  static async requestMessCredential(input: RequestMessCredentialInput) {
    const student = await prisma.student.findUnique({
      where: { id: input.studentId },
      include: { user: true },
    });

    if (!student || student.user.accountStatus !== 'ACTIVE') {
      throw AppError.forbidden('Student profile is inactive');
    }

    // Generate opaque random identifier and secure token hash (no PII or student roll numbers embedded)
    const credentialIdentifier = `MID-${crypto.randomUUID().replace(/-/g, '').slice(0, 16).toUpperCase()}`;
    const rawToken = crypto.randomUUID();
    const tokenHash = sha256Hex(rawToken);

    return await prisma.$transaction(async (tx) => {
      // Invalidate existing active credentials
      await tx.messIdCredential.updateMany({
        where: {
          studentId: student.id,
          status: { in: ['REQUESTED', 'APPROVED', 'ISSUED'] },
        },
        data: {
          status: 'REPLACED',
          revokedAt: new Date(),
          revocationReason: 'Replaced by new credential request',
        },
      });

      // Create new credential in APPROVED status (ready for printing/use)
      const credential = await tx.messIdCredential.create({
        data: {
          studentId: student.id,
          credentialIdentifier,
          tokenHash,
          academicSession: input.academicSession,
          status: 'APPROVED',
          issueDate: new Date(),
        },
      });

      return {
        credentialId: credential.id,
        credentialIdentifier: credential.credentialIdentifier,
        rawToken, // Provided once to student for printing QR
        studentName: student.user.fullName,
        rollNumber: student.rollNumber,
      };
    });
  }

  /**
   * Scanner endpoint: Redeems a meal for a student at a mess facility.
   *
   * NON-NEGOTIABLE HOSTEL-WIDE INTEGRITY:
   * A student may redeem a meal type at most once per meal date across all facilities in their assigned hostel.
   * Enforced via 64-bit advisory locking on studentId + DB unique constraint + MealRedemption.hostel_id snapshot.
   */
  static async redeemMeal(input: RedeemMealInput) {
    const scanDate = input.scanTime ?? new Date();
    const tokenHash = sha256Hex(input.credentialToken);

    // 1. Resolve credential
    const credential = await prisma.messIdCredential.findFirst({
      where: {
        OR: [{ tokenHash }, { credentialIdentifier: input.credentialToken }],
        status: { in: ['APPROVED', 'ISSUED'] },
      },
      include: {
        student: {
          include: {
            user: true,
            allocations: {
              where: { allocationStatus: 'ACTIVE' },
              include: {
                bed: {
                  include: {
                    room: { include: { floor: { include: { block: true } } } },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!credential) {
      throw AppError.unauthorized(
        'Invalid, expired or revoked Mess ID credential'
      );
    }

    const student = credential.student;
    if (student.user.accountStatus !== 'ACTIVE') {
      throw AppError.forbidden('Student profile is inactive');
    }

    // 2. Resolve student assigned hostel
    const assignedHostelId =
      student.allocations[0]?.bed?.room?.floor?.block?.hostelId;
    if (!assignedHostelId) {
      throw AppError.badRequest(
        'Student does not have an active hostel allocation'
      );
    }

    // 3. Resolve facility and verify it belongs to the student's assigned hostel
    const facility = await prisma.messFacility.findUnique({
      where: { id: input.messFacilityId },
      include: { hostel: true },
    });

    if (!facility || !facility.isActive) {
      throw AppError.notFound('Mess facility is inactive or not found');
    }

    if (facility.hostelId !== assignedHostelId) {
      throw AppError.forbidden(
        `Cross-hostel redemption rejected: Student belongs to hostel ${assignedHostelId}, but facility belongs to ${facility.hostelId}`
      );
    }

    // 4. Resolve meal date in Asia/Kolkata
    const targetMealDate = input.mealDate
      ? new Date(input.mealDate)
      : new Date(getLocalDateString(scanDate));

    // 5. Validate Serving Schedule Window
    const currentTimeStr = getLocalTimeString(scanDate);
    const schedule = await prisma.mealSchedule.findFirst({
      where: {
        messFacilityId: facility.id,
        mealType: input.mealType,
        isActive: true,
      },
    });

    if (schedule) {
      const isWindowValid = isTimeInWindow(
        currentTimeStr,
        schedule.startTime,
        schedule.endTime,
        schedule.lateComerGraceMinutes
      );
      if (!isWindowValid) {
        throw AppError.badRequest(
          `Meal ${input.mealType} is not currently serving. Serving window is ${schedule.startTime} - ${schedule.endTime} (+${schedule.lateComerGraceMinutes}m grace). Current time: ${currentTimeStr}`
        );
      }
    }

    // 6. Transactional Redemption with Student Advisory Lock
    return await prisma.$transaction(async (tx) => {
      // Acquire 64-bit transaction advisory lock
      await StudentLockManager.acquireStudentLock(tx, student.id);

      // Check if ALREADY redeemed across ANY facility in this hostel for this meal date & meal type
      const existingRedemption = await tx.mealRedemption.findFirst({
        where: {
          studentId: student.id,
          hostelId: assignedHostelId,
          mealDate: targetMealDate,
          mealType: input.mealType,
        },
        include: {
          messFacility: { select: { name: true } },
        },
      });

      if (existingRedemption) {
        throw AppError.conflict(
          `Duplicate redemption rejected: ${input.mealType} has already been collected by ${student.user.fullName} today at ${existingRedemption.messFacility?.name ?? 'another facility'}.`
        );
      }

      let activeScheduleId = schedule?.id;
      if (!activeScheduleId) {
        const fallbackSched = await tx.mealSchedule.findFirst({
          where: { messFacilityId: facility.id, mealType: input.mealType },
        });
        if (fallbackSched) {
          activeScheduleId = fallbackSched.id;
        } else {
          const createdSched = await tx.mealSchedule.create({
            data: {
              messFacilityId: facility.id,
              mealType: input.mealType,
              displayName: `${input.mealType} Service`,
              startTime: '07:00',
              endTime: '22:00',
              effectiveStartDate: new Date(),
            },
          });
          activeScheduleId = createdSched.id;
        }
      }

      const idempotencyKey = `RED-${student.id}-${assignedHostelId}-${targetMealDate.toISOString().slice(0, 10)}-${input.mealType}`;

      // Record successful meal redemption with historical hostel snapshot
      const redemption = await tx.mealRedemption.create({
        data: {
          studentId: student.id,
          hostelId: assignedHostelId,
          messFacilityId: facility.id,
          mealScheduleId: activeScheduleId,
          credentialId: credential.id,
          mealDate: targetMealDate,
          mealType: input.mealType,
          verificationMethod: 'PRINTED_QR',
          recordedByUserId: input.actorUserId,
          idempotencyKey,
        },
      });

      // Record Mess Attendance row
      await tx.messAttendance.upsert({
        where: {
          unique_student_meal_attendance: {
            studentId: student.id,
            messFacilityId: facility.id,
            mealDate: targetMealDate,
            mealType: input.mealType,
          },
        },
        update: {
          attendanceState: 'PRESENT',
          attendanceCaptureAt: scanDate,
        },
        create: {
          studentId: student.id,
          messFacilityId: facility.id,
          mealScheduleId: activeScheduleId,
          mealDate: targetMealDate,
          mealType: input.mealType,
          attendanceState: 'PRESENT',
          attendanceCaptureAt: scanDate,
        },
      });

      // Emit Domain Event & Audit
      await EventBus.publish(
        {
          name: 'MESS_REDEMPTION_LOGGED',
          timestamp: new Date(),
          actorUserId: input.actorUserId,
          actorIdentitySnapshot: `MessStaff: ${facility.name}`,
          targetEntityType: 'MealRedemption',
          targetEntityId: redemption.id,
          hostelId: assignedHostelId,
          payload: {
            redemptionId: redemption.id,
            studentId: student.id,
            studentName: student.user.fullName,
            rollNumber: student.rollNumber,
            facilityName: facility.name,
            mealType: input.mealType,
            mealDate: targetMealDate.toISOString().slice(0, 10),
          },
        },
        { tx, auditCategory: 'MESS' }
      );

      return {
        success: true,
        message: `${input.mealType} redeemed successfully`,
        redemptionId: redemption.id,
        student: {
          id: student.id,
          fullName: student.user.fullName,
          rollNumber: student.rollNumber,
        },
        facility: {
          id: facility.id,
          name: facility.name,
        },
        mealType: input.mealType,
        mealDate: targetMealDate.toISOString().slice(0, 10),
      };
    });
  }

  /**
   * Records meal opt-in or opt-out for demand forecasting and persists to mess_attendance.
   */
  static async setMealOptIn(params: {
    studentId: string;
    mealDate: Date;
    mealType: 'BREAKFAST' | 'LUNCH' | 'SNACKS' | 'DINNER';
    optedIn: boolean;
    actorUserId?: string;
  }) {
    const student = await prisma.student.findUnique({
      where: { id: params.studentId },
      include: {
        allocations: {
          where: { allocationStatus: 'ACTIVE' },
          include: {
            bed: {
              include: {
                room: { include: { floor: { include: { block: true } } } },
              },
            },
          },
        },
      },
    });

    if (!student) throw AppError.notFound('Student not found');
    const hostelId = student.allocations[0]?.bed?.room?.floor?.block?.hostelId;
    if (!hostelId) throw AppError.badRequest('No active hostel allocation');

    const facility = await prisma.messFacility.findFirst({
      where: { hostelId, isActive: true },
    });
    if (!facility) {
      throw AppError.notFound('No active mess facility found for your hostel');
    }

    const schedule = await prisma.mealSchedule.findFirst({
      where: {
        messFacilityId: facility.id,
        mealType: params.mealType,
        isActive: true,
      },
    });
    if (!schedule) {
      throw AppError.notFound(
        `No active ${params.mealType} schedule found for ${facility.name}`
      );
    }

    const normalizedDate = new Date(
      params.mealDate.toISOString().slice(0, 10) + 'T00:00:00.000Z'
    );

    const existingRedemption = await prisma.mealRedemption.findFirst({
      where: {
        studentId: student.id,
        hostelId,
        mealDate: normalizedDate,
        mealType: params.mealType,
      },
    });
    if (existingRedemption && !params.optedIn) {
      throw AppError.conflict(
        `Cannot opt out of ${params.mealType} after meal has already been redeemed`
      );
    }

    const attendance = await prisma.messAttendance.upsert({
      where: {
        unique_student_meal_attendance: {
          studentId: student.id,
          messFacilityId: facility.id,
          mealDate: normalizedDate,
          mealType: params.mealType,
        },
      },
      update: {
        attendanceState: params.optedIn ? 'EXPECTED' : 'OPTED_OUT',
        isOptedOut: !params.optedIn,
        recordedByUserId: params.actorUserId ?? null,
      },
      create: {
        studentId: student.id,
        messFacilityId: facility.id,
        mealScheduleId: schedule.id,
        mealDate: normalizedDate,
        mealType: params.mealType,
        attendanceState: params.optedIn ? 'EXPECTED' : 'OPTED_OUT',
        isOptedOut: !params.optedIn,
        captureMethod: 'MANUAL_STAFF',
        recordedByUserId: params.actorUserId ?? null,
      },
    });

    return {
      id: attendance.id,
      studentId: student.id,
      messFacilityId: facility.id,
      mealDate: normalizedDate,
      mealType: params.mealType,
      optedIn: params.optedIn,
      attendanceState: attendance.attendanceState,
      message: `Opt-${params.optedIn ? 'in' : 'out'} persisted for ${params.mealType}`,
    };
  }
}
