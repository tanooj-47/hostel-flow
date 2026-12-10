const { PrismaClient } = require('@prisma/client');

async function main() {
  const prisma = new PrismaClient();
  try {
    const dbInfo =
      await prisma.$queryRaw`SELECT current_database() as db_name, current_user as db_user, version() as pg_version;`;
    console.log('Database Name:', dbInfo[0].db_name);
    console.log('Database User:', dbInfo[0].db_user);
    console.log(
      'PostgreSQL Version:',
      dbInfo[0].pg_version.split(' ')[0],
      dbInfo[0].pg_version.split(' ')[1]
    );

    if (dbInfo[0].db_name !== 'hostelflow') {
      console.error('FATAL ERROR: Target database is NOT hostelflow!');
      process.exit(1);
    }

    const extensions =
      await prisma.$queryRaw`SELECT extname, extversion FROM pg_extension ORDER BY extname;`;
    console.log('\nInstalled Extensions:');
    extensions.forEach((e) => console.log(`- ${e.extname} (${e.extversion})`));

    const migrations =
      await prisma.$queryRaw`SELECT migration_name, finished_at, rolled_back_at FROM _prisma_migrations ORDER BY started_at;`;
    console.log(`\nApplied Migrations (${migrations.length}):`);
    migrations.forEach((m) =>
      console.log(
        `- ${m.migration_name} (finished: ${m.finished_at ? 'YES' : 'NO'}, rolled_back: ${m.rolled_back_at ? 'YES' : 'NO'})`
      )
    );

    // Custom Triggers
    const triggers = await prisma.$queryRaw`
      SELECT event_object_table, trigger_name, event_manipulation, action_statement, action_timing
      FROM information_schema.triggers
      WHERE trigger_schema = 'public'
      ORDER BY event_object_table, trigger_name;
    `;
    console.log(`\nCustom Triggers (${triggers.length}):`);
    triggers.forEach((t) =>
      console.log(
        `- [${t.event_object_table}] ${t.trigger_name} (${t.action_timing} ${t.event_manipulation})`
      )
    );

    // Custom Triggers from pg_trigger
    const pgTriggers = await prisma.$queryRaw`
      SELECT c.relname as table_name, tg.tgname as trigger_name, tg.tgtype
      FROM pg_trigger tg
      JOIN pg_class c ON tg.tgrelid = c.oid
      JOIN pg_namespace n ON c.relnamespace = n.oid
      WHERE n.nspname = 'public' AND NOT tg.tgisinternal
      ORDER BY c.relname, tg.tgname;
    `;
    console.log(`\nPostgreSQL User Triggers (${pgTriggers.length}):`);
    pgTriggers.forEach((t) =>
      console.log(`- Table ${t.table_name}: ${t.trigger_name}`)
    );

    // Custom Exclusion Constraints
    const exclusions = await prisma.$queryRaw`
      SELECT conname, conrelid::regclass::text as table_name, pg_get_constraintdef(oid) as def
      FROM pg_constraint
      WHERE contype = 'x';
    `;
    console.log(`\nExclusion Constraints (${exclusions.length}):`);
    exclusions.forEach((e) =>
      console.log(`- Table ${e.table_name}: ${e.conname} -> ${e.def}`)
    );

    // Check Constraints
    const checks = await prisma.$queryRaw`
      SELECT conname, conrelid::regclass::text as table_name, pg_get_constraintdef(oid) as def
      FROM pg_constraint
      WHERE contype = 'c' AND conrelid::regclass::text NOT LIKE 'pg_%' AND conrelid::regclass::text NOT LIKE '_prisma%';
    `;
    console.log(`\nCheck Constraints (${checks.length}):`);
    checks.forEach((c) =>
      console.log(`- Table ${c.table_name}: ${c.conname} -> ${c.def}`)
    );
  } catch (err) {
    console.error('Database connection error:', err.message);
  } finally {
    await prisma.$disconnect();
  }
}

main();
