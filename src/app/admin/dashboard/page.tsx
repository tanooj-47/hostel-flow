'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { MetricCard } from '@/components/ui/MetricCard';
import {
  Building2,
  Users,
  CreditCard,
  History,
  FileSpreadsheet,
  ShieldCheck,
} from 'lucide-react';

export default function AdminDashboardPage() {
  const [stats] = useState({
    totalHostels: 3,
    totalBeds: 1250,
    occupiedBeds: 1140,
    totalCollections: 14250000,
  });

  return (
    <ProtectedRoute allowedRoles={['HOSTEL_ADMIN', 'SUPER_ADMIN']}>
      <AppShell
        pageTitle="Institutional Master Administration"
        pageDescription="Enterprise governance, multi-hostel inventory, staff RBAC, and general ledger financial controls"
        actions={
          <div className="flex space-x-2">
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
            subtitle={`${stats.occupiedBeds} occupied (91.2%)`}
            icon={Users}
            variant="emerald"
          />
          <MetricCard
            title="Total Ledger Collections"
            value={`₹${(stats.totalCollections / 100000).toFixed(1)}L`}
            subtitle="Balanced General Ledger"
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
