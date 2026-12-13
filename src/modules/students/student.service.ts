import { prisma } from '@/lib/prisma';
import { hashPassword } from '@/lib/auth/password';
import { AppError } from '@/lib/errors';
import { EventBus } from '@/lib/events/event-bus';
import {
  buildPaginatedResponse,
  PaginatedResult,
} from '@/lib/validation/common';
import { Prisma } from '@prisma/client';

export interface CreateStudentInput {
  email: string;
  fullName: string;
  phoneNumber?: string;
  password?: string;
  rollNumber: string;
  registrationNumber?: string;
  gender?: string;
  guardianName?: string;
  guardianPhone?: string;
  guardianEmail?: string;
  bloodGroup?: string;
  actorUserId?: string;
}

export interface UpdateStudentInput {
  fullName?: string;
  phoneNumber?: string;
  guardianName?: string;
  guardianPhone?: string;
  guardianEmail?: string;
  bloodGroup?: string;
  gender?: string;
  accountStatus?: 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED';
  actorUserId?: string;
}

export interface StudentFilterQuery {
  page?: number;
  limit?: number;
  search?: string;
  hostelId?: string;
  status?: string;
}

export class StudentService {
  /**
   * Registers a new student and atomically initializes their user account,
   * student profile, STUDENT role, and student financial account.
   */
  static async registerStudent(input: CreateStudentInput) {
    const email = input.email.trim().toLowerCase();
    const rollNumber = input.rollNumber.trim().toUpperCase();

    // Check email uniqueness
    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      throw AppError.conflict(`A user with email ${email} already exists`);
    }

    // Check roll number uniqueness
    const existingStudent = await prisma.student.findUnique({
      where: { rollNumber },
    });
    if (existingStudent) {
      throw AppError.conflict(
        `A student with roll number ${rollNumber} already exists`
      );
    }

    // Default password if not provided
    const rawPassword = input.password || 'HostelFlow@2026';
    const passwordHash = await hashPassword(rawPassword);

