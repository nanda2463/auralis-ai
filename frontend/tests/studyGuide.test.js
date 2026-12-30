import test from 'node:test';
import assert from 'node:assert/strict';
import { checkExamReply, studyGuide, tutorPrompt } from '../src/utils/studyGuide.js';

test('rejects an exam switch in an answer without blocking a user switching exams', () => {
  const answer = 'Great job preparing for AP SSC Group 2!';
  assert.doesNotMatch(checkExamReply([{ content: 'APPSC Group 2 resources?' }], answer), /AP SSC/);
  assert.equal(checkExamReply([first, { content: 'UPSC plan' }], 'UPSC plan'), 'UPSC plan');
});

const ask = 'wanna prep for appsc group 2 and im btech 2nd year student';
const first = studyGuide([], ask);
test('BTech changes study time, never APPSC screening subjects', () => {
  assert.match(first.content, /BTech classes/);
  for (const term of ['APPSC Group 2', 'Indian history', 'Geography', 'Indian society', 'Current affairs', 'Mental ability', '2023']) {
    assert.ok(first.content.includes(term));
  }
  assert.doesNotMatch(first.content, /AP SSC|Python|Physics|C\+\+|Excel/);
  assert.match(studyGuide([], 'APPSC Group-II syllabus').content, /screening/i);
});
test('only the active conversation carries time and stage forward', () => {
  const timed = studyGuide([first], 'I have 30 minutes daily');
  const main = studyGuide([timed], 'what about mains?');
  assert.match(main.content, /30-minute/);
  assert.match(main.content, /Indian Constitution/);
  assert.match(studyGuide([main], 'yes start now').content, /Paper I/);
  assert.equal(studyGuide([], 'yes start now'), null);
  assert.match(tutorPrompt([main, { role: 'user', content: 'Explain' }]), /Andhra Pradesh/);
});
test('do not confuse exams, invent dates or hijack unrelated requests', () => {
  for (const input of ['AP SSC Group 2', 'UPSC plan', 'APPSC Group 1', 'plan my physics revision', 'APPSC Group II vs UPSC', 'APPSC Group 2 prep\n[Wikipedia reference: notes]']) {
    assert.equal(studyGuide([first], input), null);
  }
  assert.match(studyGuide([first], 'Can I apply now?').content, /can’t verify/);
  assert.match(studyGuide([], 'APPSC Group 2 exam date?').content, /can’t verify/);
});
