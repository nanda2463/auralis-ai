import assert from 'node:assert/strict';
import test from 'node:test';
import { deviceMessages, deviceReply, MAX_DEVICE_CHARS } from '../src/utils/deviceChat.js';

const user = content => ({ role: 'user', content });
const assistant = content => ({ role: 'assistant', content });

test('on-device context excludes the greeting, metadata and incomplete pairs', () => {
  const messages = [assistant('Welcome'), user('Question'), { ...assistant('Answer'), meta: { model: 'ignored' } }, user('Next')];
  assert.deepEqual(deviceMessages(messages).slice(1), [user('Question'), assistant('Answer'), user('Next')]);
  assert.deepEqual(deviceMessages([user('Cancelled'), user('Next')]).slice(1), [user('Next')]);
});

test('local context drops old pairs without truncating the current question', () => {
  const full = user('x'.repeat(MAX_DEVICE_CHARS));
  assert.deepEqual(deviceMessages([user('old'), assistant('reply'), full]).slice(1), [full]);
  assert.throws(() => deviceMessages([user(full.content + 'x')]), /3,200/);
  assert.throws(() => deviceMessages([user('  ')]));
});

test('device readiness requires a non-empty generated assistant turn', () => {
  for (const result of [null, [], [{ generated_text: [user('echo')] }], [{ generated_text: [assistant(' ')] }]]) {
    assert.throws(() => deviceReply(result));
  }
  assert.equal(deviceReply([{ generated_text: [user('Hi'), assistant(' Hello ')] }]), 'Hello');
});
