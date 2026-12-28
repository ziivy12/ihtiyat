// أدوات بناء الواجهة: عناصر، أيقونات، رسائل، نوافذ.
import L from './logic.js';
export { L };

export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k in el && typeof v !== 'string') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  append(el, children);
  return el;
}
function append(el, children) {
  for (const c of children) {
    if (c == null || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}
export function clear(el, ...children) { el.replaceChildren(); append(el, children); return el; }

const P = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  users: 'M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM21 19v-1a4 4 0 0 0-3-3.87M15.5 3.13a3.5 3.5 0 0 1 0 6.75',
  grid: 'M3 4h18v16H3zM3 9h18M3 14h18M9 4v16M15 4v16',
  absent: 'M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM17 8l4 4M21 8l-4 4',
  swap: 'M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4',
  check: 'M20 6 9 17l-5-5',
  checkCircle: 'M21 12a9 9 0 1 1-9-9 9 9 0 0 1 9 9zM8 12.5l2.5 2.5L16 9.5',
  bell: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  eyeOff: 'M9.9 4.24A9.12 9.12 0 0 1 12 4c6.5 0 10 7 10 7a18.5 18.5 0 0 1-2.16 3.19M6.6 6.6C3.9 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6M2 2l20 20M9.9 9.9a3 3 0 0 0 4.2 4.2',
  plus: 'M12 5v14M5 12h14',
  upload: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12',
  download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
  menu: 'M3 6h18M3 12h18M3 18h18',
  x: 'M18 6 6 18M6 6l12 12',
  send: 'M22 2 11 13M22 2l-7 20-4-9-9-4z',
  key: 'M21 2l-2 2m-7.6 7.6a5.5 5.5 0 1 1-7.78 7.78 5.5 5.5 0 0 1 7.78-7.78zm0 0L15.5 7.5m0 0 3 3L22 7l-3-3m-3.5 3.5L19 4',
  calendar: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  more: 'M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM19 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM5 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z',
  share: 'M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 6l-4-4-4 4M12 2v13'
};
export function icon(name, cls = 'icon') {
  const ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('class', cls);
  s.setAttribute('fill', 'none');
  s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', '1.8');
  s.setAttribute('stroke-linecap', 'round');
  s.setAttribute('stroke-linejoin', 'round');
  s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', P[name] || '');
  s.append(p);
  return s;
}

export function toast(msg, kind = '') {
  const box = document.getElementById('toasts');
  if (!msg) return;
  // الرسالة نفسها لا تتكرر فوق بعضها (مثل انقطاع الشبكة أثناء أكثر من قراءة)
  [...box.children].forEach((c) => { if (c.textContent === msg) c.remove(); });
  const t = h('div', { class: `toast ${kind}`, role: kind === 'err' ? 'alert' : 'status' }, msg);
  box.append(t);
  // النافذة المفتوحة تغطي بقية الصفحة، فترتفع الرسالة فوقها
  try { if (box.showPopover) { if (box.matches(':popover-open')) box.hidePopover(); box.showPopover(); } } catch { /* المتصفح لا يدعمها */ }
  setTimeout(() => t.remove(), kind === 'err' ? 6000 : 3500);
}

/** يعطل الزر ويعرض مؤشرًا أثناء العملية. */
export async function busy(btn, fn) {
  if (!btn) return fn();
  const old = [...btn.childNodes];
  btn.disabled = true;
  btn.replaceChildren(h('span', { class: 'spin', 'aria-hidden': 'true' }), h('span', null, 'جارٍ التنفيذ…'));
  try { return await fn(); } finally { btn.disabled = false; btn.replaceChildren(...old); }
}

/** نافذة حوار. ترجع وعدًا بقيمة onOk أو null عند الإلغاء. */
export function modal({ title, body, okText = 'حفظ', cancelText = 'إلغاء', danger = false, onOk, wide = false }) {
  return new Promise((resolve) => {
    const err = h('div', { class: 'form-error', hidden: true, role: 'alert' });
    const ok = h('button', { class: `btn ${danger ? 'danger' : ''}`, type: 'submit' }, okText);
    const cancel = h('button', { class: 'btn ghost', type: 'button' }, cancelText);
    const head = h('h2', { tabindex: '-1' }, title);
    head.setAttribute('autofocus', '');
    const form = h('form', { method: 'dialog' },
      h('div', { class: 'm-head' }, head),
      h('div', { class: 'm-body' }, err, body),
      h('div', { class: 'm-foot' }, onOk !== false ? ok : null, cancel));
    const dlg = h('dialog', { class: 'modal', style: wide ? { width: 'min(880px, calc(100vw - 24px))' } : null }, form);
    document.body.append(dlg);
    let done = false;
    const close = (v) => { if (done) return; done = true; if (dlg.open) dlg.close(); dlg.remove(); resolve(v); };
    dlg.addEventListener('close', () => close(null));
    cancel.addEventListener('click', () => close(null));
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(null); });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      err.hidden = true;
      if (!onOk) return close(true);
      try {
        const v = await busy(ok, () => onOk(form));
        if (v !== false) close(v === undefined ? true : v);
      } catch (ex) {
        err.textContent = ex.message || 'تعذر تنفيذ العملية.';
        err.hidden = false;
      }
    });
    dlg.showModal();
    const first = form.querySelector('input:not([type=hidden]), select, textarea');
    // خانات التاريخ والوقت والقوائم تفتح منتقيها في الآيفون بمجرد التركيز، فلا تُفتح إلا بضغطة المستخدم
    if (first && !first.matches('select, [type=date], [type=time]')) first.focus(); else head.focus();
  });
}

