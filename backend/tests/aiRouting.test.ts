import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { getCloudConfig } from '../services/aiInitService.js';
import {
  ensureUserAIDefaults,
  serializeProvider,
  testProviderConnection,
  executeRoutedTask,
} from '../services/aiProviderService.js';
import aiProviderRoutes from '../routes/aiProviders.js';
import { sequelize } from '../src/db/connection.js';
import { UserRecord } from '../src/db/schema.js';

test('NVIDIA Cloud defaults, stale local provider demotion, provider switching, and production local rejection', async (t) => {
  const origEnv = {
    NODE_ENV: process.env.NODE_ENV,
    NVIDIA_API_KEY: process.env.NVIDIA_API_KEY,
    NVIDIA_BASE_URL: process.env.NVIDIA_BASE_URL,
    NVIDIA_MODEL: process.env.NVIDIA_MODEL,
    AURALIS_CLOUD_API_KEY: process.env.AURALIS_CLOUD_API_KEY,
    AURALIS_CLOUD_MODEL: process.env.AURALIS_CLOUD_MODEL,
    JWT_SECRET: process.env.JWT_SECRET,
  };
  const origFetch = globalThis.fetch;

  delete process.env.AURALIS_CLOUD_API_KEY;
  delete process.env.AURALIS_CLOUD_MODEL;
  delete process.env.NVIDIA_MODEL;
  delete process.env.NVIDIA_BASE_URL;
  process.env.NODE_ENV = 'production';
  process.env.NVIDIA_API_KEY = 'nvapi-test-cloud-secret-123456';
  process.env.JWT_SECRET = 'test-ai-routing-jwt-secret-32-chars-min';

  t.after(() => {
    mock.restoreAll();
    globalThis.fetch = origFetch;
    for (const [k, v] of Object.entries(origEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  // 1. Default cloud config matches NVIDIA Nemotron requirements
  const cfg = getCloudConfig();
  assert.equal(cfg.apiUrl, 'https://integrate.api.nvidia.com/v1');
  assert.equal(cfg.defaultModel, 'nvidia/nemotron-3-ultra-550b-a55b');

  // 2. serializeProvider marks localhost backend provider as disconnected in production
  const serializedLocal = serializeProvider({
    id: 1,
    name: 'Stale Local Ollama',
    providerType: 'ollama',
    baseUrl: 'http://127.0.0.1:11434',
    executionMode: 'backend',
    isDefault: true,
    status: 'connected', // even if stale DB row said connected
  });
  assert.equal(serializedLocal.status, 'disconnected');
  assert.match(String(serializedLocal.lastError), /unavailable from the deployed backend/i);

  // 3. Stale local default provider is demoted and taskRouting is re-pointed to NVIDIA Cloud
  const byTable = (tableName: string) =>
    Object.values(sequelize.models).find((m) => m.tableName === tableName)!;
  const AIProviderRecord = byTable('ai_providers');
  const AIModelRecord = byTable('ai_models');
  const UserAISettingRecord = byTable('user_ai_settings');
  const AIUsageRecord = byTable('ai_usage_records');

  const providers: Array<Record<string, unknown> & { save: () => Promise<unknown>; get: () => unknown; toJSON: () => unknown }> = [
    {
      id: 10,
      userId: 1,
      name: 'NVIDIA Nemotron (Default Local)',
      providerType: 'nvidia-nemotron',
      baseUrl: 'http://127.0.0.1:11434',
      encryptedApiKey: null,
      executionMode: 'backend',
      isDefault: true,
      status: 'unknown',
      get() { return { ...this }; },
      toJSON() { return { ...this }; },
      async save() { return this; },
    },
  ];
  let providerSeq = 11;
  let userSettings: Record<string, unknown> & { save: () => Promise<unknown>; get: () => unknown } = {
    id: 1,
    userId: 1,
    aiMode: 'auto',
    allowCloudForPrivateDocs: true,
    allowFallback: false,
    dailyRequestLimit: 100,
    requestTimeoutMs: 45000,
    taskRouting: {
      generalAssistant: { providerId: 10, modelId: 'nemotron-mini:4b' },
      studyAssistant: { providerId: 10, modelId: 'nemotron-mini:4b' },
      documentAnalysis: { providerId: 10, modelId: 'nemotron-mini:4b' },
      wellnessJournal: { providerId: 10, modelId: 'nemotron-mini:4b' },
      facialExplanations: { providerId: 10, modelId: 'nemotron-mini:4b' },
    },
    get() { return { ...this }; },
    async save() { return this; },
  };

  mock.method(AIProviderRecord, 'findAll', async () => [...providers]);
  mock.method(AIProviderRecord, 'update', async (data: Record<string, unknown>) => {
    for (const p of providers) Object.assign(p, data);
    return [providers.length];
  });
  mock.method(AIProviderRecord, 'create', async (data: Record<string, unknown>) => {
    const row = {
      id: providerSeq++,
      ...data,
      get() { return { ...this }; },
      toJSON() { return { ...this }; },
      async save() { return this; },
    };
    providers.push(row);
    return row;
  });
  mock.method(AIProviderRecord, 'findOne', async (opts: { where?: { id?: number } }) => {
    return providers.find((p) => Number(p.id) === Number(opts?.where?.id)) || null;
  });
  mock.method(AIModelRecord, 'create', async (data: Record<string, unknown>) => ({
    id: 1,
    ...data,
    get() { return { ...this }; },
    async save() { return this; },
  }));
  mock.method(UserAISettingRecord, 'findOne', async () => userSettings);
  mock.method(AIUsageRecord, 'count', async () => 0);
  mock.method(AIUsageRecord, 'create', async (data: Record<string, unknown>) => ({
    id: 1,
    ...data,
    get() { return { ...this }; },
    async save() { return this; },
  }));

  const ensured = await ensureUserAIDefaults(1);
  assert.equal(ensured.defaultProvider.baseUrl, 'https://integrate.api.nvidia.com/v1');
  assert.equal(ensured.defaultProvider.isDefault, true);
  assert.equal(providers[0].isDefault, false);
  assert.equal(
    (userSettings.taskRouting as Record<string, { providerId: number; modelId: string }>).generalAssistant.providerId,
    ensured.defaultProvider.id
  );
  assert.equal(
    (userSettings.taskRouting as Record<string, { providerId: number; modelId: string }>).generalAssistant.modelId,
    'nvidia/nemotron-3-ultra-550b-a55b'
  );

  // 4. testProviderConnection for nvidia-nemotron cloud hits /models (not /api/tags)
  let probedUrl = '';
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    probedUrl = typeof input === 'string' ? input : input.toString();
    return new Response(JSON.stringify({ data: [{ id: 'nvidia/nemotron-3-ultra-550b-a55b' }] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  const probe = await testProviderConnection({
    providerType: 'nvidia-nemotron',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
  });
  assert.equal(probe.available, true);
  assert.equal(probedUrl, 'https://integrate.api.nvidia.com/v1/models');

  // 5. Local mode pointing to localhost in production fails cleanly with clear message
  const savedKey = process.env.NVIDIA_API_KEY;
  delete process.env.NVIDIA_API_KEY;
  userSettings.aiMode = 'local';
  userSettings.taskRouting = {
    generalAssistant: { providerId: 10, modelId: 'nemotron-mini:4b' },
  };
  await assert.rejects(
    () =>
      executeRoutedTask({
        userId: 1,
        taskKey: 'generalAssistant',
        messages: [{ role: 'user', content: 'Hi' }],
      }),
    (err: Error) => {
      assert.match(err.message, /unavailable from the deployed backend/i);
      return true;
    }
  );
  process.env.NVIDIA_API_KEY = savedKey;

  // 6. PUT /api/ai-providers/:id/default rejects localhost provider in production
  mock.method(UserRecord, 'findByPk', async (id: number) => ({
    id,
    name: 'Tester',
    email: 'tester@example.com',
    isVerified: true,
    passwordChangedAt: null,
    get() { return { ...this }; },
    async save() { return this; },
  }));

  globalThis.fetch = origFetch;
  const app = express();
  app.use(express.json());
  app.use('/api/ai-providers', aiProviderRoutes);
  const server = app.listen(0);
  t.after(() => server.close());

  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const token = jwt.sign({ userId: 1 }, process.env.JWT_SECRET!);
  const defaultRes = await origFetch(`http://127.0.0.1:${addr.port}/api/ai-providers/10/default`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(defaultRes.status, 400);
});
