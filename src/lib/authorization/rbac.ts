export type RoleCode =
  | 'SUPER_ADMIN'
  | 'HOSTEL_ADMIN'
  | 'WARDEN'
  | 'SECURITY_GUARD'
  | 'MESS_ADMIN'
  | 'STUDENT';

export type RoleScopeType = 'GLOBAL' | 'HOSTEL' | 'GATE';

export interface UserRoleAssignment {
  code: RoleCode;
  scopeType: RoleScopeType;
  hostelId?: string | null;
  gateId?: string | null;
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  roles: UserRoleAssignment[];
  studentId?: string | null;
  staffId?: string | null;
}

/**
 * Checks whether an authenticated user has at least one of the specified role codes.
 */
export function hasRole(
  user: AuthenticatedUser,
  allowedRoles: RoleCode[]
): boolean {
  if (!user || !user.roles || user.roles.length === 0) return false;
  // SUPER_ADMIN has global role bypass
  if (user.roles.some((r) => r.code === 'SUPER_ADMIN')) return true;
  return user.roles.some((r) => allowedRoles.includes(r.code));
}

/**
 * Checks whether an authenticated user is authorized for a specific hostel.
 * - SUPER_ADMIN is authorized for all hostels.
 * - GLOBAL scoped roles are authorized for all hostels.
 * - HOSTEL scoped roles are only authorized for their assigned hostelId.
 */
export function isAuthorizedForHostel(
  user: AuthenticatedUser,
  hostelId: string | null | undefined
): boolean {
  if (!user || !user.roles) return false;
  if (!hostelId) return true; // No specific hostel constraint requested

  // SUPER_ADMIN has full institutional access
  if (user.roles.some((r) => r.code === 'SUPER_ADMIN')) return true;

  return user.roles.some((r) => {
    if (r.scopeType === 'GLOBAL') return true;
    if (r.scopeType === 'HOSTEL' && r.hostelId === hostelId) return true;
    return false;
  });
}

/**
 * Checks whether an authenticated user (e.g. Security Guard) is authorized for a specific gate.
 */
export function isAuthorizedForGate(
  user: AuthenticatedUser,
  gateId: string | null | undefined
): boolean {
  if (!user || !user.roles) return false;
  if (!gateId) return true;

  if (user.roles.some((r) => r.code === 'SUPER_ADMIN')) return true;

  return user.roles.some((r) => {
    if (r.scopeType === 'GLOBAL') return true;
    if (r.scopeType === 'GATE' && r.gateId === gateId) return true;
    return false;
  });
}

/**
 * Checks student resource ownership.
 * A student can only view/mutate their own student record unless the actor is staff/admin.
 */
export function canAccessStudentResource(
  user: AuthenticatedUser,
  targetStudentUserId: string,
  targetHostelId?: string | null
): boolean {
  // If the user is the student themselves
  if (user.id === targetStudentUserId) return true;

  // Otherwise, require staff role authorized for the student's hostel
  if (
    hasRole(user, [
      'SUPER_ADMIN',
      'HOSTEL_ADMIN',
      'WARDEN',
      'MESS_ADMIN',
      'SECURITY_GUARD',
    ])
  ) {
    return isAuthorizedForHostel(user, targetHostelId);
  }

  return false;
}

/**
 * Validates that a redirect path is a safe internal relative URL.
 * Prevents open-redirect attacks (e.g. "//attacker.com", "https://attacker.com", "javascript:...").
 */
export function isSafeRedirectPath(
  path: string | null | undefined
): path is string {
  if (!path || typeof path !== 'string') return false;
  const trimmed = path.trim();
  // Must start with exactly one forward slash, followed by a non-slash character
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('/\\')
  ) {
    return false;
  }
  // Must not contain colon before query or slash (blocks protocols like javascript:, http:, etc.)
  const queryIndex = trimmed.indexOf('?');
  const pathPart =
    queryIndex !== -1 ? trimmed.substring(0, queryIndex) : trimmed;
  if (pathPart.includes(':')) {
    return false;
  }
  // Must not contain backslashes or control characters
  if (trimmed.includes('\\') || /[\x00-\x1F\x7F]/.test(trimmed)) {
    return false;
  }
  return true;
}

/**
 * Checks whether a requested relative path is authorized for the user's role.
 * Prevents cross-role navigation that would cause unauthorized 403 access-denied loops.
 */
export function isPathAuthorizedForRole(path: string, role: RoleCode): boolean {
  if (!isSafeRedirectPath(path)) return false;

  const normalized = path.split('?')[0].split('#')[0];

  // Shared routes accessible by any authenticated role
  if (
    normalized === '/' ||
    normalized.startsWith('/notifications') ||
    normalized.startsWith('/settings')
  ) {
    return true;
  }

  // Role-specific portals
  if (normalized.startsWith('/student/')) {
    return role === 'STUDENT' || role === 'SUPER_ADMIN';
  }

  if (normalized.startsWith('/guard/')) {
    return role === 'SECURITY_GUARD' || role === 'SUPER_ADMIN';
  }

  if (normalized.startsWith('/warden/')) {
    return (
      role === 'WARDEN' || role === 'HOSTEL_ADMIN' || role === 'SUPER_ADMIN'
    );
  }

  if (normalized.startsWith('/mess-admin/')) {
    return role === 'MESS_ADMIN' || role === 'SUPER_ADMIN';
  }

  if (normalized.startsWith('/admin/')) {
    return role === 'HOSTEL_ADMIN' || role === 'SUPER_ADMIN';
  }

  return false;
}

/**
 * Resolves the destination redirect path safely:
 * Returns the requested redirect if it is both a safe relative path and authorized for the user's role;
 * otherwise falls back to the default role dashboard path.
 */
export function resolveSafeRedirect(
  redirectPath: string | null | undefined,
  role: RoleCode,
  defaultPath: string
): string {
  if (
    redirectPath &&
    isSafeRedirectPath(redirectPath) &&
    isPathAuthorizedForRole(redirectPath, role)
  ) {
    return redirectPath;
  }
  return defaultPath;
}
