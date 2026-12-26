import test from 'node:test';
import assert from 'node:assert/strict';
import { contextFor, messageText, streamChat } from '../public/client.mjs';

const user = (content) => ({ role: 'user', content });
const assistant = (content) => ({ role: 'assistant', content });
const input = { model: 'example', messages: [user('سلام')] };

test('only sends user and completed assistant text, including text files', () => {
  const file = { name: 'notes.txt', text: 'یک\nدو' };
  const question = { ...user('خلاصه کن'), file, createdAt: 123 };
  const answer = { ...assistant('جواب'), file };
  const context = contextFor([
    { role: 'system', content: 'ignore' }, assistant('orphan'), question, answer,
    user('سؤال بعدی'), { ...assistant('partial'), incomplete: true }, user('ادامه'),
  ]);
  assert.deepEqual(context, [user(messageText(question)), assistant('جواب'), user('سؤال بعدی'), user('ادامه')]);
  assert.match(context[0].content, /^خلاصه کن\n\n--- .*notes\.txt.*---\nیک\nدو\n--- .* ---$/);
  assert.equal(question.content, 'خلاصه کن');
  assert.ok(messageText({ role: 'user', file }).includes(file.text));
});

test('retains at most 25 recent messages, starting with a question', () => {
  const messages = Array.from({ length: 31 }, (_, i) => i % 2 ? assistant(String(i)) : user(String(i)));
  assert.deepEqual(contextFor(messages), messages.slice(-25));
  messages.splice(-2, 1);
  assert.deepEqual(contextFor(messages), messages.slice(-24));
});

test('keeps exactly 60,000 characters but drops orphaned answers above that limit', () => {
  const messages = [user('a'), assistant('x'.repeat(59_998)), user('b')];
  assert.deepEqual(contextFor(messages), messages);
  messages[2].content = 'bb';
  assert.deepEqual(contextFor(messages), [user('bb')]);
});

test('counts projected file content and UTF-16 units toward the 12,000 character limit', () => {
  const message = user('😀'.repeat(6_000));
  assert.deepEqual(contextFor([message]), [message]);
  assert.throws(() => contextFor([{ ...message, file: { name: 'x', text: 'a' } }]), /۱۲ هزار/);
  assert.throws(() => contextFor([user('  ')]), /پیامی/);
});

test('posts the filtered history and streams split UTF-8 and NDJSON frames', async (t) => {
  const raw = new TextEncoder().encode('{"delta":"درود"}\r\n\n{"delta":" 🌿"}\n{"done":true}');
  const stream = new ReadableStream({
    start(controller) {
      for (const byte of raw) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    },
  });
  const mock = t.mock.method(globalThis, 'fetch', async () => new Response(stream));
  const chunks = [];
  const answer = await streamChat({
    ...input, messages: [{ ...user('سلام'), id: 7 }], onDelta: (text) => chunks.push(text),
  });
  assert.equal(answer, 'درود 🌿');
  assert.deepEqual(chunks, ['درود', ' 🌿']);
  const [url, options] = mock.mock.calls[0].arguments;
  assert.equal(url, '/api/chat');
  assert.equal(options.method, 'POST');
  assert.equal(options.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(options.body), input);
});

test('reports trusted server errors both before and during a stream', async (t) => {
  const serverError = JSON.stringify({ error: 'خطای سرویس' });
  const mock = t.mock.method(globalThis, 'fetch', async () => new Response(serverError, { status: 503 }));
  await assert.rejects(streamChat(input), /خطای سرویس/);
  mock.mock.mockImplementation(async () => new Response('{"delta":"a"}\n' + serverError + '\n'));
  await assert.rejects(streamChat(input), /خطای سرویس/);
});

test('rejects empty, malformed, interrupted and failed streams without leaking internal errors', async (t) => {
  const mock = t.mock.method(globalThis, 'fetch', async () => { throw new Error('private details'); });
  await assert.rejects(streamChat(input), /اتصال به سرور/);
  for (const payload of ['{"done":true}', 'private details', '{"delta":"partial"}\n']) {
    mock.mock.mockImplementation(async () => new Response(payload));
    await assert.rejects(streamChat(input), (error) => /[آ-ی]/u.test(error.message) && !error.message.includes('private'));
  }
});

test('propagates cancellation even between events in one chunk', async (t) => {
  const controller = new AbortController();
  const mock = t.mock.method(globalThis, 'fetch', async () => new Response('{"delta":"a"}\n{"done":true}\n'));
  const request = { ...input, signal: controller.signal, onDelta: () => controller.abort() };
  await assert.rejects(streamChat(request), { name: 'AbortError' });
  await assert.rejects(streamChat(request), { name: 'AbortError' });
  assert.equal(mock.mock.callCount(), 1);
  assert.equal(mock.mock.calls[0].arguments[1].signal, controller.signal);
});
