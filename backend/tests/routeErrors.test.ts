import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import test from 'node:test';

test('route handlers keep raw exceptions out of internal error responses', async () => {
  const routes = new URL('../routes/', import.meta.url);
  for (const file of await readdir(routes)) {
    if (!file.endsWith('.js')) continue;
    const source = await readFile(new URL(file, routes), 'utf8');
    assert.doesNotMatch(source, /status\(500\)\.json\(\{[^}]*message:\s*(?:err(?:or)?\??\.message|msg\b)/, file);
  }
});
