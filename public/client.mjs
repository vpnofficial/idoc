export function messageText({ role, content = '', file }) {
  if (role !== 'user' || !file) return content;
  const name = file.name.replace(/[\r\n]/g, ' ');
  const attachment = '--- آغاز فایل متنی «' + name + '» ---\n' + file.text + '\n--- پایان فایل متنی ---';
  return content ? content + '\n\n' + attachment : attachment;
}

// Keep a contiguous suffix. Never send an answer without its original question.
export function contextFor(messages) {
  const history = [];
  let remaining = 60_000;
  for (let i = messages.length - 1; i >= 0 && history.length < 25; i--) {
    const message = messages[i];
    const { role, incomplete } = message;
    if (role !== 'user' && (role !== 'assistant' || incomplete)) continue;
    const content = messageText(message);
    if (!content.trim()) continue;
    if (role === 'user' && content.length > 12_000) {
      throw new Error('متن پیام و فایل پیوست روی هم باید حداکثر ۱۲ هزار نویسه باشند.');
    }
    if (content.length > remaining) break;
    history.unshift({ role, content });
    remaining -= content.length;
  }
  while (history[0]?.role === 'assistant') history.shift();
  if (history.at(-1)?.role !== 'user') throw new Error('لطفاً پیامی بنویسید.');
  return history;
}

class ChatError extends Error {}

export async function streamChat({ model, messages, signal, onDelta, webSearch = false, onSources }) {
  if (webSearch && messages.at(-1)?.file) throw new Error('برای جست‌وجوی وب، فایل پیوست رو بردار.');
  const body = JSON.stringify({ model, messages: contextFor(messages), ...(webSearch && { webSearch }) });
  let reader;
  try {
    signal?.throwIfAborted();
    const response = await fetch('/api/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal,
    });
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      throw new ChatError(typeof data?.error === 'string' ? data.error : 'سرور به درخواست پاسخ نداد. دوباره تلاش کنید.');
    }

    reader = response.body.pipeThrough(new TextDecoderStream('utf-8', { fatal: true })).getReader();
    let buffer = '';
    let answer = '';
    while (true) {
      const { done, value } = await reader.read();
      buffer += value ?? '';
      const lines = buffer.split('\n');
      if (!done) buffer = lines.pop();
      for (const line of lines) {
        signal?.throwIfAborted();
        if (!line.trim()) continue;
        const event = JSON.parse(line);
        if (typeof event?.error === 'string') throw new ChatError(event.error);
        if (Array.isArray(event?.sources)) {
          onSources?.(event.sources);
          continue;
        }
        if (event?.done === true && answer.trim()) return answer;
        if (typeof event?.delta !== 'string') throw new ChatError('پاسخ معتبری دریافت نشد. دوباره تلاش کنید.');
        answer += event.delta;
        onDelta?.(event.delta);
      }
      if (done) throw new ChatError('پاسخ ناتمام ماند. دوباره تلاش کنید.');
    }
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof ChatError || error?.name === 'AbortError') throw error;
    throw new Error('دریافت پاسخ ممکن نشد. اتصال به سرور را بررسی و دوباره تلاش کنید.');
  } finally {
    await reader?.cancel().catch(() => {});
  }
}
