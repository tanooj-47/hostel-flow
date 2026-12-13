import { prisma } from '@/lib/prisma';
import { AppError } from '@/lib/errors';
import { EventBus } from '@/lib/events/event-bus';
import { AuthenticatedUser } from '@/lib/authorization/rbac';
import { buildPaginatedResponse } from '@/lib/validation/common';
import {
  ComplaintCategory,
  ComplaintPriority,
  ComplaintStatus,
  Prisma,
} from '@prisma/client';

export interface CreateComplaintInput {
  category: ComplaintCategory;
  priority?: ComplaintPriority;
  title: string;
  description: string;
  roomNumber?: string;
}

export interface UpdateComplaintInput {
  status: ComplaintStatus;
  resolutionNotes?: string;
  assignedToUserId?: string;
}

export class ComplaintService {
  static async createComplaint(
    user: AuthenticatedUser,
    input: CreateComplaintInput
  ) {
    const student = await prisma.student.findUnique({
      where: { userId: user.id },
      include: {
        allocations: {
          where: { allocationStatus: 'ACTIVE' },
          include: {
            bed: {
              include: {
                room: {
                  include: {
                    floor: { include: { block: true } },
                  },
                },
              },
            },
          },
          take: 1,
        },
      },
    });

    if (!student) {
      throw AppError.forbidden(
        'Only enrolled students can submit maintenance complaints'
      );
    }

    const activeAlloc = student.allocations[0];
    const roleHostelId = user.roles.find((r) => r.hostelId)?.hostelId ?? null;
    const hostelId =
      activeAlloc?.bed.room.floor.block.hostelId ?? roleHostelId ?? null;

    if (!hostelId) {
      throw AppError.badRequest(
        'No active hostel assignment found. Contact your hostel office.'
      );
    }

    const roomNumber =
      input.roomNumber?.trim() || activeAlloc?.bed.room.roomNumber || null;

    const complaint = await prisma.$transaction(async (tx) => {
      const created = await tx.complaint.create({
        data: {
          studentId: student.id,
          hostelId,
          roomNumber,
          category: input.category,
          priority: input.priority ?? 'MEDIUM',
          status: 'PENDING',
          title: input.title.trim(),
          description: input.description.trim(),
        },
        include: {
          hostel: { select: { id: true, name: true, code: true } },
          student: {
            select: {
              id: true,
              rollNumber: true,
              user: { select: { fullName: true, email: true } },
            },
          },
        },
      });

      const wardenRole = await tx.userRole.findFirst({
        where: {
          hostelId,
          role: { code: 'WARDEN' },
        },
        select: { userId: true },
      });

      await EventBus.publish(
        {
          name: 'STUDENT_REGISTERED',
          timestamp: new Date(),
          actorUserId: user.id,
          actorIdentitySnapshot: user.email,
          targetEntityType: 'Complaint',
          targetEntityId: created.id,
          hostelId,
          payload: {
            action: 'COMPLAINT_CREATED',
            category: created.category,
            priority: created.priority,
            title: created.title,
          },
        },
        {
          tx,
          auditCategory: 'STUDENT_HOSTEL',
          notifyRecipientUserId: wardenRole?.userId,
          notificationCategory: 'HOSTEL_ALLOCATION',
          notificationTitle: `New ${created.category} Complaint`,
          notificationMessage: `${created.title} (${created.student.rollNumber})`,
        }
      );

      return created;
    });

    return complaint;
  }

