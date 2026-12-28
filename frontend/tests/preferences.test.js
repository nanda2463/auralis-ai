import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { accountKey, readHistory } from '../src/utils/accountStorage.js';

test('first paint migrates old defaults and honors subsequent explicit choices', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  for (const choice of [null, 'dark', 'light', 'invalid']) {
    const root = { dataset: {}, style: {}, classList: { toggle() {} } };
    const localStorage = { getItem: key => key === 'auralis-theme' ? 'dark' : choice };
    vm.runInNewContext(script, { localStorage, document: { documentElement: root, querySelector: () => ({}) } });
    assert.equal(root.dataset.theme, choice === 'dark' ? 'dark' : 'light');
    assert.equal(root.style.colorScheme, root.dataset.theme);
  }
});

test('two accounts on one browser cannot load each other’s history through the app', () => {
  const key = id => accountKey({ id }, 'conversations');
  const rows = new Map([['auralis_conversations', '[{"id":"legacy","messages":[]}]']]);
  const storage = { getItem: name => rows.get(name) };
  rows.set(key(1), '[{"id":"A","messages":[]}]');
  assert.deepEqual(readHistory(storage, key(2)), []);
  rows.set(key(2), '[{"id":"B","messages":[]}]');
  assert.equal(readHistory(storage, key(1))[0].id, 'A');
  assert.equal(readHistory(storage, key(2))[0].id, 'B');
  assert.throws(() => key(undefined));
});
