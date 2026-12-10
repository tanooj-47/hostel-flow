'use client';

import React, { useState, useEffect } from 'react';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Table, Column } from '@/components/ui/Table';
import { api } from '@/lib/api-client';
import { RefreshCw, CheckCircle2, AlertCircle, WifiOff } from 'lucide-react';

const OFFLINE_QUEUE_STORAGE_KEY = 'hostelflow_offline_scan_queue_v1';

interface QueuedScan {
  scanId: string;
  qrTokenJti: string;
  studentId: string;
  rollNumber: string;
  movementType: 'ENTRY' | 'EXIT';
  deviceTimestamp: string;
  status:
    'LOCALLY_VERIFIED_PENDING_SYNC' | 'SERVER_CONFIRMED' | 'CONFLICT_REJECTED';
  failureReason?: string;
}

export default function GuardOfflineSyncPage() {
  const [queue, setQueue] = useState<QueuedScan[]>([]);
  const [isHydrated, setIsHydrated] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncOutcome, setSyncOutcome] = useState<{
    confirmedCount: number;
    conflictCount: number;
    status: string;
  } | null>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(OFFLINE_QUEUE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setQueue(parsed);
        }
      }
    } catch {
      // Ignore corrupt storage
    } finally {
      setIsHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!isHydrated) return;
    try {
      window.localStorage.setItem(
        OFFLINE_QUEUE_STORAGE_KEY,
        JSON.stringify(queue)
      );
    } catch {
      // Storage quota error
    }
  }, [queue, isHydrated]);

  const handleSync = async () => {
    setIsSyncing(true);
    setSyncOutcome(null);
    setSyncError(null);

    const pending = queue.filter(
      (item) => item.status === 'LOCALLY_VERIFIED_PENDING_SYNC'
    );
    if (pending.length === 0) {
      setIsSyncing(false);
      return;
    }

    const batchIdempotencyKey = `SYNC-${pending.map((p) => p.scanId).join('-')}`;

    try {
      const response = await api.post<{
        batchId: string;
        status: string;
        confirmedCount: number;
        conflictCount: number;
        itemResults?: Array<{
          clientEventId: string;
          status: 'SERVER_CONFIRMED' | 'CONFLICT_REJECTED';
          reason?: string;
        }>;
      }>('/api/movements/sync', {
        batchIdempotencyKey,
        keyVersionNumber: 1,
        events: pending.map((p) => ({
          clientEventId: p.scanId,
          qrTokenJti: p.qrTokenJti,
          studentId: p.studentId,
          direction: p.movementType,
          deviceReportedAt: p.deviceTimestamp,
          verificationMethod: 'ED25519_QR_OFFLINE',
        })),
      });

      const resultMap = new Map(
        (response.itemResults || []).map((r) => [r.clientEventId, r])
      );

      setQueue((prev) =>
        prev.map((item) => {
          const match = resultMap.get(item.scanId);
          if (!match) return item;
          return {
            ...item,
            status: match.status,
            failureReason: match.reason,
          };
        })
      );

      setSyncOutcome({
        confirmedCount: response.confirmedCount,
        conflictCount: response.conflictCount,
        status: response.status,
      });
    } catch (err) {
      // Preserve pending queue safely so no offline records are lost on network failure
      setSyncError(
        err instanceof Error
          ? `${err.message}. Queued records have been preserved locally for retry.`
          : 'Synchronization failed. Queued records preserved locally.'
      );
    } finally {
      setIsSyncing(false);
    }
  };

  const pendingCount = queue.filter(
    (q) => q.status === 'LOCALLY_VERIFIED_PENDING_SYNC'
  ).length;

  const columns: Column<QueuedScan>[] = [
    {
      header: 'Scan ID',
      accessorKey: 'scanId',
      className: 'font-mono text-xs',
    },
    {
      header: 'Roll Number',
      accessorKey: 'rollNumber',
      className: 'font-semibold text-xs',
    },
    {
      header: 'Direction',
      cell: (row) => (
        <Badge
          variant={row.movementType === 'ENTRY' ? 'success' : 'info'}
          size="sm"
        >
          {row.movementType}
        </Badge>
      ),
    },
    {
      header: 'Device Timestamp',
      cell: (row) => (
        <span className="text-xs text-slate-500">
          {new Date(row.deviceTimestamp).toLocaleString()}
        </span>
      ),
    },
    {
      header: 'Verification & Sync Status',
      cell: (row) => (
        <div>
          <Badge
            variant={
              row.status === 'SERVER_CONFIRMED'
                ? 'success'
                : row.status === 'CONFLICT_REJECTED'
                  ? 'danger'
                  : 'warning'
            }
            size="sm"
            dot
          >
            {row.status.replace(/_/g, ' ')}
          </Badge>
          {row.failureReason && (
            <p className="mt-0.5 text-[10px] text-red-600">
              {row.failureReason}
            </p>
          )}
        </div>
      ),
    },
  ];

  return (
    <ProtectedRoute allowedRoles={['SECURITY_GUARD', 'SUPER_ADMIN']}>
      <AppShell
        pageTitle="Offline Sync Queue"
        pageDescription="Locally verified edge scans awaiting authoritative server reconciliation"
        actions={
          <Button
            variant="primary"
            onClick={handleSync}
            isLoading={isSyncing}
            disabled={pendingCount === 0}
            leftIcon={<RefreshCw className="h-4 w-4" />}
          >
            Sync Pending Queue ({pendingCount})
          </Button>
        }
      >
        <div className="mb-4 flex items-start space-x-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
          <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div>
            <p className="font-bold">Offline Tolerance Policy</p>
            <p className="mt-0.5 text-[11px]">
              Queued scans are persisted in browser local storage and marked as{' '}
              <strong>Locally Verified (Pending Sync)</strong>. Authoritative
              replay protection and curfew evaluation are enforced by the server
              during synchronization.
            </p>
          </div>
        </div>

        {syncError && (
          <div className="mb-4 flex items-center space-x-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{syncError}</span>
          </div>
        )}

        {syncOutcome && (
          <div className="mb-4 flex items-center space-x-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-700">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>
              Batch Status: <strong>{syncOutcome.status}</strong> &bull; Server
              Confirmed: <strong>{syncOutcome.confirmedCount}</strong> &bull;
              Conflicts Rejected: <strong>{syncOutcome.conflictCount}</strong>
            </span>
          </div>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="text-base font-bold text-slate-900">
              Local Turnstile Buffer ({queue.length} Total)
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table
              data={queue}
              columns={columns}
              keyExtractor={(row) => row.scanId}
              emptyMessage="No offline scans queued on this terminal."
            />
          </CardContent>
        </Card>
      </AppShell>
    </ProtectedRoute>
  );
}
