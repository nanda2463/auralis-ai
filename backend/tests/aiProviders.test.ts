import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import aiProviderRoutes from '../routes/aiProviders.js';
import { sequelize } from '../src/db/connection.js';
import { UserRecord } from '../src/db/schema.js';

test('AI providers routes validate inputs, mask API keys, and report accurate connection status', async (t) => {
  const originalJwt = process.env.JWT_SECRET;
  const originalCredSecret = process.env.AI_CREDENTIAL_SECRET;
  const originalFetch = globalThis.fetch;

  process.env.JWT_SECRET = 'test-ai-providers-jwt-secret-32-chars';
  process.env.AI_CREDENTIAL_SECRET = 'test-ai-providers-cred-secret-32-chars';

  const savedProviders: Array<Record<string, unknown>> = [];
  const savedModels: Array<Record<string, unknown>> = [];
  let providerSeq = 1;
  let modelSeq = 1;
  let mockFetchMode: 'ok' | 'fail' = 'ok';

  mock.method(UserRecord, 'findByPk', async (id: number) => ({
    id,
    name: 'Test User',
    email: 'tester@example.com',
    isVerified: true,
    passwordChangedAt: null,
    get() {
      return { ...this };
    },
    async save() {
      return this;
    },
  }));

  mock.method(sequelize, 'transaction', async (run: (tx: object) => Promise<unknown>) => run({}));
  const AIProviderRecord = sequelize.models.AIProviderRecord;
  const AIModelRecord = sequelize.models.AIModelRecord;
  const UserAISettingRecord = sequelize.models.UserAISettingRecord;

  mock.method(AIProviderRecord, 'findAll', async () => savedProviders);
  mock.method(UserAISettingRecord, 'findOne', async () => null);
  mock.method(UserAISettingRecord, 'create', async (data: Record<string, unknown>) => ({
    ...data,
    get() {
      return { ...this };
    },
    async save() {
      return this;
    },
  }));
  mock.method(AIProviderRecord, 'update', async () => [1]);
  mock.method(AIProviderRecord, 'create', async (data: Record<string, unknown>) => {
    const row = {
      id: providerSeq++,
      ...data,
      createdAt: new Date(),
      get() {
        return { ...this };
      },
      toJSON() {
        return { ...this };
      },
      async save() {
        return this;
      },
    };
    savedProviders.push(row);
    return row;
  });

  mock.method(AIModelRecord, 'create', async (data: Record<string, unknown>) => {
    const row = {
      id: modelSeq++,
      ...data,
      get() {
        return { ...this };
      },
      async save() {
        return this;
      },
    };
    savedModels.push(row);
    return row;
  });

  const realFetch = globalThis.fetch;
  let serverPort = 0;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (serverPort && urlStr.startsWith(`http://127.0.0.1:${serverPort}`)) {
      return realFetch(input, init);
    }
    if (mockFetchMode === 'fail') {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
    }
    return new Response(JSON.stringify(urlStr.endsWith('/models')
      ? { data: [{ id: 'gpt-4o-mini' }] }
      : { choices: [{ message: { content: 'OK' } }] }
    ), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  const app = express();
  app.use(express.json());
  app.use('/api/ai-providers', aiProviderRoutes);
  const server = app.listen(0);

  t.after(() => {
    server.close();
    mock.restoreAll();
    globalThis.fetch = originalFetch;
    if (originalJwt === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalJwt;
    if (originalCredSecret === undefined) delete process.env.AI_CREDENTIAL_SECRET;
    else process.env.AI_CREDENTIAL_SECRET = originalCredSecret;
  });

  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  serverPort = addr.port;
  const baseUrl = `http://127.0.0.1:${addr.port}/api/ai-providers`;
  const token = jwt.sign({ userId: 1 }, process.env.JWT_SECRET);
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };

  // 1. Validation rejections
  const shortNameRes = await fetch(baseUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({ name: 'A', providerType: 'custom', baseUrl: 'https://api.example.com' }),
  });
  assert.equal(shortNameRes.status, 400);

  const missingKeyRes = await fetch(baseUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      name: 'OpenAI',
      providerType: 'openai-compatible',
      baseUrl: 'https://api.openai.com',
      apiKey: '',
    }),
  });
  assert.equal(missingKeyRes.status, 400);

  const ssrfRes = await fetch(baseUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      name: 'Metadata',
      providerType: 'custom',
      baseUrl: 'http://169.254.169.254',
    }),
  });
  assert.equal(ssrfRes.status, 400);

  // 2. Successful provider validation -> status='connected' and maskedApiKey (never plaintext)
  mockFetchMode = 'ok';
  const okRes = await fetch(baseUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      name: 'OpenAI Cloud',
      providerType: 'openai-compatible',
      baseUrl: 'https://api.openai.com',
      apiKey: 'sk-test-secret-1234567890',
      executionMode: 'backend',
      manualModelId: 'gpt-4o-mini',
    }),
  });
  assert.equal(okRes.status, 201);
  const okBody = (await okRes.json()) as {
    data: {
      provider: { status: string; hasApiKey: boolean; maskedApiKey: string; encryptedApiKey?: string };
      probe: { available: boolean };
    };
  };
  assert.equal(okBody.data.probe.available, true);
  assert.equal(okBody.data.provider.status, 'connected');
  assert.equal(okBody.data.provider.hasApiKey, true);
  assert.ok(!JSON.stringify(okBody).includes('sk-test-secret-1234567890'));
  assert.equal(okBody.data.provider.encryptedApiKey, undefined);
  assert.equal(okBody.data.provider.maskedApiKey, '••••••••');

  // 3. Failed probe -> status='disconnected' (never falsely claimed connected)
  mockFetchMode = 'fail';
  const failProbeSave = await fetch(baseUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      name: 'Broken Cloud',
      providerType: 'openai-compatible',
      baseUrl: 'https://api.openai.com',
      apiKey: 'sk-invalid-key-9999',
      executionMode: 'backend',
    }),
  });
  assert.equal(failProbeSave.status, 201);
  const failBody = (await failProbeSave.json()) as {
    data: { provider: { status: string }; probe: { available: boolean } };
  };
  assert.equal(failBody.data.probe.available, false);
  assert.equal(failBody.data.provider.status, 'disconnected');
});
