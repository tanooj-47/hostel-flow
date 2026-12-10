import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/authorization/guards';
import { hasRole } from '@/lib/authorization/rbac';
import { resolveAuthorizedRuleHostelId } from '@/lib/authorization/rule-scope';
import { prisma } from '@/lib/prisma';
import { formatErrorResponse } from '@/lib/errors';
import { buildPaginatedResponse } from '@/lib/validation/common';

export async function GET(request: NextRequest) {
  try {
    const user = await requireRole(request, [
      'SUPER_ADMIN',
      'HOSTEL_ADMIN',
      'WARDEN',
      'STUDENT',
    ]);
    const searchParams = request.nextUrl.searchParams;
    const page = Math.max(1, parseInt(searchParams.get('page') ?? '1', 10));
    const limit = Math.min(
      100,
      Math.max(1, parseInt(searchParams.get('limit') ?? '20', 10))
    );
    const status = searchParams.get('status') as any;
    const requestedHostelId = searchParams.get('hostelId');

    const where: any = {};
    if (
      hasRole(user, ['STUDENT']) &&
      !hasRole(user, ['SUPER_ADMIN', 'HOSTEL_ADMIN', 'WARDEN'])
    ) {
      const student = await prisma.student.findUnique({
        where: { userId: user.id },
      });
      if (!student) {
        return NextResponse.json(buildPaginatedResponse([], 0, page, limit));
      }
      where.studentId = student.id;
    } else {
      const authorizedHostelId = resolveAuthorizedRuleHostelId(
        user,
        requestedHostelId
      );
      if (authorizedHostelId) {
        where.ruleVersion = { rule: { hostelId: authorizedHostelId } };
      }
    }

    if (status) {
      where.status = status;
    }

    const [total, items] = await Promise.all([
      prisma.ruleViolation.count({ where }),
      prisma.ruleViolation.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { violationTimestamp: 'desc' },
        include: {
          student: {
            include: { user: { select: { fullName: true, email: true } } },
          },
          ruleVersion: { include: { rule: true } },
          resolution: true,
        },
      }),
    ]);

    return NextResponse.json(buildPaginatedResponse(items, total, page, limit));
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
