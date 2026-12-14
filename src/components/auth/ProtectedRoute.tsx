'use client';

import React, { useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useAuth, UserRole } from '@/contexts/AuthContext';
import { Loader2, ShieldAlert } from 'lucide-react';

interface ProtectedRouteProps {
  children: React.ReactNode;
  allowedRoles?: UserRole[];
}

export function ProtectedRoute({
  children,
  allowedRoles,
}: ProtectedRouteProps) {
  const { role, isAuthenticated, isLoading, isLoggingOut } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!isLoading) {
      if (!isAuthenticated) {
        router.replace(
          isLoggingOut
            ? '/login'
            : `/login?redirect=${encodeURIComponent(pathname)}`
        );
      } else if (allowedRoles && role && !allowedRoles.includes(role)) {
        router.replace('/unauthorized');
      }
    }
  }, [
    isLoading,
    isAuthenticated,
    isLoggingOut,
    role,
    allowedRoles,
    router,
    pathname,
  ]);

  if (isLoading) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center p-8">
        <Loader2 className="h-10 w-10 animate-spin text-blue-600" />
        <p className="mt-4 text-sm font-medium text-slate-500">
          Verifying secure session...
        </p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return null;
  }

  if (allowedRoles && role && !allowedRoles.includes(role)) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center p-8 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-red-100 text-red-600">
          <ShieldAlert className="h-8 w-8" />
        </div>
        <h2 className="mt-4 text-xl font-bold text-slate-900">
          Access Restricted
        </h2>
        <p className="mt-2 max-w-md text-sm text-slate-600">
          Your role ({role}) does not have permission to access this portal
          page.
        </p>
        <button
          onClick={() => router.replace('/')}
          className="mt-6 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          Return to Home
        </button>
      </div>
    );
  }

  return <>{children}</>;
}
