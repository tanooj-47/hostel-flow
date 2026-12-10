'use client';

import React, { useState } from 'react';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Table, Column } from '@/components/ui/Table';

interface ScheduleItem {
  id: string;
  mealType: string;
  startTime: string;
  endTime: string;
  gracePeriodMinutes: number;
  optOutCutoffHoursPrior: number;
  status: string;
}

export default function MessAdminSchedulesPage() {
  const [schedules] = useState<ScheduleItem[]>([
    {
      id: 'sch-1',
      mealType: 'BREAKFAST',
      startTime: '07:30',
      endTime: '09:30',
      gracePeriodMinutes: 15,
      optOutCutoffHoursPrior: 10,
      status: 'ACTIVE',
    },
    {
      id: 'sch-2',
      mealType: 'LUNCH',
      startTime: '12:30',
      endTime: '14:30',
      gracePeriodMinutes: 15,
      optOutCutoffHoursPrior: 4,
      status: 'ACTIVE',
    },
    {
      id: 'sch-3',
      mealType: 'SNACKS',
      startTime: '17:00',
      endTime: '18:30',
      gracePeriodMinutes: 10,
      optOutCutoffHoursPrior: 3,
      status: 'ACTIVE',
    },
    {
      id: 'sch-4',
      mealType: 'DINNER',
      startTime: '19:30',
      endTime: '21:30',
      gracePeriodMinutes: 20,
      optOutCutoffHoursPrior: 4,
      status: 'ACTIVE',
    },
  ]);

  const columns: Column<ScheduleItem>[] = [
    {
      header: 'Meal Session',
      accessorKey: 'mealType',
      className: 'font-bold text-xs text-slate-800',
    },
    {
      header: 'Serving Window',
      cell: (row) => (
        <span className="text-xs font-semibold text-slate-700">
          {row.startTime} &rarr; {row.endTime}
        </span>
      ),
    },
    {
      header: 'Grace Period',
      cell: (row) => (
        <span className="text-xs text-slate-600">
          +{row.gracePeriodMinutes} mins
        </span>
      ),
    },
    {
      header: 'Opt-Out Cutoff',
      cell: (row) => (
        <span className="text-xs text-slate-600">
          {row.optOutCutoffHoursPrior} hours prior to start
        </span>
      ),
    },
    {
      header: 'Session Status',
      cell: (row) => (
        <Badge
          variant={row.status === 'ACTIVE' ? 'success' : 'neutral'}
          size="sm"
        >
          {row.status}
        </Badge>
      ),
    },
  ];

  return (
    <ProtectedRoute allowedRoles={['MESS_ADMIN', 'SUPER_ADMIN']}>
      <AppShell
        pageTitle="Meal Schedules & Serving Windows"
        pageDescription="Operating hours, dining grace intervals, and resident opt-out deadlines"
      >
        <Card>
          <CardHeader>
            <CardTitle className="text-base font-bold text-slate-900">
              Configured Dining Sessions
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table
              data={schedules}
              columns={columns}
              keyExtractor={(row) => row.id}
              emptyMessage="No schedules configured."
            />
          </CardContent>
        </Card>
      </AppShell>
    </ProtectedRoute>
  );
}
