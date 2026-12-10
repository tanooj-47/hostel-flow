import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/authorization/guards';
import { hasRole } from '@/lib/authorization/rbac';
import { LeaveService } from '@/modules/leave/leave.service';
import { prisma } from '@/lib/prisma';
import { formatErrorResponse } from '@/lib/errors';

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth(request);

    let passes: any[] = [];
    if (
      hasRole(user, ['STUDENT']) &&
      !hasRole(user, ['SUPER_ADMIN', 'HOSTEL_ADMIN', 'WARDEN'])
    ) {
      const student = await prisma.student.findUnique({
        where: { userId: user.id },
      });
      if (!student) {
        return NextResponse.json({ success: true, data: [] });
      }
      passes = await prisma.permissionPass.findMany({
        where: { studentId: student.id },
        orderBy: { createdAt: 'desc' },
      });
    } else {
      passes = await prisma.permissionPass.findMany({
        orderBy: { createdAt: 'desc' },
        include: {
          student: {
            include: {
              user: { select: { fullName: true } },
            },
          },
        },
      });
    }

    const mapped = passes.map((p) => ({
      id: p.id,
      studentId: p.studentId,
      purpose: p.passType,
      validFrom: p.validFrom.toISOString(),
      validUntil: p.validTo.toISOString(),
      status: p.status,
      createdAt: p.createdAt.toISOString(),
      student: p.student
        ? {
            rollNumber: p.student.rollNumber,
            user: { fullName: p.student.user.fullName },
          }
        : undefined,
    }));

    return NextResponse.json({ success: true, data: mapped });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth(request);
    const body = await request.json();

    if (
      hasRole(user, ['STUDENT']) &&
      !hasRole(user, ['SUPER_ADMIN', 'HOSTEL_ADMIN', 'WARDEN'])
    ) {
      const student = await prisma.student.findUnique({
        where: { userId: user.id },
      });
      if (!student) {
        return NextResponse.json(
          {
            success: false,
            error: { code: 'NOT_FOUND', message: 'Student profile not found' },
          },
          { status: 404 }
        );
      }

      const purpose = body.purpose || body.reason || 'OUTING';
      const fromDate = body.validFrom ? new Date(body.validFrom) : new Date();
      const toDate = body.validUntil
        ? new Date(body.validUntil)
        : new Date(fromDate.getTime() + 4 * 3600000);

      const passNumber = `PASS-${student.rollNumber}-${Date.now().toString().slice(-6)}`;
      const pass = await prisma.permissionPass.create({
        data: {
          studentId: student.id,
          passNumber,
          passType: purpose.toUpperCase().includes('EMERGENCY')
            ? 'EMERGENCY'
            : 'OUTING',
          validFrom: fromDate,
          validTo: toDate,
          status: 'ISSUED',
          issuedByUserId: user.id,
        },
      });

      return NextResponse.json({ success: true, data: pass }, { status: 201 });
    }

    // Staff/Warden/Admin issuance
    const studentId = body.studentId;
    const permissionDate = body.permissionDate
      ? new Date(body.permissionDate)
      : new Date();
    const validFrom = body.validFrom || '14:00';
    const validUntil = body.validUntil || '18:00';
    const reason = body.reason || body.purpose || 'Official Permission';

    const result = await LeaveService.issuePermissionPass(
      {
        studentId,
        permissionDate,
        validFrom,
        validUntil,
        reason,
      },
      user.id
    );

    return NextResponse.json({ success: true, data: result }, { status: 201 });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
