import { env } from './env';

export const appConfig = {
  name: 'HostelFlow',
  descriptor: 'Smart Hostel Management Platform',
  tagline: 'Manage. Monitor. Simplify.',
  version: '0.1.0',
  isProduction: env.NODE_ENV === 'production',
  isDevelopment: env.NODE_ENV === 'development',
  isTest: env.NODE_ENV === 'test',
  url: env.APP_URL,
  port: env.PORT,
  logLevel: env.LOG_LEVEL,
} as const;

export type AppConfig = typeof appConfig;
