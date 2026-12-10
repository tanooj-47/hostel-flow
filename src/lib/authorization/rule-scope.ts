import { AuthenticatedUser, hasRole } from '@/lib/authorization/rbac';
import { AppError } from '@/lib/errors';

/**
 * Resolves the authorized hostelId for rule management and enforces
 * cross-hostel isolation for WARDEN and HOSTEL_ADMIN.
 * SUPER_ADMIN with GLOBAL scope may manage any hostel or global rules.
 */
export function resolveAuthorizedRuleHostelId(
  user: AuthenticatedUser,
  requestedHostelId?: string | null
): string | null {
  const isSuperAdmin = hasRole(user, ['SUPER_ADMIN']);
  if (isSuperAdmin) {
    return requestedHostelId ?? null;
  }

  const assignedHostelIds = user.roles
    .filter((r) => r.scopeType === 'HOSTEL' && r.hostelId)
    .map((r) => r.hostelId as string);

  if (assignedHostelIds.length === 0) {
    throw AppError.forbidden(
      'No hostel scope assigned to your administrative account'
    );
  }

  if (requestedHostelId) {
    if (!assignedHostelIds.includes(requestedHostelId)) {
      throw AppError.forbidden(
        'Cross-hostel rule management denied: you are not assigned to this hostel'
      );
    }
    return requestedHostelId;
  }

  return assignedHostelIds[0];
}
