import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { AuthService } from '@/modules/auth/auth.service';
import { formatErrorResponse } from '@/lib/errors';

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = loginSchema.parse(body);

    const ipAddress =
      request.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
      request.ip ||
      '127.0.0.1';
    const userAgent = request.headers.get('user-agent') || 'unknown';

    const result = await AuthService.login({
      email: parsed.email,
      password: parsed.password,
      ipAddress,
      userAgent,
    });

    const response = NextResponse.json({
      success: true,
      data: result,
    });

    // Set secure HTTP-only cookie
    response.cookies.set('hostelflow_session', result.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 86400, // 24 hours
    });

    return response;
  } catch (error) {
    const { statusCode, body } = formatErrorResponse(error);
    const response = NextResponse.json(body, { status: statusCode });
    // Prevent partial or stale session cookies on authentication failure
    response.cookies.set('hostelflow_session', '', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
    });
    return response;
  }
}
