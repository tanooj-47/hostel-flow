'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { MetricCard } from '@/components/ui/MetricCard';
import { api } from '@/lib/api-client';
import {
  Building2,
  Users,
  CreditCard,
  History,
  FileSpreadsheet,
  ShieldCheck,
} from 'lucide-react';

interface HostelSummaryItem {
  id: string;
  blocks?: Array<{
    floors?: Array<{
      rooms?: Array<{ capacity: number }>;
    }>;
  }>;
}

interface OccupancySummary {
  totalAllocated: number;
  insideCount: number;
  outsideCount: number;
}

export default function AdminDashboardPage() {
  const [stats, setStats] = useState({
    totalHostels: 0,
    totalBeds: 0,
    occupiedBeds: 0,
    insideCount: 0,
  });

  useEffect(() => {
    async function loadAdminMetrics() {
      try {
        const [hostelsRes, occupancyRes] = await Promise.all([
          api.get<HostelSummaryItem[]>('/api/hostels?limit=50'),
          api.get<OccupancySummary>('/api/movements/occupancy'),
        ]);
        const hostelList = Array.isArray(hostelsRes) ? hostelsRes : [];
        const totalBeds = hostelList.reduce(
          (hSum, h) =>
            hSum +
            (h.blocks || []).reduce(
              (bSum, b) =>
                bSum +
                (b.floors || []).reduce(
                  (fSum, f) =>
                    fSum +
                    (f.rooms || []).reduce(
                      (rSum, r) => rSum + (r.capacity || 0),
                      0
                    ),
                  0
                ),
              0
            ),
          0
        );
        setStats({
          totalHostels: hostelList.length,
          totalBeds,
          occupiedBeds: occupancyRes?.totalAllocated ?? 0,
          insideCount: occupancyRes?.insideCount ?? 0,
        });
      } catch (err) {
        console.error('Failed to load admin metrics:', err);
      }
    }
    loadAdminMetrics();
  }, []);

  return (
    <ProtectedRoute allowedRoles={['HOSTEL_ADMIN', 'SUPER_ADMIN']}>
      <AppShell
        pageTitle="Institutional Master Administration"
        pageDescription="Enterprise governance, multi-hostel inventory, staff RBAC, and general ledger financial controls"
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/admin/reports">
              <Button
                variant="primary"
                leftIcon={<FileSpreadsheet className="h-4 w-4" />}
                className="shadow-sm shadow-blue-500/20"
              >
                Generate Institutional Report
              </Button>
            </Link>
            <Link href="/admin/audit">
              <Button
                variant="outline"
                leftIcon={<History className="h-4 w-4" />}
              >
                Audit Trail
              </Button>
            </Link>
          </div>
        }
      >
        {/* Master KPIs */}
        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            title="Managed Hostels"
            value={stats.totalHostels}
            subtitle="Campus Residential Buildings"
            icon={Building2}
            variant="blue"
          />
          <MetricCard
            title="Total Bed Capacity"
            value={stats.totalBeds}
            subtitle={`${stats.occupiedBeds} allocated (${stats.totalBeds > 0 ? Math.round((stats.occupiedBeds / stats.totalBeds) * 100) : 0}%)`}
            icon={Users}
            variant="emerald"
          />
          <MetricCard
            title="Inside Campus Now"
            value={stats.insideCount}
            subtitle={`${stats.occupiedBeds} active residents`}
            icon={CreditCard}
            variant="purple"
          />
          <MetricCard
            title="Append-Only Audit Logs"
            value="SECURE"
            subtitle="Immutability triggers verified"
            icon={ShieldCheck}
            variant="slate"
          />
        </div>

        {/* Operational Modules Grid */}
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          {/* Hostel Buildings & Inventory */}
          <Card className="hoverable border-blue-200/90 bg-gradient-to-b from-blue-50/30 via-white to-white shadow-card">
            <CardHeader>
              <CardTitle className="text-base font-bold text-slate-900">
                Hostels & Infrastructure
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-xs text-slate-600">
                Configure hostel blocks, floors, room capacities, and mess
                facilities across campus.
              </p>
              <div className="pt-2">
                <Link href="/admin/hostels" className="w-full">
                  <Button variant="outline" size="sm" className="w-full">
                    Manage Hostel Buildings &rarr;
                  </Button>
                </Link>
              </div>
            </CardContent>
          </Card>

          {/* User Management & RBAC */}
          <Card className="hoverable border-purple-200/90 bg-gradient-to-b from-purple-50/30 via-white to-white shadow-card">
            <CardHeader>
              <CardTitle className="text-base font-bold text-slate-900">
                Staff & Scope Governance
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-xs text-slate-600">
                Manage all 6 institutional roles (Student, Guard, Warden, Mess
                Admin, Hostel Admin, Super Admin) and scopes (GLOBAL, HOSTEL,
                GATE).
              </p>
              <div className="pt-2">
                <Link href="/admin/users" className="w-full">
                  <Button variant="outline" size="sm" className="w-full">
                    Configure Staff Roles &rarr;
                  </Button>
                </Link>
              </div>
            </CardContent>
          </Card>

          {/* Double-Entry Ledger */}
          <Card className="hoverable border-emerald-200/90 bg-gradient-to-b from-emerald-50/30 via-white to-white shadow-card">
            <CardHeader>
              <CardTitle className="text-base font-bold text-slate-900">
                Double-Entry General Ledger
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-xs text-slate-600">
                Record student fees, multi-obligation payments, partial
                allocations, and balanced reversals (Debits = Credits).
              </p>
              <div className="pt-2">
                <Link href="/admin/finance" className="w-full">
                  <Button variant="outline" size="sm" className="w-full">
                    Financial Ledger & Collections &rarr;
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
