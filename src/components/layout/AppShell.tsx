'use client';

import React, { useState, useEffect } from 'react';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { WifiOff } from 'lucide-react';

interface AppShellProps {
  children: React.ReactNode;
  pageTitle?: string;
  pageDescription?: string;
  actions?: React.ReactNode;
}

export function AppShell({
  children,
  pageTitle,
  pageDescription,
  actions,
}: AppShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isOnline, setIsOnline] = useState(true);

  useEffect(() => {
    setIsOnline(navigator.onLine);
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Sidebar component */}
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-x-hidden">
        <Topbar onToggleSidebar={() => setSidebarOpen(!sidebarOpen)} />

        {/* Offline notification banner if network drops */}
        {!isOnline && (
          <div className="flex items-center justify-center space-x-2 bg-amber-500 px-4 py-2 text-xs font-semibold text-white shadow-sm">
            <WifiOff className="h-4 w-4" />
            <span>
              Network connection lost. Offline local synchronization active.
              Scans will be queued.
            </span>
          </div>
        )}

        {/* Page Content Container */}
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">
          {(pageTitle || actions) && (
            <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                {pageTitle && (
                  <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                    {pageTitle}
                  </h1>
                )}
                {pageDescription && (
                  <p className="mt-1 text-xs text-slate-500">
                    {pageDescription}
                  </p>
                )}
              </div>
              {actions && (
                <div className="flex items-center space-x-2">{actions}</div>
              )}
            </div>
          )}

          {children}
        </main>
      </div>
    </div>
  );
}