/** يغلق النوافذ المفتوحة عند الانتقال لصفحة أخرى */
export const closeModals = () => document.querySelectorAll('dialog.modal').forEach((d) => d.close());

export const confirmBox = (title, text, okText = 'تأكيد', danger = false) =>
  modal({ title, body: h('p', null, text), okText, danger });

export function statusBadge(state) {
  const map = {
    pending: '🟠 بانتظار التأكيد',
    acknowledged: '🟢 تم تأكيد الاطلاع',
    overdue: '🔴 لم يتم التأكيد',
    declined: '🔴 اعتذر عن الحصة',
    cancelled: 'ملغاة'
  };
  const text = map[state] || STATE_TEXT[state] || String(state || '');
  return h('span', { class: `status ${state}` }, text.replace(/^[^\s؀-ۿ]+\s/, ''));
}

/* المظهر: فاتح / داكن / تلقائي حسب الجهاز (يُحفظ على هذا الجهاز) */
const THEME_KEY = 'zbm-theme';
export function getTheme() {
  try { return localStorage.getItem(THEME_KEY) || 'light'; } catch { return 'light'; }
}
export function applyTheme(pref = getTheme()) {
  const dark = pref === 'dark' || (pref === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#0B1513' : '#0F3D3A');
}
export function setTheme(pref) {
  try { localStorage.setItem(THEME_KEY, pref); } catch {}
  applyTheme(pref);
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (getTheme() === 'system') applyTheme('system'); });
export function themePicker() {
  const opts = [['light', 'فاتح', 'sun'], ['dark', 'داكن', 'moon'], ['system', 'تلقائي حسب الجهاز', 'auto']];
  const wrap = h('div', { class: 'theme-pick', role: 'radiogroup', 'aria-label': 'المظهر' });
  const draw = () => {
    const cur = getTheme();
    clear(wrap, opts.map(([v, label, ic]) => h('button', {
      type: 'button', class: 'chip', role: 'radio', 'aria-checked': String(cur === v),
      onclick: () => { setTheme(v); draw(); }
    }, themeIcon(ic), label)));
  };
  draw();
  return wrap;
}
export function themeToggle() {
  const btn = h('button', { class: 'btn quiet', type: 'button' });
  const draw = () => {
    const dark = document.documentElement.dataset.theme === 'dark';
    btn.setAttribute('aria-label', dark ? 'الوضع الفاتح' : 'الوضع الداكن');
    btn.title = btn.getAttribute('aria-label');
    clear(btn, themeIcon(dark ? 'sun' : 'moon'));
  };
  btn.addEventListener('click', () => { setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'); draw(); });
  draw();
  return btn;
}
function themeIcon(k) {
  const d = {
    sun: 'M12 4V2m0 20v-2m8-8h2M2 12h2m13.66-5.66 1.41-1.41M4.93 19.07l1.41-1.41m0-11.32L4.93 4.93m14.14 14.14-1.41-1.41M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z',
    moon: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z',
    auto: 'M12 3a9 9 0 1 0 0 18V3z M12 3a9 9 0 0 1 0 18'
  }[k];
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('width', '16'); svg.setAttribute('height', '16');
  svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor'); svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); path.setAttribute('d', d); svg.appendChild(path);
  return svg;
}
export const STATE_TEXT = { pending: 'بانتظار التأكيد', acknowledged: 'تم تأكيد الاطلاع', overdue: 'لم يتم التأكيد', declined: 'اعتذر عن الحصة', cancelled: 'ملغاة' };

let fid = 0;
export function field(label, input, hint) {
  const el = input.input || input; // خانة الرمز داخل غلاف فيه زر الإظهار
  if (!el.id) el.id = 'f' + (++fid);
  if (hint) el.setAttribute('aria-describedby', el.id + '-h');
  return h('div', { class: 'field' }, h('label', { for: el.id }, label), input, hint ? h('span', { class: 'hint', id: el.id + '-h' }, hint) : null);
}

export function passwordInput(attrs = {}) {
  const input = h('input', { class: 'input', type: 'password', autocomplete: 'current-password', ...attrs });
  const btn = h('button', { type: 'button', 'aria-label': 'إظهار الرمز السري', title: 'إظهار الرمز السري' }, icon('eye'));
  btn.addEventListener('click', () => {
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    btn.replaceChildren(icon(show ? 'eyeOff' : 'eye'));
    btn.setAttribute('aria-label', show ? 'إخفاء الرمز السري' : 'إظهار الرمز السري');
  });
  const wrap = h('div', { class: 'pw' }, input, btn);
  wrap.input = input;
  return wrap;
}

const loaded = {};
export function loadScript(lib) {
  const src = typeof lib === 'string' ? lib : lib.src;
  if (!loaded[src]) {
    loaded[src] = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src; s.onload = res; s.onerror = () => { delete loaded[src]; s.remove(); rej(new Error('تعذر تحميل مكتبة مطلوبة. تحقق من الاتصال.')); };
      document.head.append(s);
    });
  }
  return loaded[src];
}
// مكتبات كبيرة محفوظة داخل الموقع، ولا تُحمَّل إلا عند الحاجة إليها
export const LIBS = { xlsx: { src: 'lib/xlsx.full.min.js' }, pdfjs: 'lib/pdf.min.js', pdfjsWorker: 'lib/pdf.worker.min.js' };

