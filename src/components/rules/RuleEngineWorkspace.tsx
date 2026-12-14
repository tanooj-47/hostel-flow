'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useAuth, UserRole } from '@/contexts/AuthContext';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { Input, Select, Textarea } from '@/components/ui/Input';
import { Table, Column } from '@/components/ui/Table';
import { Tabs } from '@/components/ui/Tabs';
import { api } from '@/lib/api-client';
import {
  ShieldAlert,
  Plus,
  CheckCircle2,
  AlertCircle,
  GitCompare,
  Sparkles,
  RotateCcw,
  Ban,
} from 'lucide-react';

interface RuleScheduleItem {
  id: string;
  scheduleType:
    'WEEKDAY' | 'WEEKEND' | 'HOLIDAY' | 'EXAM_PERIOD' | 'EMERGENCY_OVERRIDE';
  dayOfWeek?: string | null;
  curfewTime: string;
  timezone: string;
  gracePeriodMinutes: number;
  effectiveStartDate?: string | null;
  effectiveEndDate?: string | null;
  priorityPrecedence: number;
}

interface RuleVersionItem {
  id: string;
  versionNumber: number;
  status: 'DRAFT' | 'PUBLISHED' | 'DEPRECATED';
  effectiveFrom: string;
  effectiveTo?: string | null;
  updatedAt: string;
  changeReason?: string | null;
  configSnapshot?: Record<string, any> | null;
  schedules: RuleScheduleItem[];
}

interface HostelRuleItem {
  id: string;
  hostelId?: string | null;
  code: string;
  name: string;
  category: string;
  description?: string | null;
  isActive: boolean;
  hostel?: { id: string; name: string; code: string } | null;
  ruleVersions: RuleVersionItem[];
}

interface HostelOption {
  id: string;
  name: string;
  code: string;
}

interface EffectivePolicyResponse {
  hostelId: string | null;
  explanation: string;
  effectiveSchedule: {
    ruleName: string;
    ruleCode: string;
    versionNumber: number;
    scheduleType: string;
    curfewTime: string;
    timezone: string;
    gracePeriodMinutes: number;
    priorityPrecedence: number;
    effectiveTo?: string | null;
  } | null;
}

interface ViolationItem {
  id: string;
  studentId: string;
  ruleVersionId: string;
  violationTimestamp: string;
  severity: string;
  status: string;
  notes?: string | null;
  student?: {
    rollNumber: string;
    user: { fullName: string };
  };
}

const PRIORITY_BY_TYPE: Record<string, number> = {
  EMERGENCY_OVERRIDE: 100,
  EXAM_PERIOD: 80,
  HOLIDAY: 50,
  WEEKEND: 20,
  WEEKDAY: 10,
};

