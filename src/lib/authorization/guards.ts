import { NextRequest } from 'next/server';
import { verifyToken, UserTokenPayload } from '@/lib/auth/jwt';
import {
  AuthenticatedUser,
  RoleCode,
  hasRole,
  isAuthorizedForHostel,
  isAuthorizedForGate,
} from './rbac';
import { AppError } from '@/lib/errors';
import { prisma } from '@/lib/prisma';

export function extractTokenFromRequest(
  request: Request | NextRequest
): string | null {
  // 1. Check Authorization header
  const authHeader = request.headers.get('authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.substring(7).trim();
  }

  // 2. Check Cookie (hostelflow_session)
  const cookieHeader = request.headers.get('cookie');
  if (cookieHeader) {
    const cookies = cookieHeader.split(';').map((c) => c.trim());
    const sessionCookie = cookies.find((c) =>
      c.startsWith('hostelflow_session=')
    );
    if (sessionCookie) {
      return sessionCookie.substring('hostelflow_session='.length).trim();
    }
  }

  return null;
}

/**
 * Resolves the authenticated user from the request token.
 * Validates token signature, expiration, and database account active status.
 */
export async function getAuthenticatedUser(
  request: Request | NextRequest
): Promise<AuthenticatedUser | null> {
  const token = extractTokenFromRequest(request);
  if (!token) return null;

  const payload: UserTokenPayload | null = verifyToken(token);
  if (!payload || !payload.userId) return null;

  // Verify account is active in database
  const user = await prisma.user.findUnique({
    where: { id: payload.userId },
    include: {
      roles: {
        include: {
          role: true,
        },
      },
      studentProfile: true,
      staffProfile: true,
    },
  });

  if (!user || user.accountStatus !== 'ACTIVE' || user.deletedAt) {
    return null;
  }

  return {
    id: user.id,
    email: user.email,
    roles: user.roles.map((ur) => ({
      code: ur.role.code as RoleCode,
      scopeType: ur.scopeType,
      hostelId: ur.hostelId,
      gateId: ur.gateId,
    })),
    studentId: user.studentProfile?.id ?? null,
    staffId: user.staffProfile?.id ?? null,
  };
}

/**
 * Guard: Requires a valid authenticated user.
 */
export async function requireAuth(
  request: Request | NextRequest
): Promise<AuthenticatedUser> {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    throw AppError.unauthorized('Authentication required');
  }
  return user;
}

/**
 * Guard: Requires authentication and at least one matching role.
 */
export async function requireRole(
  request: Request | NextRequest,
  allowedRoles: RoleCode[]
): Promise<AuthenticatedUser> {
  const user = await requireAuth(request);
  if (!hasRole(user, allowedRoles)) {
    throw AppError.forbidden(
      `Access denied: requires one of [${allowedRoles.join(', ')}]`
    );
  }
  return user;
}

/**
 * Guard: Requires role permission scoped to a specific hostel.
 */
export async function requireHostelScope(
  request: Request | NextRequest,
  hostelId: string,
  allowedRoles: RoleCode[] = [
    'SUPER_ADMIN',
    'HOSTEL_ADMIN',
    'WARDEN',
    'MESS_ADMIN',
  ]
): Promise<AuthenticatedUser> {
  const user = await requireRole(request, allowedRoles);
  if (!isAuthorizedForHostel(user, hostelId)) {
    throw AppError.forbidden(
      `Access denied: user is not authorized for hostel ${hostelId}`
    );
  }
  return user;
}

/**
 * Guard: Requires role permission scoped to a specific gate.
 */
export async function requireGateScope(
  request: Request | NextRequest,
  gateId: string,
  allowedRoles: RoleCode[] = ['SUPER_ADMIN', 'SECURITY_GUARD']
): Promise<AuthenticatedUser> {
  const user = await requireRole(request, allowedRoles);
  if (!isAuthorizedForGate(user, gateId)) {
    throw AppError.forbidden(
      `Access denied: user is not authorized for gate ${gateId}`
    );
  }
  return user;
}
