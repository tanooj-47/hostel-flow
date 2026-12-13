'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth, UserRole } from '@/contexts/AuthContext';
import { cn } from '@/lib/utils';
import {
  LayoutDashboard,
  UserCheck,
  CalendarDays,
  Clock,
  QrCode,
  UtensilsCrossed,
  CreditCard,
  Bell,
  ScanLine,
  WifiOff,
  History,
  Users,
  ShieldAlert,
  Building2,
  FileSpreadsheet,
  LogOut,
  ChevronRight,
  X,
  Wrench,
} from 'lucide-react';

interface NavItem {
  label: string;
  href: string;
  icon: React.ReactNode;
  badge?: string;
}

interface NavSection {
  title?: string;
  items: NavItem[];
}

export function Sidebar({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const pathname = usePathname();
  const { user, role, logout } = useAuth();

  const getNavSections = (currentRole: UserRole | null): NavSection[] => {
    switch (currentRole) {
      case 'STUDENT':
        return [
          {
            title: 'PASSES & ACCESS',
            items: [
              {
                label: 'Overview',
                href: '/student/dashboard',
                icon: <LayoutDashboard className="h-4 w-4" />,
              },
              {
                label: 'My Dynamic QR Pass',
                href: '/student/qr',
                icon: <QrCode className="h-4 w-4" />,
              },
              {
                label: 'Leave Requests',
                href: '/student/leaves',
                icon: <CalendarDays className="h-4 w-4" />,
              },
              {
                label: 'Hourly Outing Passes',
                href: '/student/permissions',
                icon: <Clock className="h-4 w-4" />,
              },
            ],
          },
          {
            title: 'SERVICES & FINANCE',
            items: [
              {
                label: 'Mess & Meal Card',
                href: '/student/mess',
                icon: <UtensilsCrossed className="h-4 w-4" />,
              },
              {
                label: 'Fee & Fines Ledger',
                href: '/student/finance',
                icon: <CreditCard className="h-4 w-4" />,
              },
              {
                label: 'Resident Profile',
                href: '/student/profile',
                icon: <UserCheck className="h-4 w-4" />,
              },
              {
                label: 'Complaints',
                href: '/student/complaints',
                icon: <Wrench className="h-4 w-4" />,
              },
              {
                label: 'Notifications',
                href: '/student/notifications',
                icon: <Bell className="h-4 w-4" />,
              },
            ],
          },
        ];
      case 'SECURITY_GUARD':
        return [
          {
            title: 'GATE OPERATIONS',
            items: [
              {
                label: 'Gate Terminal',
                href: '/guard/dashboard',
                icon: <LayoutDashboard className="h-4 w-4" />,
              },
              {
                label: 'Live QR Scanner',
                href: '/guard/scanner',
                icon: <ScanLine className="h-4 w-4" />,
              },
              {
                label: 'Offline Sync Queue',
                href: '/guard/offline-sync',
                icon: <WifiOff className="h-4 w-4" />,
              },
            ],
          },
          {
            title: 'CAMPUS VERIFICATION',
            items: [
              {
                label: 'Manual Gate Override',
                href: '/guard/manual-correction',
                icon: <History className="h-4 w-4" />,
              },
              {
                label: 'Campus Roll-Call',
                href: '/guard/occupancy',
                icon: <Users className="h-4 w-4" />,
              },
            ],
          },
        ];
      case 'WARDEN':
        return [
          {
            title: 'RESIDENTIAL MONITORING',
            items: [
              {
                label: 'Hostel Dashboard',
                href: '/warden/dashboard',
                icon: <LayoutDashboard className="h-4 w-4" />,
              },
              {
                label: 'Resident Directory',
                href: '/warden/students',
                icon: <Users className="h-4 w-4" />,
              },
              {
                label: 'Room Allocations',
                href: '/warden/allocations',
                icon: <Building2 className="h-4 w-4" />,
              },
            ],
          },
          {
            title: 'PERMISSIONS & DISCIPLINE',
            items: [
              {
                label: 'Leave Approvals',
                href: '/warden/leaves',
                icon: <CalendarDays className="h-4 w-4" />,
              },
              {
                label: 'Hourly Passes',
                href: '/warden/permissions',
                icon: <Clock className="h-4 w-4" />,
              },
              {
                label: 'Curfew & Rules Engine',
                href: '/warden/rules',
                icon: <ShieldAlert className="h-4 w-4" />,
              },
              {
                label: 'Gate Movement Logs',
                href: '/warden/movements',
                icon: <History className="h-4 w-4" />,
              },
            ],
          },
          {
            title: 'SERVICES & AUDIT',
            items: [
              {
                label: 'Mess Attendance',
                href: '/warden/mess',
                icon: <UtensilsCrossed className="h-4 w-4" />,
              },
              {
                label: 'Financial Oversight',
                href: '/warden/finance',
                icon: <CreditCard className="h-4 w-4" />,
              },
              {
                label: 'Complaints',
                href: '/warden/complaints',
                icon: <Wrench className="h-4 w-4" />,
              },
            ],
          },
        ];
      case 'MESS_ADMIN':
        return [
          {
            title: 'DINING OPERATIONS',
            items: [
              {
                label: 'Mess Operations',
                href: '/mess-admin/dashboard',
                icon: <LayoutDashboard className="h-4 w-4" />,
              },
              {
                label: 'Meal Token Scanner',
                href: '/mess-admin/scanner',
                icon: <ScanLine className="h-4 w-4" />,
              },
              {
                label: 'Serving Windows',
                href: '/mess-admin/schedules',
                icon: <Clock className="h-4 w-4" />,
              },
            ],
          },
          {
            title: 'AUDIT & REIMBURSEMENTS',
            items: [
              {
                label: 'Attendance Audit',
                href: '/mess-admin/attendance',
                icon: <UserCheck className="h-4 w-4" />,
              },
              {
                label: 'Reimbursement Claims',
                href: '/mess-admin/reimbursements',
                icon: <CreditCard className="h-4 w-4" />,
              },
            ],
          },
        ];
      case 'HOSTEL_ADMIN':
      case 'SUPER_ADMIN':
        return [
          {
            title: 'CAMPUS ADMINISTRATION',
            items: [
              {
                label: 'Master Dashboard',
                href: '/admin/dashboard',
                icon: <LayoutDashboard className="h-4 w-4" />,
              },
              {
                label: 'Hostel Buildings',
                href: '/admin/hostels',
                icon: <Building2 className="h-4 w-4" />,
              },
              {
                label: 'Staff & Roles',
                href: '/admin/users',
                icon: <UserCheck className="h-4 w-4" />,
              },
              {
                label: 'Curfew & Rules Engine',
                href: '/admin/rules',
                icon: <ShieldAlert className="h-4 w-4" />,
              },
              {
                label: 'Complaints',
                href: '/admin/complaints',
                icon: <Wrench className="h-4 w-4" />,
              },
            ],
          },
          {
            title: 'FINANCE & AUDIT',
            items: [
              {
                label: 'Financial Ledger',
                href: '/admin/finance',
                icon: <CreditCard className="h-4 w-4" />,
              },
              {
                label: 'Audit Trail Records',
                href: '/admin/audit',
                icon: <History className="h-4 w-4" />,
              },
              {
                label: 'Enterprise Reports',
                href: '/admin/reports',
                icon: <FileSpreadsheet className="h-4 w-4" />,
              },
            ],
          },
        ];
      default:
        return [
          {
            items: [
              {
                label: 'Platform Overview',
                href: '/',
                icon: <LayoutDashboard className="h-4 w-4" />,
              },
              {
                label: 'Sign In',
                href: '/login',
                icon: <UserCheck className="h-4 w-4" />,
              },
            ],
          },
        ];
    }
  };

  const navSections = getNavSections(role);

  // Human-friendly scope description without raw UUIDs
  const getScopeBadge = () => {
    if (!user) return null;
    if (user.role === 'STUDENT') {
      const hostelName =
        user.studentProfile?.activeAllocation?.bed?.room?.floor?.block?.hostel
          ?.hostelName;
      return hostelName ? `${hostelName} Resident` : 'Campus Resident';
    }
    if (user.role === 'SECURITY_GUARD') {
      return 'Campus Gate Terminal';
    }
    if (user.role === 'WARDEN') {
      return 'Hostel Warden Operations';
    }
    if (user.role === 'MESS_ADMIN') {
      return 'Dining & Cafeteria';
    }
    return user.scopeType === 'GLOBAL'
      ? 'Global System Scope'
      : 'Institutional Administrator';
  };

  const getRoleBadgeVariant = (userRole: string) => {
    switch (userRole) {
      case 'SUPER_ADMIN':
        return 'bg-purple-100 text-purple-800 border-purple-200';
      case 'HOSTEL_ADMIN':
        return 'bg-blue-100 text-blue-800 border-blue-200';
      case 'WARDEN':
        return 'bg-indigo-100 text-indigo-800 border-indigo-200';
      case 'SECURITY_GUARD':
        return 'bg-emerald-100 text-emerald-800 border-emerald-200';
      case 'MESS_ADMIN':
        return 'bg-amber-100 text-amber-800 border-amber-200';
      default:
        return 'bg-blue-100 text-blue-700 border-blue-200';
    }
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/60 backdrop-blur-sm transition-opacity lg:hidden"
          onClick={onClose}
        />
      )}

      {/* Sidebar container */}
      <aside
        className={cn(
          'shadow-xs fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-200/80 bg-white transition-transform duration-300 ease-in-out lg:static lg:translate-x-0',
          isOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'
        )}
      >
        {/* Brand header */}
        <div className="flex h-16 items-center justify-between border-b border-slate-100 px-5">
          <Link href="/" className="flex items-center space-x-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-tr from-blue-700 to-blue-500 font-extrabold text-white shadow-sm">
              HF
            </div>
            <div>
              <span className="text-base font-bold tracking-tight text-slate-900">
                HostelFlow
              </span>
              <span className="block text-[10px] font-medium text-slate-400">
                Manage. Monitor. Simplify.
              </span>
            </div>
          </Link>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* User Scope badge */}
        {user && (
          <div className="mx-3.5 mt-3.5 rounded-xl border border-slate-200/80 bg-slate-50/75 p-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Active Portal
              </span>
              <span
                className={cn(
                  'rounded-md border px-2 py-0.5 text-[10px] font-bold',
                  getRoleBadgeVariant(user.role)
                )}
              >
                {user.role}
              </span>
            </div>
            <p className="mt-1.5 truncate text-xs font-semibold text-slate-800">
              {user.fullName}
            </p>
            <p className="truncate text-[11px] text-slate-500">
              {getScopeBadge()}
            </p>
          </div>
        )}

        {/* Navigation sections */}
        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          {navSections.map((section, sIdx) => (
            <div key={sIdx} className="space-y-1">
              {section.title && (
                <div className="select-none px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {section.title}
                </div>
              )}
              {section.items.map((item) => {
                const isActive = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onClose}
                    className={cn(
                      'group flex items-center justify-between rounded-lg px-3 py-2 text-xs font-medium transition-all duration-150',
                      isActive
                        ? 'border-l-3 shadow-xs border-blue-600 bg-blue-50/80 pl-2.5 font-semibold text-blue-700'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    )}
                  >
                    <div className="flex min-w-0 items-center space-x-2.5">
                      <span
                        className={cn(
                          'shrink-0 transition-colors',
                          isActive
                            ? 'text-blue-600'
                            : 'text-slate-400 group-hover:text-slate-600'
                        )}
                      >
                        {item.icon}
                      </span>
                      <span className="truncate">{item.label}</span>
                    </div>
                    {item.badge ? (
                      <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                        {item.badge}
                      </span>
                    ) : isActive ? (
                      <ChevronRight className="h-3 w-3 shrink-0 text-blue-500" />
                    ) : null}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Footer sign out */}
        {user && (
          <div className="border-t border-slate-100 p-3">
            <button
              onClick={() => logout()}
              className="flex w-full items-center space-x-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-600 transition-colors hover:bg-red-50 hover:text-red-700"
            >
              <LogOut className="h-4 w-4 text-slate-400 group-hover:text-red-600" />
              <span>Sign Out</span>
            </button>
          </div>
        )}
      </aside>
    </>
  );
}
