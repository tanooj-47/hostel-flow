'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { Input, Select, Textarea } from '@/components/ui/Input';
import { Table, Column } from '@/components/ui/Table';
import { api } from '@/lib/api-client';
import { Plus } from 'lucide-react';

interface FineRecord {
  id: string;
  studentId: string;
  amount: number;
  fineType: string;
  reason: string;
  status: 'PENDING' | 'PAID' | 'WAIVED';
  createdAt: string;
  student?: {
    rollNumber: string;
    user: { fullName: string };
  };
}

export default function WardenFinancePage() {
  const [fines, setFines] = useState<FineRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const loadFines = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await api.get<Array<any>>('/api/finance/fines?limit=50');
      const list = Array.isArray(data)
        ? data.map((f) => ({
            id: f.id,
            studentId: f.studentId,
            amount: Number(f.amount || 0),
            fineType: f.fineType,
            reason: f.reason,
            status: (f.paymentStatus || f.status || 'PENDING') as
              'PENDING' | 'PAID' | 'WAIVED',
            createdAt: f.createdAt,
            student: f.student,
          }))
        : [];
      setFines(list);
    } catch (err) {
      console.error('Failed to load fines:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadFines();
  }, [loadFines]);

  const [isFineModalOpen, setIsFineModalOpen] = useState(false);
  const [studentId, setStudentId] = useState('');
  const [amount, setAmount] = useState('');
  const [fineType, setFineType] = useState('CURFEW_VIOLATION');
  const [reason, setReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Waiver modal
  const [waiverTargetId, setWaiverTargetId] = useState<string | null>(null);
  const [waiverReason, setWaiverReason] = useState('');
  const [isWaiving, setIsWaiving] = useState(false);

  const handleAssessFine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentId || !amount || !reason) return;

    setIsSubmitting(true);
    try {
      await api.post('/api/finance/fines', {
        studentId,
        amount: Number(amount),
        fineType,
        reason,
      });

      setFines((prev) => [
        {
          id: `fine-${Date.now()}`,
          studentId,
          amount: Number(amount),
          fineType,
          reason,
          status: 'PENDING',
          createdAt: new Date().toISOString(),
          student: {
            rollNumber: 'Resident',
            user: { fullName: studentId },
          },
        },
        ...prev,
      ]);

      setIsFineModalOpen(false);
      setStudentId('');
      setAmount('');
      setReason('');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Fine assessment failed';
      alert(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleWaiveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!waiverTargetId || !waiverReason.trim()) return;

    const targetFine = fines.find((f) => f.id === waiverTargetId);
    setIsWaiving(true);
    try {
      await api.post(`/api/finance/fines/${waiverTargetId}/waive`, {
        amountToWaive: targetFine?.amount ?? 0,
        reason: waiverReason.trim(),
      });

      setWaiverTargetId(null);
      setWaiverReason('');
      await loadFines();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Waiver failed';
      alert(msg);
    } finally {
      setIsWaiving(false);
    }
  };

  const columns: Column<FineRecord>[] = [
    {
      header: 'Resident',
      cell: (row) => (
        <div>
          <p className="text-xs font-bold text-slate-800">
            {row.student?.user?.fullName || row.studentId}
          </p>
          <p className="font-mono text-[10px] text-slate-400">
            {row.student?.rollNumber}
          </p>
        </div>
      ),
    },
    {
      header: 'Infraction Type',
      cell: (row) => (
        <span className="text-xs font-bold text-slate-700">{row.fineType}</span>
      ),
    },
    {
      header: 'Assessed Fine',
      cell: (row) => (
        <span className="text-xs font-bold text-red-600">
          ₹{row.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
        </span>
      ),
    },
    {
      header: 'Reason / Justification',
      accessorKey: 'reason',
      className: 'text-xs text-slate-600 max-w-xs',
    },
    {
      header: 'Status',
      cell: (row) => (
        <Badge
          variant={
            row.status === 'PAID'
              ? 'success'
              : row.status === 'WAIVED'
                ? 'neutral'
                : 'danger'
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
        row.status === 'PENDING' ? (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setWaiverTargetId(row.id);
              setWaiverReason('');
            }}
          >
            Waive Fine
          </Button>
        ) : (
          <span className="text-xs text-slate-400">Processed</span>
        ),
    },
  ];

  return (
    <ProtectedRoute allowedRoles={['WARDEN', 'HOSTEL_ADMIN', 'SUPER_ADMIN']}>
      <AppShell
        pageTitle="Financial Oversight & Fines"
        pageDescription="Balanced general ledger postings (Debits = Credits) for disciplinary fines and formal waivers"
        actions={
          <Button
            variant="primary"
            onClick={() => setIsFineModalOpen(true)}
            leftIcon={<Plus className="h-4 w-4" />}
          >
            Assess Fine
          </Button>
        }
      >
        <Card>
          <CardHeader>
            <CardTitle className="text-base font-bold text-slate-900">
              Assessed Fines & Penalties
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table
              data={fines}
              columns={columns}
              keyExtractor={(row) => row.id}
              isLoading={isLoading}
              emptyMessage="No disciplinary fines on record."
            />
          </CardContent>
        </Card>

        {/* Modal: Assess Fine */}
        <Modal
          isOpen={isFineModalOpen}
          onClose={() => setIsFineModalOpen(false)}
          title="Assess Disciplinary Fine"
          description="Posts an immutable debit entry to the student ledger and corresponding credit to hostel revenue."
        >
          <form onSubmit={handleAssessFine} className="space-y-4">
            <Input
              label="Student UUID"
              placeholder="e.g. std-001"
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              required
            />

            <Select
              label="Infraction Category"
              options={[
                { label: 'Curfew Violation', value: 'CURFEW_VIOLATION' },
                { label: 'Property Damage', value: 'PROPERTY_DAMAGE' },
                { label: 'Disciplinary Infraction', value: 'DISCIPLINARY' },
                {
                  label: 'Unauthorized Absence',
                  value: 'UNAUTHORIZED_ABSENCE',
                },
              ]}
              value={fineType}
              onChange={(e) => setFineType(e.target.value)}
            />

            <Input
              label="Fine Amount (INR)"
              type="number"
              placeholder="e.g. 250"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />

            <Textarea
              label="Infraction Description & Proof"
              placeholder="State gate movement timestamp, turnstile record, or incident report..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
            />

            <div className="flex justify-end space-x-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsFineModalOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="danger" isLoading={isSubmitting}>
                Post Fine to Ledger
              </Button>
            </div>
          </form>
        </Modal>

        {/* Modal: Waive Fine */}
        <Modal
          isOpen={!!waiverTargetId}
          onClose={() => setWaiverTargetId(null)}
          title="Formal Fine Waiver"
          description="Creates balanced offsetting journal entry reversing the obligation with formal warden justification."
        >
          <form onSubmit={handleWaiveSubmit} className="space-y-4">
            <Textarea
              label="Waiver Approval Justification"
              placeholder="State grounds for waiver (e.g. verified medical delay with hospital receipt, first-time pardon)..."
              value={waiverReason}
              onChange={(e) => setWaiverReason(e.target.value)}
              required
            />

            <div className="flex justify-end space-x-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setWaiverTargetId(null)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" isLoading={isWaiving}>
                Approve Waiver
              </Button>
            </div>
          </form>
        </Modal>
      </AppShell>
    </ProtectedRoute>
  );
}
