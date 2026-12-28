// التقارير والإحصائيات مع التصدير إلى Excel و PDF
import { h, clear, icon, toast, field, busy, loadScript, LIBS, weekRange, monthRange, dayLabel, addDays, STATE_TEXT, nameOf, L } from '../ui.js';

let fb, ctx;

export async function render(main, r, fbMod, context) {
  fb = fbMod; ctx = context;
  const today = L.todayMuscat();
  let range = r.q.get('range') || 'week';
  let [from, to] = rangeFor(range, today);
  let rows = [];
  let unsub = null;

  const fromEl = h('input', { class: 'input', type: 'date', value: from });
  const toEl = h('input', { class: 'input', type: 'date', value: to });
  const chips = h('div', { class: 'chips' }, [['day', 'اليوم'], ['week', 'هذا الأسبوع'], ['month', 'هذا الشهر'], ['custom', 'فترة مخصصة']].map(([k, l]) =>
    h('button', { class: 'chip', type: 'button', 'aria-pressed': String(k === range), onclick: () => { range = k; if (k !== 'custom') { [from, to] = rangeFor(k, today); fromEl.value = from; toEl.value = to; } setChips(); subscribe(); } }, l)));
  function setChips() { [...chips.children].forEach((c, i) => c.setAttribute('aria-pressed', String(['day', 'week', 'month', 'custom'][i] === range))); }
  fromEl.addEventListener('change', () => { from = fromEl.value; range = 'custom'; setChips(); subscribe(); });
  toEl.addEventListener('change', () => { to = toEl.value; range = 'custom'; setChips(); subscribe(); });

  const xBtn = h('button', { class: 'btn ghost', type: 'button' }, icon('download'), 'تصدير Excel');
  const pBtn = h('button', { class: 'btn ghost', type: 'button' }, icon('download'), 'طباعة / PDF');
  const box = h('div');
  clear(main, ctx.head('التقارير والإحصائيات', 'إحصائيات الاحتياط والتأكيد وتوزيع العبء.', xBtn, pBtn),
    h('div', { class: 'filters' }, chips, field('من', fromEl), field('إلى', toEl)), box);

  xBtn.addEventListener('click', () => busy(xBtn, () => { TMAP = ctx.store.teachersById; return exportExcel(rows, from, to); }));
  // اسم المدير ومساعده في التوقيعات من صفحة «المسؤولون والصلاحيات»، فلا يُكتب في الكود
  let signers = {};
  fb.F.getDocs(fb.F.query(fb.F.collection(fb.db, 'users'), fb.F.where('role', '==', 'admin'))).then((qs) => {
    qs.docs.map((d) => d.data()).filter((p) => p.active && p.title).forEach((p) => { const w = String(p.displayName || '').trim().split(/\s+/); signers[p.title] = `أ. ${w[0]}${w.length > 1 ? ' ' + w[w.length - 1] : ''}`; });
  }).catch(() => {});
  pBtn.addEventListener('click', () => printReport(rows, from, to, ctx.store, signers));

  function draw() {
    const act = rows.filter((a) => a.status === 'active');
    const st = act.map((a) => L.ackState(a));
    const ack = st.filter((s) => s === 'acknowledged').length;
    const pend = st.filter((s) => s === 'pending').length;
    const over = st.filter((s) => s === 'overdue').length;
    const declined = st.filter((s) => s === 'declined').length;
    const rate = act.length ? Math.round((ack / act.length) * 100) : 0;
    const cancelled = rows.length - act.length;

    // حسب المعلم (الفترة) + الإجمالي التراكمي
    const per = new Map();
    // المعلم المعتذر بعذر لا تُحسب عليه الحصة
    act.filter((a) => a.ack !== 'declined').forEach((a) => { const k = a.substituteTeacherId || 'staff:' + a.substituteName; const x = per.get(k) || { name: nameOf(ctx.store.teachersById, a.substituteTeacherId, a.substituteName), n: 0, ack: 0 }; x.n++; if (a.ack === 'acknowledged') x.ack++; per.set(k, x); });
    const perList = [...per.values()].sort((a, b) => b.n - a.n);
    const max = perList.length ? perList[0].n : 1;

    // حسب اليوم
    const byDay = new Map();
    act.forEach((a) => byDay.set(a.date, (byDay.get(a.date) || 0) + 1));
    // كل الأيام الدراسية في الفترة (حتى التي بلا احتياط) إن كانت الفترة شهرًا أو أقل
    let days = [...byDay.keys()].sort();
    if (from && to && (new Date(to) - new Date(from)) / 864e5 <= 31) {
      days = []; for (let d = from; d <= to; d = addDays(d, 1)) if (L.schoolDayIndex(d) >= 0) days.push(d);
    }

    // العبء التراكمي لكل المعلمين (منذ بداية العام)
    const cum = ctx.store.teachers.filter((t) => t.inTimetable !== false && t.active !== false).map((t) => ({ name: t.subject ? `${t.name} (${t.subject})` : (t.label || t.name), n: t.subTotal || 0 })).sort((a, b) => b.n - a.n);
    const cumMax = cum.length ? Math.max(1, cum[0].n) : 1;
    const zero = cum.filter((x) => x.n === 0).length;

    clear(box,
      h('div', { class: 'figures' },
        fig(act.length, 'حصص الاحتياط في الفترة'),
        fig(`${rate}%`, 'نسبة تأكيد الاطلاع', 'ok'),
        fig(ack, 'تم تأكيدها', 'ok'),
        fig(pend, 'بانتظار التأكيد', 'warn'),
        fig(over, 'لم يتم التأكيد (متأخرة)', 'warn'),
        fig(declined, 'اعتذر المعلم', 'warn'),
        fig(cancelled, 'ملغاة أو مُعاد إسنادها')),
      h('div', { class: 'grid-2', style: { marginTop: '16px' } },
        h('section', { class: 'panel' }, h('h2', { style: { marginBottom: '12px' } }, 'حصص الاحتياط حسب اليوم'),
          act.length ? dayChart(days.map((d) => [d, byDay.get(d) || 0])) : h('p', { class: 'muted' }, 'لا توجد بيانات في هذه الفترة.')),
        h('section', { class: 'panel' }, h('h2', { style: { marginBottom: '12px' } }, 'حصص الاحتياط لكل معلم في الفترة'),
          perList.length ? h('div', { class: 'bar-list' }, perList.slice(0, 15).map((x) =>
            h('div', { class: 'b' }, h('span', null, x.name), h('i', { style: { width: `${(x.n / max) * 100}%` } }), h('span', { class: 'num' }, x.n)))) : h('p', { class: 'muted' }, 'لا توجد بيانات.'))),
      h('section', { class: 'panel', style: { marginTop: '16px' } },
        h('div', { class: 'panel-head' }, h('h2', null, 'توزيع العبء منذ بداية العام'),
          h('span', { class: 'small muted' }, zero ? `${zero} معلم لم يُكلَّف بعد` : 'كل المعلمين كُلِّفوا مرة على الأقل')),
        h('div', { class: 'bar-list', tabIndex: 0, role: 'region', 'aria-label': 'توزيع العبء', style: { maxHeight: '420px', overflow: 'auto' } }, cum.map((x) =>
          h('div', { class: 'b' }, h('span', null, x.name), h('i', { style: { width: `${(x.n / cumMax) * 100}%`, background: x.n === 0 ? 'var(--line-strong)' : '' } }), h('span', { class: 'num' }, x.n))))),
      over ? h('section', { class: 'panel', style: { marginTop: '16px' } },
        h('h2', { style: { marginBottom: '12px' } }, 'تكليفات لم يُؤكَّد الاطلاع عليها'),
        ctx.assignmentsTable(act.filter((a) => L.ackState(a) === 'overdue'))) : null,
      h('section', { class: 'panel', style: { marginTop: '16px' } },
        h('h2', { style: { marginBottom: '12px' } }, 'كل التكليفات في الفترة'),
        act.length ? ctx.assignmentsTable(act.sort((a, b) => (a.date === b.date ? a.period - b.period : a.date < b.date ? -1 : 1))) : h('p', { class: 'muted' }, 'لا توجد تكليفات.')));
  }
  function fig(v, label, cls = '') { return h('div', { class: `figure ${cls}` }, h('b', { class: 'num' }, v), h('span', null, label)); }

  function subscribe() {
    if (unsub) unsub();
    if (!from || !to || to < from) return clear(box, h('div', { class: 'note warn' }, 'حدد فترة صحيحة.'));
    unsub = fb.F.onSnapshot(fb.F.query(fb.F.collection(fb.db, 'assignments'), fb.F.where('date', '>=', from), fb.F.where('date', '<=', to)),
      (qs) => { rows = qs.docs.map((d) => ({ id: d.id, ...d.data() })); draw(); }, (e) => toast(fb.errorText(e), 'err'));
  }
  ctx.onCleanup(() => unsub && unsub());
  ctx.onCleanup(ctx.store.on(draw));
  subscribe();
}

