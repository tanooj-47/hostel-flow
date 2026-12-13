'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { Input, Select } from '@/components/ui/Input';
import { Table, Column } from '@/components/ui/Table';
import { api } from '@/lib/api-client';
import { Play, CheckCircle2, AlertCircle } from 'lucide-react';

interface ReimbursementClaim {
  id: string;
  studentId: string;
  mealDate?: string | null;
  createdAt: string;
  claimType: string;
  mealType?: string | null;
  amount: string | number;
  status: string;
  calculationProvenance?: { reviewRemarks?: string } | null;
  student?: {
    rollNumber: string;
    user: { fullName: string; email: string };
  };
  hostel?: { name: string; code: string };
}

export default function MessAdminReimbursementsPage() {
  const [claims, setClaims] = useState<ReimbursementClaim[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [isEvalModalOpen, setIsEvalModalOpen] = useState(false);
  const [evalStudentId, setEvalStudentId] = useState('');
  const [evalLeaveId, setEvalLeaveId] = useState('');
  const [claimType, setClaimType] = useState<'FULL_DAY' | 'MEAL_WISE'>(
    'FULL_DAY'
  );
  const [mealDate, setMealDate] = useState('');
  const [mealType, setMealType] = useState<
    'BREAKFAST' | 'LUNCH' | 'SNACKS' | 'DINNER'
  >('LUNCH');
  const [isEvaluating, setIsEvaluating] = useState(false);

  const [reviewing, setReviewing] = useState<ReimbursementClaim | null>(null);
  const [decision, setDecision] = useState<'APPROVED' | 'REJECTED'>('APPROVED');
  const [remarks, setRemarks] = useState('');
  const [isReviewing, setIsReviewing] = useState(false);

  const loadClaims = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams({ limit: '50' });
      if (statusFilter) params.set('status', statusFilter);
      const data = await api.get<ReimbursementClaim[]>(
        `/api/reimbursements?${params.toString()}`
      );
      setClaims(Array.isArray(data) ? data : []);
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error ? err.message : 'Failed to load reimbursements',
      });
    } finally {
      setIsLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadClaims();
  }, [loadClaims]);

  const handleEvaluateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsEvaluating(true);
    setFeedback(null);
    try {
      await api.post('/api/reimbursements/evaluate', {
        studentId: evalStudentId.trim(),
        leaveRequestId: evalLeaveId.trim(),
        claimType,
        mealDate: mealDate || undefined,
        mealType: claimType === 'MEAL_WISE' ? mealType : undefined,
      });
      setIsEvalModalOpen(false);
      setEvalStudentId('');
      setEvalLeaveId('');
      setFeedback({
        type: 'success',
        text: 'Reimbursement claim evaluated and persisted against mess policy.',
      });
      await loadClaims();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Evaluation failed',
      });
    } finally {
      setIsEvaluating(false);
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewing) return;
    setIsReviewing(true);
    setFeedback(null);
    try {
      await api.patch(`/api/reimbursements/${reviewing.id}`, {
        decision,
        remarks,
      });
      setReviewing(null);
      setRemarks('');
      setFeedback({
        type: 'success',
        text: `Reimbursement claim ${decision.toLowerCase()}.`,
      });
      await loadClaims();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Review action failed',
      });
    } finally {
      setIsReviewing(false);
    }
  };

  const columns: Column<ReimbursementClaim>[] = [
    {
      header: 'Claim Date',
      cell: (row) => (
        <span className="text-xs font-medium text-slate-700">
          {new Date(row.mealDate || row.createdAt).toLocaleDateString()}
        </span>
      ),
    },
    {
      header: 'Resident',
      cell: (row) => (
        <div>
          <p className="text-xs font-semibold text-slate-900">
            {row.student?.user.fullName || row.studentId}
          </p>
          <p className="font-mono text-[10px] text-slate-500">
            {row.student?.rollNumber}
          </p>
        </div>
      ),
    },
    {
      header: 'Claim Type',
      cell: (row) => (
        <Badge variant="info" size="sm">
          {row.claimType}
          {row.mealType ? ` (${row.mealType})` : ''}
        </Badge>
      ),
    },
    {
      header: 'Rebate Amount',
      cell: (row) => (
        <span className="text-xs font-bold tabular-nums text-emerald-700">
          ₹{Number(row.amount || 0).toFixed(2)}
        </span>
      ),
    },
    {
      header: 'Status',
      cell: (row) => (
        <Badge
          variant={
            row.status === 'APPROVED' || row.status === 'PROCESSED'
              ? 'success'
              : row.status === 'REJECTED'
                ? 'danger'
                : row.status === 'SUPERSEDED_BY_FULL_DAY'
                  ? 'warning'
                  : 'info'
          }
          size="sm"
        >
          {row.status}
        </Badge>
      ),
    },
    {
      header: 'Action',
      cell: (row) =>
        row.status !== 'SUPERSEDED_BY_FULL_DAY' && row.status !== 'VOIDED' ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setReviewing(row);
              setDecision('APPROVED');
              setRemarks(row.calculationProvenance?.reviewRemarks || '');
            }}
          >
            Review
          </Button>
        ) : (
          <span className="text-[11px] text-slate-400">—</span>
        ),
    },
  ];

  return (
    <ProtectedRoute allowedRoles={['MESS_ADMIN', 'SUPER_ADMIN']}>
      <AppShell
        pageTitle="Mess Reimbursement Claims"
        pageDescription="Evaluate student leave rebate claims and record approval or rejection decisions"
        actions={
          <Button
            variant="primary"
            leftIcon={<Play className="h-4 w-4" />}
            onClick={() => setIsEvalModalOpen(true)}
          >
            Evaluate Leave Claim
          </Button>
        }
      >
        <div className="space-y-4">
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
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <CardTitle className="text-base font-bold text-slate-900">
                Reimbursement Claims Queue
              </CardTitle>
              <div className="w-48">
                <Select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  options={[
                    { value: '', label: 'All Statuses' },
                    { value: 'PENDING', label: 'Pending' },
                    { value: 'APPROVED', label: 'Approved' },
                    { value: 'REJECTED', label: 'Rejected' },
                    { value: 'SUPERSEDED_BY_FULL_DAY', label: 'Superseded' },
                  ]}
                />
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <Table
                data={claims}
                columns={columns}
                keyExtractor={(row) => row.id}
                isLoading={isLoading}
                emptyMessage="No reimbursement claims on record."
              />
            </CardContent>
          </Card>
        </div>

        <Modal
          isOpen={isEvalModalOpen}
          onClose={() => setIsEvalModalOpen(false)}
          title="Evaluate Leave Reimbursement"
          description="Validates approved leave, published mess policy rates, and checks for meal redemptions."
        >
          <form onSubmit={handleEvaluateSubmit} className="space-y-4">
            <Input
              label="Student UUID"
              value={evalStudentId}
              onChange={(e) => setEvalStudentId(e.target.value)}
              placeholder="Student UUID"
              required
            />
            <Input
              label="Approved Leave Request UUID"
              value={evalLeaveId}
              onChange={(e) => setEvalLeaveId(e.target.value)}
              placeholder="Leave Request UUID"
              required
            />
            <Select
              label="Claim Type"
              value={claimType}
              onChange={(e) =>
                setClaimType(e.target.value as 'FULL_DAY' | 'MEAL_WISE')
              }
              options={[
                { value: 'FULL_DAY', label: 'Full Day' },
                { value: 'MEAL_WISE', label: 'Meal-Wise' },
              ]}
            />
            {claimType === 'MEAL_WISE' && (
              <Select
                label="Meal Type"
                value={mealType}
                onChange={(e) =>
                  setMealType(
                    e.target.value as
                      'BREAKFAST' | 'LUNCH' | 'SNACKS' | 'DINNER'
                  )
                }
                options={[
                  { value: 'BREAKFAST', label: 'Breakfast' },
                  { value: 'LUNCH', label: 'Lunch' },
                  { value: 'SNACKS', label: 'Snacks' },
                  { value: 'DINNER', label: 'Dinner' },
                ]}
              />
            )}
            <Input
              label="Claim Date (Optional)"
              type="date"
              value={mealDate}
              onChange={(e) => setMealDate(e.target.value)}
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsEvalModalOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" isLoading={isEvaluating}>
                Evaluate &amp; Record
              </Button>
            </div>
          </form>
        </Modal>

        <Modal
          isOpen={!!reviewing}
          onClose={() => setReviewing(null)}
          title="Review Reimbursement Claim"
          description={
            reviewing
              ? `${reviewing.student?.user.fullName} (${reviewing.student?.rollNumber}) • ₹${Number(reviewing.amount || 0).toFixed(2)}`
              : ''
          }
        >
          {reviewing && (
            <form onSubmit={handleReviewSubmit} className="space-y-4">
              <Select
                label="Decision"
                value={decision}
                onChange={(e) =>
                  setDecision(e.target.value as 'APPROVED' | 'REJECTED')
                }
                options={[
                  { value: 'APPROVED', label: 'Approve Claim' },
                  { value: 'REJECTED', label: 'Reject Claim' },
                ]}
              />
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Decision Reason / Notes
                </label>
                <textarea
                  rows={3}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Enter approval or rejection justification..."
                  className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  required
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setReviewing(null)}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" isLoading={isReviewing}>
                  Save Decision
                </Button>
              </div>
            </form>
          )}
        </Modal>
      </AppShell>
    </ProtectedRoute>
  );
}
