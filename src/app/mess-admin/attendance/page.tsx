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

interface AttendanceRow {
  id: string;
  mealDate: string;
  mealType: string;
  attendanceState: string;
  isOptedOut: boolean;
  captureMethod: string;
  student?: {
    rollNumber: string;
    user: { fullName: string; email: string };
  };
  mealSchedule?: {
    displayName: string;
    startTime: string;
    endTime: string;
  };
}

interface AttendanceSummary {
  total: number;
  present: number;
  optedOut: number;
  absent: number;
  expected: number;
}

export default function MessAdminAttendancePage() {
  const [records, setRecords] = useState<AttendanceRow[]>([]);
  const [summary, setSummary] = useState<AttendanceSummary>({
    total: 0,
    present: 0,
    optedOut: 0,
    absent: 0,
    expected: 0,
  });
  const [search, setSearch] = useState('');
  const [mealType, setMealType] = useState('');
  const [mealDate, setMealDate] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [isLoading, setIsLoading] = useState(true);

  const loadAttendance = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: '20',
      });
      if (search.trim()) params.set('search', search.trim());
      if (mealType) params.set('mealType', mealType);
      if (mealDate) params.set('mealDate', mealDate);

      const res = await fetch(`/api/mess/attendance?${params.toString()}`, {
        credentials: 'include',
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setRecords(Array.isArray(json.data) ? json.data : []);
        setSummary(
          json.summary || {
            total: 0,
            present: 0,
            optedOut: 0,
            absent: 0,
            expected: 0,
          }
        );
        setTotalPages(json.pagination?.totalPages || 1);
      }
    } catch (err) {
      console.error('Failed to load mess attendance:', err);
    } finally {
      setIsLoading(false);
    }
  }, [page, search, mealType, mealDate]);

  useEffect(() => {
    loadAttendance();
  }, [loadAttendance]);

  // Keep api client import referenced for consistency
  void api;

  const columns: Column<AttendanceRow>[] = [
    {
      header: 'Meal Date',
      cell: (row) => (
        <span className="text-xs font-medium text-slate-700">
          {new Date(row.mealDate).toLocaleDateString()}
        </span>
      ),
    },
    {
      header: 'Resident',
      cell: (row) => (
        <div>
          <p className="text-xs font-semibold text-slate-900">
            {row.student?.user.fullName || 'Resident'}
          </p>
          <p className="font-mono text-[10px] text-slate-500">
            {row.student?.rollNumber}
          </p>
        </div>
      ),
    },
    {
      header: 'Meal Session',
      cell: (row) => (
        <span className="text-xs font-bold text-slate-800">{row.mealType}</span>
      ),
    },
    {
      header: 'Attendance State',
      cell: (row) => (
        <Badge
          variant={
            row.attendanceState === 'PRESENT'
              ? 'success'
              : row.isOptedOut
                ? 'warning'
                : row.attendanceState === 'ABSENT'
                  ? 'danger'
                  : 'info'
          }
          size="sm"
        >
          {row.attendanceState}
        </Badge>
      ),
    },
    {
      header: 'Capture Method',
      cell: (row) => (
        <span className="text-xs text-slate-600">{row.captureMethod}</span>
      ),
    },
  ];

  return (
    <ProtectedRoute allowedRoles={['MESS_ADMIN', 'SUPER_ADMIN']}>
      <AppShell
        pageTitle="Mess Attendance Audit & Demand Reconciliation"
        pageDescription="Live resident meal attendance, opt-outs, and QR redemption records"
      >
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Card>
              <CardContent className="p-4">
                <p className="text-[11px] font-semibold uppercase text-slate-500">
                  Matching Records
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
                  {summary.total}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-[11px] font-semibold uppercase text-slate-500">
                  Present / Redeemed
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-600">
                  {summary.present}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-[11px] font-semibold uppercase text-slate-500">
                  Opted Out
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-amber-600">
                  {summary.optedOut}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-[11px] font-semibold uppercase text-slate-500">
                  Absent
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-red-600">
                  {summary.absent}
                </p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <CardTitle className="text-base font-bold text-slate-900">
                Attendance &amp; Redemption Records
              </CardTitle>
              <div className="flex flex-wrap gap-2">
                <div className="w-52">
                  <Input
                    placeholder="Search student or roll..."
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                    leftIcon={<Search className="h-4 w-4 text-slate-400" />}
                  />
                </div>
                <div className="w-40">
                  <Select
                    value={mealType}
                    onChange={(e) => {
                      setMealType(e.target.value);
                      setPage(1);
                    }}
                    options={[
                      { value: '', label: 'All Meals' },
                      { value: 'BREAKFAST', label: 'Breakfast' },
                      { value: 'LUNCH', label: 'Lunch' },
                      { value: 'SNACKS', label: 'Snacks' },
                      { value: 'DINNER', label: 'Dinner' },
                    ]}
                  />
                </div>
                <div className="w-40">
                  <Input
                    type="date"
                    value={mealDate}
                    onChange={(e) => {
                      setMealDate(e.target.value);
                      setPage(1);
                    }}
                  />
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <Table
                data={records}
                columns={columns}
                keyExtractor={(row) => row.id}
                isLoading={isLoading}
                page={page}
                totalPages={totalPages}
                onPageChange={setPage}
                emptyMessage="No attendance records match the current filters."
              />
            </CardContent>
          </Card>
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
