import { streamChat, messageText } from './client.mjs';
import { byId as $, el, icon, toast, userView, assistantView, renderAnswer, sourceLinks } from './ui.mjs';
import { saveChat, setupHistory } from './history.mjs';

const input = $('prompt');
const send = $('send');
const messages = $('messages');
const thread = $('thread');
const blankChat = () => ({ id: crypto.randomUUID(), messages: [] });
let chat = blankChat();
let request;
let selected;
let file;
let webSearch = false;
let follow = true;

function updateTheme() {
  const label = document.documentElement.dataset.theme === 'dark' ? 'حالت روشن' : 'حالت تاریک';
  $('theme').title = label;
  $('theme').setAttribute('aria-label', label);
}
$('theme').onclick = () => {
  const root = document.documentElement;
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem('idoc.theme', root.dataset.theme); } catch { /* Session-only theme. */ }
  updateTheme();
};
updateTheme();

function menu(open) {
  $('models').hidden = !open;
  $('model').setAttribute('aria-expanded', String(open));
  if (open) $('models').querySelector('[aria-pressed=true]')?.focus();
}
$('model').onclick = () => menu($('models').hidden);
for (const event of ['click', 'focusin']) document.addEventListener(event, e => {
  if (!e.target.closest('.model-picker')) menu(false);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('models').hidden) {
    menu(false);
    $('model').focus();
  }
});

function selectModel(model) {
  selected = model;
  $('model-name').textContent = model.name;
  $('model').title = model.local ? 'مدل محلی روی همین دستگاه' : 'مدل ابری، ارسال متن گفت‌وگو به Groq';
  for (const option of $('models').children) {
    const active = option.dataset.id === model.id;
    option.setAttribute('aria-pressed', String(active));
    option.lastElementChild.hidden = !active;
  }
  menu(false);
  refresh();
}

async function configure() {
  try {
    const response = await fetch('/api/config');
    if (!response.ok) throw new Error();
    const config = await response.json();
    if (!config.configured) {
      $('notice').textContent = 'مدل محلی رو نصب کن یا کلید Groq رو در فایل .env تنظیم کن و سرور رو دوباره اجرا کن.';
      $('notice').hidden = false;
      return;
    }
    const choices = config.models.filter(model => model.local || config.groqConfigured);
    for (const model of choices) {
      const option = el('button');
      option.type = 'button';
      option.dataset.id = model.id;
      const name = el('span');
      name.append(el('bdi', '', model.name), el('small', '', model.local ? 'محلی روی این دستگاه' : 'ارسال گفت‌وگو به Groq'));
      option.append(icon(model.local ? 'monitor' : 'cloud'), name, icon('check'));
      option.onclick = () => {
        selectModel(model);
        input.focus();
      };
      $('models').append(option);
    }
    $('web').hidden = !config.searchConfigured;
    selectModel(choices.find(m => m.id === config.defaultModel) || choices[0]);
  } catch {
    $('notice').textContent = 'اتصال به سرور برقرار نشد. بعد از اجرای npm start صفحه رو تازه کن.';
    $('notice').hidden = false;
  }
}

function stickToEnd() {
  if (follow) thread.scrollTop = thread.scrollHeight;
}
thread.onscroll = () => {
  follow = thread.scrollHeight - thread.clientHeight - thread.scrollTop < 75;
  $('latest').hidden = follow;
};
$('latest').onclick = () => { follow = true; stickToEnd(); };

function refresh() {
  input.style.height = 'auto';
  input.style.height = input.scrollHeight + 'px';
  const length = messageText({ role: 'user', content: input.value.trim(), file }).length;
  const limit = webSearch ? 500 : 12000;
  $('count').hidden = length < limit * .85;
  $('count').classList.toggle('exceeded', length > limit);
  $('count').textContent = length + '/' + limit;
  $('attachment').hidden = !file;
  $('attachment').querySelector('bdi').textContent = file?.name || '';
  $('web').setAttribute('aria-pressed', String(webSearch));
  $('model').disabled = !selected || !!request;
  $('web').disabled = !!request;
  $('attach').disabled = !!request;
  send.disabled = !request && (!selected || !length || length > limit);
  const description = request ? 'توقف پاسخ' : 'ارسال پیام';
  send.setAttribute('aria-label', description);
  send.title = description;
  send.querySelector('use').setAttribute('href', '/public/icons.svg#' + (request ? 'stop' : 'up'));
  stickToEnd();
}
input.oninput = refresh;
input.onkeydown = event => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    if (!request) $('composer').requestSubmit();
  }
};
$('web').onclick = () => {
  if (file) return toast('برای جست‌وجو در وب، اول فایل پیوست رو بردار.');
  webSearch = !webSearch;
  if (webSearch) toast('فقط متن پیام بعدی برای جست‌وجو به Jina فرستاده می‌شه.');
  refresh();
  input.focus();
};
$('detach').onclick = () => { file = null; refresh(); input.focus(); };
$('attach').onclick = () => {
  if (webSearch) return toast('برای پیوست فایل، جست‌وجوی وب رو خاموش کن.');
  $('file').click();
};
$('file').onchange = async event => {
  const upload = event.target.files[0];
  event.target.value = '';
  if (!upload) return;
  const original = chat;
  if (upload.size > 48000) return toast('فایل متنی باید کوچک‌تر از ۴۸ کیلوبایت باشه.');
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(await upload.arrayBuffer());
    if (original !== chat || request || webSearch) return;
    if (!text.trim() || text.includes('\0')) throw new Error();
    const payload = { name: upload.name, text };
    if (messageText({ role: 'user', file: payload }).length > 12000) return toast('این فایل بیش از ۱۲ هزار نویسه داره.');
    file = payload;
    refresh();
    input.focus();
  } catch { toast('یک فایل متنی غیرخالی با کدگذاری UTF-8 انتخاب کن.'); }
};

