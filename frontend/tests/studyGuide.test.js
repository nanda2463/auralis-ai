import test from 'node:test';
import assert from 'node:assert/strict';
import { tutorPrompt } from '../src/utils/studyGuide.js';
import { references } from '../src/utils/studyIndex.js';
test('matches a dated source rather than returning a scripted exam plan', () => {
  const prompt = tutorPrompt([{ role:'user', content:'wanna prep for appsc group 2 and im btech 2nd year student' }]);
  assert.match(prompt, /Indian history/);
  assert.match(prompt, /2023/);
  assert.doesNotMatch(prompt, /Python|AP SSC/);
  assert.equal(references('APPSC Group-II syllabus').length, 1);
  for (const input of ['AP SSC Group 2', 'UPSC plan', 'APPSC Group 1', 'plan my physics revision']) {
    assert.equal(references(input).length, 0);
  }
});
