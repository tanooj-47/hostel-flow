'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { MetricCard } from '@/components/ui/MetricCard';
import { api } from '@/lib/api-client';
import {
  Users,
  Building,
  Calendar,
  ShieldAlert,
  CheckCircle,
} from 'lucide-react';

interface WardenDashboardData {
  occupancy: {
    totalAllocated: number;
    insideCount: number;
    outsideCount: number;
  };
  pendingLeavesCount: number;
  activeViolationsCount: number;
}

export default function WardenDashboardPage() {
  const [data, setData] = useState<WardenDashboardData>({
    occupancy: { totalAllocated: 0, insideCount: 0, outsideCount: 0 },
    pendingLeavesCount: 0,
    activeViolationsCount: 0,
  });

  useEffect(() => {
    async function loadWardenStats() {
      try {
        const [occRes, leavesRes, violationsRes] = await Promise.allSettled([
          api.get<{
            totalAllocated: number;
            insideCount: number;
            outsideCount: number;
          }>('/api/movements/occupancy'),
          api.get<Array<{ id: string; status: string }>>('/api/leaves'),
          api.get<Array<{ id: string; status: string }>>(
            '/api/rules/violations'
          ),
        ]);

        const occupancy =
          occRes.status === 'fulfilled'
            ? occRes.value
            : { totalAllocated: 0, insideCount: 0, outsideCount: 0 };
        const leaves =
          leavesRes.status === 'fulfilled' && Array.isArray(leavesRes.value)
            ? leavesRes.value
            : [];
        const violations =
          violationsRes.status === 'fulfilled' &&
          Array.isArray(violationsRes.value)
            ? violationsRes.value
            : [];

        setData({
          occupancy,
          pendingLeavesCount: leaves.filter((l) => l.status === 'PENDING')
            .length,
          activeViolationsCount: violations.filter(
            (v) => v.status === 'PENDING'
          ).length,
        });
      } catch (err) {
        console.error('Failed to load warden dashboard:', err);
      }
    }
    loadWardenStats();
  }, []);

  return (
    <ProtectedRoute allowedRoles={['WARDEN', 'HOSTEL_ADMIN', 'SUPER_ADMIN']}>
      <AppShell
        pageTitle="Hostel Warden Operations Dashboard"
        pageDescription="Residential monitoring, leave authorizations, curfew discipline, and room allocations"
        actions={
          <div className="flex space-x-2">
            <Link href="/warden/leaves">
              <Button
                variant="primary"
                leftIcon={<Calendar className="h-4 w-4" />}
                className="shadow-sm shadow-blue-500/20"
              >
                Review Leaves ({data.pendingLeavesCount})
              </Button>
            </Link>
            <Link href="/warden/allocations">
              <Button
                variant="outline"
                leftIcon={<Building className="h-4 w-4" />}
              >
                Bed Allocations
              </Button>
            </Link>
          </div>
        }
      >
        {/* Core Metrics */}
        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            title="Total Hostel Residents"
            value={data.occupancy.totalAllocated}
            subtitle="Active bed allocations"
            icon={Users}
            variant="blue"
          />
          <MetricCard
            title="Inside Residence"
            value={data.occupancy.insideCount}
            subtitle="Verified turnstile ingress"
            icon={CheckCircle}
            variant="emerald"
          />
          <MetricCard
            title="Pending Leave Review"
            value={data.pendingLeavesCount}
            subtitle="Applications awaiting warden action"
            icon={Calendar}
            variant={data.pendingLeavesCount > 0 ? 'amber' : 'slate'}
          />
          <MetricCard
            title="Active Curfew Violations"
            value={data.activeViolationsCount}
            subtitle="Requires disciplinary review / fine"
            icon={ShieldAlert}
            variant={data.activeViolationsCount > 0 ? 'red' : 'emerald'}
          />
        </div>

        {/* Operational Modules Grid */}
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          {/* Quick Leave Review Action Card */}
          <Card className="hoverable border-amber-200/90 bg-gradient-to-b from-amber-50/40 via-white to-white shadow-card">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-base font-bold text-slate-900">
                  Leave & Hourly Passes
                </CardTitle>
                <Badge
                  variant={data.pendingLeavesCount > 0 ? 'warning' : 'success'}
                  dot
                >
                  {data.pendingLeavesCount} Pending
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-xs text-slate-600">
                Residents require institutional approval prior to overnight
                departure. Inspect destinations and parental confirmations.
              </p>
              <div className="flex flex-col gap-2 pt-2">
                <Link href="/warden/leaves" className="w-full">
                  <Button variant="primary" size="sm" className="w-full">
                    Open Leave Approval Queue &rarr;
                  </Button>
                </Link>
                <Link href="/warden/permissions" className="w-full">
                  <Button variant="outline" size="sm" className="w-full">
                    Hourly Permission Passes
                  </Button>
                </Link>
              </div>
            </CardContent>
          </Card>

          {/* Curfew & Rules Engine Card */}
          <Card className="hoverable border-red-200/90 bg-gradient-to-b from-red-50/30 via-white to-white shadow-card">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-base font-bold text-slate-900">
                  Curfew Discipline
                </CardTitle>
                <Badge
                  variant={
                    data.activeViolationsCount > 0 ? 'danger' : 'neutral'
                  }
                  dot
                >
                  {data.activeViolationsCount} Active
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-xs text-slate-600">
                Rule engine evaluates late arrivals deterministically:
                <code className="mt-1 block rounded bg-slate-100 p-1.5 font-mono text-[10px] text-slate-700">
                  ORDER BY priority_precedence DESC, created_at DESC, id ASC
                </code>
              </p>
              <div className="pt-2">
                <Link href="/warden/rules" className="w-full">
                  <Button variant="outline" size="sm" className="w-full">
                    Manage Curfew Rules & Violations
                  </Button>
                </Link>
              </div>
            </CardContent>
          </Card>

          {/* Allocations & Vacancy Card */}
          <Card className="hoverable border-blue-200/90 bg-gradient-to-b from-blue-50/40 via-white to-white shadow-card">
            <CardHeader>
              <CardTitle className="text-base font-bold text-slate-900">
                Room & Bed Inventory
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-xs text-slate-600">
                64-bit PostgreSQL advisory locking ensures zero
                double-allocations. Same-day transfers execute under clean
                contiguity (D-1 / D).
              </p>
              <div className="flex flex-col gap-2 pt-2">
                <Link href="/warden/allocations" className="w-full">
                  <Button variant="outline" size="sm" className="w-full">
                    Allocate & Transfer Beds
                  </Button>
                </Link>
                <Link href="/warden/students" className="w-full">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full text-slate-700"
                  >
                    Resident Directory & Search
                  </Button>
                </Link>
              </div>
            </CardContent>
          </Card>
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
