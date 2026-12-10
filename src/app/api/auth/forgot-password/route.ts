import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { EventBus } from '@/lib/events/event-bus';
import { formatErrorResponse } from '@/lib/errors';

const forgotPasswordSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = forgotPasswordSchema.parse(body);
    const email = parsed.email.trim().toLowerCase();

    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        roles: {
          include: { role: true },
        },
      },
    });

    if (user && user.accountStatus === 'ACTIVE') {
      const primaryRole = user.roles[0]?.role.code ?? 'USER';

      // Record recovery request domain event, audit entry, and in-app/email outbox notification
      await EventBus.publish(
        {
          name: 'STUDENT_REGISTERED', // Domain event fallback or generic event
          timestamp: new Date(),
          actorUserId: user.id,
          actorIdentitySnapshot: user.email,
          actorRoleSnapshot: primaryRole,
          targetEntityType: 'User',
          targetEntityId: user.id,
          payload: {
            action: 'PASSWORD_RESET_REQUEST',
            email: user.email,
            requestedAt: new Date().toISOString(),
          },
        },
        {
          auditCategory: 'IAM',
          notifyRecipientUserId: user.id,
          notificationCategory: 'ACCOUNT',
          notificationTitle: 'Password Recovery Request Initiated',
          notificationMessage:
            'A password recovery request was initiated for your institutional account. If you did not make this request, please contact hostel administration immediately.',
        }
      );
    }

    // Always return constant positive response to prevent user enumeration attacks
    return NextResponse.json({
      success: true,
      message:
        'If an active account matches the provided email, recovery instructions have been dispatched.',
    });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
