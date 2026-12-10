import { prisma } from '@/lib/prisma';
import { AppError } from '@/lib/errors';
import { StudentLockManager } from '@/lib/locking';
import { EventBus } from '@/lib/events/event-bus';
import { isAuthorizedForHostel, RoleCode } from '@/lib/authorization/rbac';

async function verifyActorHostelScope(
  tx: any,
  actorUserId?: string,
  hostelId?: string | null
) {
  if (!actorUserId || !hostelId) return;
  const userRoles = await tx.userRole.findMany({
    where: { userId: actorUserId },
    include: { role: true },
  });
  if (userRoles.length === 0) return;
  const authUser = {
    id: actorUserId,
    email: '',
    roles: userRoles.map((r: any) => ({
      code: r.role.code as RoleCode,
      scopeType: r.scopeType,
      hostelId: r.hostelId,
      gateId: r.gateId,
    })),
  };
  if (!isAuthorizedForHostel(authUser, hostelId)) {
    throw AppError.forbidden(
      `Access denied: user is not authorized for hostel ${hostelId}`
    );
  }
}

export interface AllocateBedInput {
  studentId: string;
  bedId: string;
  checkInDate: Date;
  expectedCheckOutDate?: Date;
  academicYear?: string;
  actorUserId?: string;
}

export interface TransferAllocationInput {
  currentAllocationId: string;
  newBedId: string;
  transferDate: Date | string;
  academicYear?: string;
  actorUserId?: string;
}

export class AllocationService {
  /**
   * Allocates a bed to a student.
   * Acquires 64-bit PostgreSQL advisory lock on student to prevent concurrent duplicate allocations.
   */
  static async allocateBed(input: AllocateBedInput) {
    return await prisma.$transaction(async (tx) => {
      // 1. Acquire transaction-scoped advisory lock for student
      await StudentLockManager.acquireStudentLock(tx, input.studentId);

      // 2. Check if student already has an active allocation
      const existingAllocation = await tx.studentAllocation.findFirst({
        where: {
          studentId: input.studentId,
          allocationStatus: 'ACTIVE',
        },
      });

      if (existingAllocation) {
        throw AppError.conflict(
          'Student already has an active bed allocation. Use transfer instead.'
        );
      }

      // 3. Check bed availability
      const bed = await tx.bed.findUnique({
        where: { id: input.bedId },
        include: {
          room: {
            include: {
              floor: {
                include: {
                  block: {
                    include: { hostel: true },
                  },
                },
              },
            },
          },
        },
      });

      if (!bed) {
        throw AppError.notFound(`Bed with ID ${input.bedId} not found`);
      }

      if (!bed.isAvailable) {
        throw AppError.conflict(`Bed ${bed.bedCode} is not available`);
      }

      await verifyActorHostelScope(
        tx,
        input.actorUserId,
        bed.room.floor.block.hostelId
      );

      const academicYear =
        input.academicYear ||
        `${new Date().getFullYear()}-${new Date().getFullYear() + 1}`;

      // 4. Create new Allocation
      const allocation = await tx.studentAllocation.create({
        data: {
          studentId: input.studentId,
          bedId: input.bedId,
          academicYear,
          allocationStatus: 'ACTIVE',
          checkInDate: input.checkInDate,
          checkOutDate: input.expectedCheckOutDate ?? null,
          approvedByUserId: input.actorUserId,
        },
        include: {
          bed: {
            include: {
              room: {
                include: {
                  floor: {
                    include: {
                      block: {
                        include: { hostel: true },
                      },
                    },
                  },
                },
              },
            },
          },
          student: { include: { user: true } },
        },
      });

      // 5. Update bed status to unavailable
      await tx.bed.update({
        where: { id: input.bedId },
        data: { isAvailable: false },
      });

      // Update room current occupancy
      await tx.room.update({
        where: { id: bed.roomId },
        data: { currentOccupancy: { increment: 1 } },
      });

      // 6. Emit Domain Event, Audit Log & Notification
      await EventBus.publish(
        {
          name: 'ALLOCATION_CREATED',
          timestamp: new Date(),
          actorUserId: input.actorUserId,
          actorIdentitySnapshot: allocation.student.user.email,
          targetEntityType: 'StudentAllocation',
          targetEntityId: allocation.id,
          hostelId: allocation.bed.room.floor.block.hostelId,
          payload: {
            allocationId: allocation.id,
            studentId: input.studentId,
            bedCode: allocation.bed.bedCode,
            roomNumber: allocation.bed.room.roomNumber,
            hostelName: allocation.bed.room.floor.block.hostel.name,
          },
        },
        {
          tx,
          auditCategory: 'STUDENT_HOSTEL',
          notifyRecipientUserId: allocation.student.userId,
          notificationCategory: 'HOSTEL_ALLOCATION',
          notificationTitle: 'Hostel Room Allocated',
          notificationMessage: `You have been allocated Bed ${allocation.bed.bedCode} in Room ${allocation.bed.room.roomNumber} (${allocation.bed.room.floor.block.hostel.name}).`,
        }
      );

      return allocation;
    });
  }

