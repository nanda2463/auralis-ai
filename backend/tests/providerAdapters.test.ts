import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getProviderAdapter,
  getSupportedProvidersCatalog,
  sanitizeProviderError,
} from '../services/providers/adapters.js';

test('provider catalog includes all 9+ required providers and official protocols', () => {
  const catalog = getSupportedProvidersCatalog();
  const ids = new Set(catalog.map((c) => c.id));
  for (const required of [
    'nvidia-nemotron',
    'openai',
    'gemini',
    'anthropic',
    'openrouter',
    'groq',
    'together',
    'ollama',
    'custom',
  ]) {
    assert.ok(ids.has(required), `Missing provider adapter: ${required}`);
  }
});

test('Google Gemini adapter uses official x-goog-api-key header and generateContent format', async (t) => {
  const origFetch = globalThis.fetch;
  const origNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  t.after(() => {
    globalThis.fetch = origFetch;
    process.env.NODE_ENV = origNodeEnv;
  });

  let capturedUrl = '';
  let capturedHeaders: Record<string, string> = {};
  let capturedBody: Record<string, unknown> = {};

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = String(input);
    capturedHeaders = (init?.headers || {}) as Record<string, string>;
    if (init?.body) capturedBody = JSON.parse(String(init.body));

    if (capturedUrl.endsWith('/models')) {
      return new Response(
        JSON.stringify({
          models: [
            { name: 'models/gemini-2.5-flash', displayName: 'Gemini 2.5 Flash', supportedGenerationMethods: ['generateContent'] },
          ],
        }),
        { status: 200 }
      );
    }

    return new Response(
      JSON.stringify({
        candidates: [{ content: { parts: [{ text: 'Hello from Gemini' }] } }],
        usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 },
      }),
      { status: 200 }
    );
  }) as typeof fetch;

  const adapter = getProviderAdapter('gemini');
  const probe = await adapter.testConnection({
    baseUrl: adapter.defaultBaseUrl,
    apiKey: 'AIzaSyTestKey12345678901234567890',
  });
  assert.equal(probe.available, true);
  assert.equal(probe.models[0].modelId, 'gemini-2.5-flash');
  assert.equal(capturedHeaders['x-goog-api-key'], 'AIzaSyTestKey12345678901234567890');

  const completion = await adapter.chatCompletion({
    baseUrl: adapter.defaultBaseUrl,
    apiKey: 'AIzaSyTestKey12345678901234567890',
    modelId: 'gemini-2.5-flash',
    messages: [
      { role: 'system', content: 'Be concise.' },
      { role: 'user', content: 'Hi' },
    ],
  });
  assert.equal(completion.content, 'Hello from Gemini');
  assert.match(capturedUrl, /models\/gemini-2\.5-flash:generateContent$/);
  assert.ok(capturedBody.systemInstruction);
});

test('Anthropic Claude adapter uses official x-api-key, anthropic-version, and /v1/messages format', async (t) => {
  const origFetch = globalThis.fetch;
  const origNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  t.after(() => {
    globalThis.fetch = origFetch;
    process.env.NODE_ENV = origNodeEnv;
  });

  let capturedUrl = '';
  let capturedHeaders: Record<string, string> = {};
  let capturedBody: Record<string, unknown> = {};

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = String(input);
    capturedHeaders = (init?.headers || {}) as Record<string, string>;
    if (init?.body) capturedBody = JSON.parse(String(init.body));

    return new Response(
      JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        content: [{ type: 'text', text: 'Hello from Claude' }],
        usage: { input_tokens: 12, output_tokens: 6 },
      }),
      { status: 200 }
    );
  }) as typeof fetch;

  const adapter = getProviderAdapter('anthropic');
  const completion = await adapter.chatCompletion({
    baseUrl: adapter.defaultBaseUrl,
    apiKey: 'sk-ant-test-key-1234567890',
    modelId: 'claude-sonnet-4-20250514',
    messages: [
      { role: 'system', content: 'System prompt' },
      { role: 'user', content: 'Hello' },
    ],
  });

  assert.equal(completion.content, 'Hello from Claude');
  assert.equal(capturedUrl, 'https://api.anthropic.com/v1/messages');
  assert.equal(capturedHeaders['x-api-key'], 'sk-ant-test-key-1234567890');
  assert.equal(capturedHeaders['anthropic-version'], '2023-06-01');
  assert.equal(capturedBody.system, 'System prompt');
});

test('sanitizeProviderError redacts API keys across all provider key formats', () => {
  const dirty =
    'Failed with Bearer sk-secret-1234567890123456 and AIzaSySecretKey12345678901234567890 and nvapi-secret-999 and gsk_secretkey1234567890';
  const clean = sanitizeProviderError(dirty);
  assert.ok(!clean.includes('sk-secret-1234567890123456'));
  assert.ok(!clean.includes('AIzaSySecretKey'));
  assert.ok(!clean.includes('nvapi-secret-999'));
  assert.ok(!clean.includes('gsk_secretkey'));
});
