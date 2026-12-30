import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../../model-files.mjs';

test('only fixed public model files stream and client data stays private', async t => {
  const root = 'https://example.org/device-model/';
  const upstream = t.mock.method(globalThis, 'fetch', async () => new Response('sample'));
  assert.equal((await worker.fetch(new Request(root + 'other'))).status, 404);
  assert.equal((await worker.fetch(new Request(root + 'config.json', { method: 'POST' }))).status, 405);
  assert.equal(upstream.mock.callCount(), 0);
  const response = await worker.fetch(new Request(root + 'config.json?private=yes', { headers: { Cookie: 'private' } }));
  assert.equal(await response.text(), 'sample');
  const [url, options] = upstream.mock.calls[0].arguments;
  assert.match(url, /^https:\/\/huggingface\.co\/HuggingFaceTB\/SmolLM2-360M-Instruct\/resolve\/[a-f0-9]{40}\/config\.json$/);
  assert.deepEqual(options, { redirect: 'follow' });
  await worker.fetch(new Request(root + 'qwen3/onnx/model_int8.onnx'));
  assert.match(upstream.mock.calls[1].arguments[0], /^https:\/\/huggingface\.co\/onnx-community\/Qwen3-0\.6B-ONNX\/resolve\/[a-f0-9]{40}\/onnx\/model_int8\.onnx$/);
  assert.equal((await worker.fetch(new Request(root + 'qwen3/other'))).status, 404);
});

test('ordinary routes continue to serve the app', async () => {
  const request = new Request('https://example.org/chat');
  assert.equal(await worker.fetch(request, { ASSETS: { fetch: r => r } }), request);
});

test('size checks request a single byte on the mirror', async t => {
  const source = t.mock.method(globalThis, 'fetch', async () => new Response('x', {
    status: 206, headers: { 'content-range': 'bytes 0-0/617687478' },
  }));
  const response = await worker.fetch(new Request('https://example.org/device-model/qwen3/onnx/model_int8.onnx',
    { headers: { Range: 'bytes=0-0', Cookie: 'private' } }));
  assert.deepEqual(source.mock.calls[0].arguments[1].headers, { Range: 'bytes=0-0' });
  assert.equal(response.status, 206);
  assert.equal(response.headers.get('content-range'), 'bytes 0-0/617687478');
});