  static async listComplaints(
    user: AuthenticatedUser,
    filters: {
      page?: number;
      limit?: number;
      status?: ComplaintStatus;
      category?: ComplaintCategory;
      hostelId?: string;
      search?: string;
    }
  ) {
    const page = filters.page ?? 1;
    const limit = filters.limit ?? 20;
    const skip = (page - 1) * limit;

    const isSuperAdmin = user.roles.some((r) => r.code === 'SUPER_ADMIN');
    const isStaff = user.roles.some((r) =>
      ['WARDEN', 'HOSTEL_ADMIN'].includes(r.code)
    );
    const isStudent = user.roles.some((r) => r.code === 'STUDENT');

    const where: Prisma.ComplaintWhereInput = {};

    if (isSuperAdmin) {
      if (filters.hostelId) where.hostelId = filters.hostelId;
    } else if (isStaff) {
      const assignedHostels = user.roles
        .filter(
          (r) => ['WARDEN', 'HOSTEL_ADMIN'].includes(r.code) && r.hostelId
        )
        .map((r) => r.hostelId as string);
      if (assignedHostels.length === 0) {
        throw AppError.forbidden('No hostel scope assigned to this account');
      }
      if (filters.hostelId && !assignedHostels.includes(filters.hostelId)) {
        throw AppError.forbidden(
          'Cross-hostel complaint access is not permitted'
        );
      }
      where.hostelId = filters.hostelId
        ? filters.hostelId
        : { in: assignedHostels };
    } else if (isStudent) {
      const student = await prisma.student.findUnique({
        where: { userId: user.id },
        select: { id: true },
      });
      if (!student) {
        throw AppError.forbidden('Student profile not found');
      }
      where.studentId = student.id;
    } else {
      throw AppError.forbidden('Insufficient permissions to view complaints');
    }

    if (filters.status) where.status = filters.status;
    if (filters.category) where.category = filters.category;
    if (filters.search?.trim()) {
      const q = filters.search.trim();
      where.OR = [
        { title: { contains: q, mode: 'insensitive' } },
        { description: { contains: q, mode: 'insensitive' } },
        { roomNumber: { contains: q, mode: 'insensitive' } },
        { student: { rollNumber: { contains: q, mode: 'insensitive' } } },
        {
          student: {
            user: { fullName: { contains: q, mode: 'insensitive' } },
          },
        },
      ];
    }

    const [total, data] = await Promise.all([
      prisma.complaint.count({ where }),
      prisma.complaint.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          hostel: { select: { id: true, name: true, code: true } },
          student: {
            select: {
              id: true,
              rollNumber: true,
              user: { select: { id: true, fullName: true, email: true } },
            },
          },
          resolvedByUser: { select: { id: true, fullName: true } },
        },
      }),
    ]);

    return buildPaginatedResponse(data, total, page, limit);
  }

  static async updateComplaintStatus(
    user: AuthenticatedUser,
    complaintId: string,
    input: UpdateComplaintInput
  ) {
    const existing = await prisma.complaint.findUnique({
      where: { id: complaintId },
      include: {
        student: { select: { id: true, userId: true, rollNumber: true } },
      },
    });

    if (!existing) {
      throw AppError.notFound('Complaint not found');
    }

    const isSuperAdmin = user.roles.some((r) => r.code === 'SUPER_ADMIN');
    const isStaff = user.roles.some((r) =>
      ['WARDEN', 'HOSTEL_ADMIN'].includes(r.code)
    );
    const isStudentOwner = existing.student.userId === user.id;

    if (isSuperAdmin) {
      // Allowed across hostels
    } else if (isStaff) {
      const assignedHostels = user.roles
        .filter(
          (r) => ['WARDEN', 'HOSTEL_ADMIN'].includes(r.code) && r.hostelId
        )
        .map((r) => r.hostelId as string);
      if (!assignedHostels.includes(existing.hostelId)) {
        throw AppError.forbidden(
          'Cannot manage complaints belonging to another hostel'
        );
      }
    } else if (isStudentOwner) {
      if (input.status !== 'REOPENED' || existing.status !== 'RESOLVED') {
        throw AppError.forbidden(
          'Students can only reopen a resolved complaint'
        );
      }
    } else {
      throw AppError.forbidden('Insufficient permissions to update complaint');
    }

    const isResolved = input.status === 'RESOLVED' || input.status === 'CLOSED';

    const updated = await prisma.$transaction(async (tx) => {
      const rec = await tx.complaint.update({
        where: { id: complaintId },
        data: {
          status: input.status,
          resolutionNotes:
            input.resolutionNotes !== undefined
              ? input.resolutionNotes.trim() || null
              : existing.resolutionNotes,
          assignedToUserId:
            input.assignedToUserId !== undefined
              ? input.assignedToUserId
              : existing.assignedToUserId,
          resolvedByUserId: isResolved ? user.id : existing.resolvedByUserId,
          resolvedAt: isResolved ? new Date() : existing.resolvedAt,
        },
        include: {
          hostel: { select: { id: true, name: true, code: true } },
          student: {
            select: {
              id: true,
              rollNumber: true,
              user: { select: { id: true, fullName: true, email: true } },
            },
          },
          resolvedByUser: { select: { id: true, fullName: true } },
        },
      });

      await EventBus.publish(
        {
          name: 'STUDENT_REGISTERED',
          timestamp: new Date(),
          actorUserId: user.id,
          actorIdentitySnapshot: user.email,
          targetEntityType: 'Complaint',
          targetEntityId: rec.id,
          hostelId: rec.hostelId,
          payload: {
            action: 'COMPLAINT_STATUS_UPDATED',
            previousStatus: existing.status,
            newStatus: rec.status,
          },
        },
        {
          tx,
          auditCategory: 'STUDENT_HOSTEL',
          notifyRecipientUserId: existing.student.userId,
          notificationCategory: 'HOSTEL_ALLOCATION',
          notificationTitle: `Complaint ${rec.status.replace('_', ' ')}`,
          notificationMessage: `${rec.title}${rec.resolutionNotes ? `: ${rec.resolutionNotes}` : ''}`,
        }
      );

      return rec;
    });

    return updated;
  }
}
