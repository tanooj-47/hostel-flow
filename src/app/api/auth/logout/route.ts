import { NextResponse } from 'next/server';
import { shouldUseSecureCookie } from '@/config/env';

export async function POST() {
  const secureCookie = shouldUseSecureCookie();
  const response = NextResponse.json({
    success: true,
    message: 'Logged out successfully',
  });

  // Explicitly delete cookie across all standard cookie clearing mechanisms
  response.cookies.delete('hostelflow_session');
  response.cookies.set('hostelflow_session', '', {
    httpOnly: true,
    secure: secureCookie,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
    expires: new Date(0),
  });

  return response;
}
