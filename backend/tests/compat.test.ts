import test from 'node:test';
import assert from 'node:assert/strict';
import { Op } from 'sequelize';
import { buildWhere, createFindOneQuery, createFindQuery } from '../src/db/compat.js';

type Row = Record<string, unknown>;

function matchesWhere(row: Row, where: Record<string | symbol, unknown>): boolean {
  const orClauses = where[Op.or] as Array<Record<string | symbol, unknown>> | undefined;
  if (orClauses && !orClauses.some((clause) => matchesWhere(row, clause))) {
    return false;
  }

  for (const [key, expected] of Object.entries(where)) {
    const actual = row[key];
    if (expected && typeof expected === 'object' && !Array.isArray(expected) && !(expected instanceof Date)) {
      const opRecord = expected as Record<symbol, unknown>;
      if (Op.gte in opRecord && !((actual as Date | number) >= (opRecord[Op.gte] as Date | number))) {
        return false;
      }
      if (Op.ne in opRecord && actual === opRecord[Op.ne]) {
        return false;
      }
      if (Op.in in opRecord && !(opRecord[Op.in] as unknown[]).includes(actual)) {
        return false;
      }
      if (Op.like in opRecord) {
        const needle = String(opRecord[Op.like]).replace(/^%|%$/g, '').toLowerCase();
        if (!String(actual ?? '').toLowerCase().includes(needle)) return false;
      }
    } else if (actual !== expected) {
      return false;
    }
  }
  return true;
}

function createInMemoryModel(seed: Row[]) {
  const rows = seed.map((r) => ({ ...r }));

  const wrapInstance = (row: Row) => ({
    ...row,
    get: () => ({ ...row }),
    save: async () => row,
  });

  return {
    rows,
    async findAll({ where }: { where: Record<string | symbol, unknown> }) {
      return rows.filter((r) => matchesWhere(r, where)).map(wrapInstance);
    },
    async findOne({ where }: { where: Record<string | symbol, unknown> }) {
      const found = rows.find((r) => matchesWhere(r, where));
      return found ? wrapInstance(found) : null;
    },
    async destroy(filter: Record<string, unknown>) {
      const where = buildWhere(filter) as Record<string | symbol, unknown>;
      let removed = 0;
      for (let i = rows.length - 1; i >= 0; i -= 1) {
        if (matchesWhere(rows[i], where)) {
          rows.splice(i, 1);
          removed += 1;
        }
      }
      return removed;
    },
  };
}

test('buildWhere preserves all model column filters and Sequelize operators', () => {
  const since = new Date('2026-01-01T00:00:00Z');
  const where = buildWhere({
    id: 42,
    userId: 7,
    providerId: 3,
    providerType: 'ollama',
    modelId: 'nemotron-mini:4b',
    runtimeType: 'ollama',
    mode: 'quiz',
    email: 'User@Example.COM',
    createdAt: { $gte: since },
    endedAt: { $exists: true },
  }) as Record<string | symbol, unknown>;

  assert.equal(where.id, 42);
  assert.equal(where.userId, 7);
  assert.equal(where.providerId, 3);
  assert.equal(where.providerType, 'ollama');
  assert.equal(where.modelId, 'nemotron-mini:4b');
  assert.equal(where.runtimeType, 'ollama');
  assert.equal(where.mode, 'quiz');
  assert.equal(where.email, 'user@example.com');
  assert.deepEqual(where.createdAt, { [Op.gte]: since });
  assert.deepEqual(where.endedAt, { [Op.ne]: null });

  assert.equal((buildWhere({ id: '1abc', userId: 7 }) as Record<string, unknown>).id, -1);
  assert.equal((buildWhere({ id: Number.NaN, userId: 7 }) as Record<string, unknown>).id, -1);
  assert.equal((buildWhere({ id: '42', userId: 7 }) as Record<string, unknown>).id, 42);
});

