'use client';

import React, { useState } from 'react';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Table, Column } from '@/components/ui/Table';

interface AttendanceSummaryRow {
  mealDate: string;
  mealType: string;
  expectedCount: number;
  redeemedCount: number;
  optedOutCount: number;
  wastageVariancePercentage: string;
}

export default function MessAdminAttendancePage() {
  const [history] = useState<AttendanceSummaryRow[]>([
    {
      mealDate: new Date().toISOString().split('T')[0],
      mealType: 'LUNCH',
      expectedCount: 395,
      redeemedCount: 388,
      optedOutCount: 15,
      wastageVariancePercentage: '-1.7%',
    },
    {
      mealDate: new Date().toISOString().split('T')[0],
      mealType: 'BREAKFAST',
      expectedCount: 382,
      redeemedCount: 379,
      optedOutCount: 28,
      wastageVariancePercentage: '-0.7%',
    },
  ]);

  const columns: Column<AttendanceSummaryRow>[] = [
    {
      header: 'Meal Date',
      cell: (row) => (
        <span className="text-xs font-medium text-slate-700">
          {new Date(row.mealDate).toLocaleDateString()}
        </span>
      ),
    },
    {
      header: 'Meal Session',
      accessorKey: 'mealType',
      className: 'font-bold text-xs text-slate-800',
    },
    {
      header: 'Expected Demand',
      accessorKey: 'expectedCount',
      className: 'text-xs text-slate-600',
    },
    {
      header: 'Actual Redemptions',
      accessorKey: 'redeemedCount',
      className: 'text-xs font-bold text-emerald-600',
    },
    {
      header: 'Resident Opt-Outs',
      accessorKey: 'optedOutCount',
      className: 'text-xs text-slate-600',
    },
    {
      header: 'Demand Variance',
      cell: (row) => (
        <Badge variant="info" size="sm">
          {row.wastageVariancePercentage}
        </Badge>
      ),
    },
  ];

  return (
    <ProtectedRoute allowedRoles={['MESS_ADMIN', 'SUPER_ADMIN']}>
      <AppShell
        pageTitle="Mess Attendance Audit & Demand Reconciliation"
        pageDescription="Compare expected resident headcount against actual turnstile redemptions to optimize food preparation"
      >
        <Card>
          <CardHeader>
            <CardTitle className="text-base font-bold text-slate-900">
              Session Reconciliation History
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table
              data={history}
              columns={columns}
              keyExtractor={(row) => `${row.mealDate}-${row.mealType}`}
              emptyMessage="No attendance history on record."
            />
          </CardContent>
        </Card>
      </AppShell>
    </ProtectedRoute>
  );
}
