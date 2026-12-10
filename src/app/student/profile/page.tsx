'use client';

import React from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { ShieldCheck, MapPin } from 'lucide-react';

export default function StudentProfilePage() {
  const { user } = useAuth();
  const student = user?.studentProfile;
  const allocation = student?.activeAllocation;

  return (
    <ProtectedRoute allowedRoles={['STUDENT']}>
      <AppShell
        pageTitle="Student Profile"
        pageDescription="Institutional academic and residential records"
      >
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          {/* Identity card */}
          <Card className="md:col-span-1">
            <CardContent className="flex flex-col items-center p-6 text-center">
              <div className="flex h-24 w-24 items-center justify-center rounded-full bg-blue-600 text-3xl font-extrabold text-white shadow-md">
                {user?.fullName.charAt(0)}
              </div>
              <h2 className="mt-4 text-lg font-bold text-slate-900">
                {user?.fullName}
              </h2>
              <p className="text-xs text-slate-500">{user?.email}</p>
              <div className="mt-3 flex items-center space-x-2">
                <Badge variant="info">
                  {student?.rollNumber || 'Roll N/A'}
                </Badge>
                <Badge
                  variant={
                    user?.accountStatus === 'ACTIVE' ? 'success' : 'danger'
                  }
                >
                  {user?.accountStatus || 'ACTIVE'}
                </Badge>
              </div>
            </CardContent>
          </Card>

          {/* Academic & Hostel details */}
          <Card className="md:col-span-2">
            <CardHeader>
              <CardTitle className="text-base font-bold text-slate-900">
                Academic & Allocation Details
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <span className="text-[11px] font-semibold uppercase text-slate-400">
                    Academic Department
                  </span>
                  <p className="mt-1 text-sm font-semibold text-slate-800">
                    {student?.department || 'Engineering & Technology'}
                  </p>
                </div>
                <div>
                  <span className="text-[11px] font-semibold uppercase text-slate-400">
                    Academic Year
                  </span>
                  <p className="mt-1 text-sm font-semibold text-slate-800">
                    Year {student?.academicYear || 1}
                  </p>
                </div>
                <div>
                  <span className="text-[11px] font-semibold uppercase text-slate-400">
                    Assigned Hostel
                  </span>
                  <p className="mt-1 text-sm font-semibold text-slate-800">
                    {allocation?.bed.room.floor.block.hostel.hostelName ||
                      'No Active Hostel Assigned'}
                  </p>
                </div>
                <div>
                  <span className="text-[11px] font-semibold uppercase text-slate-400">
                    Room & Bed
                  </span>
                  <p className="mt-1 text-sm font-semibold text-slate-800">
                    {allocation
                      ? `Room ${allocation.bed.room.roomNumber} - Bed ${allocation.bed.bedCode}`
                      : 'None'}
                  </p>
                </div>
                <div>
                  <span className="text-[11px] font-semibold uppercase text-slate-400">
                    Biometric Enrollment
                  </span>
                  <p className="mt-1 flex items-center space-x-1 text-sm font-semibold text-slate-800">
                    <ShieldCheck className="h-4 w-4 text-emerald-600" />
                    <span>
                      {student?.biometricEnrolled
                        ? 'Enrolled & Verified'
                        : 'Pending Enrollment'}
                    </span>
                  </p>
                </div>
                <div>
                  <span className="text-[11px] font-semibold uppercase text-slate-400">
                    Current Location Status
                  </span>
                  <p className="mt-1 flex items-center space-x-1 text-sm font-semibold text-slate-800">
                    <MapPin className="h-4 w-4 text-blue-600" />
                    <span>{student?.currentLocationState || 'INSIDE'}</span>
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
