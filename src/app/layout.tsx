import type { Metadata } from 'next';
import '@/styles/globals.css';
import { ClientProviders } from '@/components/providers/ClientProviders';

export const metadata: Metadata = {
  title: 'HostelFlow — Smart Hostel Management Platform',
  description:
    'Manage. Monitor. Simplify. Enterprise-grade hostel management with offline tolerance and verifiable financial controls.',
  icons: {
    icon: '/favicon.ico',
  },
  manifest: '/manifest.json',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="h-full">
      <body className="flex h-full flex-col bg-slate-50 font-sans text-slate-900 antialiased">
        <ClientProviders>{children}</ClientProviders>
      </body>
    </html>
  );
}
