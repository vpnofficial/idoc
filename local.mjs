import { existsSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

const modelPath = fileURLToPath(new URL('./models/Qwen_Qwen3-1.7B-Q4_K_M.gguf', import.meta.url));
export const localModel = existsSync(modelPath)
  ? { id: 'local/qwen3-1.7b', name: 'Qwen3 1.7B', local: true }
  : null;

const contextSize = 2048;
const maxTokens = 512;
let runtime;
let busy = false;
let idleTimer;
let unloading;

function localError(userMessage, cause) {
  return Object.assign(new Error(userMessage, { cause }), { userMessage });
}

// Measure the complete Qwen prompt, including its role markers. Keep whole turns.
export function localHistory(messages, fits) {
  const system = messages.filter(m => m.role === 'system').map(m => ({ type: 'system', text: m.content }));
  const turns = messages.filter(m => m.role !== 'system').map(m => m.role === 'assistant'
    ? { type: 'model', response: [m.content] }
    : { type: 'user', text: m.content });
  let history;
  for (let i = turns.length - 1; i >= 0; i--) {
    if (turns[i].type !== 'user') continue;
    const candidate = [...system, ...turns.slice(i), { type: 'model', response: [] }];
    if (!fits(candidate)) break;
    history = candidate;
  }
  if (!history) throw localError('پیام برای مدل محلی طولانی است. متن یا فایل را کوتاه‌تر کنید.');
  return history;
}

async function loadRuntime(signal) {
  let llama;
  try {
    const { getLlama, LlamaChat, QwenChatWrapper } = await import('node-llama-cpp');
    signal.throwIfAborted();
    llama = await getLlama({ gpu: false, build: 'never', progressLogs: false, logLevel: 'error' });
    const model = await llama.loadModel({ modelPath, gpuLayers: 0, useMmap: true, loadSignal: signal });
    const context = await model.createContext({
      contextSize, batchSize: 128, threads: Math.min(3, availableParallelism()), createSignal: signal,
    });
    const chatWrapper = new QwenChatWrapper({ thoughts: 'discourage' });
    const chat = new LlamaChat({ contextSequence: context.getSequence(), chatWrapper });
    const fits = chatHistory => {
      const { contextText } = chatWrapper.generateContextState({ chatHistory });
      return contextText.tokenize(model.tokenizer).length + maxTokens + 8 <= context.contextSize;
    };
    return { llama, chat, fits };
  } catch (error) {
    await llama?.dispose();
    signal.throwIfAborted();
    throw localError('مدل محلی بارگذاری نشد. نصب مدل و حافظهٔ آزاد دستگاه را بررسی کنید.', error);
  }
}

export async function* streamLocal({ messages, signal = new AbortController().signal }) {
  signal.throwIfAborted();
  if (!localModel) throw localError('مدل محلی نصب نشده است.');
  if (busy) throw localError('مدل محلی در حال پاسخ دادن است. چند لحظه بعد دوباره تلاش کنید.');
  busy = true;
  clearTimeout(idleTimer);
  const cancel = new AbortController();
  let generation;
  try {
    await unloading;
    signal.throwIfAborted();
    runtime ??= await loadRuntime(signal);
    const history = localHistory(messages.map(message => message.role === 'system'
      ? { ...message, content: message.content + ' Keep your answers concise. نام تو آی‌داک است.' }
      : message), runtime.fits);
    // The native callback emits text, while the HTTP route consumes an async iterator.
    const chunks = new Readable({ objectMode: true, read() {} });
    generation = runtime.chat.generateResponse(history, {
      maxTokens, temperature: 0.3, topK: 20, topP: 0.8,
      signal: AbortSignal.any([signal, cancel.signal]),
      onTextChunk: content => chunks.push({ choices: [{ delta: { content } }] }),
    }).then(({ metadata }) => {
      const finish_reason = metadata.stopReason === 'maxTokens' ? 'length' : 'stop';
      chunks.push({ choices: [{ delta: {}, finish_reason }] });
      chunks.push(null);
    }, error => chunks.destroy(error));
    yield* chunks;
  } finally {
    cancel.abort();
    await generation;
    busy = false;
    if (runtime) {
      idleTimer = setTimeout(() => {
        // The backend owns the weights, context and sequence. Wait for all to free before reloading.
        unloading = runtime.llama.dispose().catch(() => {});
        runtime = undefined;
      }, 150_000).unref();
    }
  }
}
