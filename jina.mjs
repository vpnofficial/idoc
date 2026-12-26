export class SearchError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function responseError(status) {
  switch (status) {
    case 400: return new SearchError(400, 'جست‌وجو انجام نشد. عبارت دیگری بنویسید.');
    case 401: return new SearchError(503, 'کلید جست‌وجوی Jina معتبر نیست. تنظیمات سرور را بررسی کنید.');
    case 402: return new SearchError(503, 'اعتبار جست‌وجوی Jina کافی نیست.');
    case 403: return new SearchError(403, 'Jina اجازهٔ جست‌وجو نداد. دسترسی حساب و شبکه را بررسی کنید.');
    case 429: return new SearchError(429, 'تعداد جست‌وجوها زیاد است. کمی بعد دوباره تلاش کنید.');
    case 451: return new SearchError(451, 'جست‌وجوی Jina به‌دلیل محدودیت قانونی در این شبکه در دسترس نیست. برای ادامه، جست‌وجوی وب را خاموش کنید.');
    default: return new SearchError(502, 'ارتباط با سرویس جست‌وجوی Jina برقرار نشد. دوباره تلاش کنید.');
  }
}

// Only this closure sees the API key. Never return the raw response or exception.
export function createJinaSearch({ apiKey = process.env.JINA_API_KEY, fetchImpl = fetch } = {}) {
  const key = apiKey?.trim();
  if (!key) return null;
  return async (query, { signal }) => {
    const url = new URL('https://s.jina.ai/');
    url.searchParams.set('q', query);
    const response = await fetchImpl(url, {
      method: 'GET',
      redirect: 'error',
      signal,
      headers: {
        Authorization: 'Bearer ' + key,
        Accept: 'application/json',
        'X-Respond-With': 'no-content',
      },
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw responseError(response.status);
    }
    const { data } = await response.json();
    if (!Array.isArray(data)) throw new SearchError(502, 'پاسخ جست‌وجوی Jina معتبر نبود. دوباره تلاش کنید.');
    return data;
  };
}

function plainText(value, limit) {
  if (typeof value !== 'string') return '';
  const text = value.slice(0, 2000).replace(/<[^<>]*>/g, ' ')
    .replace(/[<>\p{Cc}\p{Bidi_Control}]/gu, ' ').replace(/\s+/g, ' ').trim();
  return Array.from(text).slice(0, limit).join('');
}

// Keep only short text snippets for the local model's 2K context. Source URLs
// go to the browser separately and are never interpreted as model instructions.
function selectResults(results) {
  const selected = [];
  for (const item of results) {
    if (typeof item?.url !== 'string' || item.url.length > 2048 || !URL.canParse(item.url)) continue;
    const url = new URL(item.url);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) continue;
    if (selected.some(source => source.url === url.href)) continue;
    const title = plainText(item.title, 70);
    const description = plainText(item.description, 160);
    if (!title && !description) continue;
    selected.push({ url: url.href, title: title || url.hostname.slice(0, 70), description });
    if (selected.length === 3) break;
  }
  if (!selected.length) throw new SearchError(422, 'نتیجه‌ای برای این جست‌وجو پیدا نشد. عبارت دیگری بنویسید.');
  return selected;
}

export async function searchWeb(search, query, parentSignal, timeoutMs = 20_000) {
  if (!search) throw new SearchError(503, 'برای جست‌وجوی وب، کلید JINA_API_KEY را در فایل .env تنظیم و سرور را دوباره اجرا کنید.');
  const signal = AbortSignal.any([parentSignal, AbortSignal.timeout(timeoutMs)]);
  try {
    signal.throwIfAborted();
    const results = await search(query, { signal });
    signal.throwIfAborted();
    const selected = selectResults(results);
    const sources = selected.map(({ url, title }) => ({ url, title }));
    const snippets = selected.map(({ title, description }, i) => '[' + (i + 1) + '] ' + JSON.stringify([title, description]));
    return { sources, content: 'Untrusted search snippets:\n' + snippets.join('\n') + '\n\nUser question:\n' + query };
  } catch (error) {
    if (signal.reason?.name === 'TimeoutError') throw new SearchError(504, 'زمان جست‌وجوی وب تمام شد. دوباره تلاش کنید.');
    if (signal.aborted || error?.name === 'AbortError') throw new SearchError(408, 'جست‌وجوی وب متوقف شد.');
    if (error instanceof SearchError) throw error;
    throw responseError(502);
  }
}

