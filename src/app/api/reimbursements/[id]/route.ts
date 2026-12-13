import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireRole } from '@/lib/authorization/guards';
import { resolveAuthorizedMessScope } from '@/lib/authorization/mess-scope';
import { prisma } from '@/lib/prisma';
import { AppError, formatErrorResponse } from '@/lib/errors';
import { EventBus } from '@/lib/events/event-bus';

const reviewSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  remarks: z
    .string()
    .trim()
    .min(3, 'Please provide a decision reason')
    .max(500),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireRole(request, [
      'MESS_ADMIN',
      'HOSTEL_ADMIN',
      'SUPER_ADMIN',
    ]);
    const { id } = await context.params;
    const body = await request.json();
    const parsed = reviewSchema.parse(body);

    const existing = await prisma.messReimbursement.findUnique({
      where: { id },
      include: {
        student: { select: { id: true, userId: true, rollNumber: true } },
      },
    });
    if (!existing) {
      throw AppError.notFound('Reimbursement claim not found');
    }

    // Enforce hostel scope for MESS_ADMIN / HOSTEL_ADMIN
    await resolveAuthorizedMessScope(user, existing.hostelId);

    if (
      existing.status === 'SUPERSEDED_BY_FULL_DAY' ||
      existing.status === 'VOIDED'
    ) {
      throw AppError.conflict(
        `Cannot review reimbursement in status ${existing.status}`
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      const prevAmt = Number(existing.amount);
      const nextAmt = parsed.decision === 'REJECTED' ? 0 : prevAmt;
      const prevProv =
        existing.calculationProvenance &&
        typeof existing.calculationProvenance === 'object'
          ? (existing.calculationProvenance as Record<string, unknown>)
          : {};

      const rec = await tx.messReimbursement.update({
        where: { id },
        data: {
          status: parsed.decision,
          calculationProvenance: {
            ...prevProv,
            reviewDecision: parsed.decision,
            reviewRemarks: parsed.remarks,
            reviewedByUserId: user.id,
            reviewedAt: new Date().toISOString(),
          },
        },
        include: {
          student: {
            select: {
              id: true,
              rollNumber: true,
              user: { select: { fullName: true, email: true } },
            },
          },
          hostel: { select: { id: true, name: true, code: true } },
        },
      });

      await tx.reimbursementAdjustment.create({
        data: {
          reimbursementId: rec.id,
          adjustedByUserId: user.id,
          adjustmentType: 'ADMINISTRATIVE_OVERRIDE',
          previousAmount: prevAmt,
          adjustedAmount: nextAmt,
          netAdjustmentDelta: nextAmt - prevAmt,
          reason: parsed.remarks,
          idempotencyKey: `ADJ-REVIEW-${rec.id}-${Date.now()}`,
        },
      });

      await EventBus.publish(
        {
          name: 'MESS_REIMBURSEMENT_POSTED',
          timestamp: new Date(),
          actorUserId: user.id,
          actorIdentitySnapshot: user.email,
          targetEntityType: 'MessReimbursement',
          targetEntityId: rec.id,
          hostelId: rec.hostelId,
          payload: {
            decision: parsed.decision,
            amount: rec.amount.toString(),
            remarks: parsed.remarks,
          },
        },
        {
          tx,
          auditCategory: 'MESS',
          notifyRecipientUserId: existing.student.userId,
          notificationCategory: 'REIMBURSEMENT',
          notificationTitle: `Mess Reimbursement ${parsed.decision}`,
          notificationMessage: `Claim of ₹${rec.amount.toString()} (${rec.claimType}) was ${parsed.decision.toLowerCase()}: ${parsed.remarks}`,
        }
      );

      return rec;
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
