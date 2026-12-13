'use client';

import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { ComplaintsWorkspace } from '@/components/complaints/ComplaintsWorkspace';

export default function WardenComplaintsPage() {
  return (
    <ProtectedRoute allowedRoles={['WARDEN', 'SUPER_ADMIN']}>
      <AppShell
        pageTitle="Hostel Complaints & Maintenance"
        pageDescription="Review, assign, and resolve resident maintenance complaints for your hostel"
      >
        <ComplaintsWorkspace />
      </AppShell>
    </ProtectedRoute>
  );
}
