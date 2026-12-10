'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { QrCodeDisplay } from '@/components/ui/QrCodeDisplay';
import { api } from '@/lib/api-client';
import {
  ShieldCheck,
  RefreshCw,
  Clock,
  AlertTriangle,
  GraduationCap,
  Shield,
  Smartphone,
  Info,
} from 'lucide-react';

interface QrPassResponse {
  qrToken: string;
  expiresAt: string;
  studentId: string;
  rollNumber: string;
  fullName: string;
  validitySeconds: number;
}

interface EffectiveCurfewInfo {
  explanation: string;
  effectiveSchedule: {
    ruleName: string;
    scheduleType: string;
    curfewTime: string;
    gracePeriodMinutes: number;
    timezone: string;
    effectiveTo?: string | null;
  } | null;
}

export default function StudentQrPage() {
  const [qrData, setQrData] = useState<QrPassResponse | null>(null);
  const [curfewInfo, setCurfewInfo] = useState<EffectiveCurfewInfo | null>(
    null
  );
  const [timeLeft, setTimeLeft] = useState<number>(30);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchDynamicQr = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await api.post<QrPassResponse>('/api/movements/qr/generate');
      setQrData(data);
      setTimeLeft(data.validitySeconds || 30);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Failed to generate signed pass';
      setError(msg);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDynamicQr();
    api
      .get<EffectiveCurfewInfo>('/api/rules/effective')
      .then((res) => setCurfewInfo(res))
      .catch(() => {});
  }, [fetchDynamicQr]);

  // Countdown timer for 30s expiration
  useEffect(() => {
    if (timeLeft <= 0) {
      fetchDynamicQr();
      return;
    }

    const timer = setInterval(() => {
      setTimeLeft((prev) => prev - 1);
    }, 1000);

    return () => clearInterval(timer);
  }, [timeLeft, fetchDynamicQr]);

  const progressPercentage = Math.max(0, (timeLeft / 30) * 100);

  return (
    <ProtectedRoute allowedRoles={['STUDENT']}>
      <AppShell
        pageTitle="Dynamic Gate Pass"
        pageDescription="Asymmetric Ed25519-signed 30-second dynamic identity credential"
      >
        <div className="mx-auto grid max-w-5xl grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Main QR Pass Card */}
          <div className="lg:col-span-7">
            <Card className="overflow-hidden border-blue-200/90 shadow-card">
              {/* Pass Header Banner */}
              <div className="bg-gradient-to-r from-blue-700 via-blue-600 to-indigo-700 px-6 py-5 text-white">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <ShieldCheck className="h-5 w-5 text-emerald-400" />
                    <span className="text-xs font-bold uppercase tracking-wider">
                      Institutional Gate Credential
                    </span>
                  </div>
                  <Badge
                    variant="purple"
                    size="sm"
                    className="border-white/30 bg-white/20 text-white"
                  >
                    Ed25519 Signed
                  </Badge>
                </div>
                <h2 className="mt-2 text-xl font-extrabold tracking-tight">
                  {qrData?.fullName || 'Resident Student'}
                </h2>
                <p className="mt-0.5 flex items-center space-x-2 text-xs text-blue-100">
                  <GraduationCap className="h-3.5 w-3.5" />
                  <span>Roll No: {qrData?.rollNumber || 'Loading...'}</span>
                </p>
              </div>

              <CardContent className="flex flex-col items-center p-6 text-center">
                {error ? (
                  <div className="my-8 rounded-xl border border-red-200 bg-red-50 p-6 text-center text-xs text-red-600">
                    <AlertTriangle className="mx-auto mb-2 h-8 w-8 text-red-500" />
                    <p className="font-semibold">{error}</p>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={fetchDynamicQr}
                      className="mt-4"
                    >
                      Retry Generation
                    </Button>
                  </div>
                ) : (
                  <>
                    {/* Countdown progress */}
                    <div className="mb-4 w-full">
                      <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-slate-600">
                        <span className="flex items-center space-x-1.5">
                          <Clock className="h-3.5 w-3.5 text-blue-600" />
                          <span>Dynamic Pass Validity</span>
                        </span>
                        <span
                          className={
                            timeLeft <= 5
                              ? 'animate-pulse font-bold text-red-600'
                              : 'font-bold text-blue-600'
                          }
                        >
                          {timeLeft}s remaining
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={`h-full transition-all duration-1000 ${
                            timeLeft <= 5 ? 'bg-red-500' : 'bg-blue-600'
                          }`}
                          style={{ width: `${progressPercentage}%` }}
                        />
                      </div>
                    </div>

                    {/* QR Display */}
                    <div className="my-2">
                      <QrCodeDisplay
                        value={
                          qrData?.qrToken ||
                          'Loading cryptographic dynamic token...'
                        }
                        size={240}
                        label="HOSTELFLOW DYNAMIC SECURITY PASS"
                      />
                    </div>

                    {/* Cryptographic Assurance & Replay Note */}
                    <div className="mt-4 w-full rounded-xl border border-slate-100 bg-slate-50/80 p-3.5 text-left text-xs text-slate-600">
                      <div className="flex items-start space-x-2.5">
                        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                        <div>
                          <p className="font-bold text-slate-800">
                            Replay Protection Active
                          </p>
                          <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                            Each token contains a cryptographic nonce and
                            auto-rotates every 30 seconds. Screenshots and
                            duplicate scans are automatically rejected at
                            turnstiles.
                          </p>
                        </div>
                      </div>
                    </div>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={fetchDynamicQr}
                      isLoading={isLoading}
                      leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                      className="mt-4 w-full border-slate-200 text-slate-700 hover:bg-slate-50"
                    >
                      Force Rotate Credential
                    </Button>
                  </>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Symmetrical Security & Instruction Column */}
          <div className="space-y-4 lg:col-span-5">
            <Card className="shadow-card">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center space-x-2 text-sm font-bold text-slate-900">
                  <Smartphone className="h-4 w-4 text-blue-600" />
                  <span>Turnstile Scanning Protocol</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3.5 text-xs text-slate-600">
                <div className="flex items-start space-x-2.5">
                  <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-100 text-[11px] font-bold text-blue-700">
                    1
                  </div>
                  <div>
                    <p className="font-semibold text-slate-800">Positioning</p>
                    <p className="text-[11px] text-slate-500">
                      Hold screen 10–15 cm from optical scanner lens at 45°
                      angle.
                    </p>
                  </div>
                </div>

                <div className="flex items-start space-x-2.5">
                  <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-100 text-[11px] font-bold text-blue-700">
                    2
                  </div>
                  <div>
                    <p className="font-semibold text-slate-800">
                      Screen Brightness
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Ensure display brightness is above 50% for high contrast
                      recognition.
                    </p>
                  </div>
                </div>

                <div className="flex items-start space-x-2.5">
                  <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-100 text-[11px] font-bold text-blue-700">
                    3
                  </div>
                  <div>
                    <p className="font-semibold text-slate-800">
                      Audible Confirmation
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Wait for turnstile green strobe and single chime before
                      stepping forward.
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="border-amber-200/80 bg-gradient-to-b from-amber-50/40 via-white to-white shadow-card">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center space-x-2 text-sm font-bold text-slate-900">
                  <Shield className="h-4 w-4 text-amber-600" />
                  <span>Gate Movement Rules</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5 text-xs text-slate-600">
                {curfewInfo?.effectiveSchedule ? (
                  <div className="space-y-1 rounded-lg border border-amber-200 bg-white p-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-800">
                        Active Curfew: {curfewInfo.effectiveSchedule.curfewTime}{' '}
                        (+{curfewInfo.effectiveSchedule.gracePeriodMinutes}m
                        grace)
                      </span>
                      <Badge variant="warning" size="sm">
                        {curfewInfo.effectiveSchedule.scheduleType}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-slate-600">
                      {curfewInfo.explanation}
                    </p>
                  </div>
                ) : (
                  <p className="text-[11px] leading-relaxed text-slate-600">
                    <strong className="font-semibold text-slate-800">
                      Curfew:
                    </strong>{' '}
                    {curfewInfo?.explanation ||
                      'Follow published hostel curfew timings. Unexcused late returns incur rule engine review.'}
                  </p>
                )}
                <p className="text-[11px] leading-relaxed text-slate-600">
                  <strong className="font-semibold text-slate-800">
                    Overnight Exits:
                  </strong>{' '}
                  Require an approved leave application or active permission
                  pass before turnstile unlocks.
                </p>
                <div className="mt-3 flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50/60 p-2.5 text-[11px] font-medium text-amber-900">
                  <span className="flex items-center space-x-1.5">
                    <Info className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                    <span>Emergency Guard Desk: Gate 01</span>
                  </span>
                  <span className="font-bold text-amber-700">Ext: 2026</span>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
