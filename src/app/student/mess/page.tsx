'use client';

import React, { useState } from 'react';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { api } from '@/lib/api-client';
import { QrCode } from 'lucide-react';

interface MealSession {
  type: string;
  name: string;
  timeWindow: string;
  menu: string;
  isOptedIn: boolean;
  optOutDeadline: string;
}

export default function StudentMessPage() {
  const [sessions, setSessions] = useState<MealSession[]>([
    {
      type: 'BREAKFAST',
      name: 'Breakfast',
      timeWindow: '07:30 - 09:30',
      menu: 'Idli, Sambar, Medu Vada, Filter Coffee',
      isOptedIn: true,
      optOutDeadline: 'Previous day 22:00',
    },
    {
      type: 'LUNCH',
      name: 'Lunch',
      timeWindow: '12:30 - 14:30',
      menu: 'Steamed Rice, Dal Tadka, Paneer Bhurji, Curd, Salad',
      isOptedIn: true,
      optOutDeadline: 'Today 09:00',
    },
    {
      type: 'SNACKS',
      name: 'Snacks',
      timeWindow: '17:00 - 18:30',
      menu: 'Veg Cutlet, Masala Chai, Biscuits',
      isOptedIn: true,
      optOutDeadline: 'Today 14:00',
    },
    {
      type: 'DINNER',
      name: 'Dinner',
      timeWindow: '19:30 - 21:30',
      menu: 'Chapati, Mix Veg Korma, Jeera Rice, Gulab Jamun',
      isOptedIn: true,
      optOutDeadline: 'Today 16:00',
    },
  ]);

  const [isProcessing, setIsProcessing] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const toggleOptIn = async (mealType: string, currentOptedIn: boolean) => {
    setIsProcessing(mealType);
    setFeedback(null);
    try {
      await api.post('/api/mess/opt-in', {
        mealType,
        optIn: !currentOptedIn,
        date: new Date().toISOString().split('T')[0],
      });

      setSessions((prev) =>
        prev.map((s) =>
          s.type === mealType ? { ...s, isOptedIn: !currentOptedIn } : s
        )
      );
      setFeedback(`Preferences updated for ${mealType}`);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Failed to update opt-in state';
      setFeedback(msg);
    } finally {
      setIsProcessing(null);
    }
  };

  return (
    <ProtectedRoute allowedRoles={['STUDENT']}>
      <AppShell
        pageTitle="Mess & Dining Center"
        pageDescription="Manage meal session opt-ins, view daily menus, and track reimbursement claims"
        actions={
          <a href="/student/mess-id">
            <Button variant="outline" leftIcon={<QrCode className="h-4 w-4" />}>
              View Mess ID Card
            </Button>
          </a>
        }
      >
        {feedback && (
          <div className="mb-6 flex items-center justify-between rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-700">
            <span>{feedback}</span>
            <button onClick={() => setFeedback(null)} className="font-bold">
              &times;
            </button>
          </div>
        )}

        {/* Today's Meal Sessions & Opt-In Controls */}
        <h2 className="mb-3 text-base font-bold text-slate-900">
          Today&apos;s Meal Sessions & Attendance Opt-Out
        </h2>
        <div className="mb-8 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          {sessions.map((session) => (
            <Card key={session.type} className="border-slate-200">
              <CardContent className="flex h-full flex-col justify-between p-5">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-slate-800">
                      {session.name}
                    </span>
                    <Badge variant={session.isOptedIn ? 'success' : 'neutral'}>
                      {session.isOptedIn ? 'OPTED IN' : 'OPTED OUT'}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs font-semibold text-blue-600">
                    {session.timeWindow}
                  </p>
                  <p className="mt-3 text-xs text-slate-600">
                    <strong className="text-slate-700">Menu:</strong>{' '}
                    {session.menu}
                  </p>
                  <p className="mt-2 text-[10px] text-slate-400">
                    Deadline: {session.optOutDeadline}
                  </p>
                </div>

                <div className="mt-4 border-t border-slate-100 pt-3">
                  <Button
                    size="sm"
                    variant={session.isOptedIn ? 'outline' : 'primary'}
                    className="w-full text-xs"
                    isLoading={isProcessing === session.type}
                    onClick={() => toggleOptIn(session.type, session.isOptedIn)}
                  >
                    {session.isOptedIn ? 'Opt Out of Meal' : 'Opt In for Meal'}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Institutional Mess Reimbursement Guidelines Card */}
        <Card className="border-slate-200">
          <CardHeader>
            <CardTitle className="text-sm font-bold text-slate-900">
              Reimbursement & Leave Absence Rules
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs text-slate-600">
            <p>
              &bull; <strong>Leave-Linked Eligibility:</strong> Meal rebates
              require an approved home or medical leave application spanning the
              dining session date.
            </p>
            <p>
              &bull; <strong>Hostel-Wide Redemption Integrity:</strong> Each
              resident is entitled to redeem each meal session exactly once
              across all mess halls in their assigned hostel.
            </p>
            <p>
              &bull; <strong>Full-Day Dominance:</strong> When an entire
              calendar day of absence is validated, all individual meal claims
              for that date are automatically consolidated under{' '}
              <code>SUPERSEDED_BY_FULL_DAY</code>.
            </p>
          </CardContent>
        </Card>
      </AppShell>
    </ProtectedRoute>
  );
}