const suggestions = {
  idea: 'برای این موضوع چند ایدهٔ خلاقانه پیشنهاد بده',
  write: 'یک متن کوتاه و جذاب دربارهٔ',
  code: 'برای انجام این کار یک نمونه کد بنویس و توضیحش بده',
  translate: 'این متن رو به انگلیسی روان ترجمه کن',
  summary: 'نکات اصلی این متن رو خلاصه کن',
};
$('suggestions').onclick = event => {
  const task = event.target.closest('button')?.dataset.task;
  if (!task) return;
  const before = input.value.replace(/^(?:.*)\n\n/, prefix =>
    Object.values(suggestions).some(item => prefix === item + '\n\n') ? '' : prefix);
  input.value = suggestions[task] + '\n\n' + before;
  input.focus();
  refresh();
};

function showConversation() {
  const active = chat.messages.length > 0;
  document.body.classList.toggle('in-chat', active);
  thread.hidden = !active;
  $('welcome').hidden = $('suggestions').hidden = active;
  $('latest').hidden = true;
  messages.replaceChildren(...chat.messages.map((message, index) => {
    if (message.role === 'user') return userView(message);
    return assistantView(message, index === chat.messages.length - 1 ? retry : null);
  }));
  follow = true;
  refresh();
}

function openChat(next = blankChat()) {
  if (request) {
    request.abort();
    request = null;
    saveChat(chat);
  }
  chat = next;
  file = null;
  input.value = '';
  webSearch = false;
  menu(false);
  showConversation();
}
$('new').onclick = () => {
  openChat();
  input.focus();
};
setupHistory(() => chat, openChat);

function retry() {
  if (request || !selected) return;
  const last = chat.messages.at(-1);
  if (last?.role !== 'assistant') return;
  chat.messages.pop();
  // Repeating a request uses the current web toggle, never an old search permission.
  generate();
}

async function generate() {
  const controller = new AbortController();
  request = controller;
  const web = webSearch;
  webSearch = false;
  const answer = { role: 'assistant', content: '', incomplete: true };
  showConversation();
  const row = assistantView(answer, null, true);
  const body = row.querySelector('.answer-body');
  const status = row.querySelector('.waiting span');
  const loading = selected.local ? 'در حال آماده‌سازی مدل محلی…' : 'در حال دریافت پاسخ…';
  status.textContent = web ? 'در حال جست‌وجو در وب…' : loading;
  $('announcement').textContent = status.textContent;
  const slow = setTimeout(() => {
    if (selected?.local && !answer.content) status.textContent = 'اولین پاسخ مدل محلی ممکنه کمی طول بکشه…';
  }, 10000);
  messages.append(row);
  stickToEnd();
  chat.messages.push(answer);
  saveChat(chat);
  let frame;
  try {
    await streamChat({
      model: selected.id, messages: chat.messages.slice(0, -1), signal: controller.signal, webSearch: web,
      onSources(sources) {
        answer.sources = sources;
        body.after(sourceLinks(sources));
        status.textContent = loading;
        stickToEnd();
      },
      onDelta(delta) {
        answer.content += delta;
        if (!frame) frame = requestAnimationFrame(() => {
          frame = null;
          renderAnswer(body, answer.content);
          stickToEnd();
        });
      },
    });
    answer.incomplete = false;
  } catch (error) {
    if (!controller.signal.aborted) answer.error = error.message;
  } finally {
    clearTimeout(slow);
    cancelAnimationFrame(frame);
    if (request === controller) {
      request = null;
      row.replaceWith(assistantView(answer, retry));
      $('announcement').textContent = answer.error || (answer.incomplete ? 'پاسخ متوقف شد.' : 'پاسخ آماده است.');
      saveChat(chat);
      refresh();
    }
  }
}
$('composer').onsubmit = event => {
  event.preventDefault();
  if (request) return request.abort();
  const content = input.value.trim();
  if (!selected || (!content && !file)) return;
  const message = { role: 'user', content, ...(file && { file }) };
  if (messageText(message).length > (webSearch ? 500 : 12000)) return toast('پیام رو کوتاه‌تر کن.');
  chat.messages.push(message);
  input.value = '';
  file = null;
  if (matchMedia('(pointer: fine)').matches) input.focus();
  generate();
};
window.addEventListener('resize', refresh);
window.addEventListener('pagehide', () => {
  if (request) { request.abort(); saveChat(chat); }
});
configure();
