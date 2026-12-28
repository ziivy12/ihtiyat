import { h, clear, field, passwordInput, busy, L } from '../ui.js';

function timetableArt() {
  // زخرفة من شكل الجدول المدرسي: خمسة أيام × ثماني حصص، وحصة احتياط مميزة
  const on = new Set([0, 2, 3, 6, 9, 10, 12, 15, 17, 18, 21, 24, 25, 28, 30, 33, 35, 36, 38]);
  const cells = [];
  for (let i = 0; i < 40; i++) cells.push(h('span', { class: i === 19 ? 'sub' : on.has(i) ? 'on' : '' }));
  return h('div', { class: 'timetable-art', 'aria-hidden': 'true' }, cells);
}

/** build.mjs يضع ناتج هذه الدالة داخل index.html، فتظهر صفحة الدخول قبل تحميل أي كود */
export function render(root, { warm, enter, preload } = {}) {
  document.title = 'الاحتياط الإلكتروني — مدرسة زياد بن المهلب';
  // ما كتبه المستخدم قبل اكتمال التحميل يبقى مكانه
  const before = (n) => root.querySelector(`.login input[name="${n}"]`), had = { id: before('employeeId')?.value || '', pw: before('password')?.value || '', at: root.contains(document.activeElement) ? document.activeElement.name : '' };
  const err = h('div', { class: 'form-error', role: 'alert', hidden: true });
  const empId = h('input', {
    class: 'input ltr', name: 'employeeId', inputmode: 'numeric', autocomplete: 'username',
    required: true, maxlength: '12', placeholder: 'مثال: 12345678', id: 'emp'
  });
  const pw = passwordInput({ name: 'password', required: true, placeholder: '••••••••', id: 'pw' });
  const submit = h('button', { class: 'btn block', type: 'submit' }, 'تسجيل الدخول');

  const form = h('form', { class: 'login-form', novalidate: true },
    h('h2', null, 'تسجيل الدخول'),
    h('p', { class: 'lede' }, 'ادخل برقمك الوظيفي والرمز السري.'),
    err,
    field('الرقم الوظيفي', empId),
    field('الرمز السري', pw),
    submit,
    h('p', { class: 'small muted' },
      'نسيت الرمز السري؟ تواصل مع مسؤول الاحتياط لتعيين رمز جديد.'));

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (submit.disabled) return;
    err.hidden = true;
    const id = L.toWesternDigits(empId.value).trim();
    const pass = pw.input.value;
    if (!/^\d{4,12}$/.test(id)) return show('اكتب الرقم الوظيفي بالأرقام فقط.', empId);
    if (!pass) return show('اكتب الرمز السري.', pw.input);
    busy(submit, async () => {
      try { await enter(id, pass); } catch (ex) { show(ex.message || 'تعذر تسجيل الدخول. حاول مجددًا.', ex.code === 'credentials' ? pw.input : null); }
    });
  });
  function show(msg, focusEl) {
    err.textContent = msg; err.hidden = false;
    if (focusEl) { focusEl.setAttribute('aria-invalid', 'true'); focusEl.focus(); }
  }
  [empId, pw.input].forEach((i) => i.addEventListener('input', () => { i.removeAttribute('aria-invalid'); if (warm) warm(); }));

  clear(root, h('main', { class: 'login' },
    h('section', { class: 'login-brand' },
      h('div', null,
        h('img', { class: 'brand-logo', src: 'icons/logo-256.png', alt: 'شعار مدرسة زياد بن المهلب', width: '112', height: '112' }),
        h('div', { class: 'school' }, 'مدرسة زياد بن المهلب'),
        h('div', { class: 'system' }, 'الاحتياط الإلكتروني'),
        timetableArt()),
      h('div', { class: 'place' }, h('div', null, 'محافظة شمال الباطنة، سلطنة عُمان'), h('div', null, 'العام الدراسي 2026/2027'))),
    h('section', { class: 'login-form-wrap' }, form)));
  if (!enter) return;
  empId.value = had.id; pw.input.value = had.pw;
  (had.at === 'password' ? pw.input : empId).focus({ preventScroll: true });
  // بقية التطبيق تُحمَّل والمستخدم يكتب، فيفتح بعد الدخول مباشرة
  const idle = window.requestIdleCallback || ((f) => setTimeout(f, 300));
  idle(() => { warm(); preload(); });
  if (window.__submit) { window.__submit = 0; form.requestSubmit(); }
}
