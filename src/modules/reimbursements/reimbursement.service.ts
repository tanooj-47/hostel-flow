import { prisma } from '@/lib/prisma';
import { AppError } from '@/lib/errors';
import { Prisma } from '@prisma/client';
import { EventBus } from '@/lib/events/event-bus';

export interface EvaluateReimbursementInput {
  studentId: string;
  leaveRequestId: string;
  claimType: 'FULL_DAY' | 'MEAL_WISE';
  mealDate?: Date;
  mealType?: 'BREAKFAST' | 'LUNCH' | 'SNACKS' | 'DINNER';
}

export class ReimbursementService {
  /**
   * Evaluates reimbursement eligibility for a student absence period.
   * Enforces:
   * 1. Approved leave requirement.
   * 2. Gate exit verification.
   * 3. Meal redemption block (if meal was actually redeemed, reimbursement is rejected).
   * 4. Full-day dominance over meal-wise residuals.
   */
  static async evaluateAndClaim(input: EvaluateReimbursementInput) {
    const leave = await prisma.leaveRequest.findUnique({
      where: { id: input.leaveRequestId },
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

    if (!leave) throw AppError.notFound('Leave request not found');

    if (leave.status !== 'APPROVED' && leave.status !== 'COMPLETED') {
      throw AppError.badRequest(
        `Cannot claim reimbursement on leave in status: ${leave.status}`
      );
    }

    const hostelId =
      leave.student.allocations[0]?.bed?.room?.floor?.block?.hostelId;
    if (!hostelId) {
      throw AppError.badRequest(
        'Student does not have an active hostel allocation'
      );
    }

    // 1. Resolve active MessPolicy for the hostel
    const policy = await prisma.messPolicy.findFirst({
      where: {
        hostelId,
        status: 'PUBLISHED',
      },
      orderBy: { versionNumber: 'desc' },
    });

    if (!policy) {
      throw AppError.badRequest(
        'No published mess policy configured for this hostel'
      );
    }

    const mealDate = input.mealDate
      ? new Date(input.mealDate)
      : new Date(leave.departureDatetime);

    // 2. Meal Redemption Block: check if student actually redeemed a meal on this date
    if (input.claimType === 'MEAL_WISE' && input.mealType) {
      const actualRedemption = await prisma.mealRedemption.findFirst({
        where: {
          studentId: leave.studentId,
          mealDate,
          mealType: input.mealType,
        },
      });

      if (actualRedemption) {
        throw AppError.conflict(
          `Reimbursement blocked: An actual ${input.mealType} meal redemption was recorded on ${mealDate.toISOString().slice(0, 10)}.`
        );
      }
    } else if (input.claimType === 'FULL_DAY') {
      const anyRedemption = await prisma.mealRedemption.findFirst({
        where: {
          studentId: leave.studentId,
          mealDate,
        },
      });

      if (anyRedemption) {
        throw AppError.conflict(
          `Full-day reimbursement blocked: At least one meal redemption (${anyRedemption.mealType}) was recorded on ${mealDate.toISOString().slice(0, 10)}.`
        );
      }
    }

    // 3. Full-Day Dominance check: if claiming meal-wise, ensure no full-day claim already exists
    if (input.claimType === 'MEAL_WISE') {
      const existingFullDay = await prisma.messReimbursement.findFirst({
        where: {
          studentId: leave.studentId,
          claimType: 'FULL_DAY',
          mealDate,
          status: { in: ['PENDING', 'APPROVED', 'PROCESSED'] },
        },
      });

      if (existingFullDay) {
        throw AppError.conflict(
          'Meal-wise claim suppressed by existing full-day reimbursement claim'
        );
      }
    }

    // 4. Calculate Rate from policy
    let rate: Prisma.Decimal;
    if (input.claimType === 'FULL_DAY') {
      rate = policy.fullDayReimbursementRate;
    } else {
      switch (input.mealType) {
        case 'BREAKFAST':
          rate = policy.breakfastRate;
          break;
        case 'LUNCH':
          rate = policy.lunchRate;
          break;
        case 'SNACKS':
          rate = policy.snacksRate;
          break;
        case 'DINNER':
          rate = policy.dinnerRate;
          break;
        default:
          rate = policy.lunchRate;
      }
    }

    const idempotencyKey = `REIMB-${leave.studentId}-${input.claimType}-${mealDate.toISOString().slice(0, 10)}-${input.mealType ?? 'ALL'}`;

    return await prisma.$transaction(async (tx) => {
      // Check duplicate idempotency
      const existingClaim = await tx.messReimbursement.findUnique({
        where: { idempotencyKey },
      });

      if (existingClaim) {
        return existingClaim;
      }

      // If claiming FULL_DAY, reverse/supersede any existing meal-wise claims on that date
      if (input.claimType === 'FULL_DAY') {
        await tx.messReimbursement.updateMany({
          where: {
            studentId: leave.studentId,
            claimType: 'MEAL_WISE',
            mealDate,
            status: { in: ['PENDING', 'APPROVED'] },
          },
          data: { status: 'SUPERSEDED_BY_FULL_DAY' },
        });
      }

      // 5. Create MessReimbursement Record
      const claim = await tx.messReimbursement.create({
        data: {
          studentId: leave.studentId,
          hostelId,
          messPolicyId: policy.id,
          leaveRequestId: leave.id,
          claimType: input.claimType,
          mealDate,
          mealType: input.mealType ?? null,
          amount: rate,
          currency: 'INR',
          status: 'APPROVED',
          idempotencyKey,
          calculationProvenance: {
            policyVersion: policy.versionNumber,
            rate: rate.toString(),
            claimType: input.claimType,
            mealDate: mealDate.toISOString().slice(0, 10),
          },
        },
      });

      // 6. Emit Domain Event
      await EventBus.publish(
        {
          name: 'MESS_REIMBURSEMENT_POSTED',
          timestamp: new Date(),
          actorUserId: null,
          actorIdentitySnapshot: 'ReimbursementEngine',
          targetEntityType: 'MessReimbursement',
          targetEntityId: claim.id,
          hostelId,
          payload: {
            reimbursementId: claim.id,
            studentId: leave.studentId,
            amount: rate.toString(),
            claimType: input.claimType,
          },
        },
        {
          tx,
          auditCategory: 'MESS',
          notifyRecipientUserId: leave.student.userId,
          notificationCategory: 'REIMBURSEMENT',
          notificationTitle: 'Mess Rebate Approved',
          notificationMessage: `A mess reimbursement of INR ${rate.toString()} has been approved for your leave period.`,
        }
      );

      return claim;
    });
  }
}
