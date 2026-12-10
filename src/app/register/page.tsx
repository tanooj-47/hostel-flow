'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Card, CardContent } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { User, Mail, GraduationCap, CheckCircle2 } from 'lucide-react';

export default function RegisterPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [rollNumber, setRollNumber] = useState('');
  const [department, setDepartment] = useState('');
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName,
          email,
          rollNumber,
          department,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data.error?.message || data.message || 'Registration failed'
        );
      }

      setIsSubmitted(true);
    } catch (err: any) {
      setErrorMessage(
        err.message || 'An unexpected error occurred during registration.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-slate-900 px-4 py-12 sm:px-6 lg:px-8">
      <div className="text-center sm:mx-auto sm:w-full sm:max-w-md">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-600 text-lg font-extrabold text-white shadow-lg">
          HF
        </div>
        <h1 className="mt-4 text-2xl font-bold tracking-tight text-white">
          Resident Registration
        </h1>
        <p className="mt-1 text-xs text-slate-400">
          Request student account onboarding for institutional hostel
          allocation.
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        <Card className="border-slate-800 bg-slate-850 shadow-2xl">
          <CardContent className="p-8">
            {isSubmitted ? (
              <div className="py-6 text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-400">
                  <CheckCircle2 className="h-8 w-8" />
                </div>
                <h3 className="mt-4 text-lg font-bold text-white">
                  Registration Submitted
                </h3>
                <p className="mt-2 text-xs text-slate-400">
                  Your onboarding request has been dispatched to the hostel
                  administration. Once verified by the Warden, you will receive
                  login credentials.
                </p>
                <Button
                  onClick={() => router.push('/login')}
                  variant="primary"
                  className="mt-6 w-full"
                >
                  Return to Sign In
                </Button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                {errorMessage && (
                  <div className="rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-xs text-red-400">
                    {errorMessage}
                  </div>
                )}
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">
                    Full Legal Name
                  </label>
                  <Input
                    placeholder="e.g. Aarav Sharma"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    leftIcon={<User className="h-4 w-4" />}
                    className="border-slate-700 bg-slate-900 text-white placeholder-slate-500 focus:border-blue-500"
                    required
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">
                    Student Roll / Registration Number
                  </label>
                  <Input
                    placeholder="e.g. 2026-CS-042"
                    value={rollNumber}
                    onChange={(e) => setRollNumber(e.target.value)}
                    leftIcon={<GraduationCap className="h-4 w-4" />}
                    className="border-slate-700 bg-slate-900 text-white placeholder-slate-500 focus:border-blue-500"
                    required
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">
                    Department / Academic Program
                  </label>
                  <Input
                    placeholder="e.g. Computer Science & Engineering"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="border-slate-700 bg-slate-900 text-white placeholder-slate-500 focus:border-blue-500"
                    required
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">
                    Institutional Email
                  </label>
                  <Input
                    type="email"
                    placeholder="e.g. aarav.sharma@institution.edu"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    leftIcon={<Mail className="h-4 w-4" />}
                    className="border-slate-700 bg-slate-900 text-white placeholder-slate-500 focus:border-blue-500"
                    required
                  />
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  className="w-full bg-blue-600 py-2.5 font-semibold hover:bg-blue-500"
                  isLoading={isLoading}
                >
                  Submit Registration
                </Button>

                <div className="mt-4 text-center text-xs text-slate-400">
                  Already registered?{' '}
                  <Link
                    href="/login"
                    className="font-semibold text-blue-400 hover:underline"
                  >
                    Sign in here
                  </Link>
                </div>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
