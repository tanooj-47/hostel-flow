import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { AuthService } from '@/modules/auth/auth.service';
import { formatErrorResponse } from '@/lib/errors';
import { shouldUseSecureCookie } from '@/config/env';
import { checkRateLimit } from '@/lib/rate-limit';

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function POST(request: NextRequest) {
  const secureCookie = shouldUseSecureCookie();
  try {
    const ipAddress =
      request.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
      request.headers.get('x-real-ip') ||
      '127.0.0.1';
    const userAgent = request.headers.get('user-agent') || 'unknown';

    const rateLimit = checkRateLimit(`login:${ipAddress}`, 30, 15 * 60 * 1000);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'RATE_LIMITED',
            message: 'Too many login attempts. Please try again later.',
          },
        },
        {
          status: 429,
          headers: { 'Retry-After': String(rateLimit.retryAfterSeconds) },
        }
      );
    }

    const body = await request.json();
    const parsed = loginSchema.parse(body);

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

    // Set HTTP-only session cookie (Secure when HTTPS / COOKIE_SECURE=true)
    response.cookies.set('hostelflow_session', result.token, {
      httpOnly: true,
      secure: secureCookie,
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
      secure: secureCookie,
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
    });
    return response;
  }
}
