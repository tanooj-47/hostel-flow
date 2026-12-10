import { prisma } from '@/lib/prisma';
import { AppError } from '@/lib/errors';
import { EventBus } from '@/lib/events/event-bus';
import { isAuthorizedForHostel, RoleCode } from '@/lib/authorization/rbac';

export interface ApplyLeaveInput {
  studentId: string;
  leaveTypeId: string;
  departureDateTime: Date;
  expectedArrivalDateTime: Date;
  destination?: string;
  reason: string;
  contactPhoneDuringLeave?: string;
}

export interface ReviewLeaveInput {
  leaveRequestId: string;
  approverUserId: string;
  decision: 'APPROVE' | 'REJECT';
  remarks?: string;
}

export interface RequestPermissionInput {
  studentId: string;
  permissionDate: Date;
  validFrom: string; // HH:mm or ISO
  validUntil: string; // HH:mm or ISO
  reason: string;
  passType?: 'OUTING' | 'NIGHT_OUT' | 'SPECIAL_PERMISSION' | 'EMERGENCY';
}

export class LeaveService {
  /**
   * Submits a leave request.
   * Validates dates, ensures arrival is after departure, and checks for overlapping active requests.
   */
  static async applyLeave(input: ApplyLeaveInput) {
    const student = await prisma.student.findUnique({
      where: { id: input.studentId },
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
    });

    if (!student || student.user.accountStatus !== 'ACTIVE') {
      throw AppError.forbidden('Student profile is inactive');
    }

    const departure = new Date(input.departureDateTime);
    const arrival = new Date(input.expectedArrivalDateTime);

    if (arrival <= departure) {
      throw AppError.badRequest(
        'Expected arrival date must be after departure date'
      );
    }

    const hostelId = student.allocations[0]?.bed?.room?.floor?.block?.hostelId;
    if (!hostelId) {
      throw AppError.badRequest(
        'Student does not have an active hostel allocation'
      );
    }

    // Check for overlapping active leaves
    const overlapping = await prisma.leaveRequest.findFirst({
      where: {
        studentId: student.id,
        status: { in: ['PENDING_WARDEN', 'APPROVED', 'ACTIVE'] },
        OR: [
          {
            departureDatetime: { lte: arrival },
            expectedArrivalDatetime: { gte: departure },
          },
        ],
      },
    });

    if (overlapping) {
      throw AppError.conflict(
        'An overlapping leave request is already active or pending'
      );
    }

    return await prisma.$transaction(async (tx) => {
      const leaveRequest = await tx.leaveRequest.create({
        data: {
          studentId: student.id,
          leaveTypeId: input.leaveTypeId,
          departureDatetime: departure,
          expectedArrivalDatetime: arrival,
          destination: input.destination || 'Home',
          reason: input.reason.trim(),
          contactPhoneDuringLeave:
            input.contactPhoneDuringLeave || student.guardianPhone,
          status: 'PENDING_WARDEN',
        },
        include: { leaveType: true },
      });

      await EventBus.publish(
        {
          name: 'LEAVE_SUBMITTED',
          timestamp: new Date(),
          actorUserId: student.userId,
          actorIdentitySnapshot: student.user.email,
          targetEntityType: 'LeaveRequest',
          targetEntityId: leaveRequest.id,
          hostelId,
          payload: {
            leaveRequestId: leaveRequest.id,
            studentName: student.user.fullName,
            departureDate: departure.toISOString(),
            arrivalDate: arrival.toISOString(),
          },
        },
        {
          tx,
          auditCategory: 'LEAVE_RULE',
        }
      );

      return leaveRequest;
    });
  }

