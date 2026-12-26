import test from 'node:test';
import assert from 'node:assert/strict';
import { localHistory, streamLocal } from '../local.mjs';

const messages = [
  { role: 'system', content: 'به فارسی پاسخ بده.' },
  { role: 'user', content: 'پیام قدیمی' },
  { role: 'assistant', content: 'پاسخ قدیمی' },
  { role: 'user', content: 'نام من علی است.' },
  { role: 'assistant', content: 'سلام علی!' },
  { role: 'user', content: 'نام من چیست؟' },
];

test('local context keeps the instructions, latest complete turns and a fresh answer slot', () => {
  assert.deepEqual(localHistory(messages, history => history.length <= 6), [
    { type: 'system', text: messages[0].content },
    { type: 'user', text: messages[3].content },
    { type: 'model', response: [messages[4].content] },
    { type: 'user', text: messages[5].content },
    { type: 'model', response: [] },
  ]);
});

test('local context rejects a prompt that cannot fit instead of truncating it', () => {
  assert.throws(() => localHistory(messages, () => false), error => error.userMessage.includes('طولانی'));
});

test('already cancelled local requests skip model loading', async () => {
  const signal = AbortSignal.abort();
  await assert.rejects(streamLocal({ messages, signal }).next(), { name: 'AbortError' });
});