    return await prisma.$transaction(async (tx) => {
      // 1. Create User account
      const user = await tx.user.create({
        data: {
          email,
          passwordHash,
          fullName: input.fullName.trim(),
          phoneNumber: input.phoneNumber,
          accountStatus: 'ACTIVE',
        },
      });

      // 2. Assign STUDENT role
      const studentRole = await tx.role.findUnique({
        where: { code: 'STUDENT' },
      });

      if (!studentRole) {
        throw AppError.internal('STUDENT role is not seeded in database');
      }

      await tx.userRole.create({
        data: {
          userId: user.id,
          roleId: studentRole.id,
          scopeType: 'GLOBAL',
        },
      });

      // 3. Create Student profile
      const student = await tx.student.create({
        data: {
          userId: user.id,
          rollNumber,
          registrationNumber: input.registrationNumber,
          gender: input.gender || 'UNSPECIFIED',
          guardianName: input.guardianName,
          guardianPhone: input.guardianPhone,
          guardianEmail: input.guardianEmail,
          bloodGroup: input.bloodGroup,
          currentLocationState: 'OUTSIDE', // Default until checked in
        },
      });

      // 4. Auto-initialize Student Financial Account with a dedicated 1:1 GeneralAccount sub-ledger
      const arChart = await tx.chartOfAccounts.findFirst({
        where: { code: '1100' }, // Accounts Receivable
      });

      if (arChart) {
        const studentGenAccount = await tx.generalAccount.upsert({
          where: { accountNumber: `GA-SFA-${rollNumber}` },
          update: {},
          create: {
            chartId: arChart.id,
            accountNumber: `GA-SFA-${rollNumber}`,
            name: `${input.fullName.trim()} Receivable`,
            currency: 'INR',
            currentBalance: new Prisma.Decimal(0),
            isActive: true,
          },
        });

        const accountNumber = `SFA-${rollNumber}`;
        await tx.studentFinancialAccount.create({
          data: {
            studentId: student.id,
            generalAccountId: studentGenAccount.id,
            accountNumber,
            status: 'ACTIVE',
            currency: 'INR',
            creditLimit: new Prisma.Decimal(0),
          },
        });
      }

      // 5. Emit Domain & Audit Event
      await EventBus.publish(
        {
          name: 'STUDENT_REGISTERED',
          timestamp: new Date(),
          actorUserId: input.actorUserId ?? user.id,
          actorIdentitySnapshot: email,
          actorRoleSnapshot: 'ADMIN',
          targetEntityType: 'Student',
          targetEntityId: student.id,
          payload: {
            studentId: student.id,
            rollNumber,
            email,
          },
        },
        {
          tx,
          auditCategory: 'STUDENT_HOSTEL',
          notifyRecipientUserId: user.id,
          notificationCategory: 'ACCOUNT',
          notificationTitle: 'Welcome to HostelFlow',
          notificationMessage: `Your student profile for roll number ${rollNumber} has been created.`,
        }
      );

      return { user, student };
    });
  }

  static async getStudentById(studentId: string) {
    const student = await prisma.student.findUnique({
      where: { id: studentId },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            fullName: true,
            phoneNumber: true,
            accountStatus: true,
          },
        },
        allocations: {
          where: { allocationStatus: 'ACTIVE' },
          include: {
            bed: {
              include: {
                room: {
                  include: {
                    floor: {
                      include: {
                        block: {
                          include: {
                            hostel: true,
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        financialAccount: true,
        messCredentials: { where: { status: 'APPROVED' } },
      },
    });

    if (!student) {
      throw AppError.notFound(`Student with ID ${studentId} not found`);
    }

    return student;
  }

  static async listStudents(
    query: StudentFilterQuery
  ): Promise<PaginatedResult<unknown>> {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const where: any = {};

    if (query.status) {
      where.user = { accountStatus: query.status };
    }

    if (query.search) {
      where.OR = [
        { rollNumber: { contains: query.search, mode: 'insensitive' } },
        { user: { fullName: { contains: query.search, mode: 'insensitive' } } },
        { user: { email: { contains: query.search, mode: 'insensitive' } } },
      ];
    }

    if (query.hostelId) {
      where.allocations = {
        some: {
          allocationStatus: 'ACTIVE',
          bed: { room: { floor: { block: { hostelId: query.hostelId } } } },
        },
      };
    }

    const [total, data] = await Promise.all([
      prisma.student.count({ where }),
      prisma.student.findMany({
        where,
        skip,
        take: limit,
        orderBy: { rollNumber: 'asc' },
        include: {
          user: {
            select: {
              id: true,
              email: true,
              fullName: true,
              phoneNumber: true,
              accountStatus: true,
            },
          },
          allocations: {
            where: { allocationStatus: 'ACTIVE' },
            include: {
              bed: {
                include: {
                  room: {
                    include: {
                      floor: {
                        include: {
                          block: {
                            include: {
                              hostel: {
                                select: { id: true, name: true, code: true },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      }),
    ]);

    return buildPaginatedResponse(data, total, page, limit);
  }

  static async updateStudent(studentId: string, input: UpdateStudentInput) {
    const student = await prisma.student.findUnique({
      where: { id: studentId },
      include: { user: true },
    });

    if (!student) {
      throw AppError.notFound(`Student with ID ${studentId} not found`);
    }

    return await prisma.$transaction(async (tx) => {
      if (input.fullName || input.phoneNumber || input.accountStatus) {
        await tx.user.update({
          where: { id: student.userId },
          data: {
            ...(input.fullName ? { fullName: input.fullName.trim() } : {}),
            ...(input.phoneNumber !== undefined
              ? { phoneNumber: input.phoneNumber }
              : {}),
            ...(input.accountStatus
              ? { accountStatus: input.accountStatus }
              : {}),
          },
        });
      }

      const updatedStudent = await tx.student.update({
        where: { id: studentId },
        data: {
          ...(input.guardianName !== undefined
            ? { guardianName: input.guardianName }
            : {}),
          ...(input.guardianPhone !== undefined
            ? { guardianPhone: input.guardianPhone }
            : {}),
          ...(input.guardianEmail !== undefined
            ? { guardianEmail: input.guardianEmail }
            : {}),
          ...(input.bloodGroup !== undefined
            ? { bloodGroup: input.bloodGroup }
            : {}),
          ...(input.gender !== undefined ? { gender: input.gender } : {}),
        },
        include: { user: true },
      });

      return updatedStudent;
    });
  }
}
