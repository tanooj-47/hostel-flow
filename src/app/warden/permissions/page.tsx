'use client';

import React, { useState, useEffect } from 'react';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Table, Column } from '@/components/ui/Table';
import { api } from '@/lib/api-client';

interface WardenPermission {
  id: string;
  studentId: string;
  purpose: string;
  validFrom: string;
  validUntil: string;
  status: string;
  student?: {
    rollNumber: string;
    user: {
      fullName: string;
    };
  };
}

export default function WardenPermissionsPage() {
  const [permissions, setPermissions] = useState<WardenPermission[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const loadPermissions = async () => {
    setIsLoading(true);
    try {
      const data = await api.get<WardenPermission[]>('/api/permissions');
      setPermissions(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Failed to load permissions:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadPermissions();
  }, []);

  const columns: Column<WardenPermission>[] = [
    {
      header: 'Resident',
      cell: (row) => (
        <div>
          <p className="text-xs font-bold text-slate-800">
            {row.student?.user?.fullName ||
              `Resident ${row.studentId.substring(0, 8)}`}
          </p>
          <p className="font-mono text-[10px] text-slate-400">
            {row.student?.rollNumber || 'Roll N/A'}
          </p>
        </div>
      ),
    },
    {
      header: 'Purpose / Destination',
      accessorKey: 'purpose',
      className: 'text-xs text-slate-700 max-w-xs',
    },
    {
      header: 'Valid From',
      cell: (row) => (
        <span className="text-xs text-slate-600">
          {new Date(row.validFrom).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          })}{' '}
          ({new Date(row.validFrom).toLocaleDateString()})
        </span>
      ),
    },
    {
      header: 'Return Deadline',
      cell: (row) => (
        <span className="text-xs font-semibold text-slate-600">
          {new Date(row.validUntil).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          })}{' '}
          ({new Date(row.validUntil).toLocaleDateString()})
        </span>
      ),
    },
    {
      header: 'Status',
      cell: (row) => (
        <Badge
          variant={
            row.status === 'APPROVED'
              ? 'success'
              : row.status === 'PENDING'
                ? 'warning'
                : 'danger'
          }
          size="sm"
        >
          {row.status}
        </Badge>
      ),
    },
  ];

  return (
    <ProtectedRoute allowedRoles={['WARDEN', 'HOSTEL_ADMIN', 'SUPER_ADMIN']}>
      <AppShell
        pageTitle="Hourly Permission Passes"
        pageDescription="Monitor and authorize short-duration campus passes with strict return deadlines"
      >
        <Card>
          <CardHeader>
            <CardTitle className="text-base font-bold text-slate-900">
              Active & Historic Hourly Passes
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table
              data={permissions}
              columns={columns}
              keyExtractor={(row) => row.id}
              isLoading={isLoading}
              emptyMessage="No hourly permission passes on record."
            />
          </CardContent>
        </Card>
      </AppShell>
    </ProtectedRoute>
  );
}