// اسم المعلم مع مادته بين قوسين، لقوائم الاختيار
export const withSubject = (t) => (t.subject ? `${t.name} (${t.subject})` : (t.label || t.name));
/** اسم المعلم مع مادته من قائمة المعلمين، أو الاسم المحفوظ إن لم يوجد */
export const nameOf = (map, id, fallback) => { const t = map && map.get && map.get(id); return t ? withSubject(t) : (fallback || ''); };

export function teacherOptions(teachers, selected, placeholder = 'اختر المعلم') {
  return [h('option', { value: '' }, placeholder),
    ...teachers.map((t) => h('option', { value: t.id, selected: t.id === selected }, withSubject(t)))];
}

/** يعيد رسم جزء من الصفحة دون أن يضيع ما كتبه المستخدم أو فتحه: العناصر المميزة بـ data-k تحتفظ بحالتها */
export function redraw(box, draw) {
  const old = new Map([...box.querySelectorAll('[data-k]')].map((e) => [e.dataset.k, e.tagName === 'DETAILS' ? e.open : e.value]));
  const a = box.contains(document.activeElement) ? document.activeElement : null, key = a && (a.dataset.k || (a.type === 'radio' && `${a.name}|${a.value}`)), pos = a && a.type === 'text' ? [a.selectionStart, a.selectionEnd] : null;
  draw();
  box.querySelectorAll('[data-k]').forEach((e) => { const v = old.get(e.dataset.k); if (v === undefined) return; if (e.tagName === 'DETAILS') e.open = e.open || v; else e.value = v; });
  if (!key) return;
  const t = [...box.querySelectorAll('[data-k], input[type=radio]')].find((e) => (e.dataset.k || `${e.name}|${e.value}`) === key);
  if (t) { t.focus({ preventScroll: true }); if (pos) t.setSelectionRange(...pos); }
}

