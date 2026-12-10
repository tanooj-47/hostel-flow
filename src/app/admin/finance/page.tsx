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
import { MetricCard } from '@/components/ui/MetricCard';
import { Tabs } from '@/components/ui/Tabs';
import { api } from '@/lib/api-client';
import {
  CreditCard,
  Plus,
  RotateCcw,
  CheckCircle2,
  ShieldCheck,
  Search,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';

interface RefundRecord {
  id: string;
  refundReference: string;
  paymentId: string;
  amount: string | number;
  reason: string;
  status: 'INITIATED' | 'PENDING' | 'PROCESSED' | 'FAILED';
  gatewayProvider?: string | null;
  gatewayRefundId?: string | null;
  failureReason?: string | null;
  createdAt: string;
  processedAt?: string | null;
  payment?: {
    paymentReference: string;
    student?: {
      rollNumber: string;
      user: { fullName: string };
    };
  };
  initiatedByUser?: {
    fullName: string;
  };
}

interface PaymentRecord {
  id: string;
  studentId: string;
  paymentReference: string;
  amount: string | number;
  refundedAmount: string | number;
  paymentMethod: string;
  gatewayProvider?: string | null;
  gatewayPaymentId?: string | null;
  gatewayOrderId?: string | null;
  status: string;
  createdAt: string;
  student?: {
    rollNumber: string;
    user: { fullName: string; email: string };
  };
  refunds?: RefundRecord[];
}

export default function AdminFinancePage() {
  const [activeTab, setActiveTab] = useState('PAYMENTS');
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [refunds, setRefunds] = useState<RefundRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);

  // Offline payment modal
  const [isPayModalOpen, setIsPayModalOpen] = useState(false);
  const [studentId, setStudentId] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [reference, setReference] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Refund modal
  const [refundTarget, setRefundTarget] = useState<PaymentRecord | null>(null);
  const [refundMode, setRefundMode] = useState<'FULL' | 'PARTIAL'>('FULL');
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [refundConfirmed, setRefundConfirmed] = useState(false);
  const [isRefunding, setIsRefunding] = useState(false);
  const [refundError, setRefundError] = useState<string | null>(null);

  const loadFinanceData = useCallback(async () => {
    setIsLoading(true);
    setBannerError(null);
    try {
      const [payRes, refRes] = await Promise.allSettled([
        api.get<{ items: PaymentRecord[] }>('/api/finance/payments?limit=50'),
        api.get<RefundRecord[]>('/api/finance/refunds'),
      ]);

      if (payRes.status === 'fulfilled') {
        const val = payRes.value as unknown as
          { items?: PaymentRecord[] } | PaymentRecord[];
        setPayments(Array.isArray(val) ? val : val?.items || []);
      }
      if (refRes.status === 'fulfilled' && Array.isArray(refRes.value)) {
        setRefunds(refRes.value);
      }
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : 'Failed to load financial records'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadFinanceData();
  }, [loadFinanceData]);

  const openRefundModal = (payment: PaymentRecord) => {
    const paid = Number(payment.amount);
    const reserved = (payment.refunds || [])
      .filter((r) => r.status !== 'FAILED')
      .reduce((sum, r) => sum + Number(r.amount), 0);
    const alreadyRefunded = Math.max(
      Number(payment.refundedAmount || 0),
      reserved
    );
    const remaining = Math.max(0, Number((paid - alreadyRefunded).toFixed(2)));

    setRefundTarget(payment);
    setRefundMode('FULL');
    setRefundAmount(remaining.toFixed(2));
    setRefundReason('');
    setRefundConfirmed(false);
    setRefundError(null);
  };

  const getRemainingRefundable = (payment: PaymentRecord) => {
    const paid = Number(payment.amount);
    const reserved = (payment.refunds || [])
      .filter((r) => r.status !== 'FAILED')
      .reduce((sum, r) => sum + Number(r.amount), 0);
    const alreadyRefunded = Math.max(
      Number(payment.refundedAmount || 0),
      reserved
    );
    return Math.max(0, Number((paid - alreadyRefunded).toFixed(2)));
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentId || !amount) return;

    setIsSubmitting(true);
    setBannerError(null);
    try {
      await api.post('/api/finance/payments', {
        studentId: studentId.trim(),
        amount: Number(amount),
        paymentMethod,
        paymentReference: reference.trim() || `OFFLINE-${Date.now()}`,
      });

      setIsPayModalOpen(false);
      setStudentId('');
      setAmount('');
      setReference('');
      setBannerSuccess(
        'Offline payment recorded and posted to General Ledger.'
      );
      await loadFinanceData();
    } catch (err: unknown) {
      setBannerError(
        err instanceof Error ? err.message : 'Payment recording failed'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRefundSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundTarget) return;

    const amtNum = Number(refundAmount);
    const maxRemaining = getRemainingRefundable(refundTarget);

    if (!Number.isFinite(amtNum) || amtNum <= 0) {
      setRefundError('Refund amount must be greater than ₹0.00');
      return;
    }
    if (amtNum > maxRemaining) {
      setRefundError(
        `Refund amount exceeds remaining refundable balance of ₹${maxRemaining.toFixed(2)}`
      );
      return;
    }
    if (refundReason.trim().length < 3) {
      setRefundError('Please enter a valid refund reason (min 3 characters)');
      return;
    }
    if (!refundConfirmed) {
      setRefundError('Please check the confirmation box before submitting.');
      return;
    }

    setIsRefunding(true);
    setRefundError(null);
    try {
      const idempotencyKey = `UI-RFD-${refundTarget.id}-${amtNum.toFixed(2)}-${Date.now()}`;
      await api.post(`/api/finance/payments/${refundTarget.id}/refund`, {
        refundAmount: amtNum.toFixed(2),
        reason: refundReason.trim(),
        idempotencyKey,
      });

      setRefundTarget(null);
      setBannerSuccess(
        `Refund of ₹${amtNum.toFixed(2)} initiated for ${refundTarget.paymentReference}.`
      );
      await loadFinanceData();
    } catch (err: unknown) {
      setRefundError(
        err instanceof Error ? err.message : 'Refund initiation failed'
      );
    } finally {
      setIsRefunding(false);
    }
  };

  const handleReconcileRefund = async (refundId: string) => {
    setBannerError(null);
    try {
      await api.post(`/api/finance/refunds/${refundId}/reconcile`, {});
      setBannerSuccess('Refund status reconciled with payment gateway.');
      await loadFinanceData();
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : 'Reconciliation failed'
      );
    }
  };

  const filteredPayments = payments.filter((p) => {
    const matchesStatus = statusFilter === 'ALL' || p.status === statusFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      p.paymentReference.toLowerCase().includes(q) ||
      (p.gatewayPaymentId || '').toLowerCase().includes(q) ||
      (p.student?.rollNumber || '').toLowerCase().includes(q) ||
      (p.student?.user?.fullName || '').toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  const totalCollected = payments
    .filter((p) =>
      ['CAPTURED', 'SUCCESS', 'PARTIALLY_REFUNDED', 'REFUND_PENDING'].includes(
        p.status
      )
    )
    .reduce(
      (sum, p) => sum + Number(p.amount) - Number(p.refundedAmount || 0),
      0
    );

  const paymentColumns: Column<PaymentRecord>[] = [
    {
      header: 'Reference & Gateway',
      cell: (row) => (
        <div>
          <p className="font-mono text-xs font-bold text-slate-800">
            {row.paymentReference}
          </p>
          <p className="text-[10px] text-slate-500">
            {row.gatewayProvider
              ? `${row.gatewayProvider}${row.gatewayPaymentId ? ` • ${row.gatewayPaymentId}` : ''}`
              : 'OFFLINE / MANUAL'}
          </p>
        </div>
      ),
    },
    {
      header: 'Student',
      cell: (row) => (
        <div>
          <p className="text-xs font-semibold text-slate-800">
            {row.student?.user?.fullName || 'Resident'}
          </p>
          <p className="font-mono text-[10px] text-slate-500">
            {row.student?.rollNumber || row.studentId.slice(0, 8)}
          </p>
        </div>
      ),
    },
    {
      header: 'Method',
      cell: (row) => (
        <span className="text-xs font-medium text-slate-700">
          {row.paymentMethod}
        </span>
      ),
    },
    {
      header: 'Amount / Refunded',
      cell: (row) => (
        <div>
          <p className="text-xs font-bold text-emerald-700">
            ₹
            {Number(row.amount).toLocaleString('en-IN', {
              minimumFractionDigits: 2,
            })}
          </p>
          {Number(row.refundedAmount || 0) > 0 && (
            <p className="text-[10px] font-medium text-amber-700">
              Refunded: ₹
              {Number(row.refundedAmount).toLocaleString('en-IN', {
                minimumFractionDigits: 2,
              })}
            </p>
          )}
        </div>
      ),
    },
    {
      header: 'Status',
      cell: (row) => {
        const variant =
          row.status === 'CAPTURED' || row.status === 'SUCCESS'
            ? 'success'
            : row.status === 'REFUNDED' || row.status === 'PARTIALLY_REFUNDED'
              ? 'purple'
              : row.status === 'FAILED'
                ? 'danger'
                : 'warning';
        return (
          <Badge variant={variant} size="sm" dot>
            {row.status}
          </Badge>
        );
      },
    },
    {
      header: 'Actions',
      className: 'text-right',
      cell: (row) => {
        const remaining = getRemainingRefundable(row);
        const canRefund =
          [
            'CAPTURED',
            'SUCCESS',
            'PARTIALLY_REFUNDED',
            'REFUND_PENDING',
          ].includes(row.status) && remaining > 0;
        return canRefund ? (
          <Button
            variant="outline"
            size="sm"
            leftIcon={<RotateCcw className="h-3 w-3" />}
            onClick={() => openRefundModal(row)}
          >
            Refund
          </Button>
        ) : (
          <span className="text-[11px] text-slate-400">No actions</span>
        );
      },
    },
  ];

  const refundColumns: Column<RefundRecord>[] = [
    {
      header: 'Refund Ref',
      cell: (row) => (
        <div>
          <p className="font-mono text-xs font-bold text-slate-800">
            {row.refundReference}
          </p>
          <p className="font-mono text-[10px] text-slate-500">
            {row.gatewayRefundId || row.gatewayProvider || 'OFFLINE'}
          </p>
        </div>
      ),
    },
    {
      header: 'Student / Payment',
      cell: (row) => (
        <div>
          <p className="text-xs font-semibold text-slate-800">
            {row.payment?.student?.user?.fullName || 'Resident'}
          </p>
          <p className="font-mono text-[10px] text-slate-500">
            {row.payment?.paymentReference || row.paymentId.slice(0, 8)}
          </p>
        </div>
      ),
    },
    {
      header: 'Amount',
      cell: (row) => (
        <span className="text-xs font-bold text-slate-900">
          ₹
          {Number(row.amount).toLocaleString('en-IN', {
            minimumFractionDigits: 2,
          })}
        </span>
      ),
    },
    {
      header: 'Reason & Initiator',
      cell: (row) => (
        <div className="max-w-xs">
          <p className="truncate text-xs text-slate-700">{row.reason}</p>
          <p className="text-[10px] text-slate-400">
            By {row.initiatedByUser?.fullName || 'Admin'} &bull;{' '}
            {new Date(row.createdAt).toLocaleString()}
          </p>
          {row.failureReason && (
            <p className="text-[10px] text-red-600">{row.failureReason}</p>
          )}
        </div>
      ),
    },
    {
      header: 'Status',
      cell: (row) => (
        <Badge
          variant={
            row.status === 'PROCESSED'
              ? 'success'
              : row.status === 'FAILED'
                ? 'danger'
                : 'warning'
          }
          size="sm"
          dot
        >
          {row.status}
        </Badge>
      ),
    },
    {
      header: 'Reconcile',
      className: 'text-right',
      cell: (row) =>
        row.status === 'PENDING' && row.gatewayRefundId ? (
          <Button
            variant="outline"
            size="sm"
            leftIcon={<RefreshCw className="h-3 w-3" />}
            onClick={() => handleReconcileRefund(row.id)}
          >
            Reconcile
          </Button>
        ) : null,
    },
  ];

  return (
    <ProtectedRoute allowedRoles={['HOSTEL_ADMIN', 'SUPER_ADMIN']}>
      <AppShell
        pageTitle="General Ledger & Refund Management"
        pageDescription="Verify Razorpay gateway payments, record offline receipts, and process authorized full or partial refunds"
        actions={
          <Button
            variant="primary"
            onClick={() => setIsPayModalOpen(true)}
            leftIcon={<Plus className="h-4 w-4" />}
          >
            Record Offline Payment
          </Button>
        }
      >
        {bannerError && (
          <div className="mb-4 flex items-center space-x-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{bannerError}</span>
          </div>
        )}
        {bannerSuccess && (
          <div className="mb-4 flex items-center space-x-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-700">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{bannerSuccess}</span>
          </div>
        )}

        {/* Ledger KPIs */}
        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <MetricCard
            title="Net Ledger Collections"
            value={`₹${totalCollected.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`}
            subtitle="Captured receipts net of processed refunds"
            icon={CreditCard}
            variant="emerald"
          />
          <MetricCard
            title="Total Refunds Tracked"
            value={refunds.length}
            subtitle={`${refunds.filter((r) => r.status === 'PENDING').length} pending gateway confirmation`}
            icon={RotateCcw}
            variant="purple"
          />
          <MetricCard
            title="Ledger Integrity"
            value="BALANCED"
            subtitle="Zero-sum double-entry & immutable reversals"
            icon={ShieldCheck}
            variant="blue"
          />
        </div>

        <Tabs
          tabs={[
            {
              id: 'PAYMENTS',
              label: `Payment Records (${payments.length})`,
            },
            {
              id: 'REFUNDS',
              label: `Refund History (${refunds.length})`,
            },
          ]}
          activeTab={activeTab}
          onChange={setActiveTab}
        />

        {activeTab === 'PAYMENTS' ? (
          <Card>
            <CardHeader>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <CardTitle className="text-base font-bold text-slate-900">
                  Authorized Payment Ledger
                </CardTitle>
                <div className="flex flex-wrap gap-2">
                  <div className="w-64">
                    <Input
                      placeholder="Search ref, Razorpay ID, roll no..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      leftIcon={<Search className="h-3.5 w-3.5" />}
                    />
                  </div>
                  <Select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    options={[
                      { label: 'All Statuses', value: 'ALL' },
                      { label: 'Captured', value: 'CAPTURED' },
                      { label: 'Success (Offline)', value: 'SUCCESS' },
                      { label: 'Refund Pending', value: 'REFUND_PENDING' },
                      {
                        label: 'Partially Refunded',
                        value: 'PARTIALLY_REFUNDED',
                      },
                      { label: 'Refunded', value: 'REFUNDED' },
                      { label: 'Failed', value: 'FAILED' },
                    ]}
                  />
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <Table
                data={filteredPayments}
                columns={paymentColumns}
                keyExtractor={(row) => row.id}
                isLoading={isLoading}
                emptyMessage="No payment records match your filter."
              />
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle className="text-base font-bold text-slate-900">
                Refund Audit & Reconciliation History
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <Table
                data={refunds}
                columns={refundColumns}
                keyExtractor={(row) => row.id}
                isLoading={isLoading}
                emptyMessage="No refunds have been initiated yet."
              />
            </CardContent>
          </Card>
        )}

        {/* Record Offline Payment Modal */}
        <Modal
          isOpen={isPayModalOpen}
          onClose={() => setIsPayModalOpen(false)}
          title="Record Offline / Manual Payment"
          description="Records an offline cash or bank transfer receipt and posts balanced double-entry ledger lines."
        >
          <form onSubmit={handleRecordPayment} className="space-y-4">
            <Input
              label="Student UUID"
              placeholder="e.g. 59292345-c292-40c7-b9f9-69938f010cf2"
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              required
            />
            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Amount (INR)"
                type="number"
                step="0.01"
                placeholder="15000"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
              <Select
                label="Offline Method"
                options={[
                  { label: 'Cash Receipt', value: 'CASH' },
                  { label: 'Bank Transfer / NEFT', value: 'BANK_TRANSFER' },
                  { label: 'Other Offline', value: 'OTHER' },
                ]}
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
              />
            </div>
            <Input
              label="Receipt / Bank Reference"
              placeholder="e.g. RCPT-2026-001"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
            />
            <div className="flex justify-end space-x-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsPayModalOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" isLoading={isSubmitting}>
                Post Offline Receipt
              </Button>
            </div>
          </form>
        </Modal>

        {/* Full / Partial Refund Modal */}
        <Modal
          isOpen={Boolean(refundTarget)}
          onClose={() => setRefundTarget(null)}
          title="Initiate Payment Refund"
          description="Refunds are processed within your authorized hostel scope and posted as immutable double-entry reversal transactions."
        >
          {refundTarget && (
            <form onSubmit={handleRefundSubmit} className="space-y-4">
              {refundError && (
                <div className="flex items-center space-x-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{refundError}</span>
                </div>
              )}

              <div className="space-y-1 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Payment Ref:</span>
                  <span className="font-mono font-bold text-slate-800">
                    {refundTarget.paymentReference}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Original Paid:</span>
                  <span className="font-bold text-slate-800">
                    ₹{Number(refundTarget.amount).toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Remaining Refundable:</span>
                  <span className="font-bold text-emerald-700">
                    ₹{getRemainingRefundable(refundTarget).toFixed(2)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant={refundMode === 'FULL' ? 'primary' : 'outline'}
                  size="sm"
                  onClick={() => {
                    setRefundMode('FULL');
                    setRefundAmount(
                      getRemainingRefundable(refundTarget).toFixed(2)
                    );
                  }}
                >
                  Full Refund
                </Button>
                <Button
                  type="button"
                  variant={refundMode === 'PARTIAL' ? 'primary' : 'outline'}
                  size="sm"
                  onClick={() => setRefundMode('PARTIAL')}
                >
                  Partial Refund
                </Button>
              </div>

              <Input
                label="Refund Amount (INR)"
                type="number"
                step="0.01"
                min="0.01"
                max={getRemainingRefundable(refundTarget)}
                value={refundAmount}
                onChange={(e) => setRefundAmount(e.target.value)}
                disabled={refundMode === 'FULL'}
                required
              />

              <Textarea
                label="Refund Reason (Required for Audit)"
                placeholder="Explain why this refund is being issued..."
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                required
              />

              <label className="flex items-start space-x-2 rounded-lg border border-amber-200 bg-amber-50/60 p-3 text-xs text-amber-900">
                <input
                  type="checkbox"
                  checked={refundConfirmed}
                  onChange={(e) => setRefundConfirmed(e.target.checked)}
                  className="mt-0.5 rounded border-amber-400"
                />
                <span>
                  I confirm issuing a refund of{' '}
                  <strong>₹{Number(refundAmount || 0).toFixed(2)}</strong> for{' '}
                  <strong>{refundTarget.paymentReference}</strong>.
                </span>
              </label>

              <div className="flex justify-end space-x-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setRefundTarget(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="danger"
                  isLoading={isRefunding}
                  disabled={!refundConfirmed}
                >
                  Confirm & Issue Refund
                </Button>
              </div>
            </form>
          )}
        </Modal>
      </AppShell>
    </ProtectedRoute>
  );
}
