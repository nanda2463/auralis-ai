import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import diagnosticsRoutes from '../routes/diagnostics.js';
import { sequelize } from '../src/db/connection.js';

test('GET /api/diagnostics/database-schema enforces DB_DIAGNOSTICS_SECRET and returns read-only schema status', async (t) => {
  const originalSecret = process.env.DB_DIAGNOSTICS_SECRET;

  const app = express();
  app.use('/api/diagnostics', diagnosticsRoutes);
  const server = app.listen(0);

  t.after(() => {
    server.close();
    mock.restoreAll();
    if (originalSecret === undefined) {
      delete process.env.DB_DIAGNOSTICS_SECRET;
    } else {
      process.env.DB_DIAGNOSTICS_SECRET = originalSecret;
    }
  });

  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const url = `http://127.0.0.1:${addr.port}/api/diagnostics/database-schema`;

  // 1. Reject when DB_DIAGNOSTICS_SECRET is not configured
  delete process.env.DB_DIAGNOSTICS_SECRET;
  const unconfiguredRes = await fetch(url);
  assert.equal(unconfiguredRes.status, 503);

  // 2. Reject missing or wrong x-diagnostics-secret header
  process.env.DB_DIAGNOSTICS_SECRET = 'test-diag-secret-value';
  const missingHeaderRes = await fetch(url);
  assert.equal(missingHeaderRes.status, 401);

  const wrongHeaderRes = await fetch(url, {
    headers: { 'x-diagnostics-secret': 'wrong-secret' },
  });
  assert.equal(wrongHeaderRes.status, 401);

  // 3. Valid secret executes read-only SELECT queries and reports missing tables/columns
  mock.method(sequelize, 'query', async (sql: string) => {
    if (sql.includes('SELECT DATABASE()')) {
      return [{ dbName: 'test' }];
    }
    if (sql.includes('information_schema.tables')) {
      return [{ tableName: 'users' }];
    }
    if (sql.includes('information_schema.columns')) {
      return [
        { tableName: 'users', columnName: 'id' },
        { tableName: 'users', columnName: 'name' },
        { tableName: 'users', columnName: 'email' },
        { tableName: 'users', columnName: 'password' },
      ];
    }
    return [];
  });

  const okRes = await fetch(url, {
    headers: { 'x-diagnostics-secret': 'test-diag-secret-value' },
  });
  assert.equal(okRes.status, 200);
  const body = (await okRes.json()) as {
    success: boolean;
    data: {
      connectedDatabase: string;
      totalExpectedTables: number;
      existingTables: string[];
      missingTables: string[];
      missingRequiredColumns: { users: string[]; auth_otps: string[] };
      schemaReady: boolean;
      schemaStatus: string;
    };
  };

  assert.equal(body.success, true);
  assert.equal(body.data.connectedDatabase, 'test');
  assert.equal(body.data.totalExpectedTables, 26);
  assert.deepEqual(body.data.existingTables, ['users']);
  assert.equal(body.data.missingTables.length, 25);
  assert.ok(body.data.missingTables.includes('auth_otps'));
  assert.deepEqual(body.data.missingRequiredColumns.users, [
    'isVerified',
    'otpLastSentAt',
    'passwordChangedAt',
  ]);
  assert.equal(body.data.missingRequiredColumns.auth_otps.length, 10);
  assert.equal(body.data.schemaReady, false);
  assert.equal(body.data.schemaStatus, 'incomplete');
});
