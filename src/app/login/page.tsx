'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth, getRoleDashboardPath } from '@/contexts/AuthContext';
import { resolveSafeRedirect, RoleCode } from '@/lib/authorization/rbac';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import {
  Lock,
  Mail,
  ShieldCheck,
  AlertCircle,
  User,
  Shield,
  Utensils,
  KeyRound,
  GraduationCap,
} from 'lucide-react';

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectPath = searchParams.get('redirect');
  const { user, role, isAuthenticated, isLoading, login } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // If session verification completes and user is already authenticated, redirect to authorized dashboard
  useEffect(() => {
    if (!isLoading && isAuthenticated && user && role) {
      const defaultDashboard = getRoleDashboardPath(role);
      const destination = resolveSafeRedirect(
        redirectPath,
        role as RoleCode,
        defaultDashboard
      );
      router.replace(destination);
    }
  }, [isLoading, isAuthenticated, user, role, redirectPath, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      setErrorMessage('Please enter both your email address and password');
      return;
    }

    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      const authenticatedUser = await login(email, password);
      const defaultDashboard = getRoleDashboardPath(authenticatedUser.role);
      const destination = resolveSafeRedirect(
        redirectPath,
        authenticatedUser.role as RoleCode,
        defaultDashboard
      );
      router.replace(destination);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Authentication failed. Please verify your credentials.';
      setErrorMessage(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const setDemoCredentials = (demoEmail: string) => {
    setEmail(demoEmail);
    setPassword('HostelFlow2026!');
    setErrorMessage(null);
  };

  // Show loading indicator while session check runs to prevent form flash and premature redirects
  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-900">
        <div className="flex items-center space-x-3 text-slate-600">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
          <span>Verifying authentication gateway...</span>
        </div>
      </div>
    );
  }

  // If already authenticated, show redirecting state while effect executes
  if (isAuthenticated && user && role) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-900">
        <div className="flex items-center space-x-3 text-slate-600">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
          <span>Redirecting to authorized portal...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col justify-center bg-slate-50 px-4 py-12 sm:px-6 lg:px-8">
      <div className="text-center sm:mx-auto sm:w-full sm:max-w-md">
        <Link href="/" className="inline-block">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-600 text-lg font-extrabold text-white shadow-sm">
            HF
          </div>
        </Link>
        <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          HostelFlow
        </h1>
        <p className="mt-1 text-xs font-medium text-slate-600">
          Smart Hostel Management Platform &bull; Manage. Monitor. Simplify.
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        <Card className="border-slate-200 bg-white shadow-sm">
          <CardContent className="p-8">
            <h2 className="text-lg font-bold text-slate-900">
              Sign In to Portal
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Enter your institutional credentials to access your designated
              role portal.
            </p>

            {errorMessage && (
              <div
                role="alert"
                className="mt-4 flex items-center space-x-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700"
              >
                <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
                <span>{errorMessage}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="login-email"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Institutional Email
                </label>
                <Input
                  id="login-email"
                  type="email"
                  placeholder="e.g. resident@hostelflow.local"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  leftIcon={<Mail className="h-4 w-4 text-slate-400" />}
                  className="border-slate-300 bg-white text-base text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:ring-blue-600/20 sm:text-sm"
                  required
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Password
                  </label>
                  <Link
                    href="/forgot-password"
                    className="text-xs font-medium text-blue-600 transition-colors hover:text-blue-700"
                  >
                    Forgot password?
                  </Link>
                </div>
                <Input
                  id="login-password"
                  type="password"
                  placeholder="••••••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  leftIcon={<Lock className="h-4 w-4 text-slate-400" />}
                  className="border-slate-300 bg-white text-base text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:ring-blue-600/20 sm:text-sm"
                  required
                />
              </div>

              <Button
                type="submit"
                variant="primary"
                size="md"
                className="w-full bg-blue-600 py-2.5 font-semibold text-white shadow-sm hover:bg-blue-700"
                isLoading={isSubmitting}
              >
                Sign In
              </Button>
            </form>

            {/* Quick-Fill Demo Personas for Development Verification */}
            {process.env.NODE_ENV !== 'production' && (
              <div className="mt-8 border-t border-slate-200 pt-6">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Quick-Switch Demo Personas (Development Only)
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
                  <button
                    type="button"
                    onClick={() =>
                      setDemoCredentials('student@hostelflow.local')
                    }
                    className={`flex items-center space-x-2 rounded-lg border p-2 text-left transition-colors ${
                      email === 'student@hostelflow.local'
                        ? 'shadow-xs border-blue-600 bg-blue-50 text-blue-900'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <GraduationCap className="h-3.5 w-3.5 shrink-0 text-blue-600" />
                    <span className="truncate font-medium">Student</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDemoCredentials('guard@hostelflow.local')}
                    className={`flex items-center space-x-2 rounded-lg border p-2 text-left transition-colors ${
                      email === 'guard@hostelflow.local'
                        ? 'shadow-xs border-emerald-600 bg-emerald-50 text-emerald-900'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Shield className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    <span className="truncate font-medium">Gate Guard</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDemoCredentials('warden@hostelflow.local')
                    }
                    className={`flex items-center space-x-2 rounded-lg border p-2 text-left transition-colors ${
                      email === 'warden@hostelflow.local'
                        ? 'shadow-xs border-purple-600 bg-purple-50 text-purple-900'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-purple-600" />
                    <span className="truncate font-medium">Warden</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDemoCredentials('mess@hostelflow.local')}
                    className={`flex items-center space-x-2 rounded-lg border p-2 text-left transition-colors ${
                      email === 'mess@hostelflow.local'
                        ? 'shadow-xs border-amber-600 bg-amber-50 text-amber-900'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Utensils className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                    <span className="truncate font-medium">Mess Admin</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDemoCredentials('hosteladmin@hostelflow.local')
                    }
                    className={`flex items-center space-x-2 rounded-lg border p-2 text-left transition-colors ${
                      email === 'hosteladmin@hostelflow.local'
                        ? 'shadow-xs border-cyan-600 bg-cyan-50 text-cyan-900'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <User className="h-3.5 w-3.5 shrink-0 text-cyan-600" />
                    <span className="truncate font-medium">Hostel Admin</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDemoCredentials('superadmin@hostelflow.local')
                    }
                    className={`flex items-center space-x-2 rounded-lg border p-2 text-left transition-colors ${
                      email === 'superadmin@hostelflow.local'
                        ? 'shadow-xs border-red-600 bg-red-50 text-red-900'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <KeyRound className="h-3.5 w-3.5 shrink-0 text-red-600" />
                    <span className="truncate font-medium">Super Admin</span>
                  </button>
                </div>
              </div>
            )}

            <div className="mt-6 text-center text-xs text-slate-600">
              Need a resident account?{' '}
              <Link
                href="/register"
                className="font-semibold text-blue-600 hover:underline"
              >
                Submit Onboarding Request
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-900">
          <div className="flex items-center space-x-3 text-slate-600">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
            <span>Loading authentication gateway...</span>
          </div>
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
