export type UserRole =
  | 'STUDENT'
  | 'SECURITY_GUARD'
  | 'WARDEN'
  | 'MESS_ADMIN'
  | 'HOSTEL_ADMIN'
  | 'SUPER_ADMIN';

export interface UserSession {
  userId: string;
  email: string;
  role: UserRole;
  fullName: string;
  hostelBlockId?: string;
}

export type MovementType = 'ENTRY' | 'EXIT';

export type VerificationStatus =
  | 'LOCALLY_VERIFIED'
  | 'PENDING_SYNC'
  | 'SERVER_CONFIRMED'
  | 'CONFLICT_REJECTED'
  | 'FLAGGED_MANUAL';

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
}