test('deleting one record removes only that record and isolates other user records', async () => {
  const studyPlans = createInMemoryModel([
    { id: 1, userId: 10, title: 'User 10 Plan A' },
    { id: 2, userId: 10, title: 'User 10 Plan B' },
    { id: 3, userId: 20, title: 'User 20 Plan A' },
  ]);

  // Cross-user delete attempt must delete 0 rows
  assert.equal(await studyPlans.destroy({ id: 3, userId: 10 }), 0);
  assert.equal(studyPlans.rows.length, 3);

  // Scoped delete removes only id=1 for userId=10
  assert.equal(await studyPlans.destroy({ id: 1, userId: 10 }), 1);
  assert.deepEqual(
    studyPlans.rows.map((r) => r.id),
    [2, 3]
  );

  // Same isolation for ai-providers, presets, and model installations
  const providers = createInMemoryModel([
    { id: 11, userId: 10, providerType: 'ollama' },
    { id: 12, userId: 10, providerType: 'openai-compatible' },
    { id: 13, userId: 20, providerType: 'ollama' },
  ]);
  assert.equal(await providers.destroy({ id: 11, userId: 10 }), 1);
  assert.deepEqual(
    providers.rows.map((r) => r.id),
    [12, 13]
  );

  const presets = createInMemoryModel([
    { id: 101, userId: 10, name: 'Rain' },
    { id: 102, userId: 10, name: 'Forest' },
    { id: 103, userId: 20, name: 'Cosmic' },
  ]);
  assert.equal(await presets.destroy({ id: 101, userId: 10 }), 1);
  assert.deepEqual(
    presets.rows.map((r) => r.id),
    [102, 103]
  );

  const installs = createInMemoryModel([
    { id: 201, userId: 10, modelId: 'qwen2.5:3b' },
    { id: 202, userId: 10, modelId: 'nemotron-mini:4b' },
    { id: 203, userId: 20, modelId: 'nemotron-mini:4b' },
  ]);
  assert.equal(await installs.destroy({ id: 201, userId: 10 }), 1);
  assert.deepEqual(
    installs.rows.map((r) => r.id),
    [202, 203]
  );
});

test('filtering by providerType, mode, and modelId returns exact scoped matches', async () => {
  const providersModel = createInMemoryModel([
    { id: 1, userId: 10, providerType: 'nvidia-nemotron' },
    { id: 2, userId: 10, providerType: 'ollama' },
    { id: 3, userId: 20, providerType: 'ollama' },
  ]);

  const foundProvider = await createFindOneQuery(providersModel as never, {
    id: 2,
    userId: 10,
    providerType: 'ollama',
  });
  assert.equal((foundProvider as unknown as Row | null)?.id, 2);

  const wrongType = await createFindOneQuery(providersModel as never, {
    id: 2,
    userId: 10,
    providerType: 'nvidia-nemotron',
  });
  assert.equal(wrongType, null);

  const studySessionsModel = createInMemoryModel([
    { id: 1, userId: 10, mode: 'notes', topic: 'Biology' },
    { id: 2, userId: 10, mode: 'quiz', topic: 'Physics' },
    { id: 3, userId: 20, mode: 'quiz', topic: 'Chemistry' },
  ]);

  const quizRows = await createFindQuery(studySessionsModel as never, {
    userId: 10,
    mode: 'quiz',
  });
  assert.equal(quizRows.length, 1);
  assert.equal((quizRows[0] as unknown as Row).id, 2);

  const aiModelsModel = createInMemoryModel([
    { id: 1, userId: 10, providerId: 2, modelId: 'qwen2.5:3b' },
    { id: 2, userId: 10, providerId: 2, modelId: 'nemotron-mini:4b' },
    { id: 3, userId: 20, providerId: 3, modelId: 'nemotron-mini:4b' },
  ]);

  const matchedModel = await createFindOneQuery(aiModelsModel as never, {
    userId: 10,
    providerId: 2,
    modelId: 'nemotron-mini:4b',
  });
  assert.equal((matchedModel as unknown as Row | null)?.id, 2);
});
