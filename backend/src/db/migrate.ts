import '../config/env.js';
import { DataTypes, type ModelAttributeColumnOptions } from 'sequelize';

interface ColumnSpec {
  table: string;
  column: string;
  spec: ModelAttributeColumnOptions;
}

const BYOK_COLUMN: ColumnSpec = {
  table: 'ai_providers',
  column: 'verifiedModelId',
  spec: { type: DataTypes.STRING(180), allowNull: true },
};

const ADDITIVE_COLUMNS: ColumnSpec[] = [
  { table: 'user_ai_settings', column: 'aiMode', spec: { type: DataTypes.STRING(16), allowNull: false, defaultValue: 'auto' } },
  { table: 'user_ai_settings', column: 'allowCloudForPrivateDocs', spec: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false } },
  { table: 'user_ai_settings', column: 'onboardingCompleted', spec: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false } },
  { table: 'user_ai_settings', column: 'dailyRequestLimit', spec: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 100 } },
  { table: 'users', column: 'isVerified', spec: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true } },
  { table: 'users', column: 'otp', spec: { type: DataTypes.STRING(6), allowNull: true } },
  { table: 'users', column: 'otpExpires', spec: { type: DataTypes.DATE, allowNull: true } },
  { table: 'users', column: 'otpLastSentAt', spec: { type: DataTypes.DATE, allowNull: true } },
  { table: 'users', column: 'passwordChangedAt', spec: { type: DataTypes.DATE, allowNull: true } },
  { table: 'mood_entries', column: 'aiAnalysis', spec: { type: DataTypes.TEXT('long'), allowNull: true } },
  { table: 'mood_entries', column: 'source', spec: { type: DataTypes.STRING(50), allowNull: true, defaultValue: 'ai_detection' } },
  { table: 'mood_entries', column: 'confidence', spec: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true, defaultValue: 75 } },
  { table: 'mood_entries', column: 'userFeedback', spec: { type: DataTypes.STRING(50), allowNull: true, defaultValue: 'pending' } },
  { table: 'mood_entries', column: 'userCorrectedMood', spec: { type: DataTypes.STRING(50), allowNull: true } },
  { table: 'mood_entries', column: 'feedbackNotes', spec: { type: DataTypes.TEXT, allowNull: true } },
];

async function runMigration() {
  const { sequelize } = await import('./connection.js');
  if (process.argv.includes('--byok-only')) {
    try {
      await sequelize.authenticate();
      const qi = sequelize.getQueryInterface();
      const { table, column, spec } = BYOK_COLUMN;
      const before = await qi.describeTable(table);
      if (!before[column]) await qi.addColumn(table, column, spec);
      const after = (await qi.describeTable(table))[column];
      if (!after?.allowNull || !/^varchar\(180\)$/i.test(after.type)) {
        throw new Error('Expected ai_providers.verifiedModelId to be nullable VARCHAR(180).');
      }
      console.log('Verified ai_providers.verifiedModelId is nullable VARCHAR(180).');
    } finally {
      await sequelize.close();
    }
    return;
  }
  await import('./schema.js');

  console.log(`Connecting to MySQL database "${sequelize.getDatabaseName()}" (ssl=${process.env.DB_SSL === 'true'})...`);
  await sequelize.authenticate();

  // 1. Safe create-if-missing across all registered Sequelize models (never drops or alters existing columns/indexes)
  await sequelize.sync({ alter: false });
  console.log('Verified all base Sequelize tables exist (CREATE TABLE IF NOT EXISTS).');

  // 2. Additive-only column checks (idempotent, never creates duplicate indexes)
  const qi = sequelize.getQueryInterface();
  let added = 0;
  for (const item of [BYOK_COLUMN, ...ADDITIVE_COLUMNS]) {
    try {
      const desc = await qi.describeTable(item.table);
      if (!desc[item.column]) {
        await qi.addColumn(item.table, item.column, item.spec);
        console.log(`Added missing column ${item.table}.${item.column}`);
        added += 1;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`Skipped ${item.table}.${item.column}: ${msg}`);
    }
  }

  // 3. Expand legacy ai_providers.providerType ENUM to VARCHAR(50) safely (never drops data)
  try {
    const aiProvDesc = await qi.describeTable('ai_providers');
    if (aiProvDesc.providerType && /^enum/i.test(String(aiProvDesc.providerType.type || ''))) {
      await qi.changeColumn('ai_providers', 'providerType', {
        type: DataTypes.STRING(50),
        allowNull: false,
        defaultValue: 'nvidia-nemotron',
      });
      console.log('Expanded ai_providers.providerType to VARCHAR(50) for multi-provider support.');
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`Skipped ai_providers.providerType expansion: ${msg}`);
  }

  console.log(`Migration complete cleanly (additive columns added: ${added}).`);
  await sequelize.close();
}

runMigration().catch((err) => {
  console.error('Migration failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