  /**
   * Transfers a student to a new bed across room/block/hostel.
   * Enforces the established same-day transfer convention:
   * - Old allocation checkout date ends on transferDate - 1 day (D-1), status set to TRANSFERRED.
   * - Old bed released to available (isAvailable: true).
   * - New allocation starts on transferDate (D), status ACTIVE.
   * - New bed set to unavailable (isAvailable: false).
   * - Historical meal redemptions remain unaffected.
   */
  static async transferAllocation(input: TransferAllocationInput) {
    return await prisma.$transaction(async (tx) => {
      const current = await tx.studentAllocation.findUnique({
        where: { id: input.currentAllocationId },
        include: {
          bed: {
            include: {
              room: { include: { floor: { include: { block: true } } } },
            },
          },
          student: { include: { user: true } },
        },
      });

      if (!current || current.allocationStatus !== 'ACTIVE') {
        throw AppError.notFound(
          'Active allocation to transfer not found or already closed'
        );
      }

      await StudentLockManager.acquireStudentLock(tx, current.studentId);

      if (current.bedId === input.newBedId) {
        throw AppError.badRequest('New bed must be different from current bed');
      }

      // Check new bed
      const newBed = await tx.bed.findUnique({
        where: { id: input.newBedId },
        include: {
          room: {
            include: {
              floor: {
                include: {
                  block: { include: { hostel: true } },
                },
              },
            },
          },
        },
      });

      if (!newBed || !newBed.isAvailable) {
        throw AppError.conflict('Target bed is not available for transfer');
      }

      await verifyActorHostelScope(
        tx,
        input.actorUserId,
        current.bed.room.floor.block.hostelId
      );
      await verifyActorHostelScope(
        tx,
        input.actorUserId,
        newBed.room.floor.block.hostelId
      );

      // Calculate checkout date for old allocation (D - 1 day)
      const transferDateObj = new Date(input.transferDate);
      const oldCheckOutDate = new Date(transferDateObj);
      oldCheckOutDate.setDate(oldCheckOutDate.getDate() - 1);

      // 1. Close old allocation
      await tx.studentAllocation.update({
        where: { id: current.id },
        data: {
          allocationStatus: 'TRANSFERRED',
          checkOutDate: oldCheckOutDate,
        },
      });

      // 2. Release old bed
      await tx.bed.update({
        where: { id: current.bedId },
        data: { isAvailable: true },
      });

      // Decrement old room occupancy
      await tx.room.update({
        where: { id: current.bed.roomId },
        data: { currentOccupancy: { decrement: 1 } },
      });

      const academicYear = input.academicYear || current.academicYear;

      // 3. Create new allocation starting on transferDate (D)
      const newAllocation = await tx.studentAllocation.create({
        data: {
          studentId: current.studentId,
          bedId: input.newBedId,
          academicYear,
          allocationStatus: 'ACTIVE',
          checkInDate: transferDateObj,
          approvedByUserId: input.actorUserId,
        },
        include: {
          bed: {
            include: {
              room: {
                include: {
                  floor: {
                    include: {
                      block: { include: { hostel: true } },
                    },
                  },
                },
              },
            },
          },
        },
      });

      // 4. Occupy new bed
      await tx.bed.update({
        where: { id: input.newBedId },
        data: { isAvailable: false },
      });

      // Increment new room occupancy
      await tx.room.update({
        where: { id: newBed.roomId },
        data: { currentOccupancy: { increment: 1 } },
      });

      // 5. Audit & Notification
      await EventBus.publish(
        {
          name: 'ALLOCATION_TRANSFERRED',
          timestamp: new Date(),
          actorUserId: input.actorUserId,
          actorIdentitySnapshot: current.student.user.email,
          targetEntityType: 'StudentAllocation',
          targetEntityId: newAllocation.id,
          hostelId: newBed.room.floor.block.hostelId,
          payload: {
            oldAllocationId: current.id,
            newAllocationId: newAllocation.id,
            studentId: current.studentId,
            newBedCode: newBed.bedCode,
            newRoomNumber: newBed.room.roomNumber,
            newHostel: newBed.room.floor.block.hostel.name,
          },
        },
        {
          tx,
          auditCategory: 'STUDENT_HOSTEL',
          notifyRecipientUserId: current.student.userId,
          notificationCategory: 'HOSTEL_ALLOCATION',
          notificationTitle: 'Hostel Bed Transfer Approved',
          notificationMessage: `Your room transfer to Bed ${newBed.bedCode}, Room ${newBed.room.roomNumber} (${newBed.room.floor.block.hostel.name}) has been processed.`,
        }
      );

      return newAllocation;
    });
  }

