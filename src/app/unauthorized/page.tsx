'use client';

import { useRouter } from 'next/navigation';
import { useAuth, getRoleDashboardPath } from '@/contexts/AuthContext';
import { ShieldAlert, ArrowLeft, Home } from 'lucide-react';
import { Button } from '@/components/ui/Button';

export default function UnauthorizedPage() {
  const router = useRouter();
  const { user, role } = useAuth();

  const handleReturn = () => {
    if (role) {
      router.push(getRoleDashboardPath(role));
    } else {
      router.push('/login');
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 p-6 text-center">
      <div className="flex h-20 w-20 items-center justify-center rounded-3xl border border-red-200 bg-red-50 text-red-600">
        <ShieldAlert className="h-10 w-10" />
      </div>

      <h1 className="mt-6 text-3xl font-extrabold tracking-tight text-slate-900">
        403 — Unauthorized Access
      </h1>

      <p className="mt-2 max-w-md text-sm text-slate-600">
        Your current account role ({role || 'Guest'}) does not have permission
        to access the requested portal or administrative resource.
      </p>

      {user && (
        <div className="shadow-xs mt-4 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs text-slate-700">
          Signed in as:{' '}
          <strong className="text-slate-900">{user.fullName}</strong> (
          {user.email})
        </div>
      )}

      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Button
          variant="outline"
          onClick={() => router.push('/')}
          leftIcon={<Home className="h-4 w-4" />}
        >
          Landing Page
        </Button>
        <Button
          variant="primary"
          onClick={handleReturn}
          leftIcon={<ArrowLeft className="h-4 w-4" />}
        >
          Return to My Portal
        </Button>
      </div>
    </div>
  );
}
