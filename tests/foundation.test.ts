import { describe, it, expect } from 'vitest';
import { appConfig } from '@/config/app';
import { AppError } from '@/lib/errors';

describe('HostelFlow Core Foundation', () => {
  it('should have proper app configuration metadata', () => {
    expect(appConfig.name).toBe('HostelFlow');
    expect(appConfig.descriptor).toBe('Smart Hostel Management Platform');
    expect(appConfig.tagline).toBe('Manage. Monitor. Simplify.');
    expect(appConfig.version).toBe('0.1.0');
  });

  it('should handle AppError creation and status codes properly', () => {
    const error = AppError.notFound('Student record not found');
    expect(error.code).toBe('NOT_FOUND');
    expect(error.statusCode).toBe(404);
    expect(error.message).toBe('Student record not found');
  });
});
