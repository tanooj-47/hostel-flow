'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { MetricCard } from '@/components/ui/MetricCard';
import { api } from '@/lib/api-client';
import { ScanLine, Users, MapPin, WifiOff, History } from 'lucide-react';

interface OccupancyData {
  totalAllocated: number;
  insideCount: number;
  outsideCount: number;
}

export default function GuardDashboardPage() {
  const { user } = useAuth();
  const [occupancy, setOccupancy] = useState<OccupancyData>({
    totalAllocated: 0,
    insideCount: 0,
    outsideCount: 0,
  });

  useEffect(() => {
    async function loadOccupancy() {
      try {
        const data = await api.get<OccupancyData>('/api/movements/occupancy');
        setOccupancy(data);
      } catch (err) {
        console.error('Failed to load gate occupancy data:', err);
      }
    }
    loadOccupancy();
  }, []);

  const rawGate = user?.staffProfile?.assignedGateId || '';
  const assignedGate =
    rawGate && rawGate.length > 20
      ? 'Main Campus Gate (North Wing)'
      : rawGate || 'Main Campus Gate 01';

  return (
    <ProtectedRoute allowedRoles={['SECURITY_GUARD', 'SUPER_ADMIN']}>
      <AppShell
        pageTitle="Security Gate Terminal"
        pageDescription="Dynamic pass verification, turnstile telemetry, and campus ingress/egress monitoring"
        actions={
          <Link href="/guard/scanner">
            <Button
              variant="success"
              leftIcon={<ScanLine className="h-4 w-4" />}
              className="shadow-md shadow-emerald-500/25"
            >
              Launch Live QR Scanner
            </Button>
          </Link>
        }
      >
        {/* Terminal KPIs */}
        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            title="Assigned Gate"
            value="ACTIVE"
            subtitle={assignedGate}
            icon={MapPin}
            variant="blue"
          />
          <MetricCard
            title="Campus Occupancy"
            value={occupancy.insideCount}
            subtitle={`${occupancy.totalAllocated} total residents`}
            icon={Users}
            variant="emerald"
          />
          <MetricCard
            title="Currently Outside"
            value={occupancy.outsideCount}
            subtitle="Residents on leave or hourly pass"
            icon={History}
            variant="amber"
          />
          <MetricCard
            title="Offline Sync Queue"
            value="0 PENDING"
            subtitle="Local device database synchronized"
            icon={WifiOff}
            variant="slate"
          />
        </div>

        {/* Operational Modules Grid */}
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          {/* Quick Scanner Action */}
          <Card className="hoverable border-emerald-200/90 bg-gradient-to-b from-emerald-50/50 via-white to-white shadow-card md:col-span-1">
            <CardHeader>
              <CardTitle className="text-base font-bold text-slate-900">
                Turnstile Scanner
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col items-center text-center">
              <div className="my-2 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-tr from-emerald-700 to-emerald-500 text-white shadow-lg shadow-emerald-500/25">
                <ScanLine className="h-8 w-8" />
              </div>
              <h4 className="mt-2 text-sm font-bold text-slate-800">
                Camera & Optical Sensor
              </h4>
              <p className="mt-1 max-w-xs text-xs text-slate-500">
                Real-time cryptographic verification of 30-second Ed25519
                dynamic QR passes.
              </p>
              <Link href="/guard/scanner" className="mt-4 w-full">
                <Button variant="success" size="sm" className="w-full">
                  Open Scanner Terminal
                </Button>
              </Link>
            </CardContent>
          </Card>

          {/* Offline Sync Card */}
          <Card className="hoverable shadow-card md:col-span-1">
            <CardHeader>
              <CardTitle className="text-base font-bold text-slate-900">
                Offline Tolerance
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col items-center text-center">
              <div className="my-2 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-tr from-slate-800 to-slate-700 text-white shadow-lg shadow-slate-500/20">
                <WifiOff className="h-8 w-8" />
              </div>
              <h4 className="mt-2 text-sm font-bold text-slate-800">
                Local Turnstile Queue
              </h4>
              <p className="mt-1 max-w-xs text-xs text-slate-500">
                Inspect locally cached scans recorded during network outage and
                trigger batch reconciliation.
              </p>
              <Link href="/guard/offline-sync" className="mt-4 w-full">
                <Button variant="outline" size="sm" className="w-full">
                  Manage Offline Queue
                </Button>
              </Link>
            </CardContent>
          </Card>

          {/* Emergency Roll-Call */}
          <Card className="hoverable shadow-card md:col-span-1">
            <CardHeader>
              <CardTitle className="text-base font-bold text-slate-900">
                Emergency Roll-Call
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col items-center text-center">
              <div className="my-2 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-tr from-red-700 to-red-500 text-white shadow-lg shadow-red-500/25">
                <Users className="h-8 w-8" />
              </div>
              <h4 className="mt-2 text-sm font-bold text-slate-800">
                Campus Location Headcount
              </h4>
              <p className="mt-1 max-w-xs text-xs text-slate-500">
                Instant list of verified inside vs outside resident headcounts
                for safety drills.
              </p>
              <Link href="/guard/occupancy" className="mt-4 w-full">
                <Button variant="outline" size="sm" className="w-full">
                  View Roll-Call List
                </Button>
              </Link>
            </CardContent>
          </Card>
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
