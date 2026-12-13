'use client';

import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { ComplaintsWorkspace } from '@/components/complaints/ComplaintsWorkspace';

export default function AdminComplaintsPage() {
  return (
    <ProtectedRoute allowedRoles={['HOSTEL_ADMIN', 'SUPER_ADMIN']}>
      <AppShell
        pageTitle="Complaints & Facility Maintenance"
        pageDescription="Monitor and resolve resident maintenance tickets across managed hostels"
      >
        <ComplaintsWorkspace />
      </AppShell>
    </ProtectedRoute>
  );
}
