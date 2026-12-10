'use client';

import React, { useState } from 'react';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Select, Textarea } from '@/components/ui/Input';
import { AlertCircle, CheckCircle2, ShieldAlert } from 'lucide-react';
import { api } from '@/lib/api-client';

export default function GuardManualCorrectionPage() {
  const [rollNumber, setRollNumber] = useState('');
  const [movementType, setMovementType] = useState<'ENTRY' | 'EXIT'>('ENTRY');
  const [reason, setReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rollNumber.trim() || reason.trim().length < 5) {
      setError(
        'Student roll number and formal reason (min 5 characters) are mandatory for overrides'
      );
      return;
    }

    setIsSubmitting(true);
    setError(null);
    setSuccessMessage(null);

    try {
      await api.post('/api/movements/manual-correction', {
        rollNumber: rollNumber.trim(),
        movementType,
        reason: reason.trim(),
      });

      setSuccessMessage(
        `Manual ${movementType} override logged and audited for student ${rollNumber.trim()}.`
      );
      setRollNumber('');
      setReason('');
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Manual override rejected';
      setError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ProtectedRoute
      allowedRoles={['SECURITY_GUARD', 'WARDEN', 'HOSTEL_ADMIN', 'SUPER_ADMIN']}
    >
      <AppShell
        pageTitle="Manual Movement Override"
        pageDescription="Log exceptional manual gate ingress/egress under security supervision"
      >
        <div className="mx-auto max-w-lg">
          <Card>
            <CardHeader>
              <CardTitle className="text-base font-bold text-slate-900">
                Supervisor Override Record
              </CardTitle>
            </CardHeader>
            <CardContent>
              {successMessage && (
                <div className="mb-4 flex items-center space-x-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-700">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{successMessage}</span>
                </div>
              )}

              {error && (
                <div className="mb-4 flex items-center space-x-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-600">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <Input
                  label="Student Roll / Registration Number"
                  placeholder="e.g. CS2026-001"
                  value={rollNumber}
                  onChange={(e) => setRollNumber(e.target.value)}
                  required
                />

                <Select
                  label="Movement Direction"
                  options={[
                    { label: 'Manual Gate Entry', value: 'ENTRY' },
                    { label: 'Manual Gate Exit', value: 'EXIT' },
                  ]}
                  value={movementType}
                  onChange={(e) =>
                    setMovementType(e.target.value as 'ENTRY' | 'EXIT')
                  }
                />

                <Textarea
                  label="Mandatory Justification"
                  placeholder="Describe why standard dynamic QR verification could not be completed..."
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  required
                />

                <div className="flex items-start space-x-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-900">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <p>
                    Manual corrections are permanently recorded in the
                    append-only Audit Log and ManualMovementCorrection ledger.
                  </p>
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  className="w-full"
                  isLoading={isSubmitting}
                >
                  Log Audited Override
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
