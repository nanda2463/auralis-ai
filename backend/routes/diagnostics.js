import crypto from 'node:crypto';
import express from 'express';
import { QueryTypes } from 'sequelize';
import { sequelize } from '../src/db/connection.js';

const router = express.Router();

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

const REQUIRED_COLUMNS = {
  users: ['id', 'name', 'email', 'password', 'isVerified', 'otpLastSentAt', 'passwordChangedAt'],
  auth_otps: [
    'id',
    'userId',
    'email',
    'purpose',
    'otpHash',
    'resetTokenHash',
    'attempts',
    'expiresAt',
    'consumedAt',
    'invalidatedAt',
  ],
};

const timingSafeSecretMatch = (provided, expected) => {
  const a = crypto.createHash('sha256').update(String(provided)).digest();
  const b = crypto.createHash('sha256').update(String(expected)).digest();
  return crypto.timingSafeEqual(a, b);
};

/**
 * @route   GET /api/diagnostics/database-schema
 * @desc    Temporary read-only production schema check protected by DB_DIAGNOSTICS_SECRET
 * @access  Private (x-diagnostics-secret header)
 */
router.get('/database-schema', async (req, res) => {
  const configuredSecret = process.env.DB_DIAGNOSTICS_SECRET?.trim();
  if (!configuredSecret) {
    return res.status(503).json({
      success: false,
      message: 'Database diagnostics endpoint is not configured.',
    });
  }

  const headerSecret = req.get('x-diagnostics-secret')?.trim() || '';
  if (!headerSecret || !timingSafeSecretMatch(headerSecret, configuredSecret)) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized diagnostics request.',
    });
  }

  try {
    const dbRows = await sequelize.query('SELECT DATABASE() AS dbName', {
      type: QueryTypes.SELECT,
    });
    const connectedDatabase = dbRows?.[0]?.dbName || sequelize.getDatabaseName() || null;

    if (!connectedDatabase) {
      return res.status(503).json({
        success: false,
        message: 'No active database selected on the current connection.',
      });
    }

    const tableRows = await sequelize.query(
      `SELECT TABLE_NAME AS tableName
       FROM information_schema.tables
       WHERE TABLE_SCHEMA = :dbName
       ORDER BY TABLE_NAME`,
      {
        replacements: { dbName: connectedDatabase },
        type: QueryTypes.SELECT,
      }
    );

    const existingSet = new Set(tableRows.map((r) => r.tableName));
    const existingTables = EXPECTED_TABLES.filter((t) => existingSet.has(t));
    const missingTables = EXPECTED_TABLES.filter((t) => !existingSet.has(t));

    const columnRows = await sequelize.query(
      `SELECT TABLE_NAME AS tableName, COLUMN_NAME AS columnName
       FROM information_schema.columns
       WHERE TABLE_SCHEMA = :dbName
         AND TABLE_NAME IN ('users', 'auth_otps')`,
      {
        replacements: { dbName: connectedDatabase },
        type: QueryTypes.SELECT,
      }
    );

    const columnsByTable = new Map();
    for (const row of columnRows) {
      if (!columnsByTable.has(row.tableName)) {
        columnsByTable.set(row.tableName, new Set());
      }
      columnsByTable.get(row.tableName).add(row.columnName);
    }

    const missingRequiredColumns = {};
    for (const [table, requiredCols] of Object.entries(REQUIRED_COLUMNS)) {
      if (!existingSet.has(table)) {
        missingRequiredColumns[table] = [...requiredCols];
        continue;
      }
      const presentCols = columnsByTable.get(table) || new Set();
      missingRequiredColumns[table] = requiredCols.filter((col) => !presentCols.has(col));
    }

    const hasMissingColumns = Object.values(missingRequiredColumns).some(
      (cols) => cols.length > 0
    );
    const schemaReady = missingTables.length === 0 && !hasMissingColumns;

    return res.json({
      success: true,
      data: {
        connectedDatabase,
        totalExpectedTables: EXPECTED_TABLES.length,
        existingTables,
        missingTables,
        missingRequiredColumns,
        schemaReady,
        schemaStatus: schemaReady ? 'ready' : 'incomplete',
      },
    });
  } catch (error) {
    console.error('[diagnostics] Read-only schema check failed:', {
      name: error?.name || 'Error',
      code: error?.parent?.code || error?.code || null,
      message: error?.message || 'Unknown error',
    });
    return res.status(503).json({
      success: false,
      message: 'Unable to inspect database schema.',
    });
  }
});

export default router;
