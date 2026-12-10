'use client';

import React, { useState, useEffect } from 'react';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Card, CardHeader, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { Textarea } from '@/components/ui/Input';
import { Table, Column } from '@/components/ui/Table';
import { Tabs } from '@/components/ui/Tabs';
import { api } from '@/lib/api-client';
import { CheckCircle2, XCircle, AlertCircle } from 'lucide-react';

interface WardenLeaveRecord {
  id: string;
  studentId: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  reason: string;
  status: string;
  student?: {
    rollNumber: string;
    user: {
      fullName: string;
    };
  };
}

export default function WardenLeavesPage() {
  const [leaves, setLeaves] = useState<WardenLeaveRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('PENDING');

  // Rejection modal state
  const [selectedLeaveId, setSelectedLeaveId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [isRejecting, setIsRejecting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadLeaves = async () => {
    setIsLoading(true);
    try {
      const data = await api.get<WardenLeaveRecord[]>('/api/leaves');
      setLeaves(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Failed to load warden leaves:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadLeaves();
  }, []);

  const handleApprove = async (id: string) => {
    try {
      await api.post(`/api/leaves/${id}/approve`);
      await loadLeaves();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Approval failed';
      alert(msg);
    }
  };

  const handleRejectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLeaveId || !rejectionReason.trim()) {
      setActionError('A formal rejection reason is mandatory.');
      return;
    }

    setIsRejecting(true);
    setActionError(null);

    try {
      await api.post(`/api/leaves/${selectedLeaveId}/reject`, {
        reason: rejectionReason.trim(),
      });
      setSelectedLeaveId(null);
      setRejectionReason('');
      await loadLeaves();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Rejection failed';
      setActionError(msg);
    } finally {
      setIsRejecting(false);
    }
  };

  const filteredLeaves = leaves.filter((l) => {
    if (activeTab === 'PENDING') return l.status === 'PENDING';
    if (activeTab === 'APPROVED') return l.status === 'APPROVED';
    if (activeTab === 'REJECTED') return l.status === 'REJECTED';
    return true;
  });

  const columns: Column<WardenLeaveRecord>[] = [
    {
      header: 'Resident',
      cell: (row) => (
        <div>
          <p className="text-xs font-bold text-slate-800">
            {row.student?.user?.fullName ||
              `Student ID: ${row.studentId.substring(0, 8)}`}
          </p>
          <p className="font-mono text-[10px] text-slate-500">
            {row.student?.rollNumber || 'Roll N/A'}
          </p>
        </div>
      ),
    },
    {
      header: 'Type',
      cell: (row) => (
        <span className="text-xs font-bold uppercase text-slate-700">
          {row.leaveType}
        </span>
      ),
    },
    {
      header: 'Duration Window',
      cell: (row) => (
        <span className="text-xs text-slate-600">
          {new Date(row.startDate).toLocaleDateString()} &rarr;{' '}
          {new Date(row.endDate).toLocaleDateString()}
        </span>
      ),
    },
    {
      header: 'Justification Reason',
      cell: (row) => (
        <p className="max-w-xs truncate text-xs text-slate-600">{row.reason}</p>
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
      header: 'Actions',
      cell: (row) =>
        row.status === 'PENDING' ? (
          <div className="flex items-center space-x-2">
            <Button
              size="sm"
              variant="success"
              onClick={() => handleApprove(row.id)}
              leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
            >
              Approve
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={() => {
                setSelectedLeaveId(row.id);
                setRejectionReason('');
              }}
              leftIcon={<XCircle className="h-3.5 w-3.5" />}
            >
              Reject
            </Button>
          </div>
        ) : (
          <span className="text-xs text-slate-400">Processed</span>
        ),
    },
  ];

  return (
    <ProtectedRoute allowedRoles={['WARDEN', 'HOSTEL_ADMIN', 'SUPER_ADMIN']}>
      <AppShell
        pageTitle="Leave Authorizations"
        pageDescription="Review, approve, or reject student residential leave applications"
      >
        <Card>
          <CardHeader className="pb-2">
            <Tabs
              tabs={[
                {
                  id: 'PENDING',
                  label: 'Pending Review',
                  count: leaves.filter((l) => l.status === 'PENDING').length,
                },
                { id: 'APPROVED', label: 'Approved Passes' },
                { id: 'REJECTED', label: 'Rejected' },
                { id: 'ALL', label: 'All History' },
              ]}
              activeTab={activeTab}
              onChange={setActiveTab}
            />
          </CardHeader>
          <CardContent className="p-0">
            <Table
              data={filteredLeaves}
              columns={columns}
              keyExtractor={(row) => row.id}
              isLoading={isLoading}
              emptyMessage="No leave applications match this filter."
            />
          </CardContent>
        </Card>

        {/* Modal for Rejection Reason */}
        <Modal
          isOpen={!!selectedLeaveId}
          onClose={() => setSelectedLeaveId(null)}
          title="Reject Leave Application"
          description="Provide a formal reason for rejecting this leave pass. This explanation is visible to the resident."
        >
          {actionError && (
            <div className="mb-4 flex items-center space-x-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-600">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{actionError}</span>
            </div>
          )}

          <form onSubmit={handleRejectSubmit} className="space-y-4">
            <Textarea
              label="Mandatory Rejection Explanation"
              placeholder="e.g. Incomplete guardian verification; academic exam scheduled on selected dates..."
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              required
            />

            <div className="flex justify-end space-x-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setSelectedLeaveId(null)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="danger" isLoading={isRejecting}>
                Confirm Rejection
              </Button>
            </div>
          </form>
        </Modal>
      </AppShell>
    </ProtectedRoute>
  );
}
