import { prisma } from '@/lib/prisma';
import { AuthenticatedUser, hasRole } from '@/lib/authorization/rbac';
import { AppError } from '@/lib/errors';

export async function resolveAuthorizedMessScope(
  user: AuthenticatedUser,
  requestedHostelId?: string | null
) {
  const isSuperAdmin = hasRole(user, ['SUPER_ADMIN']);
  if (isSuperAdmin) {
    const facility = requestedHostelId
      ? await prisma.messFacility.findFirst({
          where: { hostelId: requestedHostelId, isActive: true },
          include: { hostel: { select: { id: true, name: true, code: true } } },
        })
      : await prisma.messFacility.findFirst({
          where: { isActive: true },
          include: { hostel: { select: { id: true, name: true, code: true } } },
          orderBy: { createdAt: 'asc' },
        });
    return {
      isSuperAdmin: true,
      hostelId: requestedHostelId || facility?.hostelId || null,
      facility,
    };
  }

  if (
    hasRole(user, ['STUDENT']) &&
    !hasRole(user, ['MESS_ADMIN', 'WARDEN', 'HOSTEL_ADMIN'])
  ) {
    const student = await prisma.student.findUnique({
      where: { userId: user.id },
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
    if (!student) throw AppError.forbidden('Student profile not found');
    const hostelId =
      student.allocations[0]?.bed?.room?.floor?.block?.hostelId ??
      user.roles.find((r) => r.hostelId)?.hostelId ??
      null;
    if (!hostelId) {
      throw AppError.badRequest('No active hostel assignment found');
    }
    if (requestedHostelId && requestedHostelId !== hostelId) {
      throw AppError.forbidden('Cross-hostel mess access is not permitted');
    }
    const facility = await prisma.messFacility.findFirst({
      where: { hostelId, isActive: true },
      include: { hostel: { select: { id: true, name: true, code: true } } },
    });
    return { isSuperAdmin: false, hostelId, facility, studentId: student.id };
  }

  const assignedHostelIds = user.roles
    .filter(
      (r) =>
        ['MESS_ADMIN', 'WARDEN', 'HOSTEL_ADMIN'].includes(r.code) && r.hostelId
    )
    .map((r) => r.hostelId as string);

  if (assignedHostelIds.length === 0) {
    throw AppError.forbidden('No hostel scope assigned to this account');
  }

  if (requestedHostelId && !assignedHostelIds.includes(requestedHostelId)) {
    throw AppError.forbidden('Cross-hostel mess access is not permitted');
  }

  const targetHostelId = requestedHostelId || assignedHostelIds[0];
  const facility = await prisma.messFacility.findFirst({
    where: { hostelId: targetHostelId, isActive: true },
    include: { hostel: { select: { id: true, name: true, code: true } } },
  });

  return {
    isSuperAdmin: false,
    hostelId: targetHostelId,
    assignedHostelIds,
    facility,
  };
}
