import assert from 'node:assert/strict';
import test from 'node:test';
import { apiOrigin } from '../src/utils/apiOrigin.js';

test('only the exact Workers production origin defaults to the Render API', () => {
  const site = 'https://auralis-ai.cb6824.workers.dev';
  assert.equal(apiOrigin(undefined, site), 'https://auralisai.onrender.com');
  assert.equal(apiOrigin(' ', 'https://preview.' + site.slice(8)), '');
  assert.equal(apiOrigin('', 'http://localhost:5173'), '');
  assert.equal(apiOrigin(' https://api.example.test/api/ ', site), 'https://api.example.test');
  assert.throws(() => apiOrigin('http://api.example.test', site));
  assert.throws(() => apiOrigin('https://user@example.test', site));
});