  /**
   * Checkout / release a student's active allocation.
   */
  static async checkoutAllocation(
    allocationId: string,
    checkOutDate: Date,
    actorUserId: string,
    remarks?: string
  ) {
    return await prisma.$transaction(async (tx) => {
      const allocation = await tx.studentAllocation.findUnique({
        where: { id: allocationId },
        include: {
          student: { include: { user: true } },
          bed: {
            include: {
              room: { include: { floor: { include: { block: true } } } },
            },
          },
        },
      });

      if (!allocation || allocation.allocationStatus !== 'ACTIVE') {
        throw AppError.notFound('Active allocation not found');
      }

      await verifyActorHostelScope(
        tx,
        actorUserId,
        allocation.bed.room.floor.block.hostelId
      );

      await StudentLockManager.acquireStudentLock(tx, allocation.studentId);

      // Close allocation
      const updated = await tx.studentAllocation.update({
        where: { id: allocationId },
        data: {
          allocationStatus: 'COMPLETED',
          checkOutDate,
          checkoutRemarks: remarks,
        },
      });

      // Free bed
      await tx.bed.update({
        where: { id: allocation.bedId },
        data: { isAvailable: true },
      });

      // Decrement room occupancy
      await tx.room.update({
        where: { id: allocation.bed.roomId },
        data: { currentOccupancy: { decrement: 1 } },
      });

      await EventBus.publish(
        {
          name: 'ALLOCATION_CHECKED_OUT',
          timestamp: new Date(),
          actorUserId,
          actorIdentitySnapshot: allocation.student.user.email,
          targetEntityType: 'StudentAllocation',
          targetEntityId: allocation.id,
          hostelId: allocation.bed.room.floor.block.hostelId,
          payload: {
            allocationId,
            studentId: allocation.studentId,
            checkOutDate: checkOutDate.toISOString(),
          },
        },
        {
          tx,
          auditCategory: 'STUDENT_HOSTEL',
          notifyRecipientUserId: allocation.student.userId,
          notificationCategory: 'HOSTEL_ALLOCATION',
          notificationTitle: 'Hostel Check-Out Completed',
          notificationMessage: `Your check-out from bed ${allocation.bed.bedCode} has been finalized.`,
        }
      );

      return updated;
    });
  }
}
