'use client';

import React, { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { QrCodeDisplay } from '@/components/ui/QrCodeDisplay';
import { Utensils, ShieldCheck, Printer } from 'lucide-react';

export default function StudentMessIdPage() {
  const { user } = useAuth();
  const student = user?.studentProfile;
  const allocation = student?.activeAllocation;

  // Opaque random dining credential identifier without personal data or demographic identifiers
  const [messToken] = useState(() => {
    if (typeof window !== 'undefined' && window.crypto?.randomUUID) {
      return `MID-${window.crypto.randomUUID().replace(/-/g, '').slice(0, 16).toUpperCase()}`;
    }
    return 'MID-A7F29C4E0B183D56';
  });

  return (
    <ProtectedRoute allowedRoles={['STUDENT']}>
      <AppShell
        pageTitle="Institutional Mess Card"
        pageDescription="Digital mess identity credential for cafeteria session redemptions"
        actions={
          <Button
            variant="outline"
            leftIcon={<Printer className="h-4 w-4" />}
            onClick={() => window.print()}
          >
            Print Mess Card
          </Button>
        }
      >
        <div className="mx-auto max-w-md">
          {/* Virtual Mess Card */}
          <div className="relative rounded-3xl border border-slate-300 bg-gradient-to-br from-slate-900 via-slate-850 to-blue-950 p-6 text-white shadow-2xl">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-700/60 pb-4">
              <div className="flex items-center space-x-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500 font-bold text-slate-950">
                  <Utensils className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold tracking-tight">
                    HostelFlow Mess ID
                  </h3>
                  <p className="text-[10px] text-slate-400">
                    Smart Dining Access Card
                  </p>
                </div>
              </div>
              <Badge variant="success" size="sm">
                ACTIVE
              </Badge>
            </div>

            {/* Student & Meal Info */}
            <div className="mt-5 grid grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-[10px] uppercase text-slate-400">
                  Resident Name
                </span>
                <p className="font-bold text-slate-100">{user?.fullName}</p>
              </div>
              <div>
                <span className="text-[10px] uppercase text-slate-400">
                  Roll Number
                </span>
                <p className="font-bold text-slate-100">
                  {student?.rollNumber || 'N/A'}
                </p>
              </div>
              <div>
                <span className="text-[10px] uppercase text-slate-400">
                  Hostel & Room
                </span>
                <p className="font-medium text-slate-200">
                  {allocation
                    ? `${allocation.bed.room.floor.block.hostel.hostelCode} / ${allocation.bed.room.roomNumber}`
                    : 'Unassigned'}
                </p>
              </div>
              <div>
                <span className="text-[10px] uppercase text-slate-400">
                  Meal Plan
                </span>
                <p className="font-medium text-slate-200">
                  Standard 4-Meal Plan
                </p>
              </div>
            </div>

            {/* QR Code Container */}
            <div className="mt-6 flex flex-col items-center justify-center rounded-2xl bg-white p-4">
              <QrCodeDisplay
                value={messToken}
                size={180}
                label="OPAQUE RANDOM DINING CREDENTIAL"
              />
            </div>

            {/* Security Footer */}
            <div className="mt-4 flex items-center justify-between text-[10px] text-slate-400">
              <span className="flex items-center space-x-1">
                <ShieldCheck className="h-3 w-3 text-emerald-400" />
                <span>Hostel-Wide Single Redemption</span>
              </span>
              <span>Valid: 2026-2027</span>
            </div>
          </div>
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
