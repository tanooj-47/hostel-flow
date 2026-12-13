'use client';

import { useState, useEffect, useCallback } from 'react';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { Input, Select } from '@/components/ui/Input';
import { Table, Column } from '@/components/ui/Table';
import { api } from '@/lib/api-client';
import { QrCode, Plus, CheckCircle2, AlertCircle } from 'lucide-react';

interface MealScheduleItem {
  id: string;
  mealType: string;
  displayName: string;
  startTime: string;
  endTime: string;
  lateComerGraceMinutes: number;
  optOutDeadlineHours: number;
  isActive: boolean;
  isOptedIn: boolean;
  attendanceState: string;
  redeemedToday: boolean;
}

interface ReimbursementItem {
  id: string;
  mealDate?: string | null;
  createdAt: string;
  claimType: string;
  mealType?: string | null;
  amount: string | number;
  status: string;
  calculationProvenance?: { reviewRemarks?: string } | null;
}

interface EligibleLeaveItem {
  id: string;
  departureDatetime: string;
  expectedArrivalDatetime: string;
  destination: string;
  status: string;
}

export default function StudentMessPage() {
  const [facilityName, setFacilityName] = useState<string>('');
  const [schedules, setSchedules] = useState<MealScheduleItem[]>([]);
  const [reimbursements, setReimbursements] = useState<ReimbursementItem[]>([]);
  const [eligibleLeaves, setEligibleLeaves] = useState<EligibleLeaveItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [isClaimOpen, setIsClaimOpen] = useState(false);
  const [leaveId, setLeaveId] = useState('');
  const [claimType, setClaimType] = useState<'FULL_DAY' | 'MEAL_WISE'>(
    'FULL_DAY'
  );
  const [mealType, setMealType] = useState<
    'BREAKFAST' | 'LUNCH' | 'SNACKS' | 'DINNER'
  >('LUNCH');
  const [mealDate, setMealDate] = useState('');
  const [isSubmittingClaim, setIsSubmittingClaim] = useState(false);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [schedRes, reimbRes] = await Promise.all([
        api.get<{
          facility?: { name: string } | null;
          schedules: MealScheduleItem[];
        }>('/api/mess/schedules'),
        fetch('/api/reimbursements?limit=20', { credentials: 'include' }).then(
          (r) => r.json()
        ),
      ]);

      setFacilityName(schedRes?.facility?.name || '');
      setSchedules(
        Array.isArray(schedRes?.schedules)
          ? schedRes.schedules.filter((s) => s.isActive)
          : []
      );
      if (reimbRes?.success) {
        setReimbursements(Array.isArray(reimbRes.data) ? reimbRes.data : []);
        const leaves = Array.isArray(reimbRes.eligibleLeaves)
          ? reimbRes.eligibleLeaves
          : [];
        setEligibleLeaves(leaves);
        if (leaves.length > 0 && !leaveId) {
          setLeaveId(leaves[0].id);
        }
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error ? err.message : 'Failed to load mess details',
      });
    } finally {
      setIsLoading(false);
    }
  }, [leaveId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const toggleOptIn = async (meal: string, currentOptedIn: boolean) => {
    setIsProcessing(meal);
    setFeedback(null);
    try {
      await api.post('/api/mess/opt-in', {
        mealType: meal,
        optedIn: !currentOptedIn,
        date: new Date().toISOString().split('T')[0],
      });
      setFeedback({
        type: 'success',
        text: `Updated ${meal} preference to ${!currentOptedIn ? 'Opted In' : 'Opted Out'}.`,
      });
      await loadData();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error ? err.message : 'Failed to update opt-in state',
      });
    } finally {
      setIsProcessing(null);
    }
  };

  const handleClaimSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaveId) return;
    setIsSubmittingClaim(true);
    setFeedback(null);
    try {
      await api.post('/api/reimbursements/evaluate', {
        leaveRequestId: leaveId,
        claimType,
        mealType: claimType === 'MEAL_WISE' ? mealType : undefined,
        mealDate: mealDate || undefined,
      });
      setIsClaimOpen(false);
      setFeedback({
        type: 'success',
        text: 'Mess reimbursement claim submitted and evaluated.',
      });
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Reimbursement claim failed',
      });
    } finally {
      setIsSubmittingClaim(false);
    }
  };

  const reimbColumns: Column<ReimbursementItem>[] = [
    {
      header: 'Claim Date',
      cell: (row) => (
        <span className="text-xs font-medium text-slate-700">
          {new Date(row.mealDate || row.createdAt).toLocaleDateString()}
        </span>
      ),
    },
    {
      header: 'Type',
      cell: (row) => (
        <Badge variant="info" size="sm">
          {row.claimType}
          {row.mealType ? ` (${row.mealType})` : ''}
        </Badge>
      ),
    },
    {
      header: 'Amount',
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
                : 'warning'
          }
          size="sm"
        >
          {row.status}
        </Badge>
      ),
    },
    {
      header: 'Notes',
      cell: (row) => (
        <span className="text-xs text-slate-600">
          {row.calculationProvenance?.reviewRemarks || '—'}
        </span>
      ),
    },
  ];

  return (
    <ProtectedRoute allowedRoles={['STUDENT']}>
      <AppShell
        pageTitle="Mess & Dining Center"
        pageDescription={
          facilityName
            ? `${facilityName} — Meal schedules, opt-ins, and leave reimbursement claims`
            : 'Manage meal session opt-ins, view daily menus, and track reimbursement claims'
        }
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={() => setIsClaimOpen(true)}
            >
              Claim Reimbursement
            </Button>
            <a href="/student/mess-id">
              <Button
                variant="outline"
                leftIcon={<QrCode className="h-4 w-4" />}
              >
                View Mess ID Card
              </Button>
            </a>
          </div>
        }
      >
        <div className="space-y-6">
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

          {isLoading ? (
            <Card>
              <CardContent className="p-8 text-center text-xs text-slate-500">
                Loading meal schedules...
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {schedules.map((s) => (
                <Card key={s.id}>
                  <CardHeader className="flex flex-row items-center justify-between pb-2">
                    <div>
                      <CardTitle className="text-base font-bold text-slate-900">
                        {s.displayName} ({s.mealType})
                      </CardTitle>
                      <p className="font-mono text-xs text-slate-500">
                        {s.startTime} - {s.endTime} IST
                      </p>
                    </div>
                    <Badge
                      variant={
                        s.redeemedToday
                          ? 'success'
                          : s.isOptedIn
                            ? 'info'
                            : 'warning'
                      }
                      size="sm"
                    >
                      {s.redeemedToday
                        ? 'REDEEMED TODAY'
                        : s.isOptedIn
                          ? 'OPTED IN'
                          : 'OPTED OUT'}
                    </Badge>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <p className="text-xs text-slate-600">
                      Grace +{s.lateComerGraceMinutes}m &bull; Opt-out{' '}
                      {s.optOutDeadlineHours}h prior to start
                    </p>
                    <Button
                      variant={s.isOptedIn ? 'outline' : 'primary'}
                      size="sm"
                      disabled={s.redeemedToday}
                      isLoading={isProcessing === s.mealType}
                      onClick={() => toggleOptIn(s.mealType, s.isOptedIn)}
                    >
                      {s.redeemedToday
                        ? 'Already Redeemed'
                        : s.isOptedIn
                          ? 'Opt Out of Meal'
                          : 'Opt Back In'}
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-base font-bold text-slate-900">
                My Mess Reimbursement Claims
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <Table
                data={reimbursements}
                columns={reimbColumns}
                keyExtractor={(r) => r.id}
                isLoading={isLoading}
                emptyMessage="No mess reimbursement claims submitted."
              />
            </CardContent>
          </Card>
        </div>

        <Modal
          isOpen={isClaimOpen}
          onClose={() => setIsClaimOpen(false)}
          title="Request Mess Reimbursement"
          description="Requires an approved or completed leave without meal redemption on the claimed date."
        >
          {eligibleLeaves.length === 0 ? (
            <p className="text-xs text-slate-600">
              You have no approved or completed leave requests eligible for
              reimbursement.
            </p>
          ) : (
            <form onSubmit={handleClaimSubmit} className="space-y-4">
              <Select
                label="Approved Leave Request"
                value={leaveId}
                onChange={(e) => setLeaveId(e.target.value)}
                options={eligibleLeaves.map((l) => ({
                  value: l.id,
                  label: `${l.destination} (${new Date(l.departureDatetime).toLocaleDateString()} - ${l.status})`,
                }))}
              />
              <Select
                label="Claim Type"
                value={claimType}
                onChange={(e) =>
                  setClaimType(e.target.value as 'FULL_DAY' | 'MEAL_WISE')
                }
                options={[
                  { value: 'FULL_DAY', label: 'Full Day Rebate' },
                  { value: 'MEAL_WISE', label: 'Single Meal Rebate' },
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
                label="Meal Date (Optional)"
                type="date"
                value={mealDate}
                onChange={(e) => setMealDate(e.target.value)}
              />
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsClaimOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  isLoading={isSubmittingClaim}
                >
                  Submit Claim
                </Button>
              </div>
            </form>
          )}
        </Modal>
      </AppShell>
    </ProtectedRoute>
  );
}
