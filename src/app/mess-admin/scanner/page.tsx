'use client';

import { useState, useEffect } from 'react';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Input';
import { QrScanner } from '@/components/ui/QrScanner';
import { api } from '@/lib/api-client';
import { Utensils, CheckCircle2, XCircle } from 'lucide-react';

interface RedemptionOutcome {
  success: boolean;
  studentName?: string;
  rollNumber?: string;
  mealType?: string;
  facilityName?: string;
  timestamp?: string;
  error?: string;
}

export default function MessAdminScannerPage() {
  const [mealType, setMealType] = useState('DINNER');
  const [facilityId, setFacilityId] = useState<string>('');
  const [facilityName, setFacilityName] = useState<string>('Main Dining Hall');
  const [isProcessing, setIsProcessing] = useState(false);
  const [result, setResult] = useState<RedemptionOutcome | null>(null);

  useEffect(() => {
    async function loadFacility() {
      try {
        const res = await api.get<{
          facility?: { id: string; name: string } | null;
          currentSession?: { mealType: string } | null;
        }>('/api/mess/dashboard');
        if (res?.facility?.id) {
          setFacilityId(res.facility.id);
          setFacilityName(res.facility.name);
        }
        if (res?.currentSession?.mealType) {
          setMealType(res.currentSession.mealType);
        }
      } catch (err) {
        console.error('Failed to resolve mess facility:', err);
      }
    }
    loadFacility();
  }, []);

  const handleScan = async (qrToken: string) => {
    if (!facilityId) {
      setResult({
        success: false,
        error: 'No active mess facility assigned to your account.',
        mealType,
        timestamp: new Date().toLocaleTimeString(),
      });
      return;
    }

    setIsProcessing(true);
    setResult(null);

    const todayDate = new Date().toISOString().split('T')[0];

    try {
      const response = await api.post<{
        redemptionId: string;
        mealType: string;
        mealDate: string;
        student?: {
          fullName: string;
          rollNumber: string;
        };
        facility?: {
          id: string;
          name: string;
        };
      }>('/api/mess/redemptions/scan', {
        credentialToken: qrToken,
        messFacilityId: facilityId,
        mealType,
        mealDate: todayDate,
      });

      setResult({
        success: true,
        studentName: response.student?.fullName || 'Resident Student',
        rollNumber: response.student?.rollNumber || '—',
        mealType,
        facilityName: response.facility?.name || facilityName,
        timestamp: new Date().toLocaleTimeString(),
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Meal Redemption Rejected';
      setResult({
        success: false,
        error: msg,
        mealType,
        timestamp: new Date().toLocaleTimeString(),
      });
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <ProtectedRoute allowedRoles={['MESS_ADMIN', 'SUPER_ADMIN']}>
      <AppShell
        pageTitle="Meal Token Redemption Scanner"
        pageDescription="Cafeteria access terminal enforcing hostel-wide single redemption (student + hostel + date + meal)"
      >
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Scanner Viewport */}
          <div className="lg:col-span-7">
            <Card className="border-slate-300">
              <CardHeader className="pb-3">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <CardTitle className="text-base font-bold text-slate-900">
                    Dining Optical Scanner
                  </CardTitle>

                  {/* Active Meal Session Selector */}
                  <div className="w-48">
                    <Select
                      options={[
                        { label: 'Breakfast Session', value: 'BREAKFAST' },
                        { label: 'Lunch Session', value: 'LUNCH' },
                        { label: 'Snacks Session', value: 'SNACKS' },
                        { label: 'Dinner Session', value: 'DINNER' },
                      ]}
                      value={mealType}
                      onChange={(e) => setMealType(e.target.value)}
                    />
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <QrScanner
                  onScan={handleScan}
                  isProcessing={isProcessing}
                  helperText={`Scanning for ${mealType} redemption`}
                />
              </CardContent>
            </Card>
          </div>

          {/* Telemetry & Redemption Confirmation */}
          <div className="lg:col-span-5">
            <Card
              className={`h-full border-2 transition-all ${
                !result
                  ? 'border-slate-200 bg-white'
                  : result.success
                    ? 'border-emerald-500 bg-emerald-50/20'
                    : 'border-red-500 bg-red-50/20'
              }`}
            >
              <CardHeader>
                <CardTitle className="text-base font-bold text-slate-900">
                  Redemption Verification
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col items-center justify-center p-6 text-center">
                {!result ? (
                  <div className="py-16 text-center text-slate-400">
                    <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                      <Utensils className="h-8 w-8" />
                    </div>
                    <p className="text-sm font-semibold text-slate-700">
                      Terminal Ready
                    </p>
                    <p className="mt-1 max-w-xs text-xs text-slate-500">
                      Scan digital Mess ID QR pass to confirm meal session
                      redemption.
                    </p>
                  </div>
                ) : result.success ? (
                  <div className="w-full space-y-4">
                    <div className="rounded-2xl bg-emerald-600 p-4 text-white shadow-lg">
                      <div className="flex items-center justify-center space-x-2">
                        <CheckCircle2 className="h-6 w-6" />
                        <span className="text-lg font-black tracking-wide">
                          REDEMPTION CONFIRMED
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-emerald-100">
                        {result.timestamp} &bull; {result.mealType} Authorized
                      </p>
                    </div>

                    <div className="rounded-xl border border-emerald-200 bg-white p-4 text-left shadow-sm">
                      <div className="flex items-center space-x-3">
                        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-base font-bold text-emerald-800">
                          {result.studentName?.charAt(0)}
                        </div>
                        <div>
                          <h4 className="text-sm font-bold text-slate-900">
                            {result.studentName}
                          </h4>
                          <p className="text-xs text-slate-500">
                            Roll No: <strong>{result.rollNumber}</strong>
                          </p>
                        </div>
                      </div>

                      <div className="mt-3 border-t border-slate-100 pt-3 text-xs">
                        <span className="text-[10px] font-semibold uppercase text-slate-400">
                          Hostel Invariant
                        </span>
                        <p className="mt-0.5 font-medium text-slate-700">
                          Single redemption locked for this date across all mess
                          facilities in resident&apos;s assigned hostel.
                        </p>
                      </div>
                    </div>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setResult(null)}
                      className="w-full border-slate-300"
                    >
                      Clear & Ready Next Diner
                    </Button>
                  </div>
                ) : (
                  <div className="w-full space-y-4">
                    <div className="rounded-2xl bg-red-600 p-4 text-white shadow-lg">
                      <div className="flex items-center justify-center space-x-2">
                        <XCircle className="h-6 w-6" />
                        <span className="text-lg font-black tracking-wide">
                          DUPLICATE OR INVALID
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-red-100">
                        Redemption Refused &bull; {result.timestamp}
                      </p>
                    </div>

                    <div className="rounded-xl border border-red-200 bg-white p-4 text-left text-xs shadow-sm">
                      <p className="font-bold text-red-700">Rejection Cause:</p>
                      <p className="mt-1 font-medium text-slate-700">
                        {result.error}
                      </p>
                      <p className="mt-2 text-[11px] text-slate-400">
                        Institutional Policy: A resident may not redeem the same
                        meal type twice on the same date across any facility in
                        their hostel.
                      </p>
                    </div>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setResult(null)}
                      className="w-full border-slate-300"
                    >
                      Dismiss Alert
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
