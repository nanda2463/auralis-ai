import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { getCorsOptions, sanitizeInput } from '../middleware/security.js';

test('production CORS uses an explicit origin, without returning origin text on rejection', () => {
  const before = process.env;
  try {
    process.env = { ...before, NODE_ENV: 'production', CORS_ORIGIN: 'https://study.example/' };
    const policy = getCorsOptions();
    policy.origin('https://study.example', (err: Error | null, allowed: boolean) => {
      assert.equal(err, null);
      assert.equal(allowed, true);
    });
    policy.origin('https://other.example', (err: Error & { status: number }, allowed: boolean) => {
      assert.equal(allowed, false);
      assert.equal(err.status, 403);
      assert.equal(err.message, 'Origin not allowed');
    });
  } finally {
    process.env = before;
  }
});

test('input handling preserves credentials and accepts ordinary study content', () => {
  const body = { messages: [{ content: 'Review chapter 2' }], password: ' fixture ', apiKey: ' fixture ' };
  const expected = structuredClone(body);
  let called = false;
  sanitizeInput({ body }, {}, () => { called = true; });
  assert.equal(called, true);
  assert.deepEqual(body, expected);
});

test('local API sets private caching and browser policy for health and session responses', async t => {
  const { default: app } = await import('../src/server.js');
  const server = app.listen(0, '127.0.0.1');
  t.after(() => { server.close(); });
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  for (const [path, status] of [['health', 200], ['auth/me', 401]] as const) {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/${path}`);
    assert.equal(response.status, status);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.match(response.headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/);
    assert.equal(response.headers.has('x-powered-by'), false);
    await response.text();
  }
});
