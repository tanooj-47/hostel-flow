import { describe, it, expect } from 'vitest';
import { prisma } from '@/lib/prisma';
import fs from 'fs';
import path from 'path';

describe('Block 03.2.1 Database Foundation Architecture & Models', () => {
  it('should have Prisma client properly generated with all 11 foundational models', () => {
    // Verify model delegates exist on the generated Prisma Client instance
    expect(prisma.user).toBeDefined();
    expect(prisma.role).toBeDefined();
    expect(prisma.userRole).toBeDefined();
    expect(prisma.student).toBeDefined();
    expect(prisma.staffProfile).toBeDefined();
    expect(prisma.hostel).toBeDefined();
    expect(prisma.hostelBlock).toBeDefined();
    expect(prisma.floor).toBeDefined();
    expect(prisma.room).toBeDefined();
    expect(prisma.bed).toBeDefined();
    expect(prisma.studentAllocation).toBeDefined();
  });

  it('should have generated migration SQL file containing PostgreSQL btree_gist and GiST exclusion constraints', () => {
    const migrationFilePath = path.join(
      process.cwd(),
      'prisma/migrations/20261108212000_init_foundation/migration.sql'
    );
    expect(fs.existsSync(migrationFilePath)).toBe(true);

    const migrationSql = fs.readFileSync(migrationFilePath, 'utf-8');

    // Extension check
    expect(migrationSql).toContain(
      'CREATE EXTENSION IF NOT EXISTS "btree_gist"'
    );
    expect(migrationSql).not.toContain('uuid-ossp');

    // UUID native generation
    expect(migrationSql).toContain('gen_random_uuid()');

    // Concurrency exclusion constraints
    expect(migrationSql).toContain('no_overlapping_bed_allocations');
    expect(migrationSql).toContain('no_overlapping_student_allocations');
    expect(migrationSql).toContain('EXCLUDE USING gist');

    // Role-scope check constraint
    expect(migrationSql).toContain('chk_user_roles_scope');
  });

  it('should validate role scope check logic', () => {
    // Pure logic validation of the scope invariant
    const validateScope = (
      scope: string,
      hostelId: string | null,
      gateId: string | null
    ) => {
      if (scope === 'GLOBAL') return hostelId === null && gateId === null;
      if (scope === 'HOSTEL') return hostelId !== null && gateId === null;
      if (scope === 'GATE') return gateId !== null && hostelId === null;
      return false;
    };

    expect(validateScope('GLOBAL', null, null)).toBe(true);
    expect(validateScope('GLOBAL', 'hostel-123', null)).toBe(false);
    expect(validateScope('HOSTEL', 'hostel-123', null)).toBe(true);
    expect(validateScope('HOSTEL', null, null)).toBe(false);
    expect(validateScope('GATE', null, 'gate-456')).toBe(true);
    expect(validateScope('GATE', 'hostel-123', 'gate-456')).toBe(false);
  });

  it('should validate bed allocation overlap detection logic', () => {
    // Pure logic simulation of daterange overlap [start1, end1] && [start2, end2]
    const hasDateOverlap = (
      startA: string,
      endA: string | null,
      startB: string,
      endB: string | null
    ) => {
      const aStart = new Date(startA).getTime();
      const aEnd = endA ? new Date(endA).getTime() : Infinity;
      const bStart = new Date(startB).getTime();
      const bEnd = endB ? new Date(endB).getTime() : Infinity;

      return aStart <= bEnd && bStart <= aEnd;
    };

    // Active allocations overlapping
    expect(
      hasDateOverlap('2026-08-01', '2026-12-31', '2026-10-01', '2027-05-31')
    ).toBe(true);
    // Non-overlapping sequential allocations
    expect(
      hasDateOverlap('2026-08-01', '2026-12-31', '2027-01-01', '2027-05-31')
    ).toBe(false);
    // Open-ended allocation overlapping with future allocation
    expect(hasDateOverlap('2026-08-01', null, '2026-11-01', '2026-12-31')).toBe(
      true
    );
  });
});
