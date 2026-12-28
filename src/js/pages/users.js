// إدارة حسابات المستخدمين: كل الحسابات في مكان واحد، وإنشاء حسابات كثيرة دفعة واحدة
import { h, clear, icon, toast, confirmBox, field, passwordInput, busy, loadScript, LIBS, withSubject, L } from '../ui.js';

let fb, ctx;
const digits = (s) => L.toWesternDigits(s).trim();

/** يربط كل سطر (رقم وظيفي واسم) بسجل المعلم في الجدول: بالمعرّف، ثم بالاسم، ثم بالاسم الأول والأخير */
export function matchRows(rows, teachers) {
  const byId = new Map(teachers.filter((t) => t.sourceId).map((t) => [t.sourceId.toUpperCase(), t])), byName = new Map();
  teachers.forEach((t) => { const n = L.normalizeName(t.name); byName.set(n, byName.has(n) ? null : t); });
  return rows.map((r) => {
    const cells = r.map((c) => digits(c == null ? '' : c)).filter(Boolean);
    const employeeId = cells.find((c) => /^\d{4,12}$/.test(c)), sid = cells.find((c) => /^T\d+$/i.test(c)), name = cells.filter((c) => /[\u0600-\u06FF]{2,}/.test(c)).sort((a, b) => b.length - a.length)[0];
    if (!employeeId || !name) return null;
    let t = (sid && byId.get(sid.toUpperCase())) || byName.get(L.normalizeName(name)) || null;
    if (!t) {
      const w = L.normalizeName(name).split(' '), c = teachers.filter((x) => { const y = L.normalizeName(x.name).split(' '); return y.length > 1 && y[0] === w[0] && y[y.length - 1] === w[w.length - 1]; });
      if (c.length === 1) t = c[0];
    }
    return { employeeId, name: name.replace(/\s+/g, ' '), t };
  }).filter(Boolean);
}

export function render(main, r, fbMod, context) {
  fb = fbMod; ctx = context;
  const box = h('div'), bulk = h('div');
  const search = h('input', { class: 'input', type: 'search', placeholder: 'ابحث بالاسم أو الرقم الوظيفي' });
  const show = h('select', { class: 'select' }, [['all', 'كل الحسابات'], ['teacher', 'المعلمون'], ['admin', 'المسؤولون'], ['off', 'الموقوفون']].map(([v, l]) => h('option', { value: v }, l)));
  let list = [];
  clear(main, ctx.head('إدارة حسابات المستخدمين', 'حسابات الدخول للمعلمين والمسؤولين.'),
    h('div', { class: 'filters' }, h('div', { class: 'field', style: { flex: '1', minWidth: '220px' } }, h('label', { for: 'user-search' }, 'بحث'), Object.assign(search, { id: 'user-search' })), field('عرض', show)),
    box, h('div', { style: { marginTop: '16px' } }, bulk));
  [search, show].forEach((e) => e.addEventListener('input', draw));

  function draw() {
    const q = L.normalizeName(search.value), num = digits(search.value);
    const rows = list.filter((p) => (show.value === 'all' || (show.value === 'off' ? p.active === false : p.role === show.value))
      && (!q || L.normalizeName(p.displayName).includes(q) || String(p.employeeId || '').includes(num)));
    clear(box, rows.length ? h('div', { class: 'table-wrap' }, h('table', { class: 't cards' },
      h('thead', null, h('tr', null, h('th', null, 'الاسم'), h('th', null, 'نوع الحساب'), h('th', null, 'الرقم الوظيفي'), h('th', null, 'الحالة'), h('th', null, h('span', { class: 'sr' }, 'إجراءات')))),
      h('tbody', null, rows.map((p) => {
        const t = p.teacherId && ctx.store.teachersById.get(p.teacherId), me = p.id === ctx.store.user.uid;
        return h('tr', null,
          h('td', null, h('b', null, p.displayName || (t && t.name) || 'مسؤول الاحتياط'), me ? h('span', { class: 'small muted', style: { marginInlineStart: '6px' } }, '(أنت)') : null),
          h('td', { 'data-l': 'نوع الحساب' }, p.role === 'admin' ? (p.title || 'مسؤول الاحتياط') + (t ? ' ومعلم' : '') : 'معلم'),
          h('td', { 'data-l': 'الرقم الوظيفي', class: 'num' }, p.employeeId || '—'),
          h('td', null, p.active === false ? h('span', { class: 'status cancelled' }, 'موقوف') : h('span', { class: 'status acknowledged' }, 'مفعّل')),
          h('td', { class: 'acts' }, h('div', { class: 'row' }, h('button', { class: 'btn quiet sm', type: 'button', onclick: () => (p.role === 'admin' ? ctx.adminDialog(p, load) : t && ctx.accountDialog(t).then(load)) }, icon('key'), 'الحساب'))));
      })))) : h('div', { class: 'panel empty' }, h('b', null, list.length ? 'لا توجد نتائج' : 'جارٍ التحميل…')));
  }
  function load() {
    fb.F.getDocs(fb.F.query(fb.F.collection(fb.db, 'users'), fb.F.orderBy('displayName'))).then((qs) => {
      list = qs.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.role === b.role ? String(a.displayName || '').localeCompare(String(b.displayName || ''), 'ar') : a.role === 'admin' ? -1 : 1));
      draw();
    }).catch((e) => clear(box, h('div', { class: 'note err' }, fb.errorText(e))));
  }
  ctx.onCleanup(fb.watch('profiles', load));
  draw(); load();
  bulkPanel(bulk, load);
}

