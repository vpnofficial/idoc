import { byId, el, icon, tool, toast } from './ui.mjs';

const prefix = 'idoc.chat.';
const sessions = new Map();
const drawer = byId('drawer');
const search = byId('search');
const confirm = byId('confirm');
const date = new Intl.DateTimeFormat('fa-IR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const title = chat => chat.messages[0].content || chat.messages[0].file?.name || 'گفت‌وگوی جدید';
const normalize = text => text.toLowerCase().replaceAll('ي','ی').replaceAll('ك','ک').replace(/[\s‌]+/g, '');

try {
  for (const key of Object.keys(localStorage).filter(key => key.startsWith(prefix))) {
    try {
      const item = JSON.parse(localStorage.getItem(key));
      if (item?.id && prefix + item.id === key && item.messages?.[0]?.role === 'user' &&
          Array.isArray(item.messages) && item.messages.every(m => typeof m?.content === 'string') &&
          Number.isFinite(item.updated)) sessions.set(item.id, item);
    } catch { /* A damaged entry should not hide the other chats. */ }
  }
} catch { toast('ذخیرهٔ تاریخچه در این مرورگر فعال نیست.'); }

export function saveChat(chat) {
  if (!chat.messages.length) return;
  chat.updated = Date.now();
  sessions.set(chat.id, chat);
  try { localStorage.setItem(prefix + chat.id, JSON.stringify(chat)); }
  catch { toast('جا برای ذخیرهٔ تاریخچه کافی نیست. این گفت‌وگو فعلاً فقط در صفحه می‌مونه.'); }
}

export function setupHistory(current, open) {
  function populate() {
    const list = byId('history-list');
    list.replaceChildren();
    const term = normalize(search.value);
    const visible = Array.from(sessions.values()).sort((a, b) => b.updated - a.updated)
      .filter(c => !term || c.messages.some(m => normalize(m.content + (m.file?.name || '')).includes(term)));
    if (!visible.length) list.append(el('p', 'empty', term ? 'گفت‌وگویی پیدا نشد.' : 'هنوز گفت‌وگویی نداری.'));
    for (const chat of visible) {
      const row = el('div', 'history-row');
      if (chat.id === current().id) row.classList.add('current');
      const select = el('button', 'history-select');
      const info = el('span');
      info.append(el('bdi', '', title(chat).slice(0, 90)), el('small', '', date.format(chat.updated)));
      select.append(icon('chat'), info);
      select.onclick = () => {
        drawer.close();
        if (current().id !== chat.id) open(chat);
      };
      const remove = tool('trash', 'حذف گفت‌وگو', () => {
        confirm.returnValue = '';
        confirm.onclose = () => {
          if (confirm.returnValue !== 'delete') return;
          if (current().id === chat.id) open();
          sessions.delete(chat.id);
          try { localStorage.removeItem(prefix + chat.id); } catch { toast('حذف از حافظهٔ مرورگر ممکن نشد.'); }
          populate();
        };
        confirm.showModal();
      });
      remove.classList.add('remove');
      row.append(select, remove);
      list.append(row);
    }
  }
  search.oninput = populate;
  byId('history').onclick = () => {
    search.value = '';
    populate();
    drawer.showModal();
  };
  drawer.querySelector('[data-close]').onclick = () => drawer.close();
  drawer.onclick = event => {
    if (event.target === drawer && event.clientX < drawer.getBoundingClientRect().left) drawer.close();
  };
}
