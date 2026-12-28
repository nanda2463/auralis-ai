import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getProviderAdapter,
  getSupportedProvidersCatalog,
  sanitizeProviderError,
} from '../services/providers/adapters.js';

test('provider catalog includes NVIDIA NIM, local runtimes and compatible endpoints', () => {
  const catalog = getSupportedProvidersCatalog();
  const ids = new Set(catalog.map((c) => c.id));
  assert.ok(ids.has('nvidia-nemotron'));
  assert.ok(ids.has('ollama'));
  assert.ok(ids.has('lmstudio'));
  assert.ok(ids.has('openai-compatible'));
  assert.ok(ids.has('custom'));

  for (const removed of ['openai', 'gemini', 'anthropic', 'openrouter', 'groq', 'together']) {
    assert.ok(!ids.has(removed), `Removed provider should not appear in catalog: ${removed}`);
  }
});

test('NVIDIA NIM adapter discovers real models, handles invalid keys, and completes chat', async (t) => {
  const origFetch = globalThis.fetch;
  const origNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  t.after(() => {
    globalThis.fetch = origFetch;
    process.env.NODE_ENV = origNodeEnv;
  });

  let capturedUrl = '';
  let capturedHeaders: Record<string, string> = {};

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = String(input);
    capturedHeaders = (init?.headers || {}) as Record<string, string>;

    if (capturedHeaders.Authorization === 'Bearer nvapi-invalid-key') {
      return new Response(JSON.stringify({ detail: 'Invalid API key' }), { status: 401 });
    }

    if (capturedUrl.endsWith('/models')) {
      return new Response(
        JSON.stringify({
          data: [
            { id: 'nvidia/nemotron-3-ultra-550b-a55b', object: 'model' },
            { id: 'meta/llama-3.1-70b-instruct', object: 'model' },
          ],
        }),
        { status: 200 }
      );
    }

    return new Response(
      JSON.stringify({
        model: 'nvidia/nemotron-3-ultra-550b-a55b',
        choices: [{ message: { content: 'Hello from NVIDIA NIM' } }],
        usage: { prompt_tokens: 10, completion_tokens: 5 },
      }),
      { status: 200 }
    );
  }) as typeof fetch;

  const adapter = getProviderAdapter('nvidia-nemotron');

  // Invalid NVIDIA key produces accurate HTTP 401 failure
  const badProbe = await adapter.testConnection({
    baseUrl: adapter.defaultBaseUrl,
    apiKey: 'nvapi-invalid-key',
  });
  assert.equal(badProbe.available, false);
  assert.match(String(badProbe.error), /401/);

  // Valid NVIDIA key discovers real models
  const probe = await adapter.testConnection({
    baseUrl: adapter.defaultBaseUrl,
    apiKey: 'nvapi-valid-test-key-123456',
  });
  assert.equal(probe.available, true);
  assert.equal(probe.models.length, 2);
  assert.equal(probe.models[0].modelId, 'nvidia/nemotron-3-ultra-550b-a55b');
  assert.equal(capturedHeaders.Authorization, 'Bearer nvapi-valid-test-key-123456');

  const completion = await adapter.chatCompletion({
    baseUrl: adapter.defaultBaseUrl,
    apiKey: 'nvapi-valid-test-key-123456',
    modelId: 'nvidia/nemotron-3-ultra-550b-a55b',
    messages: [
      { role: 'system', content: 'Be concise.' },
      { role: 'user', content: 'Hi' },
    ],
  });
  assert.equal(completion.content, 'Hello from NVIDIA NIM');
  assert.equal(capturedUrl, 'https://integrate.api.nvidia.com/v1/chat/completions');
});

test('sanitizeProviderError redacts NVIDIA and generic API keys', () => {
  const dirty = 'Failed with Bearer nvapi-secret-999 and sk-secret-1234567890123456';
  const clean = sanitizeProviderError(dirty);
  assert.ok(!clean.includes('nvapi-secret-999'));
  assert.ok(!clean.includes('sk-secret-1234567890123456'));
});
