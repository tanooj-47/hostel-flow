import { Prisma } from '@prisma/client';

/**
 * Standard lock categories for student-level operations.
 * Using unified namespaces to guarantee compatible lock ordering and serialization
 * across student-scoped mutations.
 */
export const STUDENT_LOCK_DOMAINS = {
  ALLOCATION_REDEMPTION: 'student_allocation_redemption_',
  REIMBURSEMENT_CLAIM: 'reimbursement_',
} as const;

/**
 * Centralized Manager for PostgreSQL Transaction-Scoped Advisory Locks.
 *
 * To prevent race conditions and maintain strict isolation:
 * - All operations mutating student room allocations, activating transfers, or recording meal redemptions
 *   must acquire a 64-bit transaction-scoped advisory lock using `hashtextextended`.
 * - The lock is automatically held until the encompassing database transaction commits or rolls back.
 * - The 64-bit hash (`int8`) virtually eliminates collision space compared to 32-bit hashes,
 *   ensuring unrelated students are never serialized.
 */
export class StudentLockManager {
  /**
   * Generates a parameterized SQL query to acquire a transaction-level 64-bit advisory lock
   * on a student's domain context using PostgreSQL's `hashtextextended(text, bigint)`.
   *
   * @param studentId The UUID string of the student.
   * @param domainPrefix Optional domain prefix; defaults to unified student allocation & redemption domain.
   */
  static getAdvisoryLockSql(
    studentId: string,
    domainPrefix: string = STUDENT_LOCK_DOMAINS.ALLOCATION_REDEMPTION
  ): Prisma.Sql {
    const lockKey = `${domainPrefix}${studentId}`;
    return Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0::bigint))::text`;
  }

  /**
   * Acquires the transaction-scoped advisory lock for a student within a Prisma interactive transaction.
   * Uses `$queryRaw` to properly execute the SELECT query returning rows.
   *
   * @param tx The Prisma transactional client.
   * @param studentId The student UUID.
   * @param domainPrefix Optional domain prefix; defaults to unified student allocation & redemption domain.
   */
  static async acquireStudentLock(
    tx: Prisma.TransactionClient,
    studentId: string,
    domainPrefix: string = STUDENT_LOCK_DOMAINS.ALLOCATION_REDEMPTION
  ): Promise<void> {
    await tx.$queryRaw<unknown[]>(
      this.getAdvisoryLockSql(studentId, domainPrefix)
    );
  }
}
