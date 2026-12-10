#!/usr/bin/env node
/**
 * HostelFlow — Safe PostgreSQL Backup Script
 * Uses pg_dump inside the target Docker container (or host pg_dump) to create
 * a custom-format compressed backup (.dump) with SHA-256 verification.
 *
 * SAFETY: Explicitly refuses to target the separate `scout` database.
 *
 * Usage:
 *   node scripts/db-backup.mjs --container scout-postgis --user hostelflow_admin --db hostelflow
 *   node scripts/db-backup.mjs --container hostelflow-local-postgres --user hostelflow_local_admin --db hostelflow_local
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
const container = args.container || 'scout-postgis';
const dbUser = args.user || 'hostelflow_admin';
const dbName = args.db || 'hostelflow';
const outDir = path.resolve(args.outDir || path.join(process.cwd(), 'backups'));

if (
  dbName.toLowerCase() === 'scout' ||
  dbUser.toLowerCase() === 'scout_admin'
) {
  console.error(
    '❌ SAFETY BLOCK: Refusing to access or back up the separate SCOUT database.'
  );
  process.exit(1);
}

fs.mkdirSync(outDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const outFile = path.join(outDir, `${dbName}_${stamp}.dump`);

console.log(
  `Creating compressed PostgreSQL backup of "${dbName}" from container "${container}"...`
);
const dumpBuffer = execFileSync(
  'docker',
  [
    'exec',
    container,
    'pg_dump',
    '-U',
    dbUser,
    '-d',
    dbName,
    '-Fc',
    '--no-owner',
    '--no-privileges',
  ],
  { maxBuffer: 256 * 1024 * 1024 }
);

fs.writeFileSync(outFile, dumpBuffer);
const sha256 = crypto.createHash('sha256').update(dumpBuffer).digest('hex');
fs.writeFileSync(`${outFile}.sha256`, `${sha256}  ${path.basename(outFile)}\n`);

console.log(`✅ Backup created: ${outFile}`);
console.log(`   Size: ${dumpBuffer.length} bytes | SHA-256: ${sha256}`);
