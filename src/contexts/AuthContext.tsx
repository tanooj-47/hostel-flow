'use client';

import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
} from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api-client';

export type UserRole =
  | 'STUDENT'
  | 'SECURITY_GUARD'
  | 'WARDEN'
  | 'MESS_ADMIN'
  | 'HOSTEL_ADMIN'
  | 'SUPER_ADMIN';

export type ScopeType = 'GLOBAL' | 'HOSTEL' | 'GATE';

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  phoneNumber?: string | null;
  accountStatus: string;
  role: UserRole;
  scopeType: ScopeType;
  scopeId?: string | null;
  studentId?: string;
  studentProfile?: {
    id: string;
    rollNumber: string;
    academicYear: number;
    department?: string | null;
    currentLocationState: string;
    biometricEnrolled: boolean;
    activeAllocation?: {
      id: string;
      bedId: string;
      bed: {
        bedCode: string;
        room: {
          roomNumber: string;
          floor: {
            floorNumber: number;
            block: {
              blockName: string;
              hostel: {
                id: string;
                hostelName: string;
                hostelCode: string;
              };
            };
          };
        };
      };
    } | null;
  } | null;
  staffProfile?: {
    id: string;
    employeeId: string;
    designation: string;
    department?: string | null;
    assignedHostelId?: string | null;
    assignedGateId?: string | null;
  } | null;
}

interface AuthContextType {
  user: UserProfile | null;
  role: UserRole | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isLoggingOut: boolean;
  login: (email: string, password: string) => Promise<UserProfile>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function getRoleDashboardPath(role: UserRole): string {
  switch (role) {
    case 'STUDENT':
      return '/student/dashboard';
    case 'SECURITY_GUARD':
      return '/guard/dashboard';
    case 'WARDEN':
      return '/warden/dashboard';
    case 'MESS_ADMIN':
      return '/mess-admin/dashboard';
    case 'HOSTEL_ADMIN':
    case 'SUPER_ADMIN':
      return '/admin/dashboard';
    default:
      return '/login';
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const router = useRouter();

  const refreshProfile = useCallback(async () => {
    try {
      const data = await api.get<UserProfile>('/api/auth/me');
      setUser(data);
      setIsLoggingOut(false);
    } catch {
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshProfile();
  }, [refreshProfile]);

  const login = async (
    email: string,
    password: string
  ): Promise<UserProfile> => {
    setIsLoggingOut(false);
    setIsLoading(true);
    try {
      const result = await api.post<{ token: string; user: UserProfile }>(
        '/api/auth/login',
        { email, password }
      );
      setUser(result.user);
      setIsLoading(false);
      return result.user;
    } catch (err) {
      setIsLoading(false);
      throw err;
    }
  };

  const logout = async () => {
    setIsLoggingOut(true);
    setIsLoading(true);
    try {
      await api.post('/api/auth/logout');
    } catch (e) {
      console.error('Logout error:', e);
    } finally {
      setUser(null);
      setIsLoading(false);
      router.replace('/login');
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        role: user?.role ?? null,
        isAuthenticated: !isLoading && !!user,
        isLoading,
        isLoggingOut,
        login,
        logout,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
