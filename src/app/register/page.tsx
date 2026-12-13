'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Card, CardContent } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import {
  User,
  Mail,
  GraduationCap,
  CheckCircle2,
  Lock,
  Phone,
} from 'lucide-react';

export default function RegisterPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [rollNumber, setRollNumber] = useState('');
  const [department, setDepartment] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [gender, setGender] = useState('UNSPECIFIED');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (password.length < 8) {
      setErrorMessage('Password must be at least 8 characters long.');
      return;
    }
    if (!/(?=.*[A-Za-z])(?=.*\d)/.test(password)) {
      setErrorMessage(
        'Password must include at least one letter and one number.'
      );
      return;
    }
    if (password !== confirmPassword) {
      setErrorMessage('Passwords do not match. Please re-enter.');
      return;
    }

    setIsLoading(true);

    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName,
          email,
          rollNumber,
          department,
          phoneNumber: phoneNumber || undefined,
          gender,
          password,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        const detail = Array.isArray(data.error?.details)
          ? data.error.details
              .map((d: { message?: string }) => d.message)
              .filter(Boolean)
              .join(' ')
          : '';
        throw new Error(
          detail ||
            data.error?.message ||
            data.message ||
            'Registration failed. Please check your details.'
        );
      }

      setIsSubmitted(true);
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'An unexpected error occurred during registration.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-slate-50 px-4 py-12 sm:px-6 lg:px-8">
      <div className="text-center sm:mx-auto sm:w-full sm:max-w-md">
        <Link href="/" className="inline-block">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-600 text-lg font-extrabold text-white shadow-sm">
            HF
          </div>
        </Link>
        <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">
          Resident Registration
        </h1>
        <p className="mt-1 text-xs text-slate-600">
          Request student account onboarding for institutional hostel
          allocation.
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        <Card className="border-slate-200 bg-white shadow-sm">
          <CardContent className="p-8">
            {isSubmitted ? (
              <div className="py-6 text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                  <CheckCircle2 className="h-8 w-8" />
                </div>
                <h3 className="mt-4 text-lg font-bold text-slate-900">
                  Registration Submitted
                </h3>
                <p className="mt-2 text-xs text-slate-600">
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
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700"
                  >
                    {errorMessage}
                  </div>
                )}
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Full Legal Name
                  </label>
                  <Input
                    placeholder="e.g. Aarav Sharma"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    leftIcon={<User className="h-4 w-4 text-slate-400" />}
                    className="border-slate-300 bg-white text-slate-900 placeholder-slate-400 focus:border-blue-600"
                    required
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Student Roll / Registration Number
                  </label>
                  <Input
                    placeholder="e.g. 2026-CS-042"
                    value={rollNumber}
                    onChange={(e) => setRollNumber(e.target.value)}
                    leftIcon={
                      <GraduationCap className="h-4 w-4 text-slate-400" />
                    }
                    className="border-slate-300 bg-white text-slate-900 placeholder-slate-400 focus:border-blue-600"
                    required
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Department / Academic Program
                  </label>
                  <Input
                    placeholder="e.g. Computer Science & Engineering"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="border-slate-300 bg-white text-slate-900 placeholder-slate-400 focus:border-blue-600"
                    required
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Institutional Email
                  </label>
                  <Input
                    type="email"
                    placeholder="e.g. aarav.sharma@institution.edu"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    leftIcon={<Mail className="h-4 w-4 text-slate-400" />}
                    className="border-slate-300 bg-white text-slate-900 placeholder-slate-400 focus:border-blue-600"
                    required
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Phone Number (Optional)
                    </label>
                    <Input
                      type="tel"
                      placeholder="e.g. +919876543210"
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value)}
                      leftIcon={<Phone className="h-4 w-4 text-slate-400" />}
                      className="border-slate-300 bg-white text-slate-900 placeholder-slate-400 focus:border-blue-600"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Gender
                    </label>
                    <select
                      value={gender}
                      onChange={(e) => setGender(e.target.value)}
                      className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                    >
                      <option value="UNSPECIFIED">Prefer not to say</option>
                      <option value="MALE">Male</option>
                      <option value="FEMALE">Female</option>
                      <option value="OTHER">Other</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Password
                  </label>
                  <Input
                    type="password"
                    placeholder="Minimum 8 chars with letter & number"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    leftIcon={<Lock className="h-4 w-4 text-slate-400" />}
                    className="border-slate-300 bg-white text-slate-900 placeholder-slate-400 focus:border-blue-600"
                    required
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Confirm Password
                  </label>
                  <Input
                    type="password"
                    placeholder="Re-enter your password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    leftIcon={<Lock className="h-4 w-4 text-slate-400" />}
                    className="border-slate-300 bg-white text-slate-900 placeholder-slate-400 focus:border-blue-600"
                    required
                  />
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  className="w-full bg-blue-600 py-2.5 font-semibold text-white hover:bg-blue-700"
                  isLoading={isLoading}
                >
                  Submit Registration
                </Button>

                <div className="mt-4 text-center text-xs text-slate-600">
                  Already registered?{' '}
                  <Link
                    href="/login"
                    className="font-semibold text-blue-600 hover:underline"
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
