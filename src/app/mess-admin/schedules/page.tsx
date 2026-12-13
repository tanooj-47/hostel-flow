'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Table, Column } from '@/components/ui/Table';
import { api } from '@/lib/api-client';
import { Plus, Edit2, CheckCircle2, AlertCircle } from 'lucide-react';

interface ScheduleItem {
  id: string;
  mealType: 'BREAKFAST' | 'LUNCH' | 'SNACKS' | 'DINNER';
  displayName: string;
  startTime: string;
  endTime: string;
  lateComerGraceMinutes: number;
  optOutDeadlineHours: number;
  effectiveStartDate: string;
  isActive: boolean;
}

export default function MessAdminSchedulesPage() {
  const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
  const [facilityName, setFacilityName] = useState<string>('');
  const [isLoading, setIsLoading] = useState(true);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editing, setEditing] = useState<ScheduleItem | null>(null);
  const [mealType, setMealType] = useState<
    'BREAKFAST' | 'LUNCH' | 'SNACKS' | 'DINNER'
  >('BREAKFAST');
  const [displayName, setDisplayName] = useState('');
  const [startTime, setStartTime] = useState('07:30');
  const [endTime, setEndTime] = useState('09:30');
  const [graceMinutes, setGraceMinutes] = useState('15');
  const [optOutHours, setOptOutHours] = useState('4');
  const [isActive, setIsActive] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const loadSchedules = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await api.get<{
        facility?: { name: string } | null;
        schedules: ScheduleItem[];
      }>('/api/mess/schedules');
      setFacilityName(res?.facility?.name || '');
      setSchedules(Array.isArray(res?.schedules) ? res.schedules : []);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load schedules',
      });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSchedules();
  }, [loadSchedules]);

  const openCreateModal = () => {
    setEditing(null);
    setMealType('SNACKS');
    setDisplayName('Evening Snacks Service');
    setStartTime('17:00');
    setEndTime('18:30');
    setGraceMinutes('15');
    setOptOutHours('4');
    setIsActive(true);
    setFeedback(null);
    setIsModalOpen(true);
  };

  const openEditModal = (item: ScheduleItem) => {
    setEditing(item);
    setMealType(item.mealType);
    setDisplayName(item.displayName);
    setStartTime(item.startTime);
    setEndTime(item.endTime);
    setGraceMinutes(String(item.lateComerGraceMinutes ?? 15));
    setOptOutHours(String(item.optOutDeadlineHours ?? 4));
    setIsActive(item.isActive);
    setFeedback(null);
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setFeedback(null);
    try {
      if (editing) {
        await api.patch(`/api/mess/schedules/${editing.id}`, {
          displayName,
          startTime,
          endTime,
          lateComerGraceMinutes: Number(graceMinutes) || 0,
          optOutDeadlineHours: Number(optOutHours) || 0,
          isActive,
        });
        setFeedback({
          type: 'success',
          text: `Updated ${editing.mealType} schedule (${startTime} - ${endTime}).`,
        });
      } else {
        await api.post('/api/mess/schedules', {
          mealType,
          displayName,
          startTime,
          endTime,
          lateComerGraceMinutes: Number(graceMinutes) || 0,
          optOutDeadlineHours: Number(optOutHours) || 0,
        });
        setFeedback({
          type: 'success',
          text: `Created ${mealType} schedule (${startTime} - ${endTime}).`,
        });
      }
      setIsModalOpen(false);
      await loadSchedules();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save schedule',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const columns: Column<ScheduleItem>[] = [
    {
      header: 'Meal Session',
      cell: (row) => (
        <div>
          <p className="text-xs font-bold text-slate-900">{row.mealType}</p>
          <p className="text-[11px] text-slate-500">{row.displayName}</p>
        </div>
      ),
    },
    {
      header: 'Serving Window (IST)',
      cell: (row) => (
        <span className="font-mono text-xs font-semibold text-slate-700">
          {row.startTime} &rarr; {row.endTime}
        </span>
      ),
    },
    {
      header: 'Grace & Opt-Out Cutoff',
      cell: (row) => (
        <span className="text-xs text-slate-600">
          +{row.lateComerGraceMinutes}m grace • {row.optOutDeadlineHours}h
          cutoff
        </span>
      ),
    },
    {
      header: 'Status',
      cell: (row) => (
        <Badge variant={row.isActive ? 'success' : 'neutral'} size="sm">
          {row.isActive ? 'ACTIVE' : 'INACTIVE'}
        </Badge>
      ),
    },
    {
      header: 'Action',
      cell: (row) => (
        <Button
          variant="outline"
          size="sm"
          leftIcon={<Edit2 className="h-3 w-3" />}
          onClick={() => openEditModal(row)}
        >
          Edit
        </Button>
      ),
    },
  ];

  return (
    <ProtectedRoute allowedRoles={['MESS_ADMIN', 'SUPER_ADMIN']}>
      <AppShell
        pageTitle="Meal Serving Windows & Schedules"
        pageDescription={
          facilityName
            ? `Configure serving windows and daily menus for ${facilityName}`
            : 'Configure serving windows and daily menus'
        }
        actions={
          <Button
            variant="primary"
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={openCreateModal}
          >
            Add Meal Schedule
          </Button>
        }
      >
        <div className="space-y-4">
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

          <Card>
            <CardHeader>
              <CardTitle className="text-base font-bold text-slate-900">
                Configured Meal Schedules
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <Table
                data={schedules}
                columns={columns}
                keyExtractor={(row) => row.id}
                isLoading={isLoading}
                emptyMessage="No meal schedules configured for this facility."
              />
            </CardContent>
          </Card>
        </div>

        <Modal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          title={
            editing
              ? `Edit ${editing.mealType} Schedule`
              : 'Create Meal Schedule'
          }
          description="Timings are evaluated in Asia/Kolkata (IST)."
        >
          <form onSubmit={handleSave} className="space-y-4">
            {!editing && (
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
              label="Display Name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g. Morning Breakfast"
              required
            />

            <div className="grid grid-cols-2 gap-4">
              <Input
                label="Start Time (HH:MM)"
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                required
              />
              <Input
                label="End Time (HH:MM)"
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <Input
                label="Grace Period (mins)"
                type="number"
                min={0}
                max={120}
                value={graceMinutes}
                onChange={(e) => setGraceMinutes(e.target.value)}
              />
              <Input
                label="Opt-Out Cutoff (hrs prior)"
                type="number"
                min={0}
                max={48}
                value={optOutHours}
                onChange={(e) => setOptOutHours(e.target.value)}
              />
            </div>

            {editing && (
              <label className="flex items-center space-x-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                <span>Schedule Active</span>
              </label>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsModalOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" isLoading={isSaving}>
                {editing ? 'Save Changes' : 'Create Schedule'}
              </Button>
            </div>
          </form>
        </Modal>
      </AppShell>
    </ProtectedRoute>
  );
}
