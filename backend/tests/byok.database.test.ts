import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import express from 'express';

test('Two users keep isolated BYOK credentials and routing across real database login sessions', {
  skip: process.env.AURALIS_TEST_DB !== '1',
}, async (t) => {
  assert.equal(process.env.DB_HOST, '127.0.0.1');
  assert.equal(process.env.DB_NAME, 'auralis_byok_test');
  assert.ok(!process.env.DATABASE_URL && !process.env.MYSQL_URL);
  const { sequelize } = await import('../src/db/connection.js');
  const { AIProvider, UserRecord } = await import('../src/db/schema.js');
  const { decryptSecret } = await import('../utils/cryptoAndSsrf.js');
  const { default: aiProviderRoutes } = await import('../routes/aiProviders.js');
  const { default: aiRoutes } = await import('../routes/ai.js');
  const { default: authRoutes } = await import('../routes/auth.js');
  const { default: studyChatRoutes } = await import('../routes/studyChat.js');
  const { default: focusRoutes } = await import('../routes/focus.js');
  const realFetch = globalThis.fetch;
  const previousEnv = { ...process.env };
  process.env.NODE_ENV = 'production';
  process.env.AI_CREDENTIAL_SECRET = 'local-byok-isolation-encryption-only';
  process.env.JWT_SECRET = 'local-byok-isolation-authentication-only';
  process.env.NVIDIA_API_KEY = 'unused-nvidia-environment-key';
  process.env.AURALIS_CLOUD_API_KEY = 'unused-managed-environment-key';

  t.after(async () => {
    globalThis.fetch = realFetch;
    for (const key of ['NODE_ENV', 'AI_CREDENTIAL_SECRET', 'JWT_SECRET', 'NVIDIA_API_KEY', 'AURALIS_CLOUD_API_KEY']) {
      if (previousEnv[key] === undefined) delete process.env[key];
      else process.env[key] = previousEnv[key];
    }
    await sequelize.close();
  });

  await sequelize.sync({ alter: false });
  const password = 'Local integration test password 41!';
  const modelId = 'nvidia/nemotron-3-ultra-550b-a55b';
  const accounts = [
    { email: 'byok-a@example.test', key: 'user-a-independent-test-credential', type: 'nvidia-nemotron', baseUrl: 'https://integrate.api.nvidia.com/v1' },
    { email: 'byok-b@example.test', key: 'user-b-independent-test-credential', type: 'openai-compatible', baseUrl: 'https://custom-provider.example/v1' },
  ];
  const invalidKey = 'invalid-test-credential-echoed-by-provider';
  const captures: { url: string; key: string; method: string }[] = [];
  let inferenceStatus = 200;

  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRoutes);
  app.use('/api/ai-providers', aiProviderRoutes);
  app.use('/api/ai', aiRoutes);
  app.use('/api/study-chat', studyChatRoutes);
  app.use('/api/focus', focusRoutes);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.close(); });
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const port = address.port;

  globalThis.fetch = (async (input, init) => {
    const url = String(input);
    const key = new Headers(init?.headers).get('Authorization')?.replace(/^Bearer /, '') || '';
    const method = init?.method || 'GET';
    if (url.includes('127.0.0.1')) return new Response(null, { status: 503 });
    captures.push({ url, key, method });
    if (url.endsWith('/models')) return Response.json({ data: [{ id: modelId }] });
    assert.ok(url.endsWith('/chat/completions'));
    assert.equal(method, 'POST');
    assert.equal(JSON.parse(String(init?.body)).model, modelId);
    if (key === invalidKey) return Response.json({ error: key }, { status: 401 });
    if (inferenceStatus !== 200) return Response.json({ error: key }, { status: inferenceStatus });
    assert.ok(accounts.some((account) => account.key === key && url.startsWith(account.baseUrl)));
    return Response.json({ model: modelId, choices: [{ message: { content: 'OK' } }] });
  }) as typeof fetch;

  async function request(path: string, token?: string, method = 'GET', payload?: unknown) {
    const response = await realFetch(`http://127.0.0.1:${port}/api${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
    });
    const body = await response.json() as any;
    for (const key of [...accounts.map((account) => account.key), invalidKey]) {
      assert.ok(!JSON.stringify(body).includes(key), 'No provider key appears in an API response');
    }
    return { status: response.status, body };
  }

  async function login(email: string) {
    const { status, body } = await request('/auth/login', undefined, 'POST', { email, password });
    assert.equal(status, 200);
    return body.data.token as string;
  }

  const ids: number[] = [];
  const tokens: string[] = [];
  for (const account of accounts) {
    const user = await UserRecord.create({ email: account.email, name: account.email, password, isVerified: true });
    const token = await login(account.email);
    tokens.push(token);
    const saved = await request('/ai-providers', token, 'POST', {
      name: account.type, providerType: account.type, baseUrl: account.baseUrl,
      apiKey: account.key, manualModelId: modelId, isDefault: true,
    });
    assert.equal(saved.status, 201);
    assert.equal(saved.body.data.probe.verifiedModelId, modelId);
    assert.equal(saved.body.data.provider.maskedApiKey, '••••••••');
    const id = saved.body.data.provider.id as number;
    ids.push(id);
    const persisted = await AIProvider.findOne({ id, userId: user.id });
    assert.ok(persisted?.encryptedApiKey);
    assert.notEqual(persisted.encryptedApiKey, account.key);
    assert.equal(decryptSecret(persisted.encryptedApiKey), account.key);
  }

  // Fail the child insert after the encrypted provider row was written.
  const models = Object.values(sequelize.models).find(m => m.tableName === 'ai_models')!;
  const providers = Object.values(sequelize.models).find(m => m.tableName === 'ai_providers')!;
  const before = await providers.count();
  models.addHook('beforeCreate', 'fixture-failure', () => {
    throw Object.assign(new Error('Simulated schema mismatch'), {
      original: { code: 'ER_BAD_FIELD_ERROR', errno: 1054 },
    });
  });
  try {
    const failed = await request('/ai-providers', tokens[0], 'POST', {
      name: 'Rollback fixture', providerType: accounts[0].type, baseUrl: accounts[0].baseUrl,
      apiKey: accounts[0].key, manualModelId: modelId, isDefault: true,
    });
    assert.equal(failed.status, 503);
    assert.equal(failed.body.code, 'PROVIDER_SCHEMA_MISMATCH');
    assert.equal(await providers.count(), before);
    assert.equal((await AIProvider.findOne({ id: ids[0] }))?.isDefault, true);
  } finally {
    models.removeHook('beforeCreate', 'fixture-failure');
  }

  const prompt = { prompt: 'Reply with only OK.' };
  assert.equal((await request('/ai/chat', undefined, 'POST', prompt)).status, 401);
  for (const [index, account] of accounts.entries()) {
    const token = tokens[index];
    const ownId = ids[index];
    const otherId = ids[1 - index];
    assert.equal((await request(`/ai-providers/${otherId}`, token, 'PUT', {})).status, 404);
    assert.equal((await request(`/ai-providers/${otherId}`, token, 'DELETE')).status, 404);
    assert.equal((await request(`/ai-providers/${otherId}/test`, token, 'POST')).status, 404);
    assert.equal((await request(`/ai-providers/${otherId}/default`, token, 'PUT')).status, 404);
    const route = (providerId: number) => ({ taskRouting: { generalAssistant: { providerId, modelId } } });
    assert.equal((await request('/ai-providers/routing', token, 'PUT', route(otherId))).status, 403);
    const before = captures.length;
    assert.equal((await request('/ai/chat', token, 'POST', { ...prompt, providerId: otherId })).status, 503);
    assert.equal(captures.length, before);
    assert.equal((await request('/ai-providers/routing', token, 'PUT', route(ownId))).status, 200);
    assert.equal((await request('/auth/logout', token, 'POST')).status, 200);

    const newToken = await login(account.email);
    tokens[index] = newToken;
    const list = await request('/ai-providers', newToken);
    assert.equal(list.status, 200);
    assert.deepEqual(list.body.data.providers.map((provider: { id: number }) => provider.id), [ownId]);
    assert.deepEqual(list.body.data.selection, { providerId: ownId, modelId });
    const chat = await request('/ai/chat', newToken, 'POST', prompt);
    assert.equal(chat.status, 200);
    assert.equal(chat.body.data.reply, 'OK');
    assert.deepEqual(captures.at(-1), { key: account.key, url: `${account.baseUrl}/chat/completions`, method: 'POST' });
  }

  const token = tokens[0];
  const legacyRoute = await request('/ai-providers/routing', token, 'PUT', {
    taskRouting: { generalAssistant: { providerId: ids[0], modelId: 'nemotron-mini:4b' } },
  });
  assert.equal(legacyRoute.status, 200);
  const legacyChat = await request('/ai/chat', token, 'POST', prompt);
  assert.equal(legacyChat.status, 200);
  assert.equal(legacyChat.body.data.model, modelId);
  assert.equal(captures.at(-1)?.key, accounts[0].key);

  const studySessionId = 'byok-study-history';
  const studyChat = await request('/study-chat/message', token, 'POST', {
    message: 'Reply with only OK.', sessionId: studySessionId,
  });
  assert.equal(studyChat.status, 200);
  assert.equal(studyChat.body.data.reply, 'OK');
  assert.equal(captures.at(-1)?.key, accounts[0].key);
  const history = await request(`/study-chat/history?sessionId=${studySessionId}`, token);
  assert.equal(history.status, 200);
  assert.deepEqual(history.body.data.messages.map((message: { role: string }) => message.role), ['user', 'assistant']);
  const otherHistory = await request(`/study-chat/history?sessionId=${studySessionId}`, tokens[1]);
  assert.equal(otherHistory.status, 200);
  assert.deepEqual(otherHistory.body.data.messages, []);

  const focus = await request('/focus/start', token, 'POST', { mode: 'deep_focus', duration: 1500 });
  assert.equal(focus.status, 201, focus.body.message);
  const focusHistory = await request('/focus/history', token);
  assert.equal(focusHistory.status, 200);
  assert.equal(focusHistory.body.data.totalSessions, 1);

  const failedProbe = await request('/ai-providers/probe', token, 'POST', {
    providerType: accounts[0].type, baseUrl: accounts[0].baseUrl, apiKey: invalidKey, manualModelId: modelId,
  });
  assert.equal(failedProbe.body.data.available, false);
  assert.match(failedProbe.body.data.error, /401.*rejected your API key/);
  assert.equal((await request('/ai/status', token)).body.data.activeSource, 'provider');
  inferenceStatus = 404;
  const failed = await request('/ai/chat', token, 'POST', prompt);
  assert.equal(failed.status, 503);
  assert.match(failed.body.message, /404.*unavailable/);
  assert.equal((await request('/ai/status', token)).body.data.activeSource, 'none');
  assert.ok(captures.every(({ key }) => key === invalidKey || accounts.some((account) => account.key === key)));
});
