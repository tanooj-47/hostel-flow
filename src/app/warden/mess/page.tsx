'use client';

import React from 'react';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { MetricCard } from '@/components/ui/MetricCard';
import { Utensils } from 'lucide-react';

export default function WardenMessPage() {
  return (
    <ProtectedRoute allowedRoles={['WARDEN', 'HOSTEL_ADMIN', 'SUPER_ADMIN']}>
      <AppShell
        pageTitle="Mess Attendance & Dining Oversight"
        pageDescription="Monitor resident meal participation, facility load, and leave-linked reimbursement claims"
      >
        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-4">
          <MetricCard
            title="Breakfast Attendance"
            value="382 / 410"
            subtitle="93.1% Turnout"
            icon={Utensils}
            variant="blue"
          />
          <MetricCard
            title="Lunch Attendance"
            value="395 / 410"
            subtitle="96.3% Turnout"
            icon={Utensils}
            variant="emerald"
          />
          <MetricCard
            title="Evening Snacks"
            value="320 / 410"
            subtitle="78.0% Turnout"
            icon={Utensils}
            variant="amber"
          />
          <MetricCard
            title="Dinner Headcount"
            value="388 / 410"
            subtitle="Expected Session"
            icon={Utensils}
            variant="purple"
          />
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base font-bold text-slate-900">
              Hostel Mess Facilities & Demand Summary
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-xs text-slate-600">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <h4 className="mb-1 text-sm font-bold text-slate-800">
                North Mess Hall &bull; Facility #1
              </h4>
              <p>
                Capacity: 250 seats &bull; Primary dining facility for Block A
                and Block B.
              </p>
              <div className="mt-2 flex items-center space-x-2">
                <Badge variant="success">Operating Normally</Badge>
                <span className="text-[11px] text-slate-400">
                  Hostel-Wide Redemption Unique
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <h4 className="mb-1 text-sm font-bold text-slate-800">
                South Dining Annex &bull; Facility #2
              </h4>
              <p>
                Capacity: 200 seats &bull; Primary dining facility for Block C
                and Block D.
              </p>
              <div className="mt-2 flex items-center space-x-2">
                <Badge variant="success">Operating Normally</Badge>
                <span className="text-[11px] text-slate-400">
                  Hostel-Wide Redemption Unique
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      </AppShell>
    </ProtectedRoute>
  );
}
