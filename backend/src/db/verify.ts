import '../config/env.js';

const EXPECTED_TABLES = [
  'users',
  'focus_sessions',
  'focus_mode_sessions',
  'mood_entries',
  'reflections',
  'achievements',
  'sleep_sessions',
  'voice_analyses',
  'study_sessions',
  'study_resources',
  'study_chat_messages',
  'ai_providers',
  'ai_models',
  'user_ai_settings',
  'study_plans',
  'journal_entries',
  'mood_insights',
  'facial_analysis_sessions',
  'user_environment_preferences',
  'environment_presets',
  'device_profiles',
  'local_runtime_installations',
  'model_installations',
  'ai_usage_records',
  'ai_connection_history',
  'auth_otps',
];

async function verifyDatabase() {
  const { sequelize } = await import('./connection.js');

  await sequelize.authenticate();
  const dbName = sequelize.getDatabaseName();
  const [rows] = (await sequelize.query(
    `SELECT TABLE_NAME, ENGINE, TABLE_ROWS
     FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = :dbName
     ORDER BY TABLE_NAME`,
    { replacements: { dbName } }
  )) as [Array<{ TABLE_NAME: string; ENGINE: string; TABLE_ROWS: number }>, unknown];

  const existing = new Set(rows.map((r) => r.TABLE_NAME));
  const missing = EXPECTED_TABLES.filter((t) => !existing.has(t));

  console.log(`Database verified: "${dbName}" | ssl=${process.env.DB_SSL === 'true'} | tables=${rows.length}/${EXPECTED_TABLES.length}`);
  if (missing.length > 0) {
    console.warn(`Missing expected tables (${missing.length}): ${missing.join(', ')}`);
    console.warn('Run `npm run db:migrate` to create missing tables safely.');
  } else {
    console.log(`All ${EXPECTED_TABLES.length} expected InnoDB tables are present.`);
  }

  const requiredColumns: Record<string, string[]> = {
    users: ['id', 'name', 'email', 'password', 'isVerified', 'otpLastSentAt', 'passwordChangedAt'],
    auth_otps: ['id', 'userId', 'email', 'purpose', 'otpHash', 'resetTokenHash', 'attempts', 'expiresAt', 'consumedAt', 'invalidatedAt'],
  };

  const qi = sequelize.getQueryInterface();
  for (const [table, cols] of Object.entries(requiredColumns)) {
    if (!existing.has(table)) continue;
    const desc = await qi.describeTable(table);
    const missingCols = cols.filter((c) => !desc[c]);
    if (missingCols.length > 0) {
      console.warn(`Missing required columns in "${table}": ${missingCols.join(', ')}`);
      console.warn('Run `npm run db:migrate` to add missing columns safely.');
    } else {
      console.log(`Verified required auth columns on "${table}".`);
    }
  }

  await sequelize.close();
}

verifyDatabase().catch((err) => {
  console.error('Database verification failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
