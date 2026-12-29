import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { palettes, oppositePalette, resolvePalette, applyPalette } from '../src/utils/palettes.js';

test('motion starts full before paint, migrates legacy defaults and respects saved preferences', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  for (const [choice, legacy, expected] of [
    [null, null, 'full'], [null, 'system', 'full'], [null, 'reduced', 'reduced'],
    ['system', 'full', 'system'], ['full', 'reduced', 'full'], ['reduced', null, 'reduced'],
    ['invalid', null, 'full'], ['blocked', null, 'full'],
  ]) {
    for (const matches of [true, false]) {
      const root = { dataset: {}, style: {}, classList: { toggle() {} } };
      const localStorage = { getItem(key) {
        if (choice === 'blocked') throw new Error('Storage disabled');
        if (key === 'auralis-motion-v2') return choice;
        return key === 'auralis-motion' ? legacy : null;
      } };
      vm.runInNewContext(script, { localStorage, matchMedia: () => ({ matches }),
        document: { documentElement: root, querySelector: () => ({}) } });
      assert.equal(root.dataset.motionChoice, expected);
      assert.equal(root.dataset.motion, expected === 'system' ? (matches ? 'reduced' : 'full') : expected);
    }
  }
});
import { accountKey, readHistory } from '../src/utils/accountStorage.js';

test('first paint migrates old defaults and honors subsequent explicit choices', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  for (const choice of [null, ...palettes.map(p => p.id), 'invalid', '__proto__']) {
    const root = { dataset: {}, style: {}, classList: { toggle() {} } };
    const localStorage = { getItem: key => key === 'auralis-theme' ? 'dark' : choice };
    vm.runInNewContext(script, { localStorage, document: { documentElement: root, querySelector: () => ({}) } });
    const selected = resolvePalette(choice);
    assert.equal(root.dataset.theme, selected.mode);
    assert.equal(root.dataset.palette, selected.id);
    assert.equal(root.style.backgroundColor, selected.page);
    assert.equal(root.style.colorScheme, root.dataset.theme);
  }
});

test('toolbar restores both palettes and clears inline colors for Obsidian', () => {
  const saved = { light: 'rose', dark: 'midnight' };
  assert.equal(oppositePalette('rose', saved), 'midnight');
  assert.equal(oppositePalette('midnight', saved), 'rose');
  assert.equal(oppositePalette('light', { dark: 'sage' }), 'dark');
  const map = new Map();
  const root = { style: { setProperty: map.set.bind(map), removeProperty: map.delete.bind(map) } };
  for (const palette of palettes.filter(p => p.id !== 'dark')) {
    applyPalette(root, palette);
    assert.equal(map.get('--ui-page'), palette.page);
    assert.equal(map.get('--ui-primary'), palette.action);
  }
  applyPalette(root, resolvePalette('dark'));
  assert.equal(map.size, 0);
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
