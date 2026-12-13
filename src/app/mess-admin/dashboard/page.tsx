'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { MetricCard } from '@/components/ui/MetricCard';
import { api } from '@/lib/api-client';
import {
  UtensilsCrossed,
  ScanLine,
  Users,
  Clock,
  ReceiptText,
  CalendarClock,
} from 'lucide-react';

interface MessDashboardData {
  facility: {
    id: string;
    code: string;
    name: string;
    capacity: number;
    hostelName: string;
  } | null;
  currentSession: {
    id: string;
    mealType: string;
    displayName: string;
    startTime: string;
    endTime: string;
  } | null;
  schedules: Array<{
    id: string;
    mealType: string;
    displayName: string;
    startTime: string;
    endTime: string;
  }>;
  eligibleStudents: number;
  redemptionsToday: number;
  optedOutToday: number;
  expectedHeadcount: number;
  reimbursements: {
    pending: number;
    approved: number;
    rejected: number;
  };
  recentRedemptions: Array<{
    id: string;
    mealType: string;
    redemptionTimestamp: string;
    student?: {
      rollNumber: string;
      user: { fullName: string };
    };
  }>;
}

export default function MessAdminDashboardPage() {
  const [data, setData] = useState<MessDashboardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadDashboard() {
      setIsLoading(true);
      setError(null);
      try {
        const res = await api.get<MessDashboardData>('/api/mess/dashboard');
        setData(res);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Failed to load mess metrics'
        );
      } finally {
        setIsLoading(false);
      }
    }
    loadDashboard();
  }, []);

  return (
    <ProtectedRoute allowedRoles={['MESS_ADMIN', 'SUPER_ADMIN']}>
      <AppShell
        pageTitle="Mess & Dining Administration"
        pageDescription={
          data?.facility
            ? `${data.facility.name} (${data.facility.hostelName})`
            : 'Cafeteria operations, meal session redemptions, attendance tracking, and demand planning'
        }
        actions={
          <Link href="/mess-admin/scanner">
            <Button
              variant="primary"
              leftIcon={<ScanLine className="h-4 w-4" />}
              className="bg-amber-600 shadow-md shadow-amber-500/25 hover:bg-amber-500"
            >
              Launch Dining Scanner
            </Button>
          </Link>
        }
      >
        {error && (
          <div
            role="alert"
            className="mb-6 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700"
          >
            {error}
          </div>
        )}

        {/* Core Metrics */}
        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            title="Current Meal Session"
            value={
              isLoading
                ? '...'
                : data?.currentSession?.mealType || 'NO ACTIVE WINDOW'
            }
            subtitle={
              data?.currentSession
                ? `${data.currentSession.startTime} - ${data.currentSession.endTime} IST`
                : 'Configure schedules'
            }
            icon={Clock}
            variant="purple"
          />
          <MetricCard
            title="Redemptions Today"
            value={isLoading ? '...' : (data?.redemptionsToday ?? 0)}
            subtitle={`${data?.eligibleStudents ?? 0} eligible residents`}
            icon={UtensilsCrossed}
            variant="emerald"
          />
          <MetricCard
            title="Expected Headcount"
            value={isLoading ? '...' : (data?.expectedHeadcount ?? 0)}
            subtitle={`${data?.optedOutToday ?? 0} opted out today`}
            icon={Users}
            variant="blue"
          />
          <MetricCard
            title="Pending Reimbursements"
            value={isLoading ? '...' : (data?.reimbursements.pending ?? 0)}
            subtitle={`${data?.reimbursements.approved ?? 0} approved • ${data?.reimbursements.rejected ?? 0} rejected`}
            icon={ReceiptText}
            variant="amber"
          />
        </div>

        {/* Operational Modules Grid */}
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          <Card className="hoverable border-amber-200/90 bg-gradient-to-b from-amber-50/50 via-white to-white shadow-card">
            <CardHeader>
              <CardTitle className="text-base font-bold text-slate-900">
                Meal Token Scanner
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col items-center text-center">
              <div className="my-2 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-600 text-white shadow-sm">
                <ScanLine className="h-7 w-7" />
              </div>
              <p className="mt-2 text-xs text-slate-600">
                Verify student Mess ID credentials with hostel-wide single
                redemption enforcement.
              </p>
              <Link href="/mess-admin/scanner" className="mt-4 w-full">
                <Button
                  variant="primary"
                  size="sm"
                  className="w-full bg-amber-600 hover:bg-amber-700"
                >
                  Open Redemption Terminal
                </Button>
              </Link>
            </CardContent>
          </Card>

          <Card className="hoverable shadow-card">
            <CardHeader>
              <CardTitle className="text-base font-bold text-slate-900">
                Active Serving Windows
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {isLoading ? (
                <p className="text-xs text-slate-500">Loading schedules...</p>
              ) : (data?.schedules?.length ?? 0) === 0 ? (
                <p className="text-xs text-slate-500">
                  No active schedules configured.
                </p>
              ) : (
                data?.schedules.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                  >
                    <span className="font-semibold text-slate-800">
                      {s.mealType}
                    </span>
                    <span className="font-mono text-slate-600">
                      {s.startTime} - {s.endTime}
                    </span>
                  </div>
                ))
              )}
              <Link href="/mess-admin/schedules" className="block pt-2">
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<CalendarClock className="h-3.5 w-3.5" />}
                  className="w-full"
                >
                  Manage Schedules
                </Button>
              </Link>
            </CardContent>
          </Card>

          <Card className="hoverable shadow-card">
            <CardHeader>
              <CardTitle className="text-base font-bold text-slate-900">
                Recent Meal Redemptions
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {isLoading ? (
                <p className="text-xs text-slate-500">Loading activity...</p>
              ) : (data?.recentRedemptions?.length ?? 0) === 0 ? (
                <p className="text-xs text-slate-500">
                  No recent meal redemptions recorded.
                </p>
              ) : (
                data?.recentRedemptions.slice(0, 5).map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between border-b border-slate-100 pb-2 text-xs last:border-0"
                  >
                    <div>
                      <p className="font-semibold text-slate-800">
                        {r.student?.user.fullName || 'Resident'}
                      </p>
                      <p className="font-mono text-[10px] text-slate-500">
                        {r.student?.rollNumber}
                      </p>
                    </div>
                    <Badge variant="success" size="sm">
                      {r.mealType}
                    </Badge>
                  </div>
                ))
              )}
              <Link href="/mess-admin/attendance" className="block pt-2">
                <Button variant="outline" size="sm" className="w-full">
                  View Full Attendance Audit
                </Button>
              </Link>
            </CardContent>
          </Card>
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
