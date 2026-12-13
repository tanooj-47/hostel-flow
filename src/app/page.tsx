'use client';

import Link from 'next/link';
import { useAuth, getRoleDashboardPath } from '@/contexts/AuthContext';
import {
  ShieldCheck,
  UtensilsCrossed,
  ArrowRight,
  Lock,
  GraduationCap,
  Shield,
  UserCheck,
  Building2,
  LayoutDashboard,
  LogOut,
} from 'lucide-react';

export default function HomePage() {
  const { user, role, isAuthenticated, isLoading, logout } = useAuth();

  const portals = [
    {
      title: 'Student Resident Portal',
      desc: '30-second rotating Ed25519 dynamic gate passes, leave requests, hourly passes, mess menus & personal ledger.',
      href: '/student/dashboard',
      icon: GraduationCap,
      color: 'border-blue-200 bg-blue-50/50 text-blue-700',
    },
    {
      title: 'Security Gate Terminal',
      desc: 'High-speed camera scanner, replay attack protection, offline batch sync queue, and emergency campus roll-call.',
      href: '/guard/dashboard',
      icon: Shield,
      color: 'border-emerald-200 bg-emerald-50/50 text-emerald-700',
    },
    {
      title: 'Hostel Warden Operations',
      desc: 'Residential monitoring, leave authorizations, deterministic curfew discipline, and contiguous bed transfers.',
      href: '/warden/dashboard',
      icon: UserCheck,
      color: 'border-purple-200 bg-purple-50/50 text-purple-700',
    },
    {
      title: 'Mess & Dining Center',
      desc: 'Cafeteria token scanner enforcing hostel-wide single redemption, attendance analytics, and leave rebates.',
      href: '/mess-admin/dashboard',
      icon: UtensilsCrossed,
      color: 'border-amber-200 bg-amber-50/50 text-amber-700',
    },
    {
      title: 'Hostel Administration',
      desc: 'Multi-hostel building setup, block & room hierarchy, staff assignments, and resident occupancy telemetry.',
      href: '/admin/dashboard',
      icon: Building2,
      color: 'border-cyan-200 bg-cyan-50/50 text-cyan-700',
    },
    {
      title: 'Institutional Super Admin',
      desc: 'System governance, double-entry general ledger, append-only immutable audit trail, and verified report jobs.',
      href: '/admin/dashboard',
      icon: Lock,
      color: 'border-indigo-200 bg-indigo-50/50 text-indigo-700',
    },
  ];

  return (
    <main className="flex min-h-screen flex-col justify-between bg-slate-50 text-slate-900">
      {/* Header Navigation */}
      <header className="sticky top-0 z-50 border-b border-slate-200 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center space-x-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 font-extrabold tracking-tight text-white shadow-sm">
              HF
            </div>
            <div>
              <span className="text-lg font-bold tracking-tight text-slate-900">
                HostelFlow
              </span>
              <span className="ml-2.5 hidden text-xs font-medium text-slate-500 sm:inline-block">
                Manage. Monitor. Simplify.
              </span>
            </div>
          </div>
          <div className="flex items-center space-x-4">
            {isLoading ? (
              <div className="h-8 w-24 animate-pulse rounded-lg bg-slate-200" />
            ) : isAuthenticated && user && role ? (
              <div className="flex items-center space-x-3">
                <Link
                  href={getRoleDashboardPath(role)}
                  className="inline-flex items-center space-x-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
                >
                  <LayoutDashboard className="h-3.5 w-3.5" />
                  <span>Go to Dashboard</span>
                </Link>
                <button
                  type="button"
                  onClick={() => logout()}
                  className="inline-flex items-center space-x-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Sign Out</span>
                </button>
              </div>
            ) : (
              <Link
                href="/login"
                className="inline-flex items-center space-x-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
              >
                <span>Sign In to Portal</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-16 lg:px-8">
        <div className="max-w-3xl">
          <div className="mb-4 inline-flex items-center space-x-2 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
            <ShieldCheck className="h-3.5 w-3.5 text-blue-600" />
            <span>Smart Hostel Operations Platform</span>
          </div>
          <h1 className="text-4xl font-extrabold leading-tight tracking-tight text-slate-900 sm:text-5xl">
            Smart Hostel Management Platform
          </h1>
          <p className="mt-4 text-base leading-relaxed text-slate-600">
            Commercial-grade hostel administration built for high-throughput
            gate security, verifiable double-entry financial audits, hostel-wide
            meal integrity, and zero-downtime offline tolerance.
          </p>

          <div className="mt-6 flex flex-wrap gap-2 text-xs">
            <span className="shadow-xs rounded-md border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700">
              Role-Based Access Control
            </span>
            <span className="shadow-xs rounded-md border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700">
              Live Gate &amp; Mess Verification
            </span>
            <span className="shadow-xs rounded-md border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700">
              Asia/Kolkata (IST) Native
            </span>
          </div>
        </div>

        {/* Role Portals Grid */}
        <div className="mt-14">
          <h2 className="mb-6 text-xl font-bold tracking-tight text-slate-900">
            Institutional Role Portals
          </h2>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {portals.map((p) => {
              const Icon = p.icon;
              return (
                <Link
                  key={p.title}
                  href={p.href}
                  className="group relative flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition-all hover:border-blue-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
                >
                  <div>
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600 transition-colors group-hover:bg-blue-600 group-hover:text-white">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="mt-4 text-base font-bold text-slate-900 transition-colors group-hover:text-blue-600">
                      {p.title}
                    </h3>
                    <p className="mt-2 text-xs leading-relaxed text-slate-600">
                      {p.desc}
                    </p>
                  </div>
                  <div className="mt-5 flex items-center space-x-1 text-xs font-semibold text-blue-600 transition-transform group-hover:translate-x-1">
                    <span>Enter Portal</span>
                    <ArrowRight className="h-3 w-3" />
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white py-8">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between px-4 text-xs text-slate-500 sm:flex-row sm:px-6 lg:px-8">
          <p>&copy; 2026 HostelFlow &bull; Smart Hostel Management Platform</p>
          <p className="mt-2 font-medium text-slate-600 sm:mt-0">
            Manage. Monitor. Simplify.
          </p>
        </div>
      </footer>
    </main>
  );
}
