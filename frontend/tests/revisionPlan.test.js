import test from 'node:test';
import assert from 'node:assert/strict';
import { deviceMessages, onlyAcknowledgement } from '../src/utils/deviceChat.js';
import { revisionPlan, studyTask, formatExercise } from '../src/utils/revisionPlan.js';

test('formatting removes duplicate labels and keeps answers out of hint text', () => {
  assert.equal(formatExercise({ prefix: '' }, '**Practice Question:**  \nWhat is light? Why?'), 'What is light?');
  const hint = { prefix: '', hint: true };
  assert.match(formatExercise(hint, 'Keyword: Chlorophyll'), /Chlorophyll/);
  assert.doesNotMatch(formatExercise(hint, 'The main role of chloroplasts is to capture sunlight.'), /capture sunlight/);
});

test('scheduler covers all minutes, separates the exercise and anchors hints to it', () => {
  const task = studyTask([user('Plan 45 minutes for geometry with one practice question')]);
  assert.match(task.prefix, /0–9 min[\s\S]*9–36 min[\s\S]*36–45 min/);
  assert.match(task.prompt, /geometry/);
  const hint = studyTask([{ role: 'assistant', content: task.prefix + 'What is a chord?' }, user('Give me a hint.')]);
  assert.match(hint.prompt, /What is a chord/);
  assert.equal(studyTask([user('Plan 30 minutes for geometry without a question')]), null);
});

const user = content => ({ role: 'user', content });
const request = user('Help me plan my revision for upsc');
const empty = "I'm here to help you plan your revision for the Upsc.";

test('revision starts immediately and continues after either old or new response', () => {
  const plan = revisionPlan(deviceMessages([request]));
  assert.match(plan, /7\. \*\*Mixed review/);
  for (const content of [empty, plan]) {
    const next = revisionPlan(deviceMessages([request, { role: 'assistant', content }, user('yes start now')]));
    assert.match(next, /15-minute timer/);
    assert.match(next, /Can a citizen/);
  }
});

test('respects duration and leaves specific requests to inference', () => {
  assert.match(revisionPlan([user('UPSC revision plan for 30 minutes daily')]), /8 minutes recalling/);
  for (const text of ['UPSC revision plan for geography', 'yes start now', 'UPSC revision plan for 3 days', 'Explain UPSC']) {
    assert.equal(revisionPlan([user(text)]), null);
  }
});

test('detects both reported empty promises but preserves concrete replies', () => {
  assert.ok(onlyAcknowledgement(empty));
  assert.ok(onlyAcknowledgement("Now that we've started, let's get started on your revision for the Upsc."));
  assert.equal(onlyAcknowledgement("Let's start with 10 questions."), false);
});
