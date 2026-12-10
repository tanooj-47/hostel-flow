'use client';

import React, { useState } from 'react';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Table, Column } from '@/components/ui/Table';

interface UserListItem {
  id: string;
  fullName: string;
  email: string;
  role: string;
  scopeType: 'GLOBAL' | 'HOSTEL' | 'GATE';
  scopeId?: string | null;
  accountStatus: string;
}

export default function AdminUsersPage() {
  const [users] = useState<UserListItem[]>([
    {
      id: 'usr-001',
      fullName: 'Institutional Super Admin',
      email: 'superadmin@hostelflow.local',
      role: 'SUPER_ADMIN',
      scopeType: 'GLOBAL',
      accountStatus: 'ACTIVE',
    },
    {
      id: 'usr-002',
      fullName: 'Hostel Chief Administrator',
      email: 'hosteladmin@hostelflow.local',
      role: 'HOSTEL_ADMIN',
      scopeType: 'HOSTEL',
      scopeId: 'GBH-01',
      accountStatus: 'ACTIVE',
    },
    {
      id: 'usr-003',
      fullName: 'Dr. Ramesh Kumar (Warden)',
      email: 'warden@hostelflow.local',
      role: 'WARDEN',
      scopeType: 'HOSTEL',
      scopeId: 'GBH-01',
      accountStatus: 'ACTIVE',
    },
    {
      id: 'usr-004',
      fullName: 'Suresh Patil (Mess In-Charge)',
      email: 'mess@hostelflow.local',
      role: 'MESS_ADMIN',
      scopeType: 'HOSTEL',
      scopeId: 'GBH-01',
      accountStatus: 'ACTIVE',
    },
    {
      id: 'usr-005',
      fullName: 'Officer Vikram Singh',
      email: 'guard@hostelflow.local',
      role: 'SECURITY_GUARD',
      scopeType: 'GATE',
      scopeId: 'GATE-01',
      accountStatus: 'ACTIVE',
    },
  ]);

  const columns: Column<UserListItem>[] = [
    {
      header: 'Staff Name',
      cell: (row) => (
        <div>
          <p className="text-xs font-bold text-slate-800">{row.fullName}</p>
          <p className="text-[10px] text-slate-400">{row.email}</p>
        </div>
      ),
    },
    {
      header: 'System Role',
      cell: (row) => (
        <Badge
          variant={
            row.role === 'SUPER_ADMIN'
              ? 'danger'
              : row.role === 'WARDEN'
                ? 'purple'
                : row.role === 'SECURITY_GUARD'
                  ? 'success'
                  : 'info'
          }
          size="sm"
        >
          {row.role}
        </Badge>
      ),
    },
    {
      header: 'Assigned Scope',
      cell: (row) => (
        <span className="text-xs font-medium text-slate-700">
          {row.scopeType} {row.scopeId ? `(${row.scopeId})` : ''}
        </span>
      ),
    },
    {
      header: 'Account Status',
      cell: (row) => (
        <Badge
          variant={row.accountStatus === 'ACTIVE' ? 'success' : 'neutral'}
          size="sm"
        >
          {row.accountStatus}
        </Badge>
      ),
    },
  ];

  return (
    <ProtectedRoute allowedRoles={['SUPER_ADMIN']}>
      <AppShell
        pageTitle="Staff Directory & Role-Based Access Control"
        pageDescription="Manage institutional user identities, operational scopes (GLOBAL, HOSTEL, GATE), and credentials"
      >
        <Card>
          <CardHeader>
            <CardTitle className="text-base font-bold text-slate-900">
              Institutional User Accounts
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table
              data={users}
              columns={columns}
              keyExtractor={(row) => row.id}
              emptyMessage="No users on record."
            />
          </CardContent>
        </Card>
      </AppShell>
    </ProtectedRoute>
  );
}
