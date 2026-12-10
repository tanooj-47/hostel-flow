'use client';

import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useNotifications } from '@/contexts/NotificationContext';
import {
  Menu,
  Bell,
  User,
  LogOut,
  CheckCheck,
  ChevronDown,
  Settings,
  ExternalLink,
  ChevronRight,
} from 'lucide-react';
import { Badge } from '../ui/Badge';

export function Topbar({ onToggleSidebar }: { onToggleSidebar: () => void }) {
  const pathname = usePathname();
  const { user, role, logout } = useAuth();
  const { notifications, unreadCount, markAsRead, markAllAsRead } =
    useNotifications();
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [isOnline, setIsOnline] = useState(true);

  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setIsOnline(navigator.onLine);
    const on = () => setIsOnline(true);
    const off = () => setIsOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);

    const handleClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setShowNotifications(false);
      }
      if (
        profileRef.current &&
        !profileRef.current.contains(e.target as Node)
      ) {
        setShowProfileMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);

    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  // Format friendly breadcrumb trail from pathname
  const getBreadcrumbs = () => {
    const segments = pathname.split('/').filter(Boolean);
    if (segments.length === 0) return [{ label: 'Home', href: '/' }];

    const breadcrumbs: Array<{ label: string; href?: string }> = [];
    const portalSegment = segments[0];

    const portalNames: Record<string, string> = {
      student: 'Student Portal',
      guard: 'Gate Terminal',
      warden: 'Hostel Operations',
      'mess-admin': 'Dining Center',
      admin: 'Campus Administration',
    };

    breadcrumbs.push({
      label: portalNames[portalSegment] || 'HostelFlow',
      href: `/${portalSegment}/dashboard`,
    });

    if (segments.length > 1) {
      const pageSegment = segments[1];
      const pageNames: Record<string, string> = {
        dashboard: 'Overview',
        qr: 'Dynamic Pass',
        leaves: 'Leave Requests',
        permissions: 'Hourly Passes',
        mess: 'Mess & Dining',
        'mess-id': 'Mess ID Credential',
        finance: 'Financial Ledger',
        profile: 'Resident Profile',
        notifications: 'Notification Inbox',
        scanner: 'Live Scanner',
        occupancy: 'Campus Roll-Call',
        'offline-sync': 'Offline Sync Queue',
        'manual-correction': 'Gate Override',
        students: 'Resident Directory',
        rules: 'Rules & Curfew',
        movements: 'Gate Logs',
        allocations: 'Room Allocations',
        schedules: 'Meal Schedules',
        attendance: 'Attendance Audit',
        reimbursements: 'Mess Rebates',
        hostels: 'Hostel Buildings',
        users: 'Staff & Roles',
        audit: 'Audit Records',
        reports: 'Report Generator',
        settings: 'System Settings',
      };

      breadcrumbs.push({
        label:
          pageNames[pageSegment] ||
          pageSegment.charAt(0).toUpperCase() + pageSegment.slice(1),
      });
    }

    return breadcrumbs;
  };

  const breadcrumbs = getBreadcrumbs();

  return (
    <header className="shadow-xs sticky top-0 z-30 flex h-16 w-full items-center justify-between border-b border-slate-200/80 bg-white/95 px-4 backdrop-blur-md sm:px-6">
      {/* Left side: mobile toggle + intelligent breadcrumbs */}
      <div className="flex min-w-0 items-center space-x-3">
        <button
          onClick={onToggleSidebar}
          className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700 lg:hidden"
          aria-label="Toggle navigation"
        >
          <Menu className="h-5 w-5" />
        </button>

        {/* Dynamic Breadcrumbs */}
        <nav
          className="flex items-center space-x-1.5 truncate text-xs"
          aria-label="Breadcrumb"
        >
          {breadcrumbs.map((crumb, idx) => (
            <React.Fragment key={idx}>
              {idx > 0 && (
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-300" />
              )}
              {crumb.href && idx < breadcrumbs.length - 1 ? (
                <Link
                  href={crumb.href}
                  className="truncate font-medium text-slate-500 transition-colors hover:text-blue-600"
                >
                  {crumb.label}
                </Link>
              ) : (
                <span className="truncate font-semibold text-slate-800">
                  {crumb.label}
                </span>
              )}
            </React.Fragment>
          ))}
        </nav>
      </div>

      {/* Right side: Network Status + Notifications + User Profile */}
      <div className="flex items-center space-x-2.5 sm:space-x-3.5">
        {/* Network status indicator */}
        <div className="hidden items-center space-x-1.5 rounded-full border border-slate-200/80 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 sm:flex">
          <span
            className={`h-2 w-2 rounded-full ${
              isOnline ? 'animate-pulse bg-emerald-500' : 'bg-amber-500'
            }`}
          />
          <span className="text-slate-500">
            {isOnline ? 'Online' : 'Offline'}
          </span>
        </div>

        {/* Notification Bell Dropdown */}
        {user && (
          <div className="relative" ref={notifRef}>
            <button
              onClick={() => setShowNotifications(!showNotifications)}
              className="relative rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700"
              aria-label="View notifications"
            >
              <Bell className="h-5 w-5" />
              {unreadCount > 0 && (
                <span className="shadow-xs absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-600 text-[10px] font-bold text-white">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            {showNotifications && (
              <div className="animate-fadeIn absolute right-0 z-50 mt-2 w-80 rounded-2xl border border-slate-200 bg-white p-3 shadow-elevated sm:w-96">
                <div className="flex items-center justify-between border-b border-slate-100 px-1 pb-2.5">
                  <div className="flex items-center space-x-2">
                    <span className="text-sm font-bold text-slate-900">
                      Notifications
                    </span>
                    {unreadCount > 0 && (
                      <Badge variant="danger" size="sm" dot>
                        {unreadCount} unread
                      </Badge>
                    )}
                  </div>
                  {unreadCount > 0 && (
                    <button
                      onClick={() => markAllAsRead()}
                      className="flex items-center space-x-1 text-xs font-semibold text-blue-600 hover:text-blue-700"
                    >
                      <CheckCheck className="h-3.5 w-3.5" />
                      <span>Mark all read</span>
                    </button>
                  )}
                </div>

                <div className="mt-2 max-h-80 divide-y divide-slate-100 overflow-y-auto">
                  {notifications.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-400">
                      No notifications on record.
                    </div>
                  ) : (
                    notifications.slice(0, 5).map((n) => (
                      <div
                        key={n.id}
                        onClick={() => markAsRead(n.id)}
                        className={`cursor-pointer rounded-lg p-2.5 text-xs transition-colors ${
                          n.isRead
                            ? 'bg-white hover:bg-slate-50'
                            : 'bg-blue-50/50 hover:bg-blue-50'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span
                            className={`font-semibold ${
                              n.priority === 'EMERGENCY'
                                ? 'text-red-700'
                                : 'text-slate-800'
                            }`}
                          >
                            {n.title}
                          </span>
                          <span className="text-[10px] text-slate-400">
                            {new Date(n.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-2 leading-normal text-slate-600">
                          {n.body}
                        </p>
                      </div>
                    ))
                  )}
                </div>

                <div className="mt-1 border-t border-slate-100 pt-2.5 text-center">
                  <Link
                    href={
                      role === 'STUDENT'
                        ? '/student/notifications'
                        : '/notifications'
                    }
                    onClick={() => setShowNotifications(false)}
                    className="inline-flex items-center space-x-1 text-xs font-semibold text-blue-600 hover:text-blue-700"
                  >
                    <span>View all notifications</span>
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                </div>
              </div>
            )}
          </div>
        )}

        {/* User Avatar & Dropdown */}
        {user ? (
          <div className="relative" ref={profileRef}>
            <button
              onClick={() => setShowProfileMenu(!showProfileMenu)}
              className="flex items-center space-x-2.5 rounded-lg p-1.5 text-left transition-colors hover:bg-slate-100"
            >
              <div className="shadow-xs flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-tr from-blue-700 to-blue-500 text-xs font-bold text-white">
                {user.fullName.charAt(0)}
              </div>
              <div className="hidden text-left md:block">
                <p className="text-xs font-semibold leading-tight text-slate-800">
                  {user.fullName}
                </p>
                <p className="text-[10px] capitalize text-slate-400">
                  {user.role.toLowerCase().replace('_', ' ')}
                </p>
              </div>
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            </button>

            {showProfileMenu && (
              <div className="animate-fadeIn absolute right-0 z-50 mt-2 w-52 rounded-2xl border border-slate-200 bg-white p-2 shadow-elevated">
                <div className="border-b border-slate-100 px-3 py-2.5">
                  <p className="text-xs font-semibold text-slate-900">
                    {user.fullName}
                  </p>
                  <p className="truncate text-[11px] text-slate-500">
                    {user.email}
                  </p>
                </div>
                <div className="mt-1 space-y-0.5">
                  <Link
                    href={role === 'STUDENT' ? '/student/profile' : '/settings'}
                    onClick={() => setShowProfileMenu(false)}
                    className="flex items-center space-x-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100"
                  >
                    <User className="h-3.5 w-3.5 text-slate-400" />
                    <span>My Account</span>
                  </Link>
                  <Link
                    href="/settings"
                    onClick={() => setShowProfileMenu(false)}
                    className="flex items-center space-x-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100"
                  >
                    <Settings className="h-3.5 w-3.5 text-slate-400" />
                    <span>Preferences & Security</span>
                  </Link>
                  <div className="my-1 border-t border-slate-100 pt-1" />
                  <button
                    onClick={() => logout()}
                    className="flex w-full items-center space-x-2.5 rounded-lg px-3 py-2 text-xs font-medium text-red-600 transition-colors hover:bg-red-50"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <Link
            href="/login"
            className="shadow-xs rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700"
          >
            Sign In
          </Link>
        )}
      </div>
    </header>
  );
}
