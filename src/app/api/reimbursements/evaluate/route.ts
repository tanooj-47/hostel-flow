import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuth } from '@/lib/authorization/guards';
import { hasRole } from '@/lib/authorization/rbac';
import { resolveAuthorizedMessScope } from '@/lib/authorization/mess-scope';
import { ReimbursementService } from '@/modules/reimbursements/reimbursement.service';
import { prisma } from '@/lib/prisma';
import { formatErrorResponse } from '@/lib/errors';

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    if (
      !hasRole(user, ['STUDENT', 'MESS_ADMIN', 'HOSTEL_ADMIN', 'SUPER_ADMIN'])
    ) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'FORBIDDEN',
            message: 'Insufficient permissions to evaluate reimbursements',
          },
        },
        { status: 403 }
      );
    }

    const body = await request.json();

    const claimSchema = z.object({
      studentId: z.string().uuid().optional(),
      leaveRequestId: z.string().uuid(),
      claimType: z.enum(['FULL_DAY', 'MEAL_WISE']),
      mealDate: z.string().optional(),
      mealType: z.enum(['BREAKFAST', 'LUNCH', 'SNACKS', 'DINNER']).optional(),
    });

    const parsed = claimSchema.parse(body);

    let targetStudentId = parsed.studentId;
    if (
      hasRole(user, ['STUDENT']) &&
      !hasRole(user, ['SUPER_ADMIN', 'MESS_ADMIN', 'HOSTEL_ADMIN'])
    ) {
      const student = await prisma.student.findUnique({
        where: { userId: user.id },
      });
      if (!student) {
        return NextResponse.json(
          {
            success: false,
            error: { code: 'FORBIDDEN', message: 'Student profile not found' },
          },
          { status: 403 }
        );
      }
      if (targetStudentId && targetStudentId !== student.id) {
        return NextResponse.json(
          {
            success: false,
            error: {
              code: 'FORBIDDEN',
              message: 'You can only claim reimbursements for yourself',
            },
          },
          { status: 403 }
        );
      }
      targetStudentId = student.id;
    }

    if (!targetStudentId) {
      return NextResponse.json(
        {
          success: false,
          error: { code: 'BAD_REQUEST', message: 'studentId is required' },
        },
        { status: 400 }
      );
    }

    if (hasRole(user, ['MESS_ADMIN', 'HOSTEL_ADMIN'])) {
      const targetStudent = await prisma.student.findUnique({
        where: { id: targetStudentId },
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
            take: 1,
          },
        },
      });

      if (!targetStudent) {
        return NextResponse.json(
          {
            success: false,
            error: { code: 'NOT_FOUND', message: 'Student not found' },
          },
          { status: 404 }
        );
      }

      if (!hasRole(user, ['SUPER_ADMIN'])) {
        await resolveAuthorizedMessScope(user);
        const targetHostelId =
          targetStudent.allocations[0]?.bed?.room?.floor?.block?.hostelId ??
          null;
        if (!targetHostelId) {
          return NextResponse.json(
            {
              success: false,
              error: {
                code: 'BAD_REQUEST',
                message: 'Student does not have an active hostel allocation',
              },
            },
            { status: 400 }
          );
        }
        await resolveAuthorizedMessScope(user, targetHostelId);
      }
    }

    const result = await ReimbursementService.evaluateAndClaim({
      studentId: targetStudentId,
      leaveRequestId: parsed.leaveRequestId,
      claimType: parsed.claimType,
      mealDate: parsed.mealDate ? new Date(parsed.mealDate) : undefined,
      mealType: parsed.mealType,
    });

    return NextResponse.json({ success: true, data: result }, { status: 201 });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
