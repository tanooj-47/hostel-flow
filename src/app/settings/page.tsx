'use client';

import React, { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { api } from '@/lib/api-client';
import {
  Lock,
  Bell,
  ShieldAlert,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';

export default function SettingsPage() {
  useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState<{
    success: boolean;
    msg: string;
  } | null>(null);

  // Notification toggles
  const [emailEnabled, setEmailEnabled] = useState(true);
  const [smsEnabled, setSmsEnabled] = useState(true);
  const [pushEnabled, setPushEnabled] = useState(true);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword || !newPassword) return;

    if (newPassword !== confirmPassword) {
      setPasswordFeedback({
        success: false,
        msg: 'New passwords do not match',
      });
      return;
    }

    setIsChangingPassword(true);
    setPasswordFeedback(null);

    try {
      await api.post('/api/auth/change-password', {
        currentPassword,
        newPassword,
      });

      setPasswordFeedback({
        success: true,
        msg: 'Password updated successfully. PBKDF2 hash regenerated.',
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Password change failed';
      setPasswordFeedback({ success: false, msg });
    } finally {
      setIsChangingPassword(false);
    }
  };

  return (
    <ProtectedRoute>
      <AppShell
        pageTitle="Account & Notification Settings"
        pageDescription="Manage security credentials, authentication methods, and communication channels"
      >
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* Security & Password Card */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center space-x-2 text-base font-bold text-slate-900">
                <Lock className="h-4 w-4 text-blue-600" />
                <span>Security & Credentials</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {passwordFeedback && (
                <div
                  className={`mb-4 flex items-center space-x-2 rounded-lg border p-3 text-xs ${
                    passwordFeedback.success
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-red-200 bg-red-50 text-red-600'
                  }`}
                >
                  {passwordFeedback.success ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0" />
                  )}
                  <span>{passwordFeedback.msg}</span>
                </div>
              )}

              <form onSubmit={handlePasswordSubmit} className="space-y-4">
                <Input
                  label="Current Password"
                  type="password"
                  placeholder="••••••••••••"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                />

                <Input
                  label="New Secure Password"
                  type="password"
                  placeholder="Minimum 8 characters"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                />

                <Input
                  label="Confirm New Password"
                  type="password"
                  placeholder="Re-enter new password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />

                <Button
                  type="submit"
                  variant="primary"
                  className="w-full"
                  isLoading={isChangingPassword}
                >
                  Update Password
                </Button>
              </form>
            </CardContent>
          </Card>

          {/* Notification Preferences Card */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center space-x-2 text-base font-bold text-slate-900">
                <Bell className="h-4 w-4 text-purple-600" />
                <span>Delivery Channels & Preferences</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 p-3">
                  <div>
                    <p className="font-semibold text-slate-800">
                      In-App & Push Notifications
                    </p>
                    <p className="text-slate-400">
                      Desktop alerts and badge counters
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={pushEnabled}
                    onChange={(e) => setPushEnabled(e.target.checked)}
                    className="h-4 w-4 rounded text-blue-600 focus:ring-blue-500"
                  />
                </div>

                <div className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 p-3">
                  <div>
                    <p className="font-semibold text-slate-800">
                      Email Notifications
                    </p>
                    <p className="text-slate-400">
                      Receipts and approval confirmations
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={emailEnabled}
                    onChange={(e) => setEmailEnabled(e.target.checked)}
                    className="h-4 w-4 rounded text-blue-600 focus:ring-blue-500"
                  />
                </div>

                <div className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 p-3">
                  <div>
                    <p className="font-semibold text-slate-800">
                      SMS Gate Alerts
                    </p>
                    <p className="text-slate-400">
                      Guardian notifications on gate exit
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={smsEnabled}
                    onChange={(e) => setSmsEnabled(e.target.checked)}
                    className="h-4 w-4 rounded text-blue-600 focus:ring-blue-500"
                  />
                </div>
              </div>

              {/* Emergency Safeguard Notice */}
              <div className="rounded-xl border border-red-200 bg-red-50/60 p-3 text-xs text-red-800">
                <div className="mb-1 flex items-center space-x-1.5 font-bold">
                  <ShieldAlert className="h-4 w-4 text-red-600" />
                  <span>Non-Negotiable Emergency Safeguard</span>
                </div>
                Per institutional policy, critical campus emergency broadcasts
                (EMERGENCY_ALERT) strictly override all user opt-out preferences
                to guarantee physical life safety.
              </div>
            </CardContent>
          </Card>
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
