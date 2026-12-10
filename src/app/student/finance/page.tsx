'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { MetricCard } from '@/components/ui/MetricCard';
import { Table, Column } from '@/components/ui/Table';
import { api } from '@/lib/api-client';
import {
  CreditCard,
  Download,
  CheckCircle,
  AlertCircle,
  ShieldCheck,
} from 'lucide-react';

interface LedgerEntry {
  id: string;
  entryType: 'DEBIT' | 'CREDIT';
  amount: number;
  narration: string;
  effectiveDate: string;
  account: {
    accountName: string;
    accountCode: string;
  };
}

interface StudentPayment {
  id: string;
  paymentReference: string;
  amount: string | number;
  refundedAmount: string | number;
  paymentMethod: string;
  gatewayProvider?: string | null;
  gatewayPaymentId?: string | null;
  status: string;
  createdAt: string;
}

interface StatementData {
  accountNumber: string;
  currentBalance: number;
  status: string;
  entries: LedgerEntry[];
}

interface GatewayCapabilities {
  provider: string;
  configured: boolean;
  mode: 'test' | 'live';
  keyId: string | null;
  supportedMethods: string[];
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
    };
  }
}

export default function StudentFinancePage() {
  const { user } = useAuth();
  const [statement, setStatement] = useState<StatementData | null>(null);
  const [payments, setPayments] = useState<StudentPayment[]>([]);
  const [capabilities, setCapabilities] = useState<GatewayCapabilities | null>(
    null
  );
  const [isLoading, setIsLoading] = useState(true);
  const [isPaying, setIsPaying] = useState(false);
  const [payMessage, setPayMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadFinance = useCallback(async () => {
    if (!user?.studentId) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const [stmtRes, payRes, capRes] = await Promise.allSettled([
        api.get<StatementData>(`/api/finance/statement/${user.studentId}`),
        api.get<{ items: StudentPayment[] }>('/api/finance/payments?limit=25'),
        api.get<GatewayCapabilities>('/api/finance/payments/order'),
      ]);

      if (stmtRes.status === 'fulfilled') {
        setStatement(stmtRes.value);
      }
      if (payRes.status === 'fulfilled') {
        const val = payRes.value as unknown as
          { items?: StudentPayment[] } | StudentPayment[];
        setPayments(Array.isArray(val) ? val : val?.items || []);
      }
      if (capRes.status === 'fulfilled') {
        setCapabilities(capRes.value);
      }
    } catch (err) {
      console.error('Failed to load financial statement:', err);
    } finally {
      setIsLoading(false);
    }
  }, [user?.studentId]);

  useEffect(() => {
    loadFinance();
  }, [loadFinance]);

  const loadRazorpayScript = (): Promise<boolean> => {
    return new Promise((resolve) => {
      if (typeof window !== 'undefined' && window.Razorpay) {
        resolve(true);
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  };

  const handlePayNow = async () => {
    if (!user?.studentId) return;
    setPayMessage(null);
    setIsPaying(true);
    try {
      const order = await api.post<{
        paymentId: string;
        paymentReference: string;
        orderId: string;
        amountPaise: number;
        amountInr: string;
        currency: string;
        keyId: string;
        prefill: { name?: string; email?: string; contact?: string };
      }>('/api/finance/payments/order', {
        studentId: user.studentId,
      });

      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) {
        setPayMessage({
          type: 'error',
          text: 'Unable to load Razorpay Checkout script. Please check network connectivity.',
        });
        setIsPaying(false);
        return;
      }

      const rzp = new window.Razorpay({
        key: order.keyId,
        amount: order.amountPaise,
        currency: order.currency,
        name: 'HostelFlow',
        description: `Hostel Fee & Fines (${order.paymentReference})`,
        order_id: order.orderId,
        prefill: order.prefill,
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            await api.post('/api/finance/payments/verify', {
              paymentId: order.paymentId,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });
            setPayMessage({
              type: 'success',
              text: `Payment of ₹${order.amountInr} verified and posted to your ledger!`,
            });
            await loadFinance();
          } catch (err) {
            setPayMessage({
              type: 'error',
              text:
                err instanceof Error
                  ? err.message
                  : 'Payment signature verification failed.',
            });
          } finally {
            setIsPaying(false);
          }
        },
        modal: {
          ondismiss: () => {
            setIsPaying(false);
          },
        },
      });
      rzp.open();
    } catch (err) {
      setPayMessage({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to initiate online payment.',
      });
      setIsPaying(false);
    }
  };

  const balance = statement?.currentBalance ?? 0;
  const entries = statement?.entries ?? [];

  const columns: Column<LedgerEntry>[] = [
    {
      header: 'Date',
      cell: (row) => (
        <span className="text-xs text-slate-600">
          {new Date(row.effectiveDate).toLocaleDateString()}
        </span>
      ),
    },
    {
      header: 'Description / Narration',
      cell: (row) => (
        <div>
          <p className="text-xs font-semibold text-slate-800">
            {row.narration}
          </p>
          <p className="text-[10px] text-slate-400">
            {row.account?.accountName}
          </p>
        </div>
      ),
    },
    {
      header: 'Type',
      cell: (row) => (
        <Badge
          variant={row.entryType === 'DEBIT' ? 'danger' : 'success'}
          size="sm"
        >
          {row.entryType}
        </Badge>
      ),
    },
    {
      header: 'Amount',
      cell: (row) => (
        <span
          className={`text-xs font-bold ${
            row.entryType === 'DEBIT' ? 'text-red-600' : 'text-emerald-600'
          }`}
        >
          {row.entryType === 'DEBIT' ? '-' : '+'}₹
          {Number(row.amount).toLocaleString('en-IN', {
            minimumFractionDigits: 2,
          })}
        </span>
      ),
    },
  ];

  const paymentColumns: Column<StudentPayment>[] = [
    {
      header: 'Receipt / Ref',
      cell: (row) => (
        <div>
          <p className="font-mono text-xs font-bold text-slate-800">
            {row.paymentReference}
          </p>
          <p className="text-[10px] text-slate-500">
            {row.gatewayPaymentId || row.gatewayProvider || 'OFFLINE'}
          </p>
        </div>
      ),
    },
    {
      header: 'Method',
      accessorKey: 'paymentMethod',
      className: 'text-xs font-medium text-slate-700',
    },
    {
      header: 'Amount',
      cell: (row) => (
        <div>
          <p className="text-xs font-bold text-slate-900">
            ₹
            {Number(row.amount).toLocaleString('en-IN', {
              minimumFractionDigits: 2,
            })}
          </p>
          {Number(row.refundedAmount || 0) > 0 && (
            <p className="text-[10px] text-purple-700">
              Refunded: ₹{Number(row.refundedAmount).toFixed(2)}
            </p>
          )}
        </div>
      ),
    },
    {
      header: 'Status',
      cell: (row) => (
        <Badge
          variant={
            row.status === 'CAPTURED' || row.status === 'SUCCESS'
              ? 'success'
              : row.status === 'FAILED'
                ? 'danger'
                : 'purple'
          }
          size="sm"
          dot
        >
          {row.status}
        </Badge>
      ),
    },
    {
      header: 'Date',
      cell: (row) => (
        <span className="text-xs text-slate-500">
          {new Date(row.createdAt).toLocaleDateString()}
        </span>
      ),
    },
  ];

  return (
    <ProtectedRoute allowedRoles={['STUDENT']}>
      <AppShell
        pageTitle="Fee & Fines Ledger"
        pageDescription="Verified double-entry student account statements, online Razorpay payments, and refund status"
        actions={
          <div className="flex items-center space-x-2">
            {balance > 0 && (
              <Button
                variant="primary"
                leftIcon={<CreditCard className="h-4 w-4" />}
                onClick={handlePayNow}
                isLoading={isPaying}
                disabled={capabilities ? !capabilities.configured : false}
              >
                Pay Now (₹
                {balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })})
              </Button>
            )}
            <Button
              variant="outline"
              leftIcon={<Download className="h-4 w-4" />}
              onClick={() => window.print()}
            >
              Download Statement
            </Button>
          </div>
        }
      >
        {payMessage && (
          <div
            className={`mb-4 flex items-center space-x-2 rounded-xl border p-3 text-xs font-medium ${
              payMessage.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{payMessage.text}</span>
          </div>
        )}

        {capabilities && !capabilities.configured && balance > 0 && (
          <div className="mb-4 flex items-center space-x-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>
              Online Razorpay checkout is currently awaiting merchant
              credentials in environment configuration. Contact Hostel Admin for
              offline receipt recording.
            </span>
          </div>
        )}

        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <MetricCard
            title="Current Outstanding Dues"
            value={`₹${balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`}
            subtitle={
              balance > 0 ? 'Payment required' : 'Account in good standing'
            }
            icon={CreditCard}
            variant={balance > 0 ? 'red' : 'emerald'}
          />
          <MetricCard
            title="Account Number"
            value={statement?.accountNumber || 'ACC-STUDENT'}
            subtitle="Double-entry General Ledger"
            icon={CheckCircle}
            variant="blue"
          />
          <MetricCard
            title="Gateway Status"
            value={
              capabilities?.configured
                ? `RAZORPAY (${capabilities.mode.toUpperCase()})`
                : 'OFFLINE ONLY'
            }
            subtitle={
              capabilities?.supportedMethods?.length
                ? capabilities.supportedMethods.join(', ')
                : 'Verified Immutable Records'
            }
            icon={ShieldCheck}
            variant="purple"
          />
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base font-bold text-slate-900">
                Payment & Refund History
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <Table
                data={payments}
                columns={paymentColumns}
                keyExtractor={(row) => row.id}
                isLoading={isLoading}
                emptyMessage="No payments recorded on your account yet."
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base font-bold text-slate-900">
                Financial Ledger Entries
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <Table
                data={entries}
                columns={columns}
                keyExtractor={(row) => row.id}
                isLoading={isLoading}
                emptyMessage="No financial transactions or charges posted on your account yet."
              />
            </CardContent>
          </Card>
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
