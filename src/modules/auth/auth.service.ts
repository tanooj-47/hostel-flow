import { prisma } from '@/lib/prisma';
import { hashPassword, verifyPassword } from '@/lib/auth/password';
import { signToken } from '@/lib/auth/jwt';
import { AppError } from '@/lib/errors';
import { EventBus } from '@/lib/events/event-bus';

export interface LoginParams {
  email: string;
  password: string;
  ipAddress?: string;
  userAgent?: string;
}

export const DEMO_PERSONA_EMAILS = [
  'student@hostelflow.local',
  'guard@hostelflow.local',
  'warden@hostelflow.local',
  'mess@hostelflow.local',
  'hosteladmin@hostelflow.local',
  'superadmin@hostelflow.local',
] as const;

export function isDemoPersonaEmail(email: string): boolean {
  return DEMO_PERSONA_EMAILS.includes(
    email.toLowerCase().trim() as (typeof DEMO_PERSONA_EMAILS)[number]
  );
}

export interface LoginResult {
  token: string;
  user: {
    id: string;
    email: string;
    fullName: string;
    phoneNumber?: string | null;
    accountStatus: string;
    role: string;
    scopeType: string;
    scopeId?: string | null;
    roles: Array<{
      code: string;
      scopeType: string;
      hostelId?: string | null;
      gateId?: string | null;
    }>;
    studentId?: string | null;
    staffId?: string | null;
    studentProfile?: unknown;
    staffProfile?: unknown;
  };
}

export class AuthService {
  static async login(params: LoginParams): Promise<LoginResult> {
    const email = params.email.trim().toLowerCase();

    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        roles: {
          include: { role: true },
        },
        studentProfile: {
          include: {
            allocations: {
              where: { allocationStatus: 'ACTIVE' },
              include: {
                bed: {
                  include: {
                    room: {
                      include: {
                        floor: {
                          include: { block: { include: { hostel: true } } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        staffProfile: true,
      },
    });

    if (!user) {
      if (process.env.NODE_ENV !== 'production' && isDemoPersonaEmail(email)) {
        throw new AppError(
          `Demo account (${email}) not found in database. Run 'npm run db:seed' to seed demo accounts.`,
          'NOT_FOUND',
          404
        );
      }
      throw AppError.unauthorized('Invalid email or password');
    }

    if (user.accountStatus !== 'ACTIVE' || user.deletedAt) {
      throw AppError.forbidden('Account is suspended or deactivated');
    }

    const isValidPassword = await verifyPassword(
      params.password,
      user.passwordHash
    );
    if (!isValidPassword) {
      throw AppError.unauthorized('Invalid email or password');
    }

    // Update lastLoginAt
    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const userRoles = user.roles.map((ur) => ({
      code: ur.role.code,
      scopeType: ur.scopeType,
      hostelId: ur.hostelId,
      gateId: ur.gateId,
    }));

    const token = signToken({
      userId: user.id,
      email: user.email,
      roles: userRoles,
    });

    // Record audit event
    await EventBus.publish(
      {
        name: 'STUDENT_REGISTERED', // Generic or IAM event
        timestamp: new Date(),
        actorUserId: user.id,
        actorIdentitySnapshot: user.email,
        actorRoleSnapshot: userRoles[0]?.code ?? 'USER',
        targetEntityType: 'User',
        targetEntityId: user.id,
        payload: {
          action: 'LOGIN_SUCCESS',
          email: user.email,
          ipAddress: params.ipAddress,
        },
      },
      { auditCategory: 'IAM' }
    );

    const primaryRole = userRoles[0]?.code ?? 'STUDENT';
    const primaryScope = userRoles[0]?.scopeType ?? 'GLOBAL';
    const scopeId = userRoles[0]?.hostelId ?? userRoles[0]?.gateId ?? null;

    return {
      token,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        phoneNumber: user.phoneNumber,
        accountStatus: user.accountStatus,
        role: primaryRole,
        scopeType: primaryScope,
        scopeId,
        roles: userRoles,
        studentId: user.studentProfile?.id ?? null,
        staffId: user.staffProfile?.id ?? null,
        studentProfile: AuthService.normalizeStudentProfile(
          user.studentProfile
        ),
        staffProfile: user.staffProfile ?? null,
      },
    };
  }

  private static normalizeStudentProfile(studentProfile: any) {
    if (!studentProfile) return null;
    const firstAlloc = studentProfile.allocations?.[0] ?? null;
    return {
      ...studentProfile,
      activeAllocation: firstAlloc
        ? {
            ...firstAlloc,
            bed: {
              ...firstAlloc.bed,
              room: {
                ...firstAlloc.bed.room,
                floor: {
                  ...firstAlloc.bed.room.floor,
                  block: {
                    ...firstAlloc.bed.room.floor.block,
                    hostel: {
                      ...firstAlloc.bed.room.floor.block.hostel,
                      hostelName: firstAlloc.bed.room.floor.block.hostel.name,
                      hostelCode: firstAlloc.bed.room.floor.block.hostel.code,
                    },
                  },
                },
              },
            },
          }
        : null,
    };
  }

  static async changePassword(
    userId: string,
    oldPass: string,
    newPass: string
  ): Promise<void> {
    if (newPass.length < 8) {
      throw AppError.badRequest('Password must be at least 8 characters long');
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw AppError.notFound('User not found');
    }

    const isValid = await verifyPassword(oldPass, user.passwordHash);
    if (!isValid) {
      throw AppError.badRequest('Current password is incorrect');
    }

    const newHash = await hashPassword(newPass);

    await prisma.user.update({
      where: { id: userId },
      data: { passwordHash: newHash },
    });

    await EventBus.publish(
      {
        name: 'STUDENT_REGISTERED',
        timestamp: new Date(),
        actorUserId: user.id,
        actorIdentitySnapshot: user.email,
        targetEntityType: 'User',
        targetEntityId: user.id,
        payload: { action: 'PASSWORD_CHANGED' },
      },
      { auditCategory: 'IAM' }
    );
  }

  static async getUserProfile(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        roles: {
          include: {
            role: true,
            hostel: true,
            gate: true,
          },
        },
        studentProfile: {
          include: {
            allocations: {
              where: { allocationStatus: 'ACTIVE' },
              include: {
                bed: {
                  include: {
                    room: {
                      include: {
                        floor: {
                          include: { block: { include: { hostel: true } } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        staffProfile: true,
      },
    });

    if (!user || user.accountStatus !== 'ACTIVE' || user.deletedAt) {
      throw AppError.notFound('User profile not found');
    }

    const primaryRole = user.roles[0]?.role.code ?? 'STUDENT';
    const primaryScope = user.roles[0]?.scopeType ?? 'GLOBAL';
    const scopeId = user.roles[0]?.hostelId ?? user.roles[0]?.gateId ?? null;

    const { passwordHash: _omitted, ...safeUser } = user;
    void _omitted;

    return {
      ...safeUser,
      studentProfile: AuthService.normalizeStudentProfile(
        safeUser.studentProfile
      ),
      role: primaryRole,
      scopeType: primaryScope,
      scopeId,
    };
  }
}
