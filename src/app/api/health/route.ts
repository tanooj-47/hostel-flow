import { NextResponse } from 'next/server';
import { appConfig } from '@/config/app';
import { prisma } from '@/lib/prisma';

export async function GET() {
  const startTime = Date.now();
  let dbStatus = 'connected';
  let dbLatencyMs = 0;
  let dbError: string | null = null;

  try {
    const dbCheck = await prisma.$queryRaw<
      Array<{ current_database: string }>
    >`SELECT current_database();`;
    dbLatencyMs = Date.now() - startTime;
    if (
      !dbCheck ||
      dbCheck.length === 0 ||
      dbCheck[0].current_database !== 'hostelflow'
    ) {
      dbStatus = 'misconfigured';
      dbError = 'Database identity mismatch';
    }
  } catch (err: unknown) {
    dbStatus = 'unreachable';
    dbError = err instanceof Error ? err.message : 'Database ping failed';
    dbLatencyMs = Date.now() - startTime;
  }

  const isHealthy = dbStatus === 'connected';
  const statusCode = isHealthy ? 200 : 503;

  return NextResponse.json(
    {
      status: isHealthy ? 'healthy' : 'degraded',
      timestamp: new Date().toISOString(),
      service: appConfig.name,
      version: appConfig.version,
      descriptor: appConfig.descriptor,
      environment: process.env.NODE_ENV,
      database: {
        status: dbStatus,
        latencyMs: dbLatencyMs,
        ...(dbError ? { error: dbError } : {}),
      },
    },
    { status: statusCode }
  );
}
