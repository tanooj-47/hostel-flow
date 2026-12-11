#!/usr/bin/env node
/**
 * HostelFlow — Safe PostgreSQL Restore & Verification Script
 * Restores a .dump archive into an explicitly named isolated target database
 * after verifying SHA-256 checksum and refusing protected database names.
 *
 * Usage:
 *   node scripts/db-restore.mjs --file backups/local/hostelflow_local_...dump --container hostelflow-local-postgres --user hostelflow_local_admin --db hostelflow_restore_verify
 */
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 2) {
    const k = argv[i]?.replace(/^--/, '');
    const v = argv[i + 1];
    if (k && v) args[k] = v;
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
const dumpFile = args.file ? path.resolve(args.file) : '';
const container = args.container || 'hostelflow-local-postgres';
const dbUser = args.user || 'hostelflow_local_admin';
const targetDb = args.db || '';

if (!targetDb) {
  console.error('❌ Target database name is required via --db <target_db>.');
  process.exit(1);
}

const forbidden = new Set([
  'hostelflow_local',
  'hostelflow',
  'scout',
  'postgres',
  'template0',
  'template1',
]);
if (
  forbidden.has(targetDb.toLowerCase()) ||
  dbUser.toLowerCase() === 'scout_admin'
) {
  console.error(
    `❌ SAFETY BLOCK: Refusing to restore into protected database "${targetDb}".`
  );
  process.exit(1);
}

if (!dumpFile || !fs.existsSync(dumpFile)) {
  console.error('❌ Backup file not found. Pass --file <path-to-dump>.');
  process.exit(1);
}

const shaFile = `${dumpFile}.sha256`;
const buf = fs.readFileSync(dumpFile);
const actualSha = crypto.createHash('sha256').update(buf).digest('hex');
if (fs.existsSync(shaFile)) {
  const expectedSha = fs.readFileSync(shaFile, 'utf8').trim().split(/\s+/)[0];
  if (actualSha !== expectedSha) {
    console.error(
      `❌ Checksum mismatch! Expected ${expectedSha}, got ${actualSha}`
    );
    process.exit(1);
  }
  console.log(`✅ SHA-256 checksum verified: ${actualSha}`);
}

const pgRestoreVersion = execFileSync(
  'docker',
  ['exec', container, 'pg_restore', '--version'],
  { encoding: 'utf8' }
).trim();

const identity = execFileSync(
  'docker',
  [
    'exec',
    container,
    'psql',
    '-U',
    dbUser,
    '-d',
    targetDb,
    '-tAc',
    "SELECT current_database() || ':' || current_user;",
  ],
  { encoding: 'utf8' }
).trim();

if (identity !== `${targetDb}:${dbUser}`) {
  console.error(
    `❌ Target database identity mismatch: expected ${targetDb}:${dbUser}, got ${identity}`
  );
  process.exit(1);
}

console.log(
  `Restoring "${path.basename(dumpFile)}" (${pgRestoreVersion}) into "${targetDb}" on container "${container}"...`
);
execFileSync(
  'docker',
  [
    'exec',
    '-i',
    container,
    'pg_restore',
    '-U',
    dbUser,
    '-d',
    targetDb,
    '--exit-on-error',
    '--no-owner',
    '--no-privileges',
  ],
  { input: buf, stdio: ['pipe', 'inherit', 'inherit'] }
);

const verifyOut = execFileSync(
  'docker',
  [
    'exec',
    container,
    'psql',
    '-U',
    dbUser,
    '-d',
    targetDb,
    '-tAc',
    'SELECT COUNT(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL;',
  ],
  { encoding: 'utf8' }
).trim();

console.log(
  `✅ Restore verified on "${targetDb}": ${verifyOut} applied Prisma migrations present.`
);
