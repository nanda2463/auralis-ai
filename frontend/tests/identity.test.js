import test from 'node:test';
import assert from 'node:assert/strict';
import { creatorAnswer } from '../src/utils/identity.js';
import { sendTutor, sendGeneralChat } from '../src/utils/aiChatApi.js';

test('creator questions use the project credit without contacting an AI provider', async () => {
  for (const content of ['who devloped u auralis', 'Who built Auralis AI?', "Who's your developer?", 'Did Meta create you?']) {
    const messages = [{ role: 'user', content }];
    const answer = creatorAnswer(messages);
    assert.match(answer.reply, /Harsha Boga \(@nanda2463\)/);
    assert.deepEqual(await sendTutor(messages), answer);
    assert.deepEqual(await sendGeneralChat({ messages }), answer);
  }
});

test('model and mixed questions still go to the selected model', () => {
  for (const content of ['Who developed Llama?', 'Who created your model?', 'Who made you and what can you do?', 'Who developed Unix?']) {
    assert.equal(creatorAnswer([{ role: 'user', content }]), null);
  }
});
