'use client';

import React, { useState, useEffect } from 'react';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { Input, Textarea } from '@/components/ui/Input';
import { Table, Column } from '@/components/ui/Table';
import { api } from '@/lib/api-client';
import { Plus, AlertCircle } from 'lucide-react';

interface PermissionRecord {
  id: string;
  purpose: string;
  validFrom: string;
  validUntil: string;
  status: string;
  createdAt: string;
}

export default function StudentPermissionsPage() {
  const [permissions, setPermissions] = useState<PermissionRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form fields
  const [purpose, setPurpose] = useState('');
  const [validFrom, setValidFrom] = useState('');
  const [validUntil, setValidUntil] = useState('');

  const loadPermissions = async () => {
    setIsLoading(true);
    try {
      const data = await api.get<PermissionRecord[]>('/api/permissions');
      setPermissions(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Failed to load permissions:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadPermissions();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validFrom || !validUntil || !purpose) {
      setError('Please provide purpose and hourly time boundaries');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      await api.post('/api/permissions', {
        purpose,
        validFrom: new Date(validFrom).toISOString(),
        validUntil: new Date(validUntil).toISOString(),
      });

      setIsModalOpen(false);
      setPurpose('');
      setValidFrom('');
      setValidUntil('');
      await loadPermissions();
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Failed to create permission pass';
      setError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const columns: Column<PermissionRecord>[] = [
    {
      header: 'Purpose',
      cell: (row) => (
        <span className="text-xs font-semibold text-slate-800">
          {row.purpose}
        </span>
      ),
    },
    {
      header: 'Valid From',
      cell: (row) => (
        <span className="text-xs text-slate-600">
          {new Date(row.validFrom).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          })}{' '}
          ({new Date(row.validFrom).toLocaleDateString()})
        </span>
      ),
    },
    {
      header: 'Valid Until',
      cell: (row) => (
        <span className="text-xs text-slate-600">
          {new Date(row.validUntil).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          })}{' '}
          ({new Date(row.validUntil).toLocaleDateString()})
        </span>
      ),
    },
    {
      header: 'Status',
      cell: (row) => {
        const variants: Record<
          string,
          'success' | 'warning' | 'danger' | 'neutral'
        > = {
          APPROVED: 'success',
          PENDING: 'warning',
          REJECTED: 'danger',
          EXPIRED: 'neutral',
        };
        return (
          <Badge variant={variants[row.status] || 'neutral'} size="sm">
            {row.status}
          </Badge>
        );
      },
    },
  ];

  return (
    <ProtectedRoute allowedRoles={['STUDENT']}>
      <AppShell
        pageTitle="Hourly Permission Passes"
        pageDescription="Request and monitor short-duration campus passes (library, market, medical visits)"
        actions={
          <Button
            variant="primary"
            onClick={() => setIsModalOpen(true)}
            leftIcon={<Plus className="h-4 w-4" />}
          >
            Request Hourly Pass
          </Button>
        }
      >
        <Card>
          <CardHeader>
            <CardTitle className="text-base font-bold text-slate-900">
              Permission History
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table
              data={permissions}
              columns={columns}
              keyExtractor={(row) => row.id}
              isLoading={isLoading}
              emptyMessage="No hourly permission passes requested."
            />
          </CardContent>
        </Card>

        {/* Modal for Permission Application */}
        <Modal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          title="Request Hourly Permission"
          description="Hourly passes are valid for short campus exits and must not exceed curfew bounds."
        >
          {error && (
            <div className="mb-4 flex items-center space-x-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-600">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Exit Date & Time"
                type="datetime-local"
                value={validFrom}
                onChange={(e) => setValidFrom(e.target.value)}
                required
              />
              <Input
                label="Expected Return Time"
                type="datetime-local"
                value={validUntil}
                onChange={(e) => setValidUntil(e.target.value)}
                required
              />
            </div>

            <Textarea
              label="Specific Destination & Purpose"
              placeholder="e.g. University Central Library study session until 20:00"
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              required
            />

            <div className="flex justify-end space-x-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsModalOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" isLoading={isSubmitting}>
                Submit Hourly Pass
              </Button>
            </div>
          </form>
        </Modal>
      </AppShell>
    </ProtectedRoute>
  );
}
