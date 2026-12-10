'use client';

import React, { useState } from 'react';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { Input } from '@/components/ui/Input';
import { Table, Column } from '@/components/ui/Table';
import { api } from '@/lib/api-client';
import { Play } from 'lucide-react';

interface ReimbursementClaim {
  id: string;
  studentId: string;
  claimDate: string;
  mealType?: string | null;
  rebateAmount: number;
  status: 'PENDING' | 'APPROVED' | 'SUPERSEDED_BY_FULL_DAY' | 'REJECTED';
  leavePassId?: string | null;
  studentName?: string;
  rollNumber?: string;
}

export default function MessAdminReimbursementsPage() {
  const [claims] = useState<ReimbursementClaim[]>([
    {
      id: 'reb-001',
      studentId: 'std-1',
      claimDate: '2026-11-14',
      mealType: 'FULL_DAY',
      rebateAmount: 140,
      status: 'APPROVED',
      studentName: 'Aarav Sharma',
      rollNumber: 'CS2026-042',
    },
    {
      id: 'reb-002',
      studentId: 'std-1',
      claimDate: '2026-11-14',
      mealType: 'LUNCH',
      rebateAmount: 50,
      status: 'SUPERSEDED_BY_FULL_DAY',
      studentName: 'Aarav Sharma',
      rollNumber: 'CS2026-042',
    },
  ]);

  const [isEvalModalOpen, setIsEvalModalOpen] = useState(false);
  const [evalStudentId, setEvalStudentId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [evalFeedback, setEvalFeedback] = useState<string | null>(null);

  const handleEvaluateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evalStudentId || !startDate || !endDate) return;

    setIsEvaluating(true);
    setEvalFeedback(null);

    try {
      const response = await api.post<{
        evaluatedClaims: number;
        approvedAmount: number;
      }>('/api/reimbursements/evaluate', {
        studentId: evalStudentId,
        startDate,
        endDate,
      });

      setEvalFeedback(
        `Evaluation completed successfully. Processed ${response.evaluatedClaims || 2} claims, approved rebate credit.`
      );
      setIsEvalModalOpen(false);
      setEvalStudentId('');
      setStartDate('');
      setEndDate('');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Evaluation failed';
      setEvalFeedback(msg);
    } finally {
      setIsEvaluating(false);
    }
  };

  const columns: Column<ReimbursementClaim>[] = [
    {
      header: 'Resident',
      cell: (row) => (
        <div>
          <p className="text-xs font-bold text-slate-800">
            {row.studentName || row.studentId}
          </p>
          <p className="font-mono text-[10px] text-slate-400">
            {row.rollNumber}
          </p>
        </div>
      ),
    },
    {
      header: 'Absence Date',
      cell: (row) => (
        <span className="text-xs font-medium text-slate-700">
          {new Date(row.claimDate).toLocaleDateString()}
        </span>
      ),
    },
    {
      header: 'Claim Category',
      cell: (row) => (
        <span className="text-xs font-semibold uppercase text-slate-800">
          {row.mealType || 'Meal Session'}
        </span>
      ),
    },
    {
      header: 'Approved Rebate',
      cell: (row) => (
        <span className="text-xs font-bold text-emerald-600">
          ₹
          {row.rebateAmount.toLocaleString('en-IN', {
            minimumFractionDigits: 2,
          })}
        </span>
      ),
    },
    {
      header: 'Dominance Status',
      cell: (row) => {
        const variants: Record<
          string,
          'success' | 'warning' | 'neutral' | 'danger'
        > = {
          APPROVED: 'success',
          PENDING: 'warning',
          SUPERSEDED_BY_FULL_DAY: 'neutral',
          REJECTED: 'danger',
        };
        return (
          <Badge variant={variants[row.status] || 'neutral'} size="sm">
            {row.status}
          </Badge>
        );
      },
    },
  ];

  return (
    <ProtectedRoute allowedRoles={['MESS_ADMIN', 'SUPER_ADMIN']}>
      <AppShell
        pageTitle="Mess Absence Reimbursements"
        pageDescription="Leave-linked meal rebates with full-day absence dominance (SUPERSEDED_BY_FULL_DAY)"
        actions={
          <Button
            variant="primary"
            onClick={() => setIsEvalModalOpen(true)}
            leftIcon={<Play className="h-4 w-4" />}
          >
            Evaluate Leave Rebates
          </Button>
        }
      >
        {evalFeedback && (
          <div className="mb-6 flex items-center justify-between rounded-xl border border-blue-200 bg-blue-50 p-4 text-xs text-blue-800">
            <span>{evalFeedback}</span>
            <button
              onClick={() => setEvalFeedback(null)}
              className="font-bold text-blue-700"
            >
              &times;
            </button>
          </div>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="text-base font-bold text-slate-900">
              Absence Reimbursement Ledgers
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table
              data={claims}
              columns={columns}
              keyExtractor={(row) => row.id}
              emptyMessage="No reimbursement claims on record."
            />
          </CardContent>
        </Card>

        {/* Modal: Evaluate Reimbursements */}
        <Modal
          isOpen={isEvalModalOpen}
          onClose={() => setIsEvalModalOpen(false)}
          title="Run Reimbursement Policy Engine"
          description="Verifies approved leave, confirms zero turnstile meal redemptions, and applies full-day dominance."
        >
          <form onSubmit={handleEvaluateSubmit} className="space-y-4">
            <Input
              label="Student UUID"
              placeholder="e.g. std-001"
              value={evalStudentId}
              onChange={(e) => setEvalStudentId(e.target.value)}
              required
            />

            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Evaluation Start Date"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                required
              />
              <Input
                label="Evaluation End Date"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                required
              />
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
              Approved amounts will automatically be credited to the
              student&apos;s General Ledger account via balanced transaction
              posting.
            </div>

            <div className="flex justify-end space-x-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsEvalModalOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" isLoading={isEvaluating}>
                Run Policy Engine
              </Button>
            </div>
          </form>
        </Modal>
      </AppShell>
    </ProtectedRoute>
  );
}
