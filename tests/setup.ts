import '@testing-library/jest-dom';

(process.env as Record<string, string | undefined>).NODE_ENV = 'test';
process.env.DATABASE_URL =
  'postgresql://postgres:postgres@localhost:5432/hostelflow_test?schema=public';
process.env.REDIS_URL = 'redis://localhost:6379';
process.env.APP_URL = 'http://localhost:3000';
process.env.PORT = '3000';
process.env.JWT_SECRET =
  'dev_secret_key_minimum_32_characters_long_for_hostelflow_app';
process.env.LOG_LEVEL = 'error';
