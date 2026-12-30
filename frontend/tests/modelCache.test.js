import test from 'node:test';
import assert from 'node:assert/strict';
import { localModels, modelBase } from '../src/utils/localModels.js';
import { modelFetcher, savedFiles, weights } from '../src/utils/modelCache.js';

test('return visits require a complete matching revision and never auto-download on eviction', async t => {
  const model = localModels.tutor;
  const files = ['config.json','generation_config.json','tokenizer_config.json?__transformersjs_cache_version=1','tokenizer.json'];
  const original = globalThis.caches;
  t.after(() => { if (original) globalThis.caches = original; else delete globalThis.caches; });
  globalThis.caches = { open: async () => ({ keys: async () => files.map(file => ({ url: modelBase(model) + file })) }) };
  assert.equal((await savedFiles(model)).complete, false);
  files.push(weights);
  assert.equal((await savedFiles(model)).complete, true);
  assert.equal((await savedFiles(localModels.compact)).complete, false);
  assert.equal((await savedFiles({ ...model, revision: 'changed' })).complete, false);
  const network = t.mock.fn();
  const fetchFile = modelFetcher(network, model, { savedOnly: true }, () => {});
  await assert.rejects(fetchFile(modelBase(model) + weights), /CacheStorage/);
  assert.equal(network.mock.callCount(), 0);
});

test('only full model transfers trigger a download indicator', async t => {
  const model = localModels.compact;
  const start = t.mock.fn();
  const fetchFile = modelFetcher(async () => new Response('x'), model, {}, start);
  await fetchFile(modelBase(model) + weights, { headers: { Range: 'bytes=0-0' } });
  await fetchFile(modelBase(model) + 'config.json');
  assert.equal(start.mock.callCount(), 0);
  await fetchFile(modelBase(model) + weights);
  assert.equal(start.mock.callCount(), 1);
});
