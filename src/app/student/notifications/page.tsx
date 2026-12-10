'use client';

import React from 'react';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { useNotifications } from '@/contexts/NotificationContext';
import { CheckCheck } from 'lucide-react';

export default function StudentNotificationsPage() {
  const { notifications, unreadCount, markAsRead, markAllAsRead, isLoading } =
    useNotifications();

  return (
    <ProtectedRoute allowedRoles={['STUDENT']}>
      <AppShell
        pageTitle="Notification Center"
        pageDescription="System notifications, gate alerts, leave updates, and emergency broadcasts"
        actions={
          unreadCount > 0 ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => markAllAsRead()}
              leftIcon={<CheckCheck className="h-4 w-4" />}
            >
              Mark All as Read
            </Button>
          ) : undefined
        }
      >
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-base font-bold text-slate-900">
                All Notifications
              </CardTitle>
              {unreadCount > 0 && (
                <Badge variant="danger" size="sm">
                  {unreadCount} Unread
                </Badge>
              )}
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {isLoading ? (
              <div className="p-12 text-center text-xs text-slate-400">
                Loading notifications...
              </div>
            ) : notifications.length === 0 ? (
              <div className="p-12 text-center text-xs text-slate-400">
                No notifications on record.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {notifications.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => markAsRead(item.id)}
                    className={`flex cursor-pointer items-start justify-between p-4 transition-colors ${
                      item.isRead
                        ? 'bg-white hover:bg-slate-50'
                        : 'bg-blue-50/50 hover:bg-blue-50'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center space-x-2">
                        <span
                          className={`text-sm font-semibold ${
                            item.priority === 'EMERGENCY'
                              ? 'text-red-700'
                              : 'text-slate-900'
                          }`}
                        >
                          {item.title}
                        </span>
                        <Badge
                          variant={
                            item.priority === 'EMERGENCY'
                              ? 'danger'
                              : item.priority === 'HIGH'
                                ? 'warning'
                                : 'info'
                          }
                          size="sm"
                        >
                          {item.priority}
                        </Badge>
                        <span className="font-mono text-[10px] text-slate-400">
                          {item.channel}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600">{item.body}</p>
                      <p className="text-[10px] text-slate-400">
                        {new Date(item.createdAt).toLocaleString()}
                      </p>
                    </div>

                    {!item.isRead && (
                      <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-blue-600" />
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </AppShell>
    </ProtectedRoute>
  );
}
