import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/authorization/guards';
import { hasRole } from '@/lib/authorization/rbac';
import { prisma } from '@/lib/prisma';
import { AppError, formatErrorResponse } from '@/lib/errors';
import {
  buildPaginatedResponse,
  parsePagination,
} from '@/lib/validation/common';
import { Prisma, RoleCode } from '@prisma/client';

export async function GET(request: NextRequest) {
  try {
    const user = await requireRole(request, ['SUPER_ADMIN', 'HOSTEL_ADMIN']);
    const url = new URL(request.url);
    const { page, limit } = parsePagination(url);
    const skip = (page - 1) * limit;

    const search = url.searchParams.get('search')?.trim();
    const roleFilter = url.searchParams.get('role') as RoleCode | null;
    const hostelFilter = url.searchParams.get('hostelId')?.trim();

    const isSuperAdmin = hasRole(user, ['SUPER_ADMIN']);
    const assignedHostelIds = user.roles
      .filter((r) => r.hostelId)
      .map((r) => r.hostelId as string);

    if (!isSuperAdmin && assignedHostelIds.length === 0) {
      throw AppError.forbidden('No hostel scope assigned');
    }
    if (
      !isSuperAdmin &&
      hostelFilter &&
      !assignedHostelIds.includes(hostelFilter)
    ) {
      throw AppError.forbidden('Cross-hostel user access is not permitted');
    }

    const where: Prisma.UserWhereInput = {
      deletedAt: null,
    };

    if (search) {
      where.OR = [
        { fullName: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
      ];
    }

    const roleConditions: Prisma.UserRoleWhereInput = {};
    if (roleFilter) {
      roleConditions.role = { code: roleFilter };
    }
    if (!isSuperAdmin) {
      roleConditions.hostelId = { in: assignedHostelIds };
    } else if (hostelFilter) {
      roleConditions.hostelId = hostelFilter;
    }

    if (Object.keys(roleConditions).length > 0) {
      where.roles = { some: roleConditions };
    }

    const [total, users] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ createdAt: 'desc' }, { email: 'asc' }],
        select: {
          id: true,
          email: true,
          fullName: true,
          phoneNumber: true,
          accountStatus: true,
          lastLoginAt: true,
          createdAt: true,
          roles: {
            select: {
              scopeType: true,
              hostelId: true,
              gateId: true,
              role: { select: { code: true, name: true } },
              hostel: { select: { id: true, name: true, code: true } },
              gate: { select: { id: true, name: true, code: true } },
            },
          },
        },
      }),
    ]);

    const mapped = users.map((u) => {
      const primary = u.roles[0];
      return {
        id: u.id,
        fullName: u.fullName,
        email: u.email,
        phoneNumber: u.phoneNumber,
        accountStatus: u.accountStatus,
        lastLoginAt: u.lastLoginAt,
        role: primary?.role.code || 'STUDENT',
        roleName: primary?.role.name || 'Student',
        scopeType: primary?.scopeType || 'GLOBAL',
        scopeId: primary?.hostelId || primary?.gateId || null,
        scopeLabel:
          primary?.hostel?.name ||
          primary?.gate?.name ||
          (primary?.scopeType === 'GLOBAL' ? 'Campus-Wide' : 'Unscoped'),
      };
    });

    return NextResponse.json({
      success: true,
      ...buildPaginatedResponse(mapped, total, page, limit),
    });
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    return NextResponse.json(body, { status: statusCode });
  }
}
