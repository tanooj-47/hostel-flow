'use client';

import React from 'react';
import Link from 'next/link';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { MetricCard } from '@/components/ui/MetricCard';
import {
  UtensilsCrossed,
  ScanLine,
  Users,
  Clock,
  ShieldCheck,
} from 'lucide-react';

export default function MessAdminDashboardPage() {
  return (
    <ProtectedRoute allowedRoles={['MESS_ADMIN', 'SUPER_ADMIN']}>
      <AppShell
        pageTitle="Mess & Dining Administration"
        pageDescription="Cafeteria operations, meal session redemptions, attendance tracking, and demand planning"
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
        {/* Core Metrics */}
        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            title="Current Meal Session"
            value="DINNER"
            subtitle="19:30 - 21:30 Window"
            icon={Clock}
            variant="purple"
          />
          <MetricCard
            title="Redemptions Today"
            value="1,097"
            subtitle="Breakfast + Lunch + Snacks"
            icon={UtensilsCrossed}
            variant="emerald"
          />
          <MetricCard
            title="Expected Dinner Headcount"
            value="385"
            subtitle="Net of verified opt-outs & leaves"
            icon={Users}
            variant="blue"
          />
          <MetricCard
            title="Duplicate Scan Rejections"
            value="0 DETECTED"
            subtitle="Hostel-wide uniqueness enforced"
            icon={ShieldCheck}
            variant="emerald"
          />
        </div>

        {/* Operational Modules Grid */}
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          {/* Scanner Card */}
          <Card className="hoverable border-amber-200/90 bg-gradient-to-b from-amber-50/50 via-white to-white shadow-card md:col-span-1">
            <CardHeader>
              <CardTitle className="text-base font-bold text-slate-900">
                Meal Token Scanner
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col items-center text-center">
              <div className="my-2 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-tr from-amber-600 to-amber-500 text-white shadow-lg shadow-amber-500/25">
                <ScanLine className="h-8 w-8" />
              </div>
              <h4 className="mt-2 text-sm font-bold text-slate-800">
                Optical QR Token Scanner
              </h4>
              <p className="mt-1 max-w-xs text-xs text-slate-500">
                Verifies AES-256-GCM mess tokens with hostel-wide uniqueness
                (student + hostel + date + meal).
              </p>
              <Link href="/mess-admin/scanner" className="mt-4 w-full">
                <Button
                  variant="primary"
                  size="sm"
                  className="w-full bg-amber-600 shadow-sm shadow-amber-500/20 hover:bg-amber-500"
                >
                  Open Redemption Terminal
                </Button>
              </Link>
            </CardContent>
          </Card>

          {/* Timetable & Serving Windows */}
          <Card className="hoverable shadow-card md:col-span-1">
            <CardHeader>
              <CardTitle className="text-base font-bold text-slate-900">
                Serving Windows & Deadlines
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col items-center text-center">
              <div className="my-2 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-tr from-blue-700 to-blue-500 text-white shadow-lg shadow-blue-500/20">
                <Clock className="h-8 w-8" />
              </div>
              <h4 className="mt-2 text-sm font-bold text-slate-800">
                Session Schedules & Menus
              </h4>
              <p className="mt-1 max-w-xs text-xs text-slate-500">
                Configure dining hours, grace periods, opt-out cutoff times, and
                daily menus.
              </p>
              <Link href="/mess-admin/schedules" className="mt-4 w-full">
                <Button variant="outline" size="sm" className="w-full">
                  Configure Schedules
                </Button>
              </Link>
            </CardContent>
          </Card>

          {/* Reimbursements & Auditing */}
          <Card className="hoverable shadow-card md:col-span-1">
            <CardHeader>
              <CardTitle className="text-base font-bold text-slate-900">
                Reimbursement Engine
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col items-center text-center">
              <div className="my-2 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-tr from-purple-700 to-purple-500 text-white shadow-lg shadow-purple-500/20">
                <UtensilsCrossed className="h-8 w-8" />
              </div>
              <h4 className="mt-2 text-sm font-bold text-slate-800">
                Leave-Linked Rebates
              </h4>
              <p className="mt-1 max-w-xs text-xs text-slate-500">
                Audit approved absence claims with full-day dominance
                (SUPERSEDED_BY_FULL_DAY).
              </p>
              <Link href="/mess-admin/reimbursements" className="mt-4 w-full">
                <Button variant="outline" size="sm" className="w-full">
                  Review Rebate Claims
                </Button>
              </Link>
            </CardContent>
          </Card>
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
