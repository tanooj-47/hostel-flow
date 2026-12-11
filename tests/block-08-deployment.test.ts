import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { checkRateLimit } from '@/lib/rate-limit';
import { Logger } from '@/lib/logger';

describe('Block 08 — Dual-Deployment, Security & Reliability', () => {
  const origEnv = { ...process.env };

  beforeEach(() => {
    vi.resetModules();
    process.env = { ...origEnv };
  });

  afterEach(() => {
    process.env = { ...origEnv };
  });

  describe('Cookie security & database identity resolution', () => {
    it('disables Secure cookie in auto mode on http:// LAN URLs and enables it on https://', async () => {
      process.env.DATABASE_URL =
        'postgresql://u:p@localhost:5432/hostelflow_local';
      process.env.APP_URL = 'http://192.168.1.50:3000';
      process.env.COOKIE_SECURE = 'auto';
      let mod = await import('@/config/env');
      expect(mod.shouldUseSecureCookie()).toBe(false);

      vi.resetModules();
      process.env.APP_URL = 'https://app.hostelflow.example';
      mod = await import('@/config/env');
      expect(mod.shouldUseSecureCookie()).toBe(true);
    });

    it('honors explicit COOKIE_SECURE override', async () => {
      process.env.DATABASE_URL =
        'postgresql://u:p@localhost:5432/hostelflow_local';
      process.env.APP_URL = 'http://localhost:3000';
      process.env.COOKIE_SECURE = 'true';
      const mod = await import('@/config/env');
      expect(mod.shouldUseSecureCookie()).toBe(true);
    });

    it('parses expected database name from DATABASE_URL and respects EXPECTED_DATABASE_NAME', async () => {
      process.env.DATABASE_URL =
        'postgresql://u:p@db:5432/hostelflow_prod?sslmode=require';
      delete process.env.EXPECTED_DATABASE_NAME;
      let mod = await import('@/config/env');
      expect(mod.getExpectedDatabaseName()).toBe('hostelflow_prod');

      vi.resetModules();
      process.env.EXPECTED_DATABASE_NAME = 'custom_hostelflow';
      mod = await import('@/config/env');
      expect(mod.getExpectedDatabaseName()).toBe('custom_hostelflow');
    });
  });

  describe('Login rate limiter', () => {
    it('blocks requests above threshold when NODE_ENV is production and RATE_LIMIT_ENABLED is true', () => {
      vi.stubEnv('NODE_ENV', 'production');
      vi.stubEnv('RATE_LIMIT_ENABLED', 'true');
      const key = `test-ip-${Date.now()}`;

      expect(checkRateLimit(key, 2, 60_000).allowed).toBe(true);
      expect(checkRateLimit(key, 2, 60_000).allowed).toBe(true);
      const blocked = checkRateLimit(key, 2, 60_000);
      expect(blocked.allowed).toBe(false);
      expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
      vi.unstubAllEnvs();
    });
  });

  describe('Structured Logger redaction & correlationId', () => {
    it('redacts database_url, connectionString, qrSecret, and x-razorpay-signature', () => {
      const spy = vi.spyOn(console, 'info').mockImplementation(() => {});
      const logger = new Logger('info');
      logger.info('Deployment startup', 'Boot', {
        database_url: 'postgresql://user:supersecret@host/db',
        connectionString: 'secret-conn',
        qrSecret: 'ed25519-private',
        'x-razorpay-signature': 'sig_123',
        deploymentTarget: 'cloud',
      });
      expect(spy).toHaveBeenCalledTimes(1);
      const logged = spy.mock.calls[0][0] as string;
      expect(logged).not.toContain('supersecret');
      expect(logged).not.toContain('secret-conn');
      expect(logged).not.toContain('ed25519-private');
      expect(logged).not.toContain('sig_123');
      expect(logged).toContain('[REDACTED]');
      expect(logged).toContain('cloud');
      spy.mockRestore();
    });
  });

  describe('Database backup/restore safety guards', () => {
    it('refuses to back up or restore protected databases (scout, hostelflow, hostelflow_local)', () => {
      let backupBlocked = false;
      try {
        execFileSync('node', ['scripts/db-backup.mjs', '--db', 'scout'], {
          stdio: 'pipe',
        });
      } catch (err: any) {
        backupBlocked = err.status === 1;
      }
      expect(backupBlocked).toBe(true);

      for (const protectedDb of ['hostelflow_local', 'hostelflow', 'scout']) {
        let restoreBlocked = false;
        try {
          execFileSync(
            'node',
            ['scripts/db-restore.mjs', '--db', protectedDb],
            { stdio: 'pipe' }
          );
        } catch (err: any) {
          restoreBlocked = err.status === 1;
        }
        expect(restoreBlocked).toBe(true);
      }
    });
  });

  describe('Zod 4 schema bounds & record validation', () => {
    it('rejects oversized array payloads and validates string-keyed records under Zod 4', async () => {
      const { z } = await import('zod');
      const bounded = z.object({
        events: z.array(z.string()).max(500),
        policyConfig: z.record(z.string(), z.unknown()).optional(),
      });

      const oversized = bounded.safeParse({
        events: Array.from({ length: 501 }, (_, i) => `evt-${i}`),
      });
      expect(oversized.success).toBe(false);

      const valid = bounded.safeParse({
        events: ['evt-1'],
        policyConfig: { gracePeriodMinutes: 15 },
      });
      expect(valid.success).toBe(true);
    });
  });
});