export function RuleEngineWorkspace({
  allowedRoles,
}: {
  allowedRoles: UserRole[];
}) {
  const { role } = useAuth();
  const isSuperAdmin = role === 'SUPER_ADMIN';

  const [activeTab, setActiveTab] = useState('CURFEW');
  const [lifecycleFilter, setLifecycleFilter] = useState<
    'ALL' | 'ACTIVE' | 'UPCOMING' | 'EXPIRED' | 'DRAFT' | 'DEPRECATED'
  >('ALL');
  const [hostels, setHostels] = useState<HostelOption[]>([]);
  const [selectedHostelId, setSelectedHostelId] = useState<string>('');
  const [rules, setRules] = useState<HostelRuleItem[]>([]);
  const [effectivePolicy, setEffectivePolicy] =
    useState<EffectivePolicyResponse | null>(null);
  const [violations, setViolations] = useState<ViolationItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [banner, setBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Create Rule Modal
  const [isCreateRuleOpen, setIsCreateRuleOpen] = useState(false);
  const [newRuleCode, setNewRuleCode] = useState('');
  const [newRuleName, setNewRuleName] = useState('');
  const [newRuleCategory, setNewRuleCategory] = useState('CURFEW');
  const [newRuleDesc, setNewRuleDesc] = useState('');
  const [isSavingRule, setIsSavingRule] = useState(false);

  // Version / Schedule Editor Modal
  const [editorRule, setEditorRule] = useState<HostelRuleItem | null>(null);
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [editingDraftUpdatedAt, setEditingDraftUpdatedAt] = useState<
    string | undefined
  >(undefined);
  const [scheduleType, setScheduleType] = useState('WEEKDAY');
  const [curfewTime, setCurfewTime] = useState('22:00');
  const [graceMinutes, setGraceMinutes] = useState('15');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [effectiveStartDate, setEffectiveStartDate] = useState('');
  const [effectiveEndDate, setEffectiveEndDate] = useState('');
  const [changeReason, setChangeReason] = useState('');
  const [exemptLeave, setExemptLeave] = useState(true);
  const [exemptPermission, setExemptPermission] = useState(true);
  const [exemptEmergency, setExemptEmergency] = useState(true);
  const [firstWarning, setFirstWarning] = useState(true);
  const [severity, setSeverity] = useState('MEDIUM');
  const [repeatedThreshold, setRepeatedThreshold] = useState('3');
  const [escalationAction, setEscalationAction] = useState(
    'DISCIPLINARY_HEARING'
  );
  const [fineEnabled, setFineEnabled] = useState(false);
  const [fineAmount, setFineAmount] = useState('0');
  const [isSavingVersion, setIsSavingVersion] = useState(false);

  // Emergency Override Form
  const [emgTime, setEmgTime] = useState('20:30');
  const [emgGrace, setEmgGrace] = useState('0');
  const [emgExpiry, setEmgExpiry] = useState('');
  const [emgReason, setEmgReason] = useState('');
  const [isPublishingEmg, setIsPublishingEmg] = useState(false);

  // Compare Modal
  const [compareRule, setCompareRule] = useState<HostelRuleItem | null>(null);

  // Resolution Modal
  const [selectedViolationId, setSelectedViolationId] = useState<string | null>(
    null
  );
  const [resolutionAction, setResolutionAction] = useState('WARNING');
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [isResolving, setIsResolving] = useState(false);

  useEffect(() => {
    if (!isSuperAdmin) return;
    api
      .get<HostelOption[]>('/api/hostels')
      .then((res) => {
        if (Array.isArray(res)) {
          setHostels(res);
        }
      })
      .catch(() => {});
  }, [isSuperAdmin]);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    const hostelQuery = selectedHostelId
      ? `?hostelId=${encodeURIComponent(selectedHostelId)}`
      : '';
    try {
      const [rulesRes, effRes, violRes] = await Promise.allSettled([
        api.get<HostelRuleItem[]>(`/api/rules${hostelQuery}`, {
          cache: 'no-store',
        }),
        api.get<EffectivePolicyResponse>(`/api/rules/effective${hostelQuery}`, {
          cache: 'no-store',
        }),
        api.get<{ items?: ViolationItem[] } | ViolationItem[]>(
          `/api/rules/violations${hostelQuery}`,
          { cache: 'no-store' }
        ),
      ]);

      if (rulesRes.status === 'fulfilled' && Array.isArray(rulesRes.value)) {
        setRules(rulesRes.value);
      } else if (rulesRes.status === 'rejected') {
        setBanner({
          type: 'error',
          text:
            rulesRes.reason instanceof Error
              ? rulesRes.reason.message
              : 'Failed to refresh hostel rules',
        });
      }
      if (effRes.status === 'fulfilled' && effRes.value) {
        setEffectivePolicy(effRes.value);
      }
      if (violRes.status === 'fulfilled' && violRes.value) {
        const val = violRes.value;
        setViolations(Array.isArray(val) ? val : val.items || []);
      }
    } catch (err) {
      console.error('Failed to load rules workspace:', err);
    } finally {
      setIsLoading(false);
    }
  }, [selectedHostelId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openVersionEditor = (
    rule: HostelRuleItem,
    baseVersion?: RuleVersionItem,
    isEditingDraft: boolean = false
  ) => {
    const baseSched = baseVersion?.schedules?.[0];
    const baseCfg = baseVersion?.configSnapshot || {};

    setEditorRule(rule);
    setEditingDraftId(isEditingDraft && baseVersion ? baseVersion.id : null);
    setEditingDraftUpdatedAt(
      isEditingDraft && baseVersion ? baseVersion.updatedAt : undefined
    );
    setScheduleType(baseSched?.scheduleType || 'WEEKDAY');
    setCurfewTime(baseSched?.curfewTime || '22:00');
    setGraceMinutes(String(baseSched?.gracePeriodMinutes ?? 15));
    setTimezone(baseSched?.timezone || 'Asia/Kolkata');
    setEffectiveStartDate(
      baseSched?.effectiveStartDate
        ? baseSched.effectiveStartDate.slice(0, 10)
        : ''
    );
    setEffectiveEndDate(
      baseSched?.effectiveEndDate ? baseSched.effectiveEndDate.slice(0, 10) : ''
    );
    setChangeReason(
      isEditingDraft
        ? baseVersion?.changeReason || ''
        : baseVersion
          ? `New version based on v${baseVersion.versionNumber}`
          : ''
    );
    setExemptLeave(baseCfg.exemptApprovedLeave ?? true);
    setExemptPermission(baseCfg.exemptApprovedPermission ?? true);
    setExemptEmergency(baseCfg.exemptEmergency ?? true);
    setFirstWarning(baseCfg.firstViolationWarning ?? true);
    setSeverity(baseCfg.severity || 'MEDIUM');
    setRepeatedThreshold(String(baseCfg.repeatedThreshold ?? 3));
    setEscalationAction(baseCfg.escalationAction || 'DISCIPLINARY_HEARING');
    setFineEnabled(Boolean(baseCfg.fineEnabled));
    setFineAmount(String(baseCfg.fineAmount ?? 0));
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingRule(true);
    setBanner(null);
    try {
      const createdRule = await api.post<HostelRuleItem>('/api/rules', {
        hostelId:
          isSuperAdmin && selectedHostelId ? selectedHostelId : undefined,
        code: newRuleCode.trim(),
        name: newRuleName.trim(),
        category: newRuleCategory,
        description: newRuleDesc.trim() || undefined,
      });
      if (createdRule?.id) {
        setRules((prev) => [
          { ...createdRule, ruleVersions: createdRule.ruleVersions ?? [] },
          ...prev.filter((r) => r.id !== createdRule.id),
        ]);
      }
      setIsCreateRuleOpen(false);
      setNewRuleCode('');
      setNewRuleName('');
      setNewRuleDesc('');
      setBanner({ type: 'success', text: 'New hostel rule created.' });
      await loadData();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to create rule',
      });
    } finally {
      setIsSavingRule(false);
    }
  };

  const handleSaveVersion = async (publishImmediately: boolean) => {
    if (!editorRule) return;
    setIsSavingVersion(true);
    setBanner(null);
    try {
      const payload = {
        publishImmediately,
        expectedUpdatedAt: editingDraftUpdatedAt,
        effectiveFrom: effectiveStartDate
          ? new Date(`${effectiveStartDate}T00:00:00`).toISOString()
          : new Date().toISOString(),
        effectiveTo: effectiveEndDate
          ? new Date(`${effectiveEndDate}T23:59:59`).toISOString()
          : null,
        changeReason: changeReason.trim() || 'Policy schedule update',
        policyConfig: {
          gracePeriodMinutes: Number(graceMinutes) || 0,
          exemptApprovedLeave: exemptLeave,
          exemptApprovedPermission: exemptPermission,
          exemptEmergency,
          firstViolationWarning: firstWarning,
          severity,
          repeatedThreshold: Number(repeatedThreshold) || 3,
          escalationAction,
          requiresWardenReview: true,
          fineEnabled,
          fineAmount: fineEnabled ? Number(fineAmount) || 0 : 0,
        },
        schedules: [
          {
            scheduleType,
            priorityPrecedence: PRIORITY_BY_TYPE[scheduleType] ?? 10,
            curfewTime,
            timezone,
            gracePeriodMinutes: Number(graceMinutes) || 0,
            effectiveStartDate: effectiveStartDate || null,
            effectiveEndDate: effectiveEndDate || null,
          },
        ],
      };

      if (editingDraftId) {
        await api.patch(`/api/rules/versions/${editingDraftId}`, payload);
        if (publishImmediately) {
          await api.post(`/api/rules/versions/${editingDraftId}/publish`, {});
        }
      } else {
        await api.post(`/api/rules/${editorRule.id}/versions`, payload);
      }

      setEditorRule(null);
      setBanner({
        type: 'success',
        text: publishImmediately
          ? 'Rule version published and active in gate enforcement.'
          : 'Rule draft saved.',
      });
      await loadData();
    } catch (err) {
      setBanner({
        type: 'error',
        text:
          err instanceof Error ? err.message : 'Failed to save rule version',
      });
    } finally {
      setIsSavingVersion(false);
    }
  };

  const handlePublishDraft = async (versionId: string) => {
    setBanner(null);
    try {
      await api.post(`/api/rules/versions/${versionId}/publish`, {});
      setBanner({ type: 'success', text: 'Draft rule version published.' });
      await loadData();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to publish draft',
      });
    }
  };

  const handleDeprecateVersion = async (versionId: string) => {
    setBanner(null);
    try {
      await api.post(`/api/rules/versions/${versionId}/deprecate`, {
        reason: 'Deprecated by authorized administrator',
      });
      setBanner({ type: 'success', text: 'Rule version deprecated.' });
      await loadData();
    } catch (err) {
      setBanner({
        type: 'error',
        text:
          err instanceof Error ? err.message : 'Failed to deprecate version',
      });
    }
  };

  const handleEmergencySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emgExpiry || !emgReason.trim()) {
      setBanner({
        type: 'error',
        text: 'Emergency override requires a mandatory expiration date/time and reason.',
      });
      return;
    }
    setIsPublishingEmg(true);
    setBanner(null);
    try {
      await api.post('/api/rules/emergency-override', {
        hostelId:
          isSuperAdmin && selectedHostelId ? selectedHostelId : undefined,
        curfewTime: emgTime,
        gracePeriodMinutes: Number(emgGrace) || 0,
        effectiveTo: new Date(emgExpiry).toISOString(),
        reason: emgReason.trim(),
      });
      setEmgReason('');
      setEmgExpiry('');
      setBanner({
        type: 'success',
        text: 'Emergency curfew override published (Priority 100).',
      });
      await loadData();
    } catch (err) {
      setBanner({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Failed to publish emergency override',
      });
    } finally {
      setIsPublishingEmg(false);
    }
  };

  const handleResolveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedViolationId || !resolutionNotes.trim()) return;
    setIsResolving(true);
    try {
      await api.post(`/api/rules/violations/${selectedViolationId}/resolve`, {
        action: resolutionAction,
        actionNotes: resolutionNotes.trim(),
      });
      setSelectedViolationId(null);
      setResolutionNotes('');
      setBanner({ type: 'success', text: 'Violation resolved and audited.' });
      await loadData();
    } catch (err) {
      setBanner({
        type: 'error',
        text:
          err instanceof Error ? err.message : 'Failed to resolve violation',
      });
    } finally {
      setIsResolving(false);
    }
  };

  const now = new Date();
  const filteredRules = rules.filter((rule) => {
    if (lifecycleFilter === 'ALL') return true;
    return rule.ruleVersions.some((v) => {
      const from = new Date(v.effectiveFrom);
      const to = v.effectiveTo ? new Date(v.effectiveTo) : null;
      if (lifecycleFilter === 'DRAFT') return v.status === 'DRAFT';
      if (lifecycleFilter === 'DEPRECATED') return v.status === 'DEPRECATED';
      if (lifecycleFilter === 'ACTIVE') {
        return v.status === 'PUBLISHED' && from <= now && (!to || to >= now);
      }
      if (lifecycleFilter === 'UPCOMING') {
        return v.status === 'PUBLISHED' && from > now;
      }
      if (lifecycleFilter === 'EXPIRED') {
        return v.status === 'PUBLISHED' && to !== null && to < now;
      }
      return true;
    });
  });

  const violationColumns: Column<ViolationItem>[] = [
    {
      header: 'Resident',
      cell: (row) => (
        <div>
          <p className="text-xs font-bold text-slate-800">
            {row.student?.user?.fullName ||
              `Resident ${row.studentId.slice(0, 8)}`}
          </p>
          <p className="font-mono text-[10px] text-slate-400">
            {row.student?.rollNumber || 'Roll N/A'}
          </p>
        </div>
      ),
    },
    {
      header: 'Severity & Timestamp',
      cell: (row) => (
        <div>
          <Badge
            variant={
              row.severity === 'HIGH' || row.severity === 'CRITICAL'
                ? 'danger'
                : row.severity === 'LOW'
                  ? 'info'
                  : 'warning'
            }
            size="sm"
          >
            {row.severity}
          </Badge>
          <p className="mt-1 text-[11px] text-slate-500">
            {new Date(row.violationTimestamp).toLocaleString()}
          </p>
        </div>
      ),
    },
    {
      header: 'Status',
      cell: (row) => (
        <Badge
          variant={row.status === 'RESOLVED' ? 'success' : 'warning'}
          size="sm"
          dot
        >
          {row.status}
        </Badge>
      ),
    },
    {
      header: 'Policy & Notes',
      cell: (row) => (
        <div className="max-w-xs text-xs text-slate-600">
          <p className="truncate">{row.notes || 'Curfew breach detected'}</p>
          <p className="font-mono text-[10px] text-slate-400">
            RuleVer: {row.ruleVersionId.slice(0, 8)}
          </p>
        </div>
      ),
    },
    {
      header: 'Action',
      className: 'text-right',
      cell: (row) =>
        row.status !== 'RESOLVED' ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setSelectedViolationId(row.id)}
          >
            Resolve
          </Button>
        ) : (
          <span className="text-[11px] text-slate-400">Closed</span>
        ),
    },
  ];

  return (
    <ProtectedRoute allowedRoles={allowedRoles}>
      <AppShell
        pageTitle="Curfew & Dynamic Rule Engine"
        pageDescription="Configure weekday, weekend, exam, holiday, and emergency curfew policies with immutable versioning"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {isSuperAdmin && hostels.length > 0 && (
              <Select
                value={selectedHostelId}
                onChange={(e) => setSelectedHostelId(e.target.value)}
                options={[
                  { label: 'All Hostels (Global Scope)', value: '' },
                  ...hostels.map((h) => ({
                    label: `${h.name} (${h.code})`,
                    value: h.id,
                  })),
                ]}
              />
            )}
            <Button
              variant="primary"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={() => setIsCreateRuleOpen(true)}
            >
              Create Hostel Rule
            </Button>
          </div>
        }
      >
        {banner && (
          <div
            className={`mb-4 flex items-center space-x-2 rounded-xl border p-3 text-xs font-medium ${
              banner.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            {banner.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
        )}

        {/* Current Effective Policy Banner */}
        <Card className="mb-6 border-indigo-200 bg-gradient-to-r from-indigo-50/70 via-white to-blue-50/50 shadow-card">
          <CardContent className="p-5">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="space-y-1">
                <div className="flex items-center space-x-2">
                  <Sparkles className="h-4 w-4 text-indigo-600" />
                  <span className="text-xs font-bold uppercase tracking-wider text-indigo-700">
                    Current Effective Curfew Policy
                  </span>
                  {effectivePolicy?.effectiveSchedule && (
                    <Badge variant="purple" size="sm">
                      {effectivePolicy.effectiveSchedule.scheduleType} &bull;
                      Priority{' '}
                      {effectivePolicy.effectiveSchedule.priorityPrecedence}
                    </Badge>
                  )}
                </div>
                <p className="text-sm font-semibold text-slate-900">
                  {effectivePolicy?.explanation ||
                    'Loading active curfew policy...'}
                </p>
              </div>
              {effectivePolicy?.effectiveSchedule && (
                <div className="shadow-xs flex items-center space-x-4 rounded-xl border border-indigo-200 bg-white px-4 py-2.5">
                  <div>
                    <span className="text-[10px] uppercase text-slate-400">
                      Curfew Cutoff
                    </span>
                    <p className="text-lg font-extrabold text-indigo-700">
                      {effectivePolicy.effectiveSchedule.curfewTime}
                    </p>
                  </div>
                  <div className="h-8 w-px bg-slate-200" />
                  <div>
                    <span className="text-[10px] uppercase text-slate-400">
                      Grace Period
                    </span>
                    <p className="text-sm font-bold text-slate-800">
                      +{effectivePolicy.effectiveSchedule.gracePeriodMinutes}{' '}
                      min
                    </p>
                  </div>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        <Tabs
          tabs={[
            { id: 'CURFEW', label: `Curfew & Rules (${rules.length})` },
            { id: 'EMERGENCY', label: 'Emergency Override (Priority 100)' },
            {
              id: 'VIOLATIONS',
              label: `Violations Queue (${violations.filter((v) => v.status !== 'RESOLVED').length})`,
            },
          ]}
          activeTab={activeTab}
          onChange={setActiveTab}
        />

        {activeTab === 'CURFEW' && (
          <div className="space-y-4">
            {/* Lifecycle Status Filter Pills */}
            <div className="flex flex-wrap gap-2">
              {(
                [
                  'ALL',
                  'ACTIVE',
                  'UPCOMING',
                  'EXPIRED',
                  'DRAFT',
                  'DEPRECATED',
                ] as const
              ).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setLifecycleFilter(f)}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                    lifecycleFilter === f
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>

            {filteredRules.length === 0 && !isLoading ? (
              <Card>
                <CardContent className="py-10 text-center text-xs text-slate-500">
                  No hostel rules match the selected filter. Click &ldquo;Create
                  Hostel Rule&rdquo; to establish weekday, weekend, exam, or
                  holiday policies.
                </CardContent>
              </Card>
            ) : (
              filteredRules.map((rule) => {
                const latestPublished = rule.ruleVersions.find(
                  (v) => v.status === 'PUBLISHED'
                );
                const latestDraft = rule.ruleVersions.find(
                  (v) => v.status === 'DRAFT'
                );
                return (
                  <Card key={rule.id} className="shadow-card">
                    <CardHeader className="pb-3">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-bold text-indigo-700">
                              {rule.code}
                            </span>
                            <CardTitle className="text-base font-bold text-slate-900">
                              {rule.name}
                            </CardTitle>
                            <Badge variant="neutral" size="sm">
                              {rule.category}
                            </Badge>
                            {rule.hostel && (
                              <Badge variant="cyan" size="sm">
                                {rule.hostel.name}
                              </Badge>
                            )}
                          </div>
                          {rule.description && (
                            <p className="mt-1 text-xs text-slate-500">
                              {rule.description}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {rule.ruleVersions.length >= 2 && (
                            <Button
                              variant="ghost"
                              size="sm"
                              leftIcon={<GitCompare className="h-3.5 w-3.5" />}
                              onClick={() => setCompareRule(rule)}
                            >
                              Compare Versions
                            </Button>
                          )}
                          <Button
                            variant="outline"
                            size="sm"
                            leftIcon={<Plus className="h-3.5 w-3.5" />}
                            onClick={() =>
                              openVersionEditor(
                                rule,
                                latestDraft || latestPublished,
                                Boolean(latestDraft)
                              )
                            }
                          >
                            {latestDraft ? 'Edit Draft' : 'New Policy Version'}
                          </Button>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-3 pt-0">
                      {rule.ruleVersions.length === 0 ? (
                        <p className="text-xs italic text-slate-400">
                          No versions created yet. Click &ldquo;New Policy
                          Version&rdquo; to configure schedules.
                        </p>
                      ) : (
                        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 bg-slate-50/50">
                          {rule.ruleVersions.map((v) => (
                            <div
                              key={v.id}
                              className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between"
                            >
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-xs font-bold text-slate-800">
                                    v{v.versionNumber}
                                  </span>
                                  <Badge
                                    variant={
                                      v.status === 'PUBLISHED'
                                        ? 'success'
                                        : v.status === 'DRAFT'
                                          ? 'warning'
                                          : 'neutral'
                                    }
                                    size="sm"
                                    dot
                                  >
                                    {v.status}
                                  </Badge>
                                  {v.schedules.map((s) => (
                                    <span
                                      key={s.id}
                                      className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700"
                                    >
                                      {s.scheduleType} ({s.curfewTime}, +
                                      {s.gracePeriodMinutes}m, P
                                      {s.priorityPrecedence})
                                    </span>
                                  ))}
                                </div>
                                <p className="text-[11px] text-slate-500">
                                  {v.changeReason || 'Scheduled policy'} &bull;
                                  Effective{' '}
                                  {new Date(
                                    v.effectiveFrom
                                  ).toLocaleDateString()}
                                  {v.effectiveTo
                                    ? ` to ${new Date(v.effectiveTo).toLocaleString()}`
                                    : ''}
                                </p>
                              </div>
                              <div className="flex items-center space-x-2">
                                {v.status === 'DRAFT' && (
                                  <Button
                                    variant="primary"
                                    size="sm"
                                    onClick={() => handlePublishDraft(v.id)}
                                  >
                                    Publish
                                  </Button>
                                )}
                                {v.status === 'PUBLISHED' && (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    leftIcon={<Ban className="h-3 w-3" />}
                                    onClick={() => handleDeprecateVersion(v.id)}
                                  >
                                    Deprecate
                                  </Button>
                                )}
                                {v.status !== 'DRAFT' && (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    leftIcon={<RotateCcw className="h-3 w-3" />}
                                    onClick={() =>
                                      openVersionEditor(rule, v, false)
                                    }
                                  >
                                    Clone / New Version
                                  </Button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })
            )}
          </div>
        )}

        {activeTab === 'EMERGENCY' && (
          <Card className="border-red-200 shadow-card">
            <CardHeader>
              <CardTitle className="flex items-center space-x-2 text-base font-bold text-red-700">
                <ShieldAlert className="h-5 w-5" />
                <span>
                  Publish Temporary Emergency Curfew Override (Priority 100)
                </span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={handleEmergencySubmit}
                className="max-w-xl space-y-4"
              >
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    label="Emergency Curfew Time (24h)"
                    type="time"
                    value={emgTime}
                    onChange={(e) => setEmgTime(e.target.value)}
                    required
                  />
                  <Input
                    label="Grace Period (Minutes)"
                    type="number"
                    min="0"
                    max="180"
                    value={emgGrace}
                    onChange={(e) => setEmgGrace(e.target.value)}
                  />
                </div>
                <Input
                  label="Mandatory Expiration Date & Time"
                  type="datetime-local"
                  value={emgExpiry}
                  onChange={(e) => setEmgExpiry(e.target.value)}
                  required
                />
                <Textarea
                  label="Emergency Justification (Audited)"
                  placeholder="State reason for temporary emergency curfew override..."
                  value={emgReason}
                  onChange={(e) => setEmgReason(e.target.value)}
                  required
                />
                <Button
                  type="submit"
                  variant="danger"
                  isLoading={isPublishingEmg}
                >
                  Publish Emergency Override
                </Button>
              </form>
            </CardContent>
          </Card>
        )}

        {activeTab === 'VIOLATIONS' && (
          <Card>
            <CardContent className="p-0">
              <Table
                data={violations}
                columns={violationColumns}
                keyExtractor={(row) => row.id}
                isLoading={isLoading}
                emptyMessage="No curfew or late-entry violations recorded."
              />
            </CardContent>
          </Card>
        )}

        {/* Create Rule Modal */}
        <Modal
          isOpen={isCreateRuleOpen}
          onClose={() => setIsCreateRuleOpen(false)}
          title="Create Hostel Rule"
          description="Define a new rule container for your authorized hostel scope."
        >
          <form onSubmit={handleCreateRule} className="space-y-4">
            <Input
              label="Rule Code"
              placeholder="e.g. CURFEW-EXAM-2026"
              value={newRuleCode}
              onChange={(e) => setNewRuleCode(e.target.value)}
              required
            />
            <Input
              label="Rule Name"
              placeholder="e.g. Semester Examination Curfew"
              value={newRuleName}
              onChange={(e) => setNewRuleName(e.target.value)}
              required
            />
            <Select
              label="Category"
              value={newRuleCategory}
              onChange={(e) => setNewRuleCategory(e.target.value)}
              options={[
                { label: 'Curfew Policy', value: 'CURFEW' },
                { label: 'Entry Restriction', value: 'ENTRY_RESTRICTION' },
                { label: 'Exit Restriction', value: 'EXIT_RESTRICTION' },
                { label: 'Visitor Policy', value: 'VISITOR' },
                { label: 'Disciplinary Policy', value: 'DISCIPLINARY' },
              ]}
            />
            <Textarea
              label="Description"
              value={newRuleDesc}
              onChange={(e) => setNewRuleDesc(e.target.value)}
            />
            <div className="flex justify-end space-x-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsCreateRuleOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" isLoading={isSavingRule}>
                Create Rule
              </Button>
            </div>
          </form>
        </Modal>

        {/* Version & Late-Entry Policy Editor Modal */}
        <Modal
          isOpen={Boolean(editorRule)}
          onClose={() => setEditorRule(null)}
          title={
            editingDraftId
              ? `Edit Draft — ${editorRule?.name}`
              : `Configure Policy Version — ${editorRule?.name}`
          }
          description="Configure curfew schedule, grace period, exemptions, escalation, and optional fine settings."
        >
          <div className="max-h-[70vh] space-y-4 overflow-y-auto pr-1">
            <div className="grid grid-cols-2 gap-3">
              <Select
                label="Schedule Type"
                value={scheduleType}
                onChange={(e) => setScheduleType(e.target.value)}
                options={[
                  { label: 'Weekday (Priority 10)', value: 'WEEKDAY' },
                  { label: 'Weekend (Priority 20)', value: 'WEEKEND' },
                  {
                    label: 'Holiday / Festival (Priority 50)',
                    value: 'HOLIDAY',
                  },
                  { label: 'Exam Period (Priority 80)', value: 'EXAM_PERIOD' },
                ]}
              />
              <Input
                label="Curfew Time (24h)"
                type="time"
                value={curfewTime}
                onChange={(e) => setCurfewTime(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Grace Period (min)"
                type="number"
                min="0"
                max="180"
                value={graceMinutes}
                onChange={(e) => setGraceMinutes(e.target.value)}
              />
              <Select
                label="Timezone"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                options={[
                  { label: 'Asia/Kolkata (IST)', value: 'Asia/Kolkata' },
                  { label: 'UTC', value: 'UTC' },
                ]}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Effective Start Date (Optional)"
                type="date"
                value={effectiveStartDate}
                onChange={(e) => setEffectiveStartDate(e.target.value)}
              />
              <Input
                label="Effective End Date (Optional)"
                type="date"
                value={effectiveEndDate}
                onChange={(e) => setEffectiveEndDate(e.target.value)}
              />
            </div>

            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
              <p className="font-bold text-slate-800">
                Late-Entry Exemptions & Escalation Policy
              </p>
              <label className="flex items-center space-x-2">
                <input
                  type="checkbox"
                  checked={exemptLeave}
                  onChange={(e) => setExemptLeave(e.target.checked)}
                />
                <span>Exempt students with approved leave</span>
              </label>
              <label className="flex items-center space-x-2">
                <input
                  type="checkbox"
                  checked={exemptPermission}
                  onChange={(e) => setExemptPermission(e.target.checked)}
                />
                <span>Exempt students with active permission pass</span>
              </label>
              <label className="flex items-center space-x-2">
                <input
                  type="checkbox"
                  checked={exemptEmergency}
                  onChange={(e) => setExemptEmergency(e.target.checked)}
                />
                <span>Allow emergency override entry</span>
              </label>
              <label className="flex items-center space-x-2">
                <input
                  type="checkbox"
                  checked={firstWarning}
                  onChange={(e) => setFirstWarning(e.target.checked)}
                />
                <span>First violation generates warning (LOW severity)</span>
              </label>
              <label className="flex items-center space-x-2">
                <input
                  type="checkbox"
                  checked={fineEnabled}
                  onChange={(e) => setFineEnabled(e.target.checked)}
                />
                <span>Enable fine referral amount under this policy</span>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Select
                label="Default Violation Severity"
                value={severity}
                onChange={(e) => setSeverity(e.target.value)}
                options={[
                  { label: 'LOW', value: 'LOW' },
                  { label: 'MEDIUM', value: 'MEDIUM' },
                  { label: 'HIGH', value: 'HIGH' },
                  { label: 'CRITICAL', value: 'CRITICAL' },
                ]}
              />
              <Input
                label="Repeat Threshold (30d)"
                type="number"
                min="1"
                value={repeatedThreshold}
                onChange={(e) => setRepeatedThreshold(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Select
                label="Escalation Action"
                value={escalationAction}
                onChange={(e) => setEscalationAction(e.target.value)}
                options={[
                  { label: 'Warning', value: 'WARNING' },
                  { label: 'Fine Referral', value: 'FINE_REFERRAL' },
                  { label: 'Parent Escalation', value: 'PARENT_ESCALATION' },
                  {
                    label: 'Disciplinary Hearing',
                    value: 'DISCIPLINARY_HEARING',
                  },
                ]}
              />
              {fineEnabled && (
                <Input
                  label="Policy Fine Amount (INR)"
                  type="number"
                  min="0"
                  value={fineAmount}
                  onChange={(e) => setFineAmount(e.target.value)}
                />
              )}
            </div>

            <Input
              label="Change Reason / Policy Notes"
              placeholder="Reason for this policy version..."
              value={changeReason}
              onChange={(e) => setChangeReason(e.target.value)}
            />

            <div className="flex justify-end space-x-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => handleSaveVersion(false)}
                isLoading={isSavingVersion}
              >
                Save Draft
              </Button>
              <Button
                type="button"
                variant="primary"
                onClick={() => handleSaveVersion(true)}
                isLoading={isSavingVersion}
              >
                Save & Publish
              </Button>
            </div>
          </div>
        </Modal>

        {/* Version Comparison Modal */}
        <Modal
          isOpen={Boolean(compareRule)}
          onClose={() => setCompareRule(null)}
          title={`Version Comparison — ${compareRule?.name}`}
          description="Compare the two most recent policy versions."
        >
          {compareRule && compareRule.ruleVersions.length >= 2 && (
            <div className="grid grid-cols-2 gap-3 text-xs">
              {compareRule.ruleVersions.slice(0, 2).map((v) => (
                <div
                  key={v.id}
                  className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold">v{v.versionNumber}</span>
                    <Badge size="sm">{v.status}</Badge>
                  </div>
                  <p className="text-slate-600">
                    {v.changeReason || 'No reason'}
                  </p>
                  {v.schedules.map((s) => (
                    <p
                      key={s.id}
                      className="font-mono text-[11px] text-slate-800"
                    >
                      {s.scheduleType}: {s.curfewTime} (+{s.gracePeriodMinutes}
                      m)
                    </p>
                  ))}
                </div>
              ))}
            </div>
          )}
        </Modal>

        {/* Violation Resolution Modal */}
        <Modal
          isOpen={Boolean(selectedViolationId)}
          onClose={() => setSelectedViolationId(null)}
          title="Resolve Curfew Violation"
          description="Record official disciplinary resolution and notify the resident."
        >
          <form onSubmit={handleResolveSubmit} className="space-y-4">
            <Select
              label="Resolution Action"
              value={resolutionAction}
              onChange={(e) => setResolutionAction(e.target.value)}
              options={[
                { label: 'Official Warning', value: 'WARNING' },
                { label: 'Fine Referral', value: 'FINE_REFERRAL' },
                { label: 'Parent Escalation', value: 'PARENT_ESCALATION' },
                {
                  label: 'Disciplinary Hearing',
                  value: 'DISCIPLINARY_HEARING',
                },
                { label: 'Waiver / Excused', value: 'WAIVER' },
                { label: 'Dismissal', value: 'DISMISSAL' },
              ]}
            />
            <Textarea
              label="Warden Justification"
              placeholder="Document remarks..."
              value={resolutionNotes}
              onChange={(e) => setResolutionNotes(e.target.value)}
              required
            />
            <div className="flex justify-end space-x-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setSelectedViolationId(null)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" isLoading={isResolving}>
                Submit Resolution
              </Button>
            </div>
          </form>
        </Modal>
      </AppShell>
    </ProtectedRoute>
  );
}
