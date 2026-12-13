'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input, Select } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Table, Column } from '@/components/ui/Table';
import { api } from '@/lib/api-client';
import { Search, Wrench, CheckCircle2, Clock, AlertCircle } from 'lucide-react';

export interface ComplaintItem {
  id: string;
  category: string;
  priority: string;
  status: string;
  title: string;
  description: string;
  roomNumber?: string | null;
  resolutionNotes?: string | null;
  createdAt: string;
  resolvedAt?: string | null;
  hostel?: { id: string; name: string; code: string };
  student?: {
    id: string;
    rollNumber: string;
    user: { id: string; fullName: string; email: string };
  };
  resolvedByUser?: { id: string; fullName: string } | null;
}

const STATUS_BADGE: Record<
  string,
  'warning' | 'info' | 'success' | 'danger' | 'neutral'
> = {
  PENDING: 'warning',
  ASSIGNED: 'info',
  IN_PROGRESS: 'info',
  RESOLVED: 'success',
  REOPENED: 'danger',
  CLOSED: 'neutral',
};

const PRIORITY_BADGE: Record<
  string,
  'neutral' | 'info' | 'warning' | 'danger'
> = {
  LOW: 'neutral',
  MEDIUM: 'info',
  HIGH: 'warning',
  URGENT: 'danger',
};

export function ComplaintsWorkspace() {
  const [complaints, setComplaints] = useState<ComplaintItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<ComplaintItem | null>(null);
  const [nextStatus, setNextStatus] = useState('IN_PROGRESS');
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadComplaints = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams({ limit: '50' });
      if (statusFilter) params.set('status', statusFilter);
      if (search.trim()) params.set('search', search.trim());
      const res = await api.get<ComplaintItem[]>(
        `/api/complaints?${params.toString()}`
      );
      setComplaints(Array.isArray(res) ? res : []);
    } catch (err) {
      console.error('Failed to load complaints:', err);
    } finally {
      setIsLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    loadComplaints();
  }, [loadComplaints]);

  const openManageModal = (item: ComplaintItem) => {
    setSelected(item);
    setNextStatus(item.status === 'PENDING' ? 'IN_PROGRESS' : 'RESOLVED');
    setResolutionNotes(item.resolutionNotes || '');
    setFeedback(null);
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setIsSaving(true);
    setFeedback(null);
    try {
      await api.patch(`/api/complaints/${selected.id}`, {
        status: nextStatus,
        resolutionNotes,
      });
      setSelected(null);
      setFeedback({
        type: 'success',
        text: `Complaint updated to ${nextStatus.replace('_', ' ')}.`,
      });
      await loadComplaints();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update complaint',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const pendingCount = complaints.filter((c) =>
    ['PENDING', 'REOPENED'].includes(c.status)
  ).length;
  const activeCount = complaints.filter((c) =>
    ['ASSIGNED', 'IN_PROGRESS'].includes(c.status)
  ).length;
  const resolvedCount = complaints.filter((c) =>
    ['RESOLVED', 'CLOSED'].includes(c.status)
  ).length;

  const columns: Column<ComplaintItem>[] = [
    {
      header: 'Complaint',
      cell: (row) => (
        <div className="max-w-xs">
          <p className="font-semibold text-slate-900">{row.title}</p>
          <p className="truncate text-[11px] text-slate-500">
            {row.description}
          </p>
        </div>
      ),
    },
    {
      header: 'Resident & Room',
      cell: (row) => (
        <div>
          <p className="font-medium text-slate-800">
            {row.student?.user.fullName || 'Resident'}
          </p>
          <p className="font-mono text-[10px] text-slate-500">
            {row.student?.rollNumber} • {row.hostel?.code || '—'}
            {row.roomNumber ? ` / Rm ${row.roomNumber}` : ''}
          </p>
        </div>
      ),
    },
    {
      header: 'Category',
      cell: (row) => (
        <Badge variant="neutral" size="sm">
          {row.category}
        </Badge>
      ),
    },
    {
      header: 'Priority',
      cell: (row) => (
        <Badge variant={PRIORITY_BADGE[row.priority] || 'info'} size="sm">
          {row.priority}
        </Badge>
      ),
    },
    {
      header: 'Status',
      cell: (row) => (
        <Badge variant={STATUS_BADGE[row.status] || 'neutral'} size="sm">
          {row.status.replace('_', ' ')}
        </Badge>
      ),
    },
    {
      header: 'Action',
      cell: (row) => (
        <Button
          variant="outline"
          size="sm"
          onClick={() => openManageModal(row)}
        >
          Manage
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          role="alert"
          className={`flex items-center space-x-2 rounded-xl border p-3 text-xs font-medium ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="flex items-center justify-between p-5">
            <div>
              <p className="text-xs font-semibold uppercase text-slate-500">
                Open / Pending
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-amber-600">
                {pendingCount}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <Clock className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center justify-between p-5">
            <div>
              <p className="text-xs font-semibold uppercase text-slate-500">
                In Progress
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-blue-600">
                {activeCount}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Wrench className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center justify-between p-5">
            <div>
              <p className="text-xs font-semibold uppercase text-slate-500">
                Resolved
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-600">
                {resolvedCount}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="text-base font-bold text-slate-900">
            Maintenance &amp; Resident Complaints
          </CardTitle>
          <div className="flex flex-wrap gap-2">
            <div className="w-56">
              <Input
                placeholder="Search title, roll no, room..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                leftIcon={<Search className="h-4 w-4 text-slate-400" />}
              />
            </div>
            <div className="w-40">
              <Select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                options={[
                  { value: '', label: 'All Statuses' },
                  { value: 'PENDING', label: 'Pending' },
                  { value: 'ASSIGNED', label: 'Assigned' },
                  { value: 'IN_PROGRESS', label: 'In Progress' },
                  { value: 'RESOLVED', label: 'Resolved' },
                  { value: 'REOPENED', label: 'Reopened' },
                  { value: 'CLOSED', label: 'Closed' },
                ]}
              />
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <Table
            data={complaints}
            columns={columns}
            keyExtractor={(item) => item.id}
            isLoading={isLoading}
            emptyMessage="No complaints match the current filter."
          />
        </CardContent>
      </Card>

      <Modal
        isOpen={!!selected}
        onClose={() => setSelected(null)}
        title={selected ? `Manage Complaint: ${selected.title}` : ''}
        description={
          selected
            ? `${selected.student?.user.fullName} (${selected.student?.rollNumber}) • ${selected.hostel?.name || ''}`
            : ''
        }
      >
        {selected && (
          <form onSubmit={handleUpdate} className="space-y-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
              <p className="font-semibold text-slate-900">Issue Description</p>
              <p className="mt-1 whitespace-pre-wrap">{selected.description}</p>
            </div>
            <Select
              label="Update Status"
              value={nextStatus}
              onChange={(e) => setNextStatus(e.target.value)}
              options={[
                { value: 'ASSIGNED', label: 'Assigned' },
                { value: 'IN_PROGRESS', label: 'In Progress' },
                { value: 'RESOLVED', label: 'Resolved' },
                { value: 'CLOSED', label: 'Closed' },
              ]}
            />
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Resolution / Maintenance Notes
              </label>
              <textarea
                rows={3}
                value={resolutionNotes}
                onChange={(e) => setResolutionNotes(e.target.value)}
                placeholder="Record technician assignment, action taken, or resolution details..."
                className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setSelected(null)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" isLoading={isSaving}>
                Save Update
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
