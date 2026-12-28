import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import aiProviderRoutes from '../routes/aiProviders.js';
import { executeRoutedTask } from '../services/aiProviderService.js';
import { getLlmStatus } from '../services/llmService.js';
import { sequelize } from '../src/db/connection.js';
import { UserRecord } from '../src/db/schema.js';

test('BYOK ignores global credentials and enforces multi-user isolation', async (t) => {
  const origEnv = {
    NODE_ENV: process.env.NODE_ENV,
    NVIDIA_API_KEY: process.env.NVIDIA_API_KEY,
    AURALIS_CLOUD_API_KEY: process.env.AURALIS_CLOUD_API_KEY,
    AI_CREDENTIAL_SECRET: process.env.AI_CREDENTIAL_SECRET,
    JWT_SECRET: process.env.JWT_SECRET,
  };
  const origFetch = globalThis.fetch;

  // Legacy global keys must remain unused, even when deployed.
  process.env.NVIDIA_API_KEY = 'unused-nvidia-environment-test-key';
  process.env.AURALIS_CLOUD_API_KEY = 'unused-managed-environment-test-key';
  process.env.NODE_ENV = 'production';
  process.env.AI_CREDENTIAL_SECRET = 'dedicated-byok-aes-secret-32-chars-min';
  process.env.JWT_SECRET = 'separate-jwt-signing-secret-32-chars-min';

  const providers: Array<Record<string, unknown> & { save: () => Promise<unknown>; get: () => unknown; toJSON: () => unknown }> = [];
  const models: Array<Record<string, unknown> & { get: () => unknown }> = [];
  const settingsByUser = new Map<number, Record<string, unknown> & { save: () => Promise<unknown>; get: () => unknown }>();
  let provSeq = 1;
  let modelSeq = 1;

  // This suite stubs the ORM. The database suite verifies actual rollback.
  mock.method(sequelize, 'transaction', async (run: (tx: object) => Promise<unknown>) => run({}));
  const byTable = (tableName: string) =>
    Object.values(sequelize.models).find((m) => m.tableName === tableName)!;
  const AIProviderRecord = byTable('ai_providers');
  const AIModelRecord = byTable('ai_models');
  const UserAISettingRecord = byTable('user_ai_settings');
  const AIUsageRecord = byTable('ai_usage_records');

  mock.method(UserRecord, 'findByPk', async (id: number) => ({
    id,
    name: `User ${id}`,
    email: `user${id}@example.com`,
    isVerified: true,
    passwordChangedAt: null,
    get() { return { ...this }; },
    async save() { return this; },
  }));

  mock.method(AIProviderRecord, 'findAll', async (opts: { where?: { userId?: number } }) => {
    const uid = Number(opts?.where?.userId);
    return providers.filter((p) => Number(p.userId) === uid);
  });

  mock.method(AIProviderRecord, 'findOne', async (opts: { where?: { id?: number; userId?: number } }) => {
    const where = opts?.where || {};
    return (
      providers.find((p) => {
        if (where.id !== undefined && Number(p.id) !== Number(where.id)) return false;
        if (where.userId !== undefined && Number(p.userId) !== Number(where.userId)) return false;
        return true;
      }) || null
    );
  });

  mock.method(AIProviderRecord, 'update', async (data: Record<string, unknown>, opts: { where?: { userId?: number } }) => {
    const uid = Number(opts?.where?.userId);
    const id = opts?.where && Reflect.get(opts.where, 'id');
    for (const p of providers) {
      if (uid && Number(p.userId) !== uid) continue;
      if (typeof id === 'number' && p.id !== id) continue;
      if (id && typeof id === 'object' && Object.getOwnPropertySymbols(id).some((op) => p.id === id[op])) continue;
      Object.assign(p, data);
    }
    return [1];
  });

  mock.method(AIProviderRecord, 'create', async (data: Record<string, unknown>) => {
    const row = {
      id: provSeq++,
      ...data,
      createdAt: new Date(),
      get() { return { ...this }; },
      toJSON() { return { ...this }; },
      async save() { return this; },
    };
    providers.push(row);
    return row;
  });

  mock.method(AIModelRecord, 'findAll', async (opts: { where?: { userId?: number; providerId?: number } }) => {
    const where = opts?.where || {};
    return models.filter((m) => {
      if (where.userId !== undefined && Number(m.userId) !== Number(where.userId)) return false;
      if (where.providerId !== undefined && Number(m.providerId) !== Number(where.providerId)) return false;
      return true;
    });
  });

  mock.method(AIModelRecord, 'create', async (data: Record<string, unknown>) => {
    const row = {
      id: modelSeq++,
      ...data,
      get() { return { ...this }; },
      async save() { return this; },
    };
    models.push(row);
    return row;
  });

  mock.method(UserAISettingRecord, 'findOne', async (opts: { where?: { userId?: number } }) => {
    const uid = Number(opts?.where?.userId);
    return settingsByUser.get(uid) || null;
  });

  mock.method(UserAISettingRecord, 'create', async (data: Record<string, unknown>) => {
    const row = {
      id: Number(data.userId),
      ...data,
      get() { return { ...this }; },
      async save() { return this; },
    };
    settingsByUser.set(Number(data.userId), row);
    return row;
  });

  mock.method(AIUsageRecord, 'count', async () => 0);
  mock.method(AIUsageRecord, 'create', async (data: Record<string, unknown>) => ({
    id: 1,
    ...data,
    get() { return { ...this }; },
    async save() { return this; },
  }));

  let serverPort = 0;
  const capturedAuthHeaders: Array<{ url: string; auth: string }> = [];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const urlStr = String(input);
    if (serverPort && urlStr.startsWith(`http://127.0.0.1:${serverPort}`)) {
      return origFetch(input, init);
    }
    const headers = (init?.headers || {}) as Record<string, string>;
    if (headers.Authorization) {
      capturedAuthHeaders.push({ url: urlStr, auth: headers.Authorization });
    }
    if (urlStr.endsWith('/models')) {
      return new Response(JSON.stringify({ data: [{ id: 'nvidia/nemotron-3-ultra-550b-a55b' }] }), { status: 200 });
    }
    if (urlStr.includes('generativelanguage.googleapis.com')) {
      if (urlStr.includes('/models?')) {
        return new Response(
          JSON.stringify({
            models: [{ name: 'models/gemini-2.5-flash', displayName: 'Gemini 2.5 Flash' }],
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'BYOK Gemini response' }] } }],
        }),
        { status: 200 }
      );
    }
    if (urlStr.includes('127.0.0.1:11434') || urlStr.includes('localhost:11434')) {
      return new Response(JSON.stringify({ error: 'Local Ollama unavailable in cloud' }), { status: 503 });
    }
    if (urlStr.includes('integrate.api.nvidia.com')) {
      const authHeader = (init?.headers as Record<string, string>)?.Authorization || '';
      if (authHeader.includes('nvapi-invalid-key')) {
        return new Response(JSON.stringify({ detail: 'Invalid API key' }), { status: 401 });
      }
      let reqModel = 'nvidia/nemotron-3-ultra-550b-a55b';
      try {
        const parsed = init?.body ? JSON.parse(String(init.body)) : {};
        if (parsed.model) reqModel = parsed.model;
      } catch {
        // Ignore parse errors
      }
      return new Response(
        JSON.stringify({
          model: reqModel,
          choices: [{ message: { content: 'BYOK NVIDIA response' } }],
        }),
        { status: 200 }
      );
    }
    return new Response(
      JSON.stringify({
        model: 'gpt-4o-mini',
        choices: [{ message: { content: 'BYOK OpenAI response' } }],
      }),
      { status: 200 }
    );
  }) as typeof fetch;

  const app = express();
  app.use(express.json());
  app.use('/api/ai-providers', aiProviderRoutes);
  const server = app.listen(0);

  t.after(() => {
    server.close();
    mock.restoreAll();
    globalThis.fetch = origFetch;
    for (const [k, v] of Object.entries(origEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  serverPort = addr.port;
  const baseUrl = `http://127.0.0.1:${serverPort}/api/ai-providers`;
  const user1Token = jwt.sign({ userId: 1 }, process.env.JWT_SECRET!);
  const user2Token = jwt.sign({ userId: 2 }, process.env.JWT_SECRET!);

  // 1. User 1 configures their own NVIDIA NIM key (even though global NVIDIA_API_KEY is unset)
  const u1Add = await origFetch(baseUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${user1Token}` },
    body: JSON.stringify({
      name: 'User 1 NVIDIA BYOK',
      providerType: 'nvidia-nemotron',
      baseUrl: 'https://integrate.api.nvidia.com/v1',
      apiKey: 'nvapi-user1-private-key-9999',
      executionMode: 'backend',
      manualModelId: 'nvidia/nemotron-3-ultra-550b-a55b',
      isDefault: true,
    }),
  });
  assert.equal(u1Add.status, 201);
  const u1Body = (await u1Add.json()) as { data: { provider: { id: number; status: string } } };
  assert.equal(u1Body.data.provider.status, 'connected');
  assert.ok(!JSON.stringify(u1Body).includes('nvapi-user1-private-key-9999'));

  // Force User 1 into 'cloud' mode — must still use User 1's BYOK key, NOT fail with Managed Cloud error!
  settingsByUser.get(1)!.aiMode = 'cloud';
  const u1Chat = await executeRoutedTask({
    userId: 1,
    taskKey: 'generalAssistant',
    messages: [{ role: 'user', content: 'Hello' }],
  });
  assert.equal(u1Chat.content, 'BYOK NVIDIA response');
  assert.equal(u1Chat.modelUsed, 'nvidia/nemotron-3-ultra-550b-a55b');
  assert.ok(capturedAuthHeaders.some((h) => h.auth === 'Bearer nvapi-user1-private-key-9999'));

  // 2. User 2 configures their own independent NVIDIA NIM key & model
  const u2Add = await origFetch(baseUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${user2Token}` },
    body: JSON.stringify({
      name: 'User 2 NVIDIA BYOK',
      providerType: 'nvidia-nemotron',
      baseUrl: 'https://integrate.api.nvidia.com/v1',
      apiKey: 'nvapi-user2-private-key-8888',
      executionMode: 'backend',
      manualModelId: 'meta/llama-3.1-70b-instruct',
      isDefault: true,
    }),
  });
  assert.equal(u2Add.status, 201);

  const u2Chat = await executeRoutedTask({
    userId: 2,
    taskKey: 'generalAssistant',
    messages: [{ role: 'user', content: 'Hello' }],
  });
  assert.equal(u2Chat.content, 'BYOK NVIDIA response');
  assert.equal(u2Chat.providerType, 'nvidia-nemotron');
  assert.equal(u2Chat.modelUsed, 'meta/llama-3.1-70b-instruct');
  assert.ok(capturedAuthHeaders.some((h) => h.auth === 'Bearer nvapi-user2-private-key-8888'));

  // Removed non-NVIDIA cloud providers are rejected
  for (const removedType of ['openai', 'gemini', 'anthropic']) {
    const rejected = await origFetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${user2Token}` },
      body: JSON.stringify({
        name: `Removed ${removedType}`,
        providerType: removedType,
        baseUrl: 'https://api.example.com/v1',
        apiKey: 'test-key-123',
      }),
    });
    assert.equal(rejected.status, 400);
  }

  // 3. User 2 cannot access, edit, set default, or delete User 1's provider
  const u2Steal = await origFetch(`${baseUrl}/${u1Body.data.provider.id}/default`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${user2Token}` },
  });
  assert.equal(u2Steal.status, 404);

  const u2Delete = await origFetch(`${baseUrl}/${u1Body.data.provider.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${user2Token}` },
  });
  assert.equal(u2Delete.status, 404);

  // User 3: aiMode='cloud' with stale unkeyed NVIDIA placeholder must NOT throw "Managed Cloud AI is not configured on this server."
  const user3Token = jwt.sign({ userId: 303 }, process.env.JWT_SECRET!);
  const placeholderId = provSeq++;
  const placeholderRow = {
    id: placeholderId,
    userId: 303,
    name: 'NVIDIA Nemotron Cloud',
    providerType: 'nvidia-nemotron',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    encryptedApiKey: null,
    executionMode: 'backend',
    isDefault: true,
    status: 'unknown',
    save: async function () { return this; },
    get: function () { return this; },
    toJSON: function () { return this; },
  };
  providers.push(placeholderRow);
  settingsByUser.set(303, {
    userId: 303,
    aiMode: 'cloud',
    allowCloudForPrivateDocs: true,
    taskRouting: { generalAssistant: { providerId: placeholderId, modelId: 'nvidia/nemotron-3-ultra-550b-a55b' } },
    save: async function () { return this; },
    get: function () { return this; },
  });

  await assert.rejects(
    () =>
      executeRoutedTask({
        userId: 303,
        taskKey: 'generalAssistant',
        messages: [{ role: 'user', content: 'Hello' }],
      }),
    /No AI provider is configured for your account/
  );

  // User 3 adds NVIDIA NIM BYOK with isDefault: false -> auto-promotes & routes in cloud mode
  const u3Create = await origFetch(baseUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${user3Token}` },
    body: JSON.stringify({
      name: 'User 3 NVIDIA NIM',
      providerType: 'nvidia-nemotron',
      baseUrl: 'https://integrate.api.nvidia.com/v1',
      apiKey: 'nvapi-user3-secret-key',
      manualModelId: 'nvidia/nemotron-3-ultra-550b-a55b',
      isDefault: false,
    }),
  });
  assert.equal(u3Create.status, 201);
  const u3Body = await u3Create.json();
  assert.equal(u3Body.data.provider.isDefault, true);
  assert.equal(u3Body.data.provider.status, 'connected');

  for (const taskKey of ['generalAssistant', 'studyAssistant', 'documentAnalysis']) {
    const u3Chat = await executeRoutedTask({
      userId: 303,
      taskKey,
      messages: [{ role: 'user', content: `Test ${taskKey}` }],
    });
    assert.equal(u3Chat.providerType, 'nvidia-nemotron');
    assert.equal(u3Chat.providerName, 'User 3 NVIDIA NIM');
    assert.equal(u3Chat.modelUsed, 'nvidia/nemotron-3-ultra-550b-a55b');
    assert.equal(u3Chat.executionSource, 'cloud');
  }

  // Regression: if provider status was 'disconnected' (e.g. /models timeout), successful chat promotes it and getLlmStatus reports 'provider'
  const u3Prov = providers.find((p) => p.userId === 303 && p.encryptedApiKey)!;
  u3Prov.status = 'disconnected';
  u3Prov.lastError = 'Connection timed out';
  await executeRoutedTask({
    userId: 303,
    taskKey: 'generalAssistant',
    messages: [{ role: 'user', content: 'Recover status' }],
  });
  assert.equal(u3Prov.status, 'connected');
  assert.equal(u3Prov.lastError, null);
  const statusAfterSuccess = await getLlmStatus(303);
  assert.equal(statusAfterSuccess.activeSource, 'provider');
  assert.equal(statusAfterSuccess.provider, 'User 3 NVIDIA NIM');

  // Regression: HTTP 401 invalid key marks provider 'error' and getLlmStatus reports 'none' (never fake ONLINE)
  const { encryptSecret } = await import('../services/aiProviderService.js');
  u3Prov.encryptedApiKey = encryptSecret('nvapi-invalid-key');
  await assert.rejects(
    () =>
      executeRoutedTask({
        userId: 303,
        taskKey: 'generalAssistant',
        messages: [{ role: 'user', content: 'Should fail 401' }],
      }),
    /401/
  );
  assert.equal(u3Prov.status, 'error');
  const statusAfter401 = await getLlmStatus(303);
  assert.equal(statusAfter401.activeSource, 'none');
  assert.ok(capturedAuthHeaders.every(({ auth }) => !auth.includes('environment-test-key')));
});
