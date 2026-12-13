'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input, Select } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Table, Column } from '@/components/ui/Table';
import { api } from '@/lib/api-client';
import { Plus, AlertCircle, CheckCircle2, RotateCcw } from 'lucide-react';
import type { ComplaintItem } from '@/components/complaints/ComplaintsWorkspace';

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

export default function StudentComplaintsPage() {
  const [complaints, setComplaints] = useState<ComplaintItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [category, setCategory] = useState('ELECTRICAL');
  const [priority, setPriority] = useState('MEDIUM');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadComplaints = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await api.get<ComplaintItem[]>('/api/complaints?limit=50');
      setComplaints(Array.isArray(res) ? res : []);
    } catch (err) {
      console.error('Failed to load complaints:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadComplaints();
  }, [loadComplaints]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setFeedback(null);
    try {
      await api.post('/api/complaints', {
        category,
        priority,
        title,
        description,
      });
      setIsModalOpen(false);
      setTitle('');
      setDescription('');
      setFeedback({
        type: 'success',
        text: 'Your maintenance complaint has been submitted to your hostel warden.',
      });
      await loadComplaints();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Submission failed',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReopen = async (id: string) => {
    try {
      await api.patch(`/api/complaints/${id}`, {
        status: 'REOPENED',
        resolutionNotes: 'Reopened by student for follow-up inspection.',
      });
      await loadComplaints();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not reopen complaint',
      });
    }
  };

  const columns: Column<ComplaintItem>[] = [
    {
      header: 'Issue',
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
        <Badge
          variant={row.priority === 'URGENT' ? 'danger' : 'info'}
          size="sm"
        >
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
      header: 'Resolution Notes',
      cell: (row) => (
        <span className="text-xs text-slate-600">
          {row.resolutionNotes || 'Awaiting review'}
        </span>
      ),
    },
    {
      header: 'Action',
      cell: (row) =>
        row.status === 'RESOLVED' ? (
          <Button
            variant="outline"
            size="sm"
            leftIcon={<RotateCcw className="h-3 w-3" />}
            onClick={() => handleReopen(row.id)}
          >
            Reopen
          </Button>
        ) : (
          <span className="text-[11px] text-slate-400">—</span>
        ),
    },
  ];

  return (
    <ProtectedRoute allowedRoles={['STUDENT']}>
      <AppShell
        pageTitle="Complaints & Maintenance"
        pageDescription="Submit room or facility maintenance requests and track resolution updates"
        actions={
          <Button
            variant="primary"
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={() => setIsModalOpen(true)}
          >
            New Complaint
          </Button>
        }
      >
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

          <Card>
            <CardHeader>
              <CardTitle className="text-base font-bold text-slate-900">
                My Submitted Complaints
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <Table
                data={complaints}
                columns={columns}
                keyExtractor={(item) => item.id}
                isLoading={isLoading}
                emptyMessage="You have not submitted any complaints yet."
              />
            </CardContent>
          </Card>
        </div>

        <Modal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          title="Submit Maintenance Complaint"
          description="Report an issue in your room or hostel common area."
        >
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Select
                label="Category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                options={[
                  { value: 'ELECTRICAL', label: 'Electrical' },
                  { value: 'PLUMBING', label: 'Plumbing' },
                  { value: 'HOUSEKEEPING', label: 'Housekeeping' },
                  { value: 'FURNITURE', label: 'Furniture' },
                  { value: 'INTERNET', label: 'Internet / Wi-Fi' },
                  { value: 'MESS', label: 'Mess / Dining' },
                  { value: 'SECURITY', label: 'Security' },
                  { value: 'OTHER', label: 'Other' },
                ]}
              />
              <Select
                label="Priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                options={[
                  { value: 'LOW', label: 'Low' },
                  { value: 'MEDIUM', label: 'Medium' },
                  { value: 'HIGH', label: 'High' },
                  { value: 'URGENT', label: 'Urgent' },
                ]}
              />
            </div>

            <Input
              label="Subject / Title"
              placeholder="e.g. Ceiling fan regulator not working"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Detailed Description
              </label>
              <textarea
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe the location, room number, and exact issue..."
                className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                required
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsModalOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" isLoading={isSubmitting}>
                Submit Complaint
              </Button>
            </div>
          </form>
        </Modal>
      </AppShell>
    </ProtectedRoute>
  );
}
