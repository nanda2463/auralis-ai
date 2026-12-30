import assert from 'node:assert/strict';
import test from 'node:test';
import { deviceFailure, deviceFailures, deviceMessages, deviceReply, MAX_DEVICE_CHARS, prepareDeviceInput } from '../src/utils/deviceChat.js';

test('startup errors distinguish download, storage and CPU failures without revealing details', () => {
  for (const [message, expected] of [
    ['Failed to fetch', 'network'], ['429', 'limited'], ['CacheStorage', 'storage'],
    ['WebAssembly compilation failed', 'runtime'], ['Array buffer allocation failed', 'memory'],
    ['Unknown', 'testing'],
  ]) {
    const code = deviceFailure(new Error(message + ' private-detail'), 'testing');
    assert.equal(code, expected);
    assert.doesNotMatch(deviceFailures[code], /private-detail/);
  }
  assert.equal(deviceFailure({ name: 'QuotaExceededError' }, 'model'), 'storage');
});

const user = content => ({ role: 'user', content });
const assistant = content => ({ role: 'assistant', content });

test('a timed study request gets precise intervals and a follow-up keeps the topic', () => {
  const ask = user('I have 30 minutes to revise photosynthesis. Give me a timed plan and one practice question.');
  assert.match(deviceMessages([ask])[0].content, /0–6 recall, 6–24 practice, 24–30 check/);
  const follow = deviceMessages([ask, assistant('How do leaves capture light?'), user('Give me a hint.')]);
  assert.equal(follow[1].content, ask.content);
  assert.doesNotMatch(follow[0].content, /intervals/);
});

test('on-device context excludes the greeting, metadata and incomplete pairs', () => {
  const messages = [assistant('Welcome'), user('Question'), { ...assistant('Answer'), meta: { model: 'ignored' } }, user('Next')];
  assert.deepEqual(deviceMessages(messages).slice(1), [user('Question'), assistant('Answer'), user('Next')]);
  assert.deepEqual(deviceMessages([user('Cancelled'), user('Next')]).slice(1), [user('Next')]);
});

test('local context drops old pairs without truncating the current question', () => {
  const full = user('x'.repeat(MAX_DEVICE_CHARS));
  assert.deepEqual(deviceMessages([user('old'), assistant('reply'), full]).slice(1), [full]);
  const long = deviceMessages([user(full.content + ' What is entropy?')]).at(-1);
  assert.ok(long.content.length <= MAX_DEVICE_CHARS);
  assert.match(long.content, /What is entropy/);
  assert.throws(() => deviceMessages([user('  ')]));
});

test('local questions retrieve relevant passages beyond the old file cutoff', () => {
  const file = { name: 'notes.md', content: 'notes '.repeat(8000) + 'The cobalt sample is blue. ' + 'notes '.repeat(12000) };
  const result = prepareDeviceInput('What color is cobalt?', file);
  assert.equal(result.excerpted, true);
  assert.match(result.content, /cobalt sample is blue/);
  assert.ok(result.content.length <= MAX_DEVICE_CHARS);
  assert.match(result.content, /^What color is cobalt/);
});

test('attachment alone uses representative excerpts including the end', () => {
  const result = prepareDeviceInput('', { name: 'notes.txt', content: 'Start ' + 'abc '.repeat(50000) + 'Conclusion' });
  assert.match(result.content, /Summarize[\s\S]*Start[\s\S]*Conclusion/);
  assert.ok(result.content.length <= MAX_DEVICE_CHARS);
});

test('device readiness requires a non-empty generated assistant turn', () => {
  for (const result of [null, [], [{ generated_text: [user('echo')] }], [{ generated_text: [assistant(' ')] }]]) {
    assert.throws(() => deviceReply(result));
  }
  assert.equal(deviceReply([{ generated_text: [user('Hi'), assistant(' Hello ')] }]), 'Hello');
});
