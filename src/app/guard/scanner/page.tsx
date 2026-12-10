'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { QrScanner } from '@/components/ui/QrScanner';
import { api } from '@/lib/api-client';
import {
  ArrowRightLeft,
  CheckCircle2,
  XCircle,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';

interface CurfewEvalResult {
  isViolation: boolean;
  outcome:
    | 'ENTRY_PERMITTED'
    | 'ENTRY_WARNING'
    | 'LATE_ENTRY_VIOLATION'
    | 'EXEMPT_LEAVE'
    | 'EXEMPT_PERMISSION'
    | 'EMERGENCY_OVERRIDE';
  curfewTime?: string;
  currentTime?: string;
  explanation?: string;
  reason?: string;
}

interface ScanResult {
  success: boolean;
  studentName?: string;
  rollNumber?: string;
  hostelRoom?: string;
  movementType?: 'ENTRY' | 'EXIT';
  timestamp?: string;
  message?: string;
  error?: string;
  curfewEvaluation?: CurfewEvalResult | null;
}

export default function GuardScannerPage() {
  const { user } = useAuth();
  const [movementType, setMovementType] = useState<'ENTRY' | 'EXIT'>('ENTRY');
  const [isEmergencyEntry, setIsEmergencyEntry] = useState<boolean>(false);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [policySnapshot, setPolicySnapshot] = useState<{
    policyFetchedAt: string;
    maxAgeSeconds: number;
    explanation: string;
    effectiveSchedule: {
      scheduleType: string;
      curfewTime: string;
      gracePeriodMinutes: number;
    } | null;
  } | null>(null);
  const [isPolicyStale, setIsPolicyStale] = useState(false);

  const loadPolicy = useCallback(async () => {
    try {
      const res = await api.get<typeof policySnapshot>('/api/rules/effective');
      setPolicySnapshot(res);
      setIsPolicyStale(false);
    } catch {
      setIsPolicyStale(true);
    }
  }, []);

  useEffect(() => {
    loadPolicy();
    const interval = setInterval(() => {
      if (policySnapshot) {
        const ageMs =
          Date.now() - new Date(policySnapshot.policyFetchedAt).getTime();
        if (ageMs > policySnapshot.maxAgeSeconds * 1000) {
          setIsPolicyStale(true);
        }
      }
    }, 30000);
    return () => clearInterval(interval);
  }, [loadPolicy, policySnapshot]);

  const rawGate = user?.staffProfile?.assignedGateId || '';
  const gateId =
    rawGate && rawGate.length > 20
      ? 'North Wing Gate Terminal 01'
      : rawGate || 'GATE-01';

  const handleScan = async (qrToken: string) => {
    setIsProcessing(true);
    setScanResult(null);

    try {
      const response = await api.post<{
        movement: {
          id: string;
          movementType: 'ENTRY' | 'EXIT';
          timestamp: string;
        };
        student: {
          id: string;
          rollNumber: string;
          fullName: string;
          roomNumber?: string;
        };
        curfewEvaluation?: CurfewEvalResult | null;
      }>('/api/movements/scan', {
        qrToken,
        movementType,
        gateId,
        isEmergencyEntry: movementType === 'ENTRY' ? isEmergencyEntry : false,
        deviceTimestamp: new Date().toISOString(),
      });

      setScanResult({
        success: true,
        studentName: response.student?.fullName || 'Resident Student',
        rollNumber: response.student?.rollNumber || 'CS-2026',
        hostelRoom: response.student?.roomNumber || 'Assigned Room',
        movementType,
        timestamp: new Date().toLocaleTimeString(),
        message: 'Cryptographic signature valid. Access authorized.',
        curfewEvaluation: response.curfewEvaluation ?? null,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'QR Verification Failed';
      setScanResult({
        success: false,
        error: msg,
        movementType,
        timestamp: new Date().toLocaleTimeString(),
      });
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <ProtectedRoute allowedRoles={['SECURITY_GUARD', 'SUPER_ADMIN']}>
      <AppShell
        pageTitle="Live Gate Pass Scanner"
        pageDescription="Asymmetric Ed25519 verification terminal with dynamic replay protection"
      >
        {/* Active Curfew Policy Strip for Guard Transparency */}
        <div className="shadow-xs mb-4 flex flex-col gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0 text-blue-600" />
            {policySnapshot?.effectiveSchedule ? (
              <>
                <span className="font-bold text-slate-800">
                  Active Curfew: {policySnapshot.effectiveSchedule.curfewTime}{' '}
                  (+{policySnapshot.effectiveSchedule.gracePeriodMinutes}m
                  grace)
                </span>
                <Badge variant="purple" size="sm">
                  {policySnapshot.effectiveSchedule.scheduleType}
                </Badge>
              </>
            ) : (
              <span className="text-slate-600">
                {policySnapshot?.explanation ||
                  'Loading active curfew policy...'}
              </span>
            )}
          </div>
          <div className="flex items-center space-x-2">
            <Badge variant={isPolicyStale ? 'danger' : 'success'} size="sm" dot>
              {isPolicyStale ? 'Policy Stale' : 'Policy Current'}
            </Badge>
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<RefreshCw className="h-3 w-3" />}
              onClick={loadPolicy}
            >
              Refresh Policy
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Scanner Viewport Column */}
          <div className="lg:col-span-7">
            <Card className="border-slate-300">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base font-bold text-slate-900">
                    Optical Scanner Feed
                  </CardTitle>

                  {/* Movement Direction Toggle */}
                  <div className="flex rounded-lg border border-slate-300 bg-slate-100 p-0.5">
                    <button
                      type="button"
                      onClick={() => setMovementType('ENTRY')}
                      className={`rounded-md px-3.5 py-1.5 text-xs font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                        movementType === 'ENTRY'
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      GATE ENTRY
                    </button>
                    <button
                      type="button"
                      onClick={() => setMovementType('EXIT')}
                      className={`rounded-md px-3.5 py-1.5 text-xs font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                        movementType === 'EXIT'
                          ? 'bg-blue-600 text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      GATE EXIT
                    </button>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <QrScanner
                  onScan={handleScan}
                  isProcessing={isProcessing}
                  helperText={`Scanning for ${movementType} at ${gateId}`}
                />
                {movementType === 'ENTRY' && (
                  <label className="mt-3 flex items-center space-x-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs font-medium text-amber-900">
                    <input
                      type="checkbox"
                      checked={isEmergencyEntry}
                      onChange={(e) => setIsEmergencyEntry(e.target.checked)}
                    />
                    <span>
                      Emergency Entry Override (permits entry during curfew per
                      active policy)
                    </span>
                  </label>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Verification Status Display Column */}
          <div className="lg:col-span-5">
            <Card
              className={`h-full border shadow-card transition-all ${
                !scanResult
                  ? 'border-slate-200/90 bg-white'
                  : scanResult.success
                    ? 'border-emerald-500 bg-emerald-50/20 shadow-emerald-500/10'
                    : 'border-red-500 bg-red-50/20 shadow-red-500/10'
              }`}
            >
              <CardHeader className="border-b border-slate-100 pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base font-bold text-slate-900">
                    Verification Telemetry
                  </CardTitle>
                  <span className="flex items-center space-x-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold text-slate-600">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                    <span>Live Sensor</span>
                  </span>
                </div>
              </CardHeader>
              <CardContent className="flex flex-col items-center justify-center p-6 text-center">
                {!scanResult ? (
                  <div className="w-full space-y-4 py-8 text-center">
                    <div className="shadow-xs mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-blue-100 bg-blue-50 text-blue-600">
                      <ArrowRightLeft className="h-8 w-8 animate-pulse" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-800">
                        Awaiting Pass Presentation
                      </h4>
                      <p className="mx-auto mt-1 max-w-xs text-xs text-slate-500">
                        Point student&apos;s dynamic 30-second Ed25519 pass
                        towards the camera lens or enter token manually.
                      </p>
                    </div>

                    <div className="w-full space-y-2 rounded-xl border border-slate-100 bg-slate-50/80 p-3.5 text-left text-xs">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-medium text-slate-500">
                          Turnstile State:
                        </span>
                        <span className="rounded-md bg-amber-100/70 px-2 py-0.5 font-bold text-amber-700">
                          LOCKED &bull; STANDBY
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-medium text-slate-500">
                          Direction Mode:
                        </span>
                        <span className="font-bold text-slate-800">
                          {movementType === 'ENTRY'
                            ? 'INGRESS (ENTRY)'
                            : 'EGRESS (EXIT)'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-medium text-slate-500">
                          Terminal Gate:
                        </span>
                        <span className="max-w-[180px] truncate font-semibold text-slate-700">
                          {gateId}
                        </span>
                      </div>
                    </div>
                  </div>
                ) : scanResult.success ? (
                  <div className="w-full space-y-4">
                    {/* Access Granted Banner */}
                    <div className="rounded-2xl bg-emerald-600 p-4 text-white shadow-lg">
                      <div className="flex items-center justify-center space-x-2">
                        <CheckCircle2 className="h-6 w-6" />
                        <span className="text-lg font-black tracking-wide">
                          ACCESS GRANTED &bull; {scanResult.movementType}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-emerald-100">
                        {scanResult.timestamp} &bull; Turnstile Unlocked
                      </p>
                    </div>

                    {/* Student Identity Preview */}
                    <div className="rounded-xl border border-emerald-200 bg-white p-4 text-left shadow-sm">
                      <div className="flex items-center space-x-3">
                        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-base font-bold text-emerald-800">
                          {scanResult.studentName?.charAt(0)}
                        </div>
                        <div>
                          <h4 className="text-sm font-bold text-slate-900">
                            {scanResult.studentName}
                          </h4>
                          <p className="text-xs text-slate-500">
                            Roll No: <strong>{scanResult.rollNumber}</strong>
                          </p>
                        </div>
                      </div>

                      <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 text-xs">
                        <div>
                          <span className="text-[10px] uppercase text-slate-400">
                            Room Allotment
                          </span>
                          <p className="font-semibold text-slate-700">
                            {scanResult.hostelRoom}
                          </p>
                        </div>
                        <div>
                          <span className="text-[10px] uppercase text-slate-400">
                            Gate Terminal
                          </span>
                          <p className="font-semibold text-slate-700">
                            {gateId}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Curfew & Rule Engine Outcome */}
                    {scanResult.curfewEvaluation && (
                      <div
                        className={`rounded-xl border p-3 text-left text-xs ${
                          scanResult.curfewEvaluation.outcome ===
                          'LATE_ENTRY_VIOLATION'
                            ? 'border-red-300 bg-red-50 text-red-800'
                            : scanResult.curfewEvaluation.outcome ===
                                'ENTRY_WARNING'
                              ? 'border-amber-300 bg-amber-50 text-amber-900'
                              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        }`}
                      >
                        <p className="font-bold">
                          Policy Outcome:{' '}
                          {scanResult.curfewEvaluation.outcome.replace(
                            /_/g,
                            ' '
                          )}
                        </p>
                        <p className="mt-0.5 text-[11px]">
                          {scanResult.curfewEvaluation.explanation ||
                            scanResult.curfewEvaluation.reason}
                        </p>
                      </div>
                    )}

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setScanResult(null)}
                      className="w-full border-slate-300"
                    >
                      Clear & Ready Next Scan
                    </Button>
                  </div>
                ) : (
                  <div className="w-full space-y-4">
                    {/* Access Denied Banner */}
                    <div className="rounded-2xl bg-red-600 p-4 text-white shadow-lg">
                      <div className="flex items-center justify-center space-x-2">
                        <XCircle className="h-6 w-6" />
                        <span className="text-lg font-black tracking-wide">
                          ACCESS DENIED
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-red-100">
                        {scanResult.timestamp} &bull; Turnstile Remained Locked
                      </p>
                    </div>

                    {/* Rejection Details */}
                    <div className="rounded-xl border border-red-200 bg-white p-4 text-left text-xs shadow-sm">
                      <p className="font-bold text-red-700">Rejection Cause:</p>
                      <p className="mt-1 font-medium text-slate-700">
                        {scanResult.error}
                      </p>
                      <p className="mt-2 text-[11px] text-slate-400">
                        Ensure resident has an active approved leave pass if
                        exiting, or that their 30-second pass hasn&apos;t
                        expired.
                      </p>
                    </div>

                    {/* Curfew & Rule Engine Outcome */}
                    {scanResult.curfewEvaluation && (
                      <div
                        className={`rounded-xl border p-3 text-left text-xs ${
                          scanResult.curfewEvaluation.outcome ===
                          'LATE_ENTRY_VIOLATION'
                            ? 'border-red-300 bg-red-50 text-red-800'
                            : scanResult.curfewEvaluation.outcome ===
                                'ENTRY_WARNING'
                              ? 'border-amber-300 bg-amber-50 text-amber-900'
                              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        }`}
                      >
                        <p className="font-bold">
                          Policy Outcome:{' '}
                          {scanResult.curfewEvaluation.outcome.replace(
                            /_/g,
                            ' '
                          )}
                        </p>
                        <p className="mt-0.5 text-[11px]">
                          {scanResult.curfewEvaluation.explanation ||
                            scanResult.curfewEvaluation.reason}
                        </p>
                      </div>
                    )}

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setScanResult(null)}
                      className="w-full border-slate-300"
                    >
                      Dismiss & Retry Scan
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