function rangeFor(k, today) {
  if (k === 'day') return [today, today];
  if (k === 'month') return monthRange(today);
  return weekRange(today);
}

function dayChart(pairs) {
  const W = 560, H = 200, pad = 28;
  const max = Math.max(1, ...pairs.map((p) => p[1]));
  const bw = Math.min(40, (W - pad * 2) / pairs.length - 6);
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H + 34}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'عدد حصص الاحتياط في كل يوم');
  svg.style.width = '100%';
  const el = (tag, attrs, text) => { const e = document.createElementNS(ns, tag); Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v)); if (text != null) e.textContent = text; svg.append(e); return e; };
  el('line', { x1: pad, x2: W - pad, y1: H, y2: H, stroke: 'var(--line-strong)' });
  pairs.forEach(([d, n], i) => {
    // من اليمين لليسار
    const x = W - pad - (i + 1) * ((W - pad * 2) / pairs.length) + ((W - pad * 2) / pairs.length - bw) / 2;
    const bh = (n / max) * (H - 30);
    el('rect', { x, y: H - bh, width: bw, height: bh, rx: 4, fill: 'var(--teal-500)' });
    el('text', { x: x + bw / 2, y: H - bh - 6, 'text-anchor': 'middle', 'font-size': 12, fill: 'var(--ink)' }, n);
    if (pairs.length <= 12 || i % Math.ceil(pairs.length / 12) === 0) {
      el('text', { x: x + bw / 2, y: H + 16, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--muted)' }, dayLabel(d));
      el('text', { x: x + bw / 2, y: H + 29, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--muted)' }, d.slice(5).split('-').reverse().join('/'));
    }
  });
  return svg;
}

let TMAP = null; // خريطة المعلمين لإظهار المادة بجانب الاسم
function tableRows(rows) {
  return rows.slice().sort((a, b) => (a.date === b.date ? a.period - b.period : a.date < b.date ? -1 : 1)).map((a) => ({
    'التاريخ': a.date, 'اليوم': dayLabel(a.date), 'الحصة': a.period, 'الصف': a.classLabel,
    'المعلم البديل': nameOf(TMAP, a.substituteTeacherId, a.substituteName), 'المعلم الغائب': nameOf(TMAP, a.absentTeacherId, a.absentName),
    'الوقت': a.start ? L.formatRangeAr(a.start, a.end) : '', 'الحالة': STATE_TEXT[L.ackState(a)],
    'وقت التأكيد': a.acknowledgedAt && a.acknowledgedAt.toDate ? a.acknowledgedAt.toDate().toLocaleString('ar-OM', { timeZone: 'Asia/Muscat', numberingSystem: 'latn' }) : ''
  }));
}
function perTeacher(rows) {
  const m = new Map();
  rows.filter((a) => a.status === 'active' && a.ack !== 'declined').forEach((a) => {
    const nm = nameOf(TMAP, a.substituteTeacherId, a.substituteName);
    const x = m.get(nm) || { 'المعلم': nm, 'حصص الاحتياط': 0, 'المؤكدة': 0, 'غير المؤكدة': 0 };
    x['حصص الاحتياط']++; if (a.ack === 'acknowledged') x['المؤكدة']++; else x['غير المؤكدة']++;
    m.set(nm, x);
  });
  return [...m.values()].sort((a, b) => b['حصص الاحتياط'] - a['حصص الاحتياط']);
}

async function exportExcel(rows, from, to) {
  try {
    await loadScript(LIBS.xlsx);
    const X = window.XLSX;
    const wb = X.utils.book_new();
    wb.Workbook = { Views: [{ RTL: true }] };
    const s1 = X.utils.json_to_sheet(tableRows(rows));
    s1['!cols'] = [{ wch: 12 }, { wch: 10 }, { wch: 6 }, { wch: 14 }, { wch: 24 }, { wch: 24 }, { wch: 14 }, { wch: 16 }, { wch: 20 }];
    X.utils.book_append_sheet(wb, s1, 'التكليفات');
    const s2 = X.utils.json_to_sheet(perTeacher(rows));
    s2['!cols'] = [{ wch: 26 }, { wch: 14 }, { wch: 10 }, { wch: 12 }];
    X.utils.book_append_sheet(wb, s2, 'حسب المعلم');
    X.writeFile(wb, `تقرير-الاحتياط-${from}-إلى-${to}.xlsx`);
  } catch (e) { toast(e.message || 'تعذر التصدير.', 'err'); }
}

/* تقرير رسمي للطباعة أو الحفظ PDF: يُرسم بخط المتصفح نفسه (عربية سليمة) ثم تُفتح نافذة الطباعة */
export function printReport(rows, from, to, store, signers = {}) {
  const act = rows.filter((a) => a.status === 'active')
    .sort((a, b) => (a.date === b.date ? a.period - b.period : a.date < b.date ? -1 : 1));
  const st = act.map((a) => L.ackState(a));
  const n = (s) => st.filter((x) => x === s).length;
  const rate = act.length ? Math.round((n('acknowledged') / act.length) * 100) : 0;
  const per = new Map();
  act.forEach((a, i) => {
    if (a.ack === 'declined') return; // المعتذر بعذر لا تُحسب عليه
    const k = a.substituteTeacherId || 'staff:' + a.substituteName;
    const t = store.teachersById.get(a.substituteTeacherId);
    const x = per.get(k) || { name: a.substituteName, subject: (t && t.subject) || (a.staffName ? 'إداري' : ''), total: 0, ack: 0 };
    x.total++; if (st[i] === 'acknowledged') x.ack++;
    per.set(k, x);
  });
  // المعلمون الغائبون وعدد حصصهم الموزعة
  const absMap = new Map();
  act.forEach((a) => {
    const x = absMap.get(a.absentTeacherId) || { name: nameOf(store.teachersById, a.absentTeacherId, a.absentName), n: 0 };
    x.n++; absMap.set(a.absentTeacherId, x);
  });
  const absList = [...absMap.values()].sort((a, b) => b.n - a.n || String(a.name).localeCompare(String(b.name), 'ar'));
  const perList = [...per.values()].sort((a, b) => b.total - a.total || String(a.name).localeCompare(String(b.name), 'ar'));
  const now = new Date().toLocaleString('ar-OM', { timeZone: 'Asia/Muscat', dateStyle: 'long', timeStyle: 'short', numberingSystem: 'latn' });
  const stateCls = { acknowledged: 'ok', pending: 'wait', overdue: 'late', declined: 'late', cancelled: '' };
  const empty = (cols, msg) => h('tr', null, h('td', { colspan: String(cols), class: 'rpt-empty' }, msg));

  const sheet = h('div', { class: 'rpt', dir: 'rtl' },
    h('header', { class: 'rpt-head' },
      h('div', { class: 'rpt-org' },
        h('div', null, 'سلطنة عُمان'), h('div', null, 'وزارة التعليم'),
        h('div', null, 'المديرية العامة للتعليم بمحافظة شمال الباطنة'),
        h('div', { class: 'rpt-school' }, 'مدرسة زياد بن المهلب (5-8)')),
      h('img', { class: 'rpt-logo', src: 'icons/logo-256.png', alt: 'شعار المدرسة' }),
      h('div', { class: 'rpt-meta' },
        h('div', null, h('span', null, 'العام الدراسي: '), '2026/2027'),
        h('div', null, h('span', null, 'تاريخ الإصدار: '), now))),
    h('h1', { class: 'rpt-title' }, 'تقرير حصص الاحتياط'),
    h('p', { class: 'rpt-period' }, from === to ? `ليوم ${dayLabel(from)} ${L.formatDateAr(from)}` : `للفترة من ${dayLabel(from)} ${L.formatDateAr(from)} إلى ${dayLabel(to)} ${L.formatDateAr(to)}`),
    h('section', { class: 'rpt-stats' },
      [[act.length, 'إجمالي حصص الاحتياط'], [n('acknowledged'), 'تم تأكيد الاطلاع'], [n('pending'), 'بانتظار التأكيد'], [n('overdue'), 'لم يتم التأكيد'], [n('declined'), 'اعتذر المعلم'], [`${rate}%`, 'نسبة التأكيد']]
        .map(([v, l]) => h('div', null, h('b', null, String(v)), h('span', null, l)))),
    h('h2', { class: 'rpt-h2' }, 'أولًا: المعلمون الغائبون'),
    h('table', { class: 'rpt-table' },
      h('thead', null, h('tr', null, ['م', 'اسم المعلم الغائب', 'عدد الحصص'].map((k) => h('th', null, k)))),
      h('tbody', null, absList.length ? absList.map((x, i) => h('tr', null,
        h('td', { class: 'c' }, String(i + 1)), h('td', null, x.name), h('td', { class: 'c' }, String(x.n))))
        : empty(3, 'لا يوجد معلمون غائبون في هذه الفترة.'))),
    h('h2', { class: 'rpt-h2' }, 'ثانيًا: حصص الاحتياط حسب المعلم'),
    h('table', { class: 'rpt-table' },
      h('thead', null, h('tr', null, ['م', 'اسم المعلم', 'المادة', 'حصص الاحتياط', 'المؤكدة', 'غير المؤكدة'].map((k) => h('th', null, k)))),
      h('tbody', null, perList.length ? perList.map((x, i) => h('tr', null,
        h('td', { class: 'c' }, String(i + 1)), h('td', null, x.name), h('td', null, x.subject || '—'),
        h('td', { class: 'c' }, String(x.total)), h('td', { class: 'c' }, String(x.ack)), h('td', { class: 'c' }, String(x.total - x.ack))))
        : empty(6, 'لا توجد حصص احتياط في هذه الفترة.'))),
    h('h2', { class: 'rpt-h2' }, 'ثالثًا: تفاصيل التكليفات'),
    h('table', { class: 'rpt-table' },
      h('thead', null, h('tr', null, ['م', 'اليوم والتاريخ', 'الحصة', 'الوقت', 'الصف', 'المعلم البديل', 'بدلًا من', 'الحالة'].map((k) => h('th', null, k)))),
      h('tbody', null, act.length ? act.map((a, i) => h('tr', null,
        h('td', { class: 'c' }, String(i + 1)),
        h('td', null, `${dayLabel(a.date)} ${L.formatDateAr(a.date)}`),
        h('td', { class: 'c' }, L.periodName(a.period)),
        h('td', { class: 'c nowrap' }, a.start ? L.formatRangeAr(a.start, a.end) : '—'),
        h('td', { class: 'c' }, a.classLabel),
        h('td', null, nameOf(store.teachersById, a.substituteTeacherId, a.substituteName)), h('td', null, nameOf(store.teachersById, a.absentTeacherId, a.absentName)),
        h('td', { class: `c state ${stateCls[st[i]] || ''}` }, STATE_TEXT[st[i]])))
        : empty(8, 'لا توجد تكليفات في هذه الفترة.'))),
    h('section', { class: 'rpt-sign' },
      h('div', null, h('span', null, 'مدير المدرسة'), h('em', null, signers['مدير المدرسة'] || '\u00a0'), h('i'), h('small', null, 'التوقيع')),
      h('div', null, h('span', null, 'مساعد مدير المدرسة'), h('em', null, signers['مساعد مدير المدرسة'] || '\u00a0'), h('i'), h('small', null, 'التوقيع')),
      h('div', null, h('span', null, 'مسؤول الاحتياط'), h('em', null, '\u00a0'), h('i'), h('small', null, 'الاسم والتوقيع')),
      h('div', null, h('span', null, 'ختم المدرسة'), h('i', { class: 'seal' }))),
    h('footer', { class: 'rpt-foot' }, `صدر هذا التقرير من نظام الاحتياط الإلكتروني — مدرسة زياد بن المهلب — ${now}`));

  let root = document.getElementById('print-root');
  if (!root) { root = h('div', { id: 'print-root' }); document.body.append(root); }
  const slash = (d) => String(d).replace(/-/g, '/');
  const caption = from === to ? `تقرير الاحتياط ليوم ${slash(from)}` : `تقرير الاحتياط من ${slash(from)} إلى ${slash(to)}`;
  sheet.prepend(h('div', { class: 'rpt-caption' }, caption));
  // الصفحة بلا هوامش حتى لا يطبع المتصفح التاريخ والرابط؛ الهوامش من فراغات تتكرر في كل صفحة
  const spacer = (tag) => h(tag, null, h('tr', null, h('td', null, h('div', { class: 'rpt-gap' }))));
  clear(root, h('table', { class: 'rpt-page' }, spacer('thead'), h('tbody', null, h('tr', null, h('td', null, sheet))), spacer('tfoot')));
  const prevTitle = document.title;
  document.title = caption;
  const done = () => { document.title = prevTitle; clear(root); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  const img = sheet.querySelector('img');
  const go = () => setTimeout(() => window.print(), 50);
  Promise.all([document.fonts.ready, img.complete ? null : new Promise((r) => { img.onload = img.onerror = r; })]).then(go);
}