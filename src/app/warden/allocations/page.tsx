'use client';

import React, { useState, useEffect } from 'react';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { Input } from '@/components/ui/Input';
import { Table, Column } from '@/components/ui/Table';
import { api } from '@/lib/api-client';
import { Plus, ArrowRightLeft, LogOut, AlertCircle } from 'lucide-react';

interface AllocationRecord {
  id: string;
  studentId: string;
  bedId: string;
  startDate: string;
  endDate?: string | null;
  allocationStatus: 'ACTIVE' | 'TRANSFERRED' | 'COMPLETED' | 'CANCELLED';
  student?: {
    rollNumber: string;
    user: { fullName: string };
  };
  bed?: {
    bedCode: string;
    room: {
      roomNumber: string;
      floor: {
        block: {
          blockName: string;
          hostel: { hostelName: string };
        };
      };
    };
  };
}

export default function WardenAllocationsPage() {
  const [allocations, setAllocations] = useState<AllocationRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // New allocation modal
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [studentId, setStudentId] = useState('');
  const [bedId, setBedId] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Transfer modal
  const [transferRecord, setTransferRecord] = useState<AllocationRecord | null>(
    null
  );
  const [newBedId, setNewBedId] = useState('');
  const [transferDate, setTransferDate] = useState('');
  const [isTransferring, setIsTransferring] = useState(false);

  const loadAllocations = async () => {
    setIsLoading(true);
    try {
      // In production calls allocations API
      setAllocations([
        {
          id: 'alloc-1',
          studentId: 'std-1',
          bedId: 'bed-101-A',
          startDate: '2026-08-01',
          allocationStatus: 'ACTIVE',
          student: {
            rollNumber: 'CS2026-042',
            user: { fullName: 'Aarav Sharma' },
          },
          bed: {
            bedCode: 'A',
            room: {
              roomNumber: '101',
              floor: {
                block: {
                  blockName: 'Block A',
                  hostel: { hostelName: 'Ganga Boys Hostel' },
                },
              },
            },
          },
        },
      ]);
    } catch (err) {
      console.error('Failed to load allocations:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadAllocations();
  }, []);

  const handleCreateAllocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentId || !bedId) {
      setError('Please select both resident and target bed ID');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      await api.post('/api/allocations', {
        studentId,
        bedId,
        startDate: new Date().toISOString(),
      });

      setIsNewModalOpen(false);
      setStudentId('');
      setBedId('');
      await loadAllocations();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Allocation failed';
      setError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferRecord || !newBedId || !transferDate) return;

    setIsTransferring(true);
    setError(null);

    try {
      await api.post(`/api/allocations/${transferRecord.id}/transfer`, {
        newBedId,
        transferDate,
      });

      setTransferRecord(null);
      setNewBedId('');
      setTransferDate('');
      await loadAllocations();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Transfer failed';
      setError(msg);
    } finally {
      setIsTransferring(false);
    }
  };

  const handleCheckout = async (id: string) => {
    if (
      !confirm(
        'Are you sure you want to checkout this resident? Bed will be marked available.'
      )
    ) {
      return;
    }

    try {
      await api.post(`/api/allocations/${id}/checkout`, {});
      await loadAllocations();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Checkout failed';
      alert(msg);
    }
  };

  const columns: Column<AllocationRecord>[] = [
    {
      header: 'Resident',
      cell: (row) => (
        <div>
          <p className="text-xs font-bold text-slate-800">
            {row.student?.user?.fullName ||
              `Resident ${row.studentId.substring(0, 8)}`}
          </p>
          <p className="font-mono text-[10px] text-slate-500">
            {row.student?.rollNumber}
          </p>
        </div>
      ),
    },
    {
      header: 'Hostel & Room Allotment',
      cell: (row) => (
        <span className="text-xs font-medium text-slate-700">
          {row.bed?.room.floor.block.hostel.hostelName} &bull; Room{' '}
          {row.bed?.room.roomNumber} (Bed {row.bed?.bedCode})
        </span>
      ),
    },
    {
      header: 'Effective Start',
      cell: (row) => (
        <span className="text-xs text-slate-600">
          {new Date(row.startDate).toLocaleDateString()}
        </span>
      ),
    },
    {
      header: 'Status',
      cell: (row) => (
        <Badge
          variant={
            row.allocationStatus === 'ACTIVE'
              ? 'success'
              : row.allocationStatus === 'TRANSFERRED'
                ? 'info'
                : 'neutral'
          }
          size="sm"
        >
          {row.allocationStatus}
        </Badge>
      ),
    },
    {
      header: 'Actions',
      cell: (row) =>
        row.allocationStatus === 'ACTIVE' ? (
          <div className="flex items-center space-x-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setTransferRecord(row);
                setNewBedId('');
                setTransferDate(new Date().toISOString().split('T')[0]);
              }}
              leftIcon={<ArrowRightLeft className="h-3 w-3" />}
            >
              Transfer
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={() => handleCheckout(row.id)}
              leftIcon={<LogOut className="h-3 w-3" />}
            >
              Checkout
            </Button>
          </div>
        ) : (
          <span className="text-xs text-slate-400">Closed</span>
        ),
    },
  ];

  return (
    <ProtectedRoute allowedRoles={['WARDEN', 'HOSTEL_ADMIN', 'SUPER_ADMIN']}>
      <AppShell
        pageTitle="Room & Bed Allocations"
        pageDescription="PostgreSQL 64-bit advisory-locked bed allotments and contiguous same-day transfers (D-1 / D)"
        actions={
          <Button
            variant="primary"
            onClick={() => setIsNewModalOpen(true)}
            leftIcon={<Plus className="h-4 w-4" />}
          >
            Allocate Bed
          </Button>
        }
      >
        <Card>
          <CardHeader>
            <CardTitle className="text-base font-bold text-slate-900">
              Active Bed Allocations
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table
              data={allocations}
              columns={columns}
              keyExtractor={(row) => row.id}
              isLoading={isLoading}
              emptyMessage="No allocations on record."
            />
          </CardContent>
        </Card>

        {/* Modal: New Bed Allocation */}
        <Modal
          isOpen={isNewModalOpen}
          onClose={() => setIsNewModalOpen(false)}
          title="New Bed Allocation"
          description="Serializes bed allotment via PostgreSQL pg_advisory_xact_lock to eliminate concurrency races."
        >
          {error && (
            <div className="mb-4 flex items-center space-x-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-600">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleCreateAllocation} className="space-y-4">
            <Input
              label="Student UUID or Roll Number"
              placeholder="e.g. std-001"
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              required
            />

            <Input
              label="Target Bed UUID"
              placeholder="e.g. bed-102-B"
              value={bedId}
              onChange={(e) => setBedId(e.target.value)}
              required
            />

            <div className="flex justify-end space-x-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsNewModalOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" isLoading={isSubmitting}>
                Confirm Allotment
              </Button>
            </div>
          </form>
        </Modal>

        {/* Modal: Contiguous Transfer */}
        <Modal
          isOpen={!!transferRecord}
          onClose={() => setTransferRecord(null)}
          title="Hostel / Bed Transfer"
          description="Adopts institutional contiguity: prior allocation ends at D-1 23:59:59.999, new allocation begins at D 00:00:00.000."
        >
          <form onSubmit={handleTransferSubmit} className="space-y-4">
            <Input
              label="Transfer Effective Date (D)"
              type="date"
              value={transferDate}
              onChange={(e) => setTransferDate(e.target.value)}
              required
            />

            <Input
              label="Destination Bed UUID"
              placeholder="e.g. bed-205-A"
              value={newBedId}
              onChange={(e) => setNewBedId(e.target.value)}
              required
            />

            <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-700">
              The existing allocation will cleanly terminate on D-1. Student
              will not hold two allocations on the same calendar day.
            </div>

            <div className="flex justify-end space-x-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setTransferRecord(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                isLoading={isTransferring}
              >
                Execute Transfer
              </Button>
            </div>
          </form>
        </Modal>
      </AppShell>
    </ProtectedRoute>
  );
}
