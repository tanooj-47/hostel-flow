import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuth } from '@/lib/authorization/guards';
import { hasRole } from '@/lib/authorization/rbac';
import { MessService } from '@/modules/mess/mess.service';
import { prisma } from '@/lib/prisma';
import { formatErrorResponse } from '@/lib/errors';

const issueCredentialSchema = z.object({
  studentId: z.string().uuid(),
  academicSession: z.string().min(4),
});

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    const body = await request.json();
    const parsed = issueCredentialSchema.parse(body);

    if (
      hasRole(user, ['STUDENT']) &&
      !hasRole(user, ['SUPER_ADMIN', 'MESS_ADMIN', 'HOSTEL_ADMIN'])
    ) {
      const student = await prisma.student.findUnique({
        where: { userId: user.id },
      });
      if (!student || student.id !== parsed.studentId) {
        return NextResponse.json(
          {
            success: false,
            error: {
              code: 'FORBIDDEN',
              message: 'You can only request Mess ID for yourself',
            },
          },
          { status: 403 }
        );
      }
    }

    const result = await MessService.requestMessCredential({
      studentId: parsed.studentId,
      academicSession: parsed.academicSession,
    });

    return NextResponse.json({ success: true, data: result }, { status: 201 });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
