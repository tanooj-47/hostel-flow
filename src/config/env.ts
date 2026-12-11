import { z } from 'zod';

const PLACEHOLDER_SECRETS = new Set([
  'dev_secret_key_minimum_32_characters_long_for_hostelflow_app',
  'development_jwt_secret_must_be_at_least_32_characters_long',
  'REPLACE_WITH_OPENSSL_RAND_BASE64_32',
]);

const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  DEPLOYMENT_TARGET: z.enum(['local', 'staging', 'cloud']).default('local'),
  PORT: z.coerce.number().default(3000),
  APP_URL: z.string().url().default('http://localhost:3000'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  EXPECTED_DATABASE_NAME: z.string().optional(),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  JWT_SECRET: z
    .string()
    .min(32, 'JWT_SECRET must be at least 32 characters long')
    .refine(
      (val) => {
        if (
          process.env.NODE_ENV === 'production' &&
          process.env.REQUIRE_PROD_SECRETS === 'true'
        ) {
          return !PLACEHOLDER_SECRETS.has(val);
        }
        return true;
      },
      {
        message:
          'JWT_SECRET must be explicitly configured to a unique production secret when REQUIRE_PROD_SECRETS is enabled in production deployments',
      }
    )
    .default('dev_secret_key_minimum_32_characters_long_for_hostelflow_app'),
  COOKIE_SECURE: z.enum(['true', 'false', 'auto']).default('auto'),
  ENABLE_HSTS: z.enum(['true', 'false', 'auto']).default('auto'),
  TRUST_PROXY: z.enum(['true', 'false']).default('false'),
  RATE_LIMIT_ENABLED: z.enum(['true', 'false']).default('true'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  RAZORPAY_KEY_ID: z.string().optional().default(''),
  RAZORPAY_KEY_SECRET: z.string().optional().default(''),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional().default(''),
  PAYMENT_GATEWAY_MODE: z.enum(['test', 'live']).default('test'),
});

export type Env = z.infer<typeof envSchema>;

function validateEnv(): Env {
  const parsed = envSchema.safeParse({
    NODE_ENV: process.env.NODE_ENV,
    DEPLOYMENT_TARGET: process.env.DEPLOYMENT_TARGET,
    PORT: process.env.PORT,
    APP_URL: process.env.APP_URL,
    DATABASE_URL: process.env.DATABASE_URL,
    EXPECTED_DATABASE_NAME: process.env.EXPECTED_DATABASE_NAME,
    REDIS_URL: process.env.REDIS_URL,
    JWT_SECRET: process.env.JWT_SECRET,
    COOKIE_SECURE: process.env.COOKIE_SECURE,
    ENABLE_HSTS: process.env.ENABLE_HSTS,
    TRUST_PROXY: process.env.TRUST_PROXY,
    RATE_LIMIT_ENABLED: process.env.RATE_LIMIT_ENABLED,
    LOG_LEVEL: process.env.LOG_LEVEL,
    RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID,
    RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET,
    RAZORPAY_WEBHOOK_SECRET: process.env.RAZORPAY_WEBHOOK_SECRET,
    PAYMENT_GATEWAY_MODE: process.env.PAYMENT_GATEWAY_MODE,
  });

  if (!parsed.success) {
    console.error(
      '❌ Invalid environment configuration:',
      JSON.stringify(z.treeifyError(parsed.error), null, 2)
    );
    throw new Error('Invalid environment configuration');
  }

  return parsed.data;
}

export const env = validateEnv();

/**
 * Resolves whether session cookies should carry the `Secure` attribute.
 * - Explicit COOKIE_SECURE="true" / "false" overrides auto-detection.
 * - In "auto" mode: enabled when APP_URL uses https:// (cloud/TLS LAN),
 *   disabled on plain http:// (local LAN deployment without TLS).
 */
export function shouldUseSecureCookie(): boolean {
  if (env.COOKIE_SECURE === 'true') return true;
  if (env.COOKIE_SECURE === 'false') return false;
  return env.APP_URL.startsWith('https://');
}

/**
 * Extracts the expected PostgreSQL database name from EXPECTED_DATABASE_NAME
 * or DATABASE_URL pathname, defaulting to "hostelflow".
 */
export function getExpectedDatabaseName(): string {
  if (env.EXPECTED_DATABASE_NAME?.trim()) {
    return env.EXPECTED_DATABASE_NAME.trim();
  }
  try {
    const parsedUrl = new URL(env.DATABASE_URL);
    const dbName = parsedUrl.pathname.replace(/^\/+/, '').trim();
    if (dbName) return dbName;
  } catch {
    // Fallback below if DATABASE_URL is non-standard
  }
  return 'hostelflow';
}
