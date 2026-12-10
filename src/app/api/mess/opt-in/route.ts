import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/authorization/guards';
import { hasRole } from '@/lib/authorization/rbac';
import { MessService } from '@/modules/mess/mess.service';
import { prisma } from '@/lib/prisma';
import { formatErrorResponse } from '@/lib/errors';

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    const body = await request.json();

    let studentId = body.studentId;
    if (!studentId && hasRole(user, ['STUDENT'])) {
      const student = await prisma.student.findUnique({
        where: { userId: user.id },
      });
      studentId = student?.id;
    }

    if (!studentId) {
      return NextResponse.json(
        {
          success: false,
          error: { code: 'BAD_REQUEST', message: 'Student ID is required' },
        },
        { status: 400 }
      );
    }

    if (
      hasRole(user, ['STUDENT']) &&
      !hasRole(user, ['SUPER_ADMIN', 'MESS_ADMIN', 'HOSTEL_ADMIN'])
    ) {
      const student = await prisma.student.findUnique({
        where: { userId: user.id },
      });
      if (!student || student.id !== studentId) {
        return NextResponse.json(
          {
            success: false,
            error: {
              code: 'FORBIDDEN',
              message: 'You can only update meal opt-in for yourself',
            },
          },
          { status: 403 }
        );
      }
    }

    const mealDateStr =
      body.mealDate || body.date || new Date().toISOString().split('T')[0];
    const mealType = body.mealType;
    const optedIn =
      typeof body.optedIn === 'boolean' ? body.optedIn : (body.optIn ?? true);

    if (!mealType) {
      return NextResponse.json(
        {
          success: false,
          error: { code: 'BAD_REQUEST', message: 'mealType is required' },
        },
        { status: 400 }
      );
    }

    const result = await MessService.setMealOptIn({
      studentId,
      mealDate: new Date(mealDateStr),
      mealType,
      optedIn,
    });

    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
