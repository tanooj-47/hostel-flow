'use client';

import { useState, useEffect, useCallback } from 'react';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Input, Select } from '@/components/ui/Input';
import { Table, Column } from '@/components/ui/Table';
import { api } from '@/lib/api-client';
import { Search } from 'lucide-react';

interface UserListItem {
  id: string;
  fullName: string;
  email: string;
  role: string;
  scopeType: string;
  scopeLabel?: string;
  accountStatus: string;
}

interface HostelOption {
  id: string;
  name: string;
  code: string;
}

export default function AdminUsersPage() {
  const [users, setUsers] = useState<UserListItem[]>([]);
  const [hostels, setHostels] = useState<HostelOption[]>([]);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [hostelFilter, setHostelFilter] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalUsers, setTotalUsers] = useState(0);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    api
      .get<HostelOption[]>('/api/hostels?limit=50')
      .then((res) => setHostels(Array.isArray(res) ? res : []))
      .catch(() => {});
  }, []);

  const loadUsers = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: '20',
      });
      if (search.trim()) params.set('search', search.trim());
      if (roleFilter) params.set('role', roleFilter);
      if (hostelFilter) params.set('hostelId', hostelFilter);

      const res = await fetch(`/api/admin/users?${params.toString()}`, {
        credentials: 'include',
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setUsers(Array.isArray(json.data) ? json.data : []);
        setTotalPages(json.pagination?.totalPages || 1);
        setTotalUsers(json.pagination?.total || 0);
      }
    } catch (err) {
      console.error('Failed to load users:', err);
    } finally {
      setIsLoading(false);
    }
  }, [page, search, roleFilter, hostelFilter]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const columns: Column<UserListItem>[] = [
    {
      header: 'User Name & Email',
      cell: (row) => (
        <div>
          <p className="text-xs font-bold text-slate-800">{row.fullName}</p>
          <p className="text-[11px] text-slate-500">{row.email}</p>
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
          {row.scopeLabel || row.scopeType}
        </span>
      ),
    },
    {
      header: 'Account Status',
      cell: (row) => (
        <Badge
          variant={row.accountStatus === 'ACTIVE' ? 'success' : 'danger'}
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
        pageTitle="Users & Role Access Control"
        pageDescription="Search and filter institutional accounts, staff assignments, and active resident users"
      >
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle className="text-base font-bold text-slate-900">
              Directory Accounts ({totalUsers})
            </CardTitle>
            <div className="flex flex-wrap gap-2">
              <div className="w-56">
                <Input
                  placeholder="Search name or email..."
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  leftIcon={<Search className="h-4 w-4 text-slate-400" />}
                />
              </div>
              <div className="w-44">
                <Select
                  value={roleFilter}
                  onChange={(e) => {
                    setRoleFilter(e.target.value);
                    setPage(1);
                  }}
                  options={[
                    { value: '', label: 'All Roles' },
                    { value: 'STUDENT', label: 'Student' },
                    { value: 'SECURITY_GUARD', label: 'Security Guard' },
                    { value: 'WARDEN', label: 'Warden' },
                    { value: 'MESS_ADMIN', label: 'Mess Admin' },
                    { value: 'HOSTEL_ADMIN', label: 'Hostel Admin' },
                    { value: 'SUPER_ADMIN', label: 'Super Admin' },
                  ]}
                />
              </div>
              <div className="w-48">
                <Select
                  value={hostelFilter}
                  onChange={(e) => {
                    setHostelFilter(e.target.value);
                    setPage(1);
                  }}
                  options={[
                    { value: '', label: 'All Hostels' },
                    ...hostels.map((h) => ({
                      value: h.id,
                      label: h.name,
                    })),
                  ]}
                />
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <Table
              data={users}
              columns={columns}
              keyExtractor={(row) => row.id}
              isLoading={isLoading}
              page={page}
              totalPages={totalPages}
              onPageChange={setPage}
              emptyMessage="No users match the selected filters."
            />
          </CardContent>
        </Card>
      </AppShell>
    </ProtectedRoute>
  );
}