function bulkPanel(box, after) {
  const text = h('textarea', { class: 'input', rows: 5, placeholder: '12345678    الاسم الكامل' }), file = h('input', { type: 'file', accept: '.xlsx,.xls,.csv', class: 'input' });
  const pw = passwordInput({ autocomplete: 'new-password', minlength: '8' }), out = h('div');
  let rows = [];
  const status = (x) => (rows.filter((y) => y.employeeId === x.employeeId).length > 1 ? ['overdue', 'رقم مكرر'] : !x.t ? ['overdue', 'غير موجود في الجدول'] : !x.t.sourceId ? ['pending', 'أنشئه من صفحة المعلمين'] : x.t.uid && x.t.employeeId === x.employeeId ? ['cancelled', 'لديه حساب'] : x.t.uid ? ['pending', 'سيُنقل إلى هذا الرقم'] : ['acknowledged', 'حساب جديد']);
  const ready = () => rows.filter((x) => ['حساب جديد', 'سيُنقل إلى هذا الرقم'].includes(status(x)[1]));
  const draw = () => {
    if (!rows.length) return clear(out, text.value.trim() ? h('div', { class: 'note warn' }, 'لم أجد أرقامًا وظيفية وأسماء في القائمة.') : null);
    const n = ready().length, btn = h('button', { class: 'btn', type: 'button', disabled: !n }, `إنشاء الحسابات (${n})`);
    btn.addEventListener('click', () => busy(btn, async () => {
      const list = ready(), moved = list.filter((x) => x.t.uid).length;
      if (pw.input.value.length < 8) return toast('الرمز السري الأولي 8 خانات على الأقل.', 'err');
      if (!await confirmBox('إنشاء الحسابات', `سيُنشأ ${list.length - moved} حساب${moved ? `، ويُنقل ${moved} حساب إلى رقمه الجديد ويصبح رمزه هو الرمز الأولي` : ''}. لا يتغير رمز أي حساب موجود بالرقم نفسه.`, 'إنشاء')) return;
      try {
        const res = await fb.call('adminBulkImport', { password: pw.input.value, items: list.map((x) => ({ employeeId: x.employeeId, name: x.name, role: 'teacher', sourceId: x.t.sourceId })) });
        toast(`تم إنشاء ${res.created} حساب${res.updated ? ` ونقل ${res.updated}` : ''}.`, 'ok');
        if (res.errors.length) toast(`تعذر: ${res.errors.map((e) => `${e.name} (${e.error})`).join('، ')}`, 'err');
        text.value = ''; rows = []; draw(); after();
      } catch (e) { toast(e.message, 'err'); }
    }));
    clear(out, h('div', { class: 'table-wrap', style: { maxHeight: '340px', overflowY: 'auto', margin: '12px 0' } }, h('table', { class: 't cards' },
      h('thead', null, h('tr', null, h('th', null, 'الاسم'), h('th', null, 'الرقم الوظيفي'), h('th', null, 'في الجدول'), h('th', null, 'النتيجة'))),
      h('tbody', null, rows.map((x) => { const [c, l] = status(x); return h('tr', null, h('td', null, h('b', null, x.name)), h('td', { 'data-l': 'الرقم الوظيفي', class: 'num' }, x.employeeId), h('td', { 'data-l': 'في الجدول' }, x.t ? withSubject(x.t) : '—'), h('td', null, h('span', { class: `status ${c}` }, l))); })))),
    field('الرمز السري الأولي للجميع', pw, '8 خانات على الأقل. سلّمه لكل معلم بشكل شخصي.'), btn);
  };
  const read = (aoa) => { rows = matchRows(aoa, ctx.store.teachers); draw(); };
  text.addEventListener('input', () => read(text.value.split('\n').map((l) => l.split(/\t|,|،|\s{2,}|(?<=\d)\s+(?=\D)|(?<=\D)\s+(?=\d)/))));
  file.addEventListener('change', async () => {
    const f = file.files[0]; if (!f) return;
    try {
      await loadScript(LIBS.xlsx);
      const wb = window.XLSX.read(await f.arrayBuffer(), { type: 'array' });
      read(wb.SheetNames.flatMap((n) => window.XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: false, defval: '' })));
      if (!rows.length) toast('لم أجد أرقامًا وظيفية وأسماء في الملف.', 'err');
    } catch (e) { console.warn(e); toast('تعذرت قراءة الملف. احفظه بصيغة Excel ثم حاول مجددًا.', 'err'); }
  });
  clear(box, h('section', { class: 'panel' }, h('h2', { style: { marginBottom: '6px' } }, 'إنشاء حسابات دفعة واحدة'),
    h('p', { class: 'small muted', style: { marginBottom: '12px' } }, 'الصق قائمة فيها الرقم الوظيفي واسم المعلم، أو اختر ملف Excel. يُربط كل اسم بصاحبه في الجدول المدرسي.'),
    field('القائمة', text), field('أو ملف Excel', file), out));
}
