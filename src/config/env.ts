import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().default(3000),
  APP_URL: z.string().url().default('http://localhost:3000'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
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
          return (
            val !==
            'dev_secret_key_minimum_32_characters_long_for_hostelflow_app'
          );
        }
        return true;
      },
      {
        message:
          'JWT_SECRET must be explicitly configured to a unique production secret when REQUIRE_PROD_SECRETS is enabled in production deployments',
      }
    )
    .default('dev_secret_key_minimum_32_characters_long_for_hostelflow_app'),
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
    PORT: process.env.PORT,
    APP_URL: process.env.APP_URL,
    DATABASE_URL: process.env.DATABASE_URL,
    REDIS_URL: process.env.REDIS_URL,
    JWT_SECRET: process.env.JWT_SECRET,
    LOG_LEVEL: process.env.LOG_LEVEL,
    RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID,
    RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET,
    RAZORPAY_WEBHOOK_SECRET: process.env.RAZORPAY_WEBHOOK_SECRET,
    PAYMENT_GATEWAY_MODE: process.env.PAYMENT_GATEWAY_MODE,
  });

  if (!parsed.success) {
    console.error(
      '❌ Invalid environment configuration:',
      JSON.stringify(parsed.error.format(), null, 2)
    );
    throw new Error('Invalid environment configuration');
  }

  return parsed.data;
}

export const env = validateEnv();
