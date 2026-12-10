'use client';

import React, { useState, useEffect } from 'react';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { Input, Select, Textarea } from '@/components/ui/Input';
import { Table, Column } from '@/components/ui/Table';
import { api } from '@/lib/api-client';
import { Plus, AlertCircle } from 'lucide-react';

interface LeaveRecord {
  id: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  reason: string;
  status: string;
  rejectionReason?: string | null;
  createdAt: string;
}

export default function StudentLeavesPage() {
  const [leaves, setLeaves] = useState<LeaveRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form fields
  const [leaveType, setLeaveType] = useState('HOME');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');

  const loadLeaves = async () => {
    setIsLoading(true);
    try {
      const data = await api.get<LeaveRecord[]>('/api/leaves');
      setLeaves(Array.isArray(data) ? data : []);
    } catch (err: unknown) {
      console.error('Failed to load leaves:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadLeaves();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!startDate || !endDate || !reason) {
      setError('Please fill in all mandatory application fields');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      await api.post('/api/leaves', {
        leaveType,
        startDate: new Date(startDate).toISOString(),
        endDate: new Date(endDate).toISOString(),
        reason,
      });

      setIsModalOpen(false);
      setStartDate('');
      setEndDate('');
      setReason('');
      await loadLeaves();
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Failed to submit leave request';
      setError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const columns: Column<LeaveRecord>[] = [
    {
      header: 'Leave Type',
      cell: (row) => (
        <span className="text-xs font-bold uppercase text-slate-800">
          {row.leaveType}
        </span>
      ),
    },
    {
      header: 'Start Date',
      cell: (row) => (
        <span className="text-xs text-slate-600">
          {new Date(row.startDate).toLocaleDateString()}
        </span>
      ),
    },
    {
      header: 'End Date',
      cell: (row) => (
        <span className="text-xs text-slate-600">
          {new Date(row.endDate).toLocaleDateString()}
        </span>
      ),
    },
    {
      header: 'Status',
      cell: (row) => {
        const variants: Record<
          string,
          'success' | 'warning' | 'danger' | 'neutral'
        > = {
          APPROVED: 'success',
          PENDING: 'warning',
          REJECTED: 'danger',
          CANCELLED: 'neutral',
        };
        return (
          <Badge variant={variants[row.status] || 'neutral'} size="sm">
            {row.status}
          </Badge>
        );
      },
    },
    {
      header: 'Reason / Remarks',
      cell: (row) => (
        <div className="max-w-xs text-xs">
          <p className="truncate text-slate-700">{row.reason}</p>
          {row.rejectionReason && (
            <p className="mt-0.5 text-[11px] italic text-red-600">
              Rejection: {row.rejectionReason}
            </p>
          )}
        </div>
      ),
    },
  ];

  return (
    <ProtectedRoute allowedRoles={['STUDENT']}>
      <AppShell
        pageTitle="Leave Applications"
        pageDescription="Submit and track institutional home, medical, or emergency leave requests"
        actions={
          <Button
            variant="primary"
            onClick={() => setIsModalOpen(true)}
            leftIcon={<Plus className="h-4 w-4" />}
          >
            Apply for Leave
          </Button>
        }
      >
        <Card>
          <CardHeader>
            <CardTitle className="text-base font-bold text-slate-900">
              Leave History & Approvals
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table
              data={leaves}
              columns={columns}
              keyExtractor={(row) => row.id}
              isLoading={isLoading}
              emptyMessage="No leave requests submitted yet."
            />
          </CardContent>
        </Card>

        {/* Modal for Leave Application */}
        <Modal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          title="New Leave Application"
          description="Institutional approval by the Warden is required prior to campus departure."
        >
          {error && (
            <div className="mb-4 flex items-center space-x-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-600">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <Select
              label="Leave Category"
              options={[
                { label: 'Home Leave', value: 'HOME' },
                { label: 'Medical Leave', value: 'MEDICAL' },
                { label: 'Emergency Leave', value: 'EMERGENCY' },
              ]}
              value={leaveType}
              onChange={(e) => setLeaveType(e.target.value)}
            />

            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Departure Date"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                required
              />
              <Input
                label="Return Date"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                required
              />
            </div>

            <Textarea
              label="Detailed Justification"
              placeholder="State reason for absence, destination, and parental contact confirmation..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
            />

            <div className="flex justify-end space-x-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsModalOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" isLoading={isSubmitting}>
                Submit Application
              </Button>
            </div>
          </form>
        </Modal>
      </AppShell>
    </ProtectedRoute>
  );
}
