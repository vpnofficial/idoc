const icons = '/public/icons.svg#';
export const byId = id => document.getElementById(id);
export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}
export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.classList.add('icon');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(svg.namespaceURI, 'use');
  use.setAttribute('href', icons + name);
  svg.append(use);
  return svg;
}
export function tool(name, label, action) {
  const button = el('button', 'tool');
  button.type = 'button';
  button.title = label;
  button.setAttribute('aria-label', label);
  button.append(icon(name));
  button.addEventListener('click', action);
  return button;
}
let toastTimer;
export function toast(text) {
  clearTimeout(toastTimer);
  const box = byId('toast');
  box.textContent = text;
  box.hidden = false;
  toastTimer = setTimeout(() => { box.hidden = true; }, 3700);
}

// No raw HTML, embedded resources or remote image requests in generated replies.
const md = window.markdownit({ html: false, breaks: true }).disable('image');
md.validateLink = url => /^https?:\/\//i.test(url);
md.renderer.rules.link_open = (tokens, idx, options, env, renderer) => {
  tokens[idx].attrSet('target', '_blank');
  tokens[idx].attrSet('rel', 'noopener noreferrer nofollow');
  return renderer.renderToken(tokens, idx, options);
};
export function renderAnswer(target, content) {
  target.innerHTML = md.render(content);
  for (const part of target.querySelectorAll('p,li,h1,h2,h3,h4,h5,h6,td,th')) part.dir = 'auto';
}

export function sourceLinks(sources) {
  const links = el('div', 'sources');
  for (const { url, title } of sources) {
    let address;
    try { address = new URL(url); } catch { continue; }
    if (!['https:', 'http:'].includes(address.protocol)) continue;
    const link = el('a');
    link.href = address.href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer nofollow';
    link.title = title;
    link.append(icon('globe'), el('bdi', '', title || address.hostname));
    links.append(link);
  }
  return links;
}

export function userView(message) {
  const row = el('article', 'user');
  row.setAttribute('aria-label', 'شما');
  const bubble = el('div', 'bubble');
  if (message.file) {
    const attachment = el('span', 'file-label');
    attachment.append(icon('summary'), el('bdi', '', message.file.name));
    bubble.append(attachment);
  }
  const text = el('div', 'text', message.content);
  text.dir = 'auto';
  bubble.append(text);
  row.append(bubble);
  return row;
}

export function assistantView(message, retry, pending = false) {
  const row = el('article', 'assistant');
  row.setAttribute('aria-label', 'آی‌داک');
  const logo = el('img');
  logo.src = '/public/logo.svg';
  logo.alt = '';
  logo.width = logo.height = 33;
  const answer = el('div', 'answer');
  const body = el('div', 'answer-body');
  row.append(logo, answer);
  answer.append(body);
  if (message.sources) answer.append(sourceLinks(message.sources));
  if (pending) {
    const waiting = el('div', 'waiting');
    waiting.append(el('i'), el('i'), el('i'), el('span'));
    body.append(waiting);
    return row;
  }
  if (message.content) renderAnswer(body, message.content);
  if (message.incomplete) {
    const note = el('p', 'problem', message.error || 'پاسخ متوقف شد.');
    if (!message.error) note.classList.add('stopped');
    answer.append(note);
  }
  const actions = el('div', 'answer-actions');
  if (message.content) {
    const copy = tool('copy', 'کپی پاسخ', async () => {
      try {
        await navigator.clipboard.writeText(message.content);
        copy.replaceChildren(icon('check'));
        setTimeout(() => copy.replaceChildren(icon('copy')), 1600);
      } catch { toast('مرورگر اجازهٔ کپی نداد. متن رو انتخاب و کپی کن.'); }
    });
    actions.append(copy);
  }
  if (retry) {
    const again = tool('retry', 'پاسخ دوباره', retry);
    if (message.incomplete) {
      again.className = 'retry';
      again.append('تلاش دوباره');
    }
    actions.append(again);
  }
  answer.append(actions);
  return row;
}
