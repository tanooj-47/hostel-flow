import { NextResponse } from 'next/server';
import { appConfig } from '@/config/app';
import { env, getExpectedDatabaseName } from '@/config/env';
import { prisma } from '@/lib/prisma';

export async function GET() {
  const startTime = Date.now();
  const expectedDb = getExpectedDatabaseName();
  let dbStatus = 'connected';
  let dbLatencyMs = 0;
  let dbError: string | null = null;
  let actualDbName: string | null = null;

  try {
    const dbCheck = await prisma.$queryRaw<
      Array<{ current_database: string }>
    >`SELECT current_database();`;
    dbLatencyMs = Date.now() - startTime;
    actualDbName = dbCheck?.[0]?.current_database ?? null;
    if (!actualDbName || actualDbName !== expectedDb) {
      dbStatus = 'misconfigured';
      dbError = `Database identity mismatch (expected ${expectedDb})`;
    }
  } catch (err: unknown) {
    dbStatus = 'unreachable';
    dbError = err instanceof Error ? err.message : 'Database ping failed';
    dbLatencyMs = Date.now() - startTime;
  }

  const isHealthy = dbStatus === 'connected';
  const statusCode = isHealthy ? 200 : 503;
  const mem = process.memoryUsage();

  return NextResponse.json(
    {
      status: isHealthy ? 'healthy' : 'degraded',
      timestamp: new Date().toISOString(),
      service: appConfig.name,
      version: appConfig.version,
      descriptor: appConfig.descriptor,
      environment: process.env.NODE_ENV,
      deploymentTarget: env.DEPLOYMENT_TARGET,
      uptimeSeconds: Math.floor(process.uptime()),
      memoryUsageMb: {
        rss: Math.round(mem.rss / 1024 / 1024),
        heapUsed: Math.round(mem.heapUsed / 1024 / 1024),
      },
      database: {
        status: dbStatus,
        databaseName: actualDbName,
        latencyMs: dbLatencyMs,
        ...(dbError ? { error: dbError } : {}),
      },
    },
    { status: statusCode }
  );
}
