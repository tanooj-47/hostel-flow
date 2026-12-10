'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { MetricCard } from '@/components/ui/MetricCard';
import { EmptyState } from '@/components/ui/EmptyState';
import { api } from '@/lib/api-client';
import {
  QrCode,
  MapPin,
  Building,
  Calendar,
  CreditCard,
  ArrowRight,
  FileText,
  Coffee,
  Utensils,
  Cookie,
  Moon,
} from 'lucide-react';

interface StudentDashboardData {
  leaves: Array<{
    id: string;
    leaveType: string;
    startDate: string;
    endDate: string;
    status: string;
  }>;
  statement?: {
    accountNumber: string;
    currentBalance: number;
    status: string;
  };
}

export default function StudentDashboardPage() {
  const { user } = useAuth();
  const [data, setData] = useState<StudentDashboardData>({ leaves: [] });

  useEffect(() => {
    if (!user) return;
    async function loadData() {
      try {
        const [leavesRes, stmtRes] = await Promise.allSettled([
          api.get<
            Array<{
              id: string;
              leaveType: string;
              startDate: string;
              endDate: string;
              status: string;
            }>
          >('/api/leaves'),
          user?.studentId
            ? api.get<{
                accountNumber: string;
                currentBalance: number;
                status: string;
              }>(`/api/finance/statement/${user.studentId}`)
            : Promise.resolve(undefined),
        ]);

        setData({
          leaves:
            leavesRes.status === 'fulfilled' && Array.isArray(leavesRes.value)
              ? leavesRes.value
              : [],
          statement: stmtRes.status === 'fulfilled' ? stmtRes.value : undefined,
        });
      } catch (err) {
        console.error('Failed to load student dashboard:', err);
      }
    }

    loadData();
  }, [user]);

  const studentProfile = user?.studentProfile;
  const allocation = studentProfile?.activeAllocation;
  const isInside = studentProfile?.currentLocationState === 'INSIDE';

  return (
    <ProtectedRoute allowedRoles={['STUDENT']}>
      <AppShell
        pageTitle={`Welcome back, ${user?.fullName || 'Resident'}`}
        pageDescription="Resident Portal &bull; Identity, Permissions, Mess and Financials"
        actions={
          <Link href="/student/qr">
            <Button
              variant="primary"
              leftIcon={<QrCode className="h-4 w-4" />}
              className="bg-blue-600 shadow-md shadow-blue-500/25 hover:bg-blue-500"
            >
              Generate Dynamic Gate Pass
            </Button>
          </Link>
        }
      >
        {/* Top Status & Metrics Grid */}
        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            title="Gate Location State"
            value={isInside ? 'INSIDE HOSTEL' : 'OUTSIDE CAMPUS'}
            subtitle={
              isInside ? 'Verified through turnstile' : 'Exit pass recorded'
            }
            icon={MapPin}
            variant={isInside ? 'emerald' : 'amber'}
          />

          <MetricCard
            title="Room Allocation"
            value={
              allocation
                ? `${allocation.bed.room.roomNumber} - Bed ${allocation.bed.bedCode}`
                : 'Not Allocated'
            }
            subtitle={
              allocation
                ? `${allocation.bed.room.floor.block.hostel.hostelName}`
                : 'Pending allotment'
            }
            icon={Building}
            variant="blue"
          />

          <MetricCard
            title="Active Leave Passes"
            value={data.leaves.filter((l) => l.status === 'APPROVED').length}
            subtitle={`${data.leaves.filter((l) => l.status === 'PENDING').length} pending approval`}
            icon={Calendar}
            variant="purple"
          />

          <MetricCard
            title="Fee Account Balance"
            value={`₹${(data.statement?.currentBalance ?? 0).toLocaleString('en-IN')}`}
            subtitle={
              (data.statement?.currentBalance ?? 0) > 0
                ? 'Outstanding balance due'
                : 'All dues clear'
            }
            icon={CreditCard}
            variant={
              (data.statement?.currentBalance ?? 0) > 0 ? 'red' : 'emerald'
            }
          />
        </div>

        {/* Detailed Sections Grid */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Quick Gate Identity Card */}
          <Card className="hoverable border-blue-100 bg-gradient-to-b from-blue-50/60 via-white to-white shadow-card lg:col-span-1">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-base font-bold text-slate-900">
                  Quick Gate Pass
                </CardTitle>
                <Badge variant={isInside ? 'success' : 'warning'} dot>
                  {isInside ? 'IN RESIDENCE' : 'AWAY'}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="flex flex-col items-center text-center">
              <div className="my-2 flex h-20 w-20 items-center justify-center rounded-2xl bg-gradient-to-tr from-blue-700 to-blue-500 text-white shadow-lg shadow-blue-500/25">
                <QrCode className="h-10 w-10" />
              </div>
              <h4 className="mt-2 text-sm font-bold text-slate-800">
                Rotating 30-Second Pass
              </h4>
              <p className="mt-1 max-w-xs text-xs text-slate-500">
                Asymmetric Ed25519 digital signature with automatic rotation and
                replay prevention.
              </p>
              <Link href="/student/qr" className="mt-4 w-full">
                <Button variant="outline" size="sm" className="w-full">
                  Open Live Dynamic Pass
                </Button>
              </Link>
            </CardContent>
          </Card>

          {/* Recent Leave Requests */}
          <Card className="hoverable shadow-card lg:col-span-2">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-base font-bold text-slate-900">
                  Leave & Permission Applications
                </CardTitle>
                <Link
                  href="/student/leaves"
                  className="flex items-center space-x-1 text-xs font-semibold text-blue-600 transition-colors hover:text-blue-700"
                >
                  <span>View All</span>
                  <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            </CardHeader>
            <CardContent>
              {data.leaves.length === 0 ? (
                <EmptyState
                  icon={FileText}
                  title="No Active Leave Applications"
                  description="Apply for institutional, home, or medical leave before exiting campus overnight."
                  action={{
                    label: 'Apply for Leave',
                    href: '/student/leaves',
                    variant: 'outline',
                  }}
                  className="py-6"
                />
              ) : (
                <div className="divide-y divide-slate-100">
                  {data.leaves.slice(0, 3).map((leave) => (
                    <div
                      key={leave.id}
                      className="flex items-center justify-between py-3 text-xs"
                    >
                      <div>
                        <div className="flex items-center space-x-2">
                          <span className="font-bold uppercase tracking-wider text-slate-800">
                            {leave.leaveType} LEAVE
                          </span>
                          <Badge
                            variant={
                              leave.status === 'APPROVED'
                                ? 'success'
                                : leave.status === 'PENDING'
                                  ? 'warning'
                                  : 'danger'
                            }
                            size="sm"
                            dot
                          >
                            {leave.status}
                          </Badge>
                        </div>
                        <p className="mt-1 text-slate-500">
                          {new Date(leave.startDate).toLocaleDateString()}{' '}
                          &rarr; {new Date(leave.endDate).toLocaleDateString()}
                        </p>
                      </div>
                      <Link href="/student/leaves">
                        <Button variant="ghost" size="sm">
                          Details
                        </Button>
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Mess Timetable & Opt-Out */}
          <Card className="shadow-card lg:col-span-3">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-base font-bold text-slate-900">
                  Today&apos;s Mess Schedule & Dining Sessions
                </CardTitle>
                <Link
                  href="/student/mess"
                  className="text-xs font-semibold text-blue-600 transition-colors hover:text-blue-700"
                >
                  Manage Opt-Ins &rarr;
                </Link>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="hover:shadow-xs rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 transition-all hover:bg-white">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center space-x-1.5 text-xs font-bold text-slate-800">
                      <Coffee className="h-4 w-4 text-amber-500" />
                      <span>Breakfast</span>
                    </span>
                    <Badge variant="cyan" size="sm">
                      07:30 - 09:30
                    </Badge>
                  </div>
                  <p className="mt-2 text-xs text-slate-500">
                    Idli, Sambar, Upma, Tea/Coffee
                  </p>
                </div>
                <div className="hover:shadow-xs rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 transition-all hover:bg-white">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center space-x-1.5 text-xs font-bold text-slate-800">
                      <Utensils className="h-4 w-4 text-blue-500" />
                      <span>Lunch</span>
                    </span>
                    <Badge variant="cyan" size="sm">
                      12:30 - 14:30
                    </Badge>
                  </div>
                  <p className="mt-2 text-xs text-slate-500">
                    Rice, Dal Tadka, Seasonal Sabzi, Curd
                  </p>
                </div>
                <div className="hover:shadow-xs rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 transition-all hover:bg-white">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center space-x-1.5 text-xs font-bold text-slate-800">
                      <Cookie className="h-4 w-4 text-orange-500" />
                      <span>Snacks</span>
                    </span>
                    <Badge variant="cyan" size="sm">
                      17:00 - 18:30
                    </Badge>
                  </div>
                  <p className="mt-2 text-xs text-slate-500">
                    Samosa, Biscuits, Evening Tea
                  </p>
                </div>
                <div className="hover:shadow-xs rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 transition-all hover:bg-white">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center space-x-1.5 text-xs font-bold text-slate-800">
                      <Moon className="h-4 w-4 text-indigo-500" />
                      <span>Dinner</span>
                    </span>
                    <Badge variant="cyan" size="sm">
                      19:30 - 21:30
                    </Badge>
                  </div>
                  <p className="mt-2 text-xs text-slate-500">
                    Roti, Paneer Butter Masala, Jeera Rice
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