export function addDays(dateStr, n) {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/** أقرب يوم دراسي (للأمام) من تاريخ معين. */
export function nextSchoolDay(dateStr) {
  let d = dateStr;
  for (let i = 0; i < 7 && L.schoolDayIndex(d) < 0; i++) d = addDays(d, 1);
  return d;
}
export function weekRange(dateStr) {
  const di = new Date(dateStr + 'T00:00:00Z').getUTCDay();
  const start = addDays(dateStr, -di);
  return [start, addDays(start, 4)];
}
export function monthRange(dateStr) {
  const [y, m] = dateStr.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [`${y}-${String(m).padStart(2, '0')}-01`, `${y}-${String(m).padStart(2, '0')}-${last}`];
}
export function dayLabel(dateStr) {
  const di = L.schoolDayIndex(dateStr);
  const wd = new Date(dateStr + 'T00:00:00Z').getUTCDay();
  const names = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  return di >= 0 ? L.DAYS[di] : names[wd];
}
export function tsText(ts) {
  if (!ts || !ts.toDate) return '—';
  const d = ts.toDate();
  return d.toLocaleString('ar-OM', { timeZone: 'Asia/Muscat', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', numberingSystem: 'latn' });
}

/** شريط اليوم الدراسي: الطابور، الحصص 1–4، الفسحة، الحصص 5–8. */
export function dayRail(slots, settings, extraClass = '') {
  const brk = (label, x) => x && x.start
    ? h('div', { class: 'brk', title: `${label}: ${L.formatRangeAr(x.start, x.end)}`, 'aria-label': `${label} ${L.formatRangeAr(x.start, x.end)}` }, label)
    : h('div', { class: 'brk empty', 'aria-hidden': 'true' });
  return h('div', { class: `rail day ${extraClass}` },
    brk('الطابور', settings && settings.assembly), slots.slice(0, 4),
    brk('الفسحة', settings && settings.recess), slots.slice(4));
}

/** رأس أعمدة الحصص مع وقت البداية */
export function periodHead(p, settings) {
  const pt = ((settings && settings.periods) || [])[p - 1];
  return h('th', { title: pt && pt.start ? `الحصة ${L.periodName(p)}: ${L.formatRangeAr(pt.start, pt.end)}` : '' },
    p, pt && pt.start ? h('div', { class: 'ptime num' }, L.formatTimeAr(pt.start).replace(/ [صم]$/, '')) : null);
}

/** عدد الحصص بصيغة عربية سليمة */
export function periodsAr(n) {
  if (n === 1) return 'حصة واحدة';
  if (n === 2) return 'حصتان';
  if (n >= 3 && n <= 10) return `${n} حصص`;
  return `${n} حصة`;
}