  /**
   * Reviews a leave request (Approve or Reject) by an authorized warden.
   */
  static async reviewLeave(input: ReviewLeaveInput) {
    const leaveRequest = await prisma.leaveRequest.findUnique({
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

    if (!leaveRequest || leaveRequest.status !== 'PENDING_WARDEN') {
      throw AppError.badRequest(
        'Leave request is not in PENDING_WARDEN status'
      );
    }

    const approver = await prisma.user.findUnique({
      where: { id: input.approverUserId },
    });

    if (!approver) throw AppError.notFound('Approver user not found');

    const newStatus = input.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
    const decisionEnum = input.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
    const hostelId =
      leaveRequest.student.allocations[0]?.bed?.room?.floor?.block?.hostelId ??
      null;

    if (hostelId) {
      const approverRoles = await prisma.userRole.findMany({
        where: { userId: input.approverUserId },
        include: { role: true },
      });
      const authUser = {
        id: approver.id,
        email: approver.email,
        roles: approverRoles.map((r) => ({
          code: r.role.code as RoleCode,
          scopeType: r.scopeType,
          hostelId: r.hostelId,
          gateId: r.gateId,
        })),
      };
      if (!isAuthorizedForHostel(authUser, hostelId)) {
        throw AppError.forbidden(
          `Access denied: approver is not authorized for hostel ${hostelId}`
        );
      }
    }

    return await prisma.$transaction(async (tx) => {
      // 1. Update LeaveRequest status
      const updated = await tx.leaveRequest.update({
        where: { id: leaveRequest.id },
        data: { status: newStatus },
      });

      // 2. Record LeaveApproval record
      await tx.leaveApproval.create({
        data: {
          leaveRequestId: leaveRequest.id,
          approverUserId: approver.id,
          approvalRole: 'WARDEN',
          decision: decisionEnum,
          remarks: input.remarks,
        },
      });

      // 3. Emit Domain Event, Audit Log & Notification to Student
      await EventBus.publish(
        {
          name: newStatus === 'APPROVED' ? 'LEAVE_APPROVED' : 'LEAVE_REJECTED',
          timestamp: new Date(),
          actorUserId: approver.id,
          actorIdentitySnapshot: approver.email,
          targetEntityType: 'LeaveRequest',
          targetEntityId: leaveRequest.id,
          hostelId,
          payload: {
            leaveRequestId: leaveRequest.id,
            decision: newStatus,
            remarks: input.remarks,
          },
        },
        {
          tx,
          auditCategory: 'LEAVE_RULE',
          notifyRecipientUserId: leaveRequest.student.userId,
          notificationCategory: 'LEAVE',
          notificationTitle: `Leave Request ${newStatus}`,
          notificationMessage: `Your leave request has been ${newStatus.toLowerCase()} by ${approver.fullName}.${input.remarks ? ` Remarks: ${input.remarks}` : ''}`,
        }
      );

      return updated;
    });
  }

  /**
   * Cancels a pending or approved leave request before departure.
   */
  static async cancelLeave(leaveRequestId: string, studentUserId: string) {
    const leaveRequest = await prisma.leaveRequest.findUnique({
      where: { id: leaveRequestId },
      include: {
        student: {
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
        },
      },
    });

    if (!leaveRequest) throw AppError.notFound('Leave request not found');

    if (leaveRequest.student.userId !== studentUserId) {
      throw AppError.forbidden('You can only cancel your own leave requests');
    }

    if (!['PENDING_WARDEN', 'APPROVED'].includes(leaveRequest.status)) {
      throw AppError.badRequest(
        `Cannot cancel leave in ${leaveRequest.status} status`
      );
    }

    const hostelId =
      leaveRequest.student.allocations[0]?.bed?.room?.floor?.block?.hostelId ??
      null;

    return await prisma.$transaction(async (tx) => {
      const updated = await tx.leaveRequest.update({
        where: { id: leaveRequestId },
        data: { status: 'CANCELLED' },
      });

      await EventBus.publish(
        {
          name: 'LEAVE_CANCELLED',
          timestamp: new Date(),
          actorUserId: studentUserId,
          actorIdentitySnapshot: `Student: ${leaveRequest.student.rollNumber}`,
          targetEntityType: 'LeaveRequest',
          targetEntityId: leaveRequest.id,
          hostelId,
          payload: { leaveRequestId },
        },
        { tx, auditCategory: 'LEAVE_RULE' }
      );

      return updated;
    });
  }

  /**
   * Issues a short-term permission pass.
   */
  static async issuePermissionPass(
    input: RequestPermissionInput,
    issuerUserId: string
  ) {
    const student = await prisma.student.findUnique({
      where: { id: input.studentId },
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
    });

    if (!student) throw AppError.notFound('Student not found');

    const hostelId = student.allocations[0]?.bed?.room?.floor?.block?.hostelId;
    if (!hostelId)
      throw AppError.badRequest('Student has no active hostel allocation');

    const passNumber = `PASS-${student.rollNumber}-${Date.now().toString().slice(-6)}`;
    const passType = input.passType || 'OUTING';

    // Parse validFrom / validTo dates
    const dateBase = new Date(input.permissionDate);
    const validFromDate = new Date(dateBase);
    const validToDate = new Date(dateBase);

    if (input.validFrom.includes(':')) {
      const [h, m] = input.validFrom.split(':').map(Number);
      validFromDate.setHours(h, m, 0, 0);
    }
    if (input.validUntil.includes(':')) {
      const [h, m] = input.validUntil.split(':').map(Number);
      validToDate.setHours(h, m, 0, 0);
    }

    return await prisma.$transaction(async (tx) => {
      const pass = await tx.permissionPass.create({
        data: {
          studentId: student.id,
          passNumber,
          passType,
          validFrom: validFromDate,
          validTo: validToDate,
          status: 'ISSUED',
          issuedByUserId: issuerUserId,
        },
        include: {
          student: { include: { user: true } },
        },
      });

      await EventBus.publish(
        {
          name: 'PERMISSION_PASS_ISSUED',
          timestamp: new Date(),
          actorUserId: issuerUserId,
          actorIdentitySnapshot: 'Warden/Admin',
          targetEntityType: 'PermissionPass',
          targetEntityId: pass.id,
          hostelId,
          payload: {
            passId: pass.id,
            passNumber: pass.passNumber,
            studentId: student.id,
            validFrom: validFromDate.toISOString(),
            validTo: validToDate.toISOString(),
          },
        },
        {
          tx,
          auditCategory: 'LEAVE_RULE',
          notifyRecipientUserId: student.userId,
          notificationCategory: 'PERMISSION',
          notificationTitle: 'Permission Pass Issued',
          notificationMessage: `Permission pass ${pass.passNumber} has been issued for ${input.validFrom} to ${input.validUntil}.`,
        }
      );

      return pass;
    });
  }
}
