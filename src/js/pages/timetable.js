// الجدول المدرسي: العرض، تعديل جدول معلم، واستيراد جدول جديد مع المراجعة والتحقق.
import { h, clear, icon, toast, confirmBox, field, busy, loadScript, LIBS, tsText, periodHead, periodsAr, withSubject, L } from '../ui.js';
import { go } from '../app.js';

let fb, ctx;
const DAYS = L.DAYS;
const P = L.PERIODS;

export async function render(main, r, fbMod, context) {
  fb = fbMod; ctx = context;
  const tab = r.q.get('tab') || 'overview';
  const tabs = [['overview', 'الجدول العام'], ['teacher', 'جدول معلم'], ['import', 'استيراد جدول']];
  const body = h('div');
  clear(main,
    ctx.head('الجدول المدرسي', 'الجدول المعتمد هو أساس حساب المعلمين المتاحين.',
      h('button', { class: 'btn ghost', type: 'button', onclick: exportActive }, icon('download'), 'تصدير Excel')),
    h('div', { class: 'chips', role: 'tablist', style: { marginBottom: '16px' } }, tabs.map(([k, l]) =>
      h('a', { class: 'chip', role: 'tab', href: `#/admin/timetable?tab=${k}`, 'aria-selected': String(k === tab) }, l))),
    body);
  if (tab === 'teacher') return teacherTab(body, r.q.get('t'));
  if (tab === 'import') return importTab(body, r.q.get('d'));
  return overviewTab(body);
}

const fmt = () => ctx.store.settings.cellFormat || 'section/grade';
const active = () => ctx.store.teachers.filter((t) => t.inTimetable !== false);

/* ----------------------------------------------------------- الجدول العام */
function overviewTab(body) {
  const fDay = h('select', { class: 'select' }, h('option', { value: '' }, 'كل الأيام'), DAYS.map((d, i) => h('option', { value: i }, d)));
  const fPeriod = h('select', { class: 'select' }, h('option', { value: '' }, 'كل الحصص'), Array.from({ length: P }, (_, i) => h('option', { value: i + 1 }, L.periodName(i + 1))));
  const fClass = h('select', { class: 'select' });
  const search = h('input', { class: 'input', type: 'search', id: 'tt-search', placeholder: 'اسم المعلم' });
  const box = h('div');
  clear(body, h('div', { class: 'filters' },
    h('div', { class: 'field', style: { flex: '1', minWidth: '180px' } }, h('label', { for: 'tt-search' }, 'بحث بالاسم'), search),
    field('اليوم', fDay), field('الحصة', fPeriod), field('الصف', fClass)), box);
  [fDay, fPeriod, fClass, search].forEach((e) => e.addEventListener('input', draw));

  function draw() {
    const teachers = active();
    const cls = new Set();
    teachers.forEach((t) => Object.values(t.schedule || {}).forEach((raw) => { const c = L.parseCell(raw, fmt()); if (c && c.valid) cls.add(L.classLabel(c)); }));
    const csel = fClass.value;
    clear(fClass, h('option', { value: '' }, 'كل الصفوف'), sortClasses([...cls]).map((c) => h('option', { value: c, selected: c === csel }, c)));
    if (!teachers.length) return clear(box, h('div', { class: 'panel empty' }, h('b', null, 'لا يوجد جدول مفعّل'), h('a', { href: '#/admin/timetable?tab=import' }, 'استورد الجدول المدرسي')));
    const q = L.normalizeName(search.value);
    const list = teachers.filter((t) => !q || L.normalizeName(t.name).includes(q));
    const d = fDay.value === '' ? null : +fDay.value, p = fPeriod.value === '' ? null : +fPeriod.value;

    // يوم وحصة محددان: من المشغول ومن الفارغ
    if (d != null && p != null) {
      const busyL = [], free = [];
      list.forEach((t) => { const raw = t.schedule && t.schedule[L.slotKey(d, p)]; if (raw) busyL.push([t, raw]); else if (t.active !== false) free.push(t); });
      const fb2 = busyL.filter(([, raw]) => !csel || L.classLabel(L.parseCell(raw, fmt())) === csel);
      return clear(box, h('div', { class: 'grid-2' },
        h('section', { class: 'panel' }, h('h2', { style: { marginBottom: '10px' } }, `الحصص المشغولة (${fb2.length})`),
          h('table', { class: 't' }, h('tbody', null, fb2.map(([t, raw]) => h('tr', null, h('td', null, withSubject(t)), h('td', null, L.classLabel(L.parseCell(raw, fmt())))))))),
        h('section', { class: 'panel' }, h('h2', { style: { marginBottom: '10px' } }, `المعلمون في حصة فراغ (${free.length})`),
          h('table', { class: 't' }, h('tbody', null, free.map((t) => h('tr', null, h('td', null, t.label || t.name), h('td', { class: 'small muted' }, t.subject || '')))))))) ;
    }
    const days = d == null ? [0, 1, 2, 3, 4] : [d];
    const periods = p == null ? Array.from({ length: P }, (_, i) => i + 1) : [p];
    const table = h('table', { class: 'big-tt' },
      h('thead', null,
        h('tr', null, h('th', { class: 'name', rowspan: 2 }, 'المعلم'), days.map((dd) => h('th', { colspan: periods.length, class: 'daysep' }, DAYS[dd]))),
        h('tr', null, days.map((dd) => periods.map((pp, i) => { const th = periodHead(pp, ctx.store.settings); if (i === 0) th.classList.add('daysep'); return th; })))),
      h('tbody', null, list.map((t) => h('tr', null,
        h('td', { class: 'name' }, h('a', { href: `#/admin/timetable?tab=teacher&t=${t.id}` }, withSubject(t))),
        days.map((dd) => periods.map((pp, i) => {
          const raw = t.schedule && t.schedule[L.slotKey(dd, pp)];
          const c = raw ? L.parseCell(raw, fmt()) : null;
          const match = !csel || (c && L.classLabel(c) === csel);
          return h('td', { class: `${i === 0 ? 'daysep' : ''} ${raw ? (match ? 'on' : '') : 'free'}`, title: raw ? `${DAYS[dd]}، الحصة ${pp}: ${L.classLabel(c)}` : `${DAYS[dd]}، الحصة ${pp}: فراغ` },
            raw ? (match ? raw : h('span', { class: 'muted' }, raw)) : '·');
        }))))));
    clear(box, h('div', { class: 'table-wrap', style: { maxHeight: '70vh' } }, table),
      h('p', { class: 'small muted', style: { marginTop: '8px' } }, `${list.length} معلم. الخلايا الملونة حصص، والفارغة فراغ.`));
  }
  ctx.onCleanup(ctx.store.on(draw));
  draw();
}

/* ----------------------------------------------------------- جدول معلم */
function teacherTab(body, tid) {
  const sel = h('select', { class: 'select', id: 'tt-teacher' });
  sel.addEventListener('change', () => go(`#/admin/timetable?tab=teacher&t=${sel.value}`));
  const box = h('div');
  clear(body, h('div', { class: 'filters' }, h('div', { class: 'field', style: { minWidth: '260px' } }, h('label', { for: 'tt-teacher' }, 'المعلم'), sel)), box);
  let drawnFor = null, dirty = false;
  function draw() {
    clear(sel, h('option', { value: '' }, 'اختر المعلم'), ctx.store.teachers.map((t) => h('option', { value: t.id, selected: t.id === tid }, withSubject(t))));
    const t = ctx.store.teachersById.get(tid);
    if (!t) return clear(box, h('div', { class: 'panel empty' }, h('b', null, 'اختر معلمًا لعرض جدوله')));
    if (drawnFor === tid && (dirty || box.contains(document.activeElement))) return; // لا يضيع تعديل لم يُحفظ عند وصول تحديث مباشر
    drawnFor = tid;
    const inputs = {};
    const grid = h('table', { class: 'tt' },
      h('thead', null, h('tr', null, h('th'), Array.from({ length: P }, (_, i) => periodHead(i + 1, ctx.store.settings)))),
      h('tbody', null, DAYS.map((dn, d) => h('tr', null, h('th', { class: 'day' }, dn),
        Array.from({ length: P }, (_, i) => {
          const k = L.slotKey(d, i + 1);
          const raw = (t.schedule || {})[k] || '';
          const inp = h('input', { value: raw, 'aria-label': `${dn} الحصة ${i + 1}`, inputmode: 'numeric' });
          inputs[k] = inp;
          const td = h('td', { class: raw ? 'on' : '' }, inp);
          inp.addEventListener('input', () => { dirty = true; const c = L.parseCell(inp.value, fmt()); td.className = !inp.value.trim() ? '' : c && c.valid ? 'on' : 'bad'; });
          return td;
        })))));
    const save = h('button', { class: 'btn', type: 'button' }, 'حفظ الجدول');
    save.addEventListener('click', () => busy(save, async () => {
      const schedule = {}; const bad = [];
      Object.entries(inputs).forEach(([k, inp]) => {
        const v = inp.value.trim(); if (!v) return;
        const c = L.parseCell(v, fmt());
        if (!c || !c.valid) bad.push(k); else schedule[k] = c.raw;
      });
      if (bad.length) return toast(`قيم غير مفهومة في ${bad.length} خانة. اكتب الصف والشعبة مثل 2/7.`, 'err');
      // تعارض: نفس الصف مع معلم آخر في نفس الحصة
      const clashes = [];
      Object.entries(schedule).forEach(([k, raw]) => ctx.store.teachers.forEach((o) => {
        if (o.id !== t.id && o.inTimetable !== false && o.schedule && o.schedule[k] && L.classLabel(L.parseCell(o.schedule[k], fmt())) === L.classLabel(L.parseCell(raw, fmt()))) clashes.push(`${withSubject(o)} — (${DAYS[+k.split('-')[0]]} ح${k.split('-')[1]})`);
      }));
      if (clashes.length) {
        const ok = await confirmBox('تعارض محتمل', `نفس الصف مسجل أيضًا مع: ${clashes.slice(0, 6).join('، ')}. هل تريد الحفظ؟`, 'حفظ رغم ذلك');
        if (!ok) return;
      }
      try {
        await fb.F.updateDoc(fb.F.doc(fb.db, 'teachers', t.id), { schedule, weeklyPeriods: Object.keys(schedule).length, updatedAt: fb.F.serverTimestamp() });
        dirty = false;
        toast('تم حفظ جدول المعلم.', 'ok');
      } catch (e) { toast(fb.errorText(e), 'err'); }
    }));
    clear(box, h('section', { class: 'panel' },
      h('div', { class: 'panel-head' },
        h('div', null, h('h2', null, withSubject(t)), h('p', { class: 'small muted' }, `${t.sourceId ? t.sourceId + '، ' : ''}${periodsAr(L.weeklyLoad(t))} أسبوعيًا، ${(P * 5) - L.weeklyLoad(t)} فراغ، الاحتياط: ${t.subTotal || 0}`)),
        save),
      h('div', { class: 'table-wrap', style: { border: 0 } }, grid),
      h('p', { class: 'small muted', style: { marginTop: '10px' } }, 'اكتب في كل خانة الصف والشعبة كما في الجدول الرسمي (مثل 2/7)، واترك الخانة فارغة لحصة الفراغ.')));
  }
  ctx.onCleanup(ctx.store.on(draw));
  draw();
}

/* ----------------------------------------------------------- الاستيراد */
async function importTab(body, draftId) {
  if (draftId) return reviewDraft(body, draftId);
  const file = h('input', { type: 'file', accept: '.xlsx,.xls,.csv,.pdf', class: 'input', 'aria-label': 'ملف الجدول' });
  const go1 = h('button', { class: 'btn', type: 'button' }, icon('upload'), 'قراءة الملف');
  const drafts = h('div');
  clear(body,
    h('section', { class: 'panel' },
      h('h2', { style: { marginBottom: '6px' } }, 'استيراد جدول جديد'),
      h('p', { class: 'muted', style: { marginBottom: '14px' } }, 'ارفع ملف Excel مصدّرًا من برنامج الجداول (أو PDF نصي). ستظهر لك مسودة لمراجعتها وتصحيحها قبل التفعيل، ولن يتغير الجدول الحالي حتى تفعّلها.'),
      h('div', { class: 'row' }, h('div', { style: { flex: '1', minWidth: '240px' } }, file), go1),
      h('div', { class: 'row', style: { marginTop: '12px' } },
        h('button', { class: 'btn quiet sm', type: 'button', onclick: downloadTemplate }, icon('download'), 'تنزيل نموذج Excel فارغ'))),
    h('section', { class: 'panel' }, h('h2', { style: { marginBottom: '10px' } }, 'المسودات السابقة'), drafts));

  go1.addEventListener('click', () => busy(go1, async () => {
    const f = file.files && file.files[0];
    if (!f) return toast('اختر الملف أولًا.', 'err');
    if (f.size > 10 * 1024 * 1024) return toast('الملف أكبر من 10 ميغابايت.', 'err');
    try {
      const rows = /\.pdf$/i.test(f.name) ? await parsePdf(f) : await parseExcel(f);
      if (!rows.length) return toast('لم أجد معلمين في الملف. تأكد أنه جدول المعلمين العام.', 'err');
      const ref = await fb.F.addDoc(fb.F.collection(fb.db, 'timetableDrafts'), {
        fileName: f.name.slice(0, 120), source: /\.pdf$/i.test(f.name) ? 'pdf' : 'excel',
        teachers: rows, reviewed: false, status: 'draft', createdAt: fb.F.serverTimestamp()
      });
      toast(`تمت قراءة ${rows.length} معلم. راجع المسودة.`, 'ok');
      go(`#/admin/timetable?tab=import&d=${ref.id}`);
    } catch (e) { console.warn(e); toast(/[\u0600-\u06FF]/.test(e.message || '') ? e.message : 'تعذرت قراءة الملف.', 'err'); }
  }));

  ctx.onCleanup(fb.F.onSnapshot(fb.F.query(fb.F.collection(fb.db, 'timetableDrafts'), fb.F.orderBy('createdAt', 'desc'), fb.F.limit(20)), (qs) => {
    const act = ctx.store.settings.activeDraftId;
    clear(drafts, qs.empty ? h('p', { class: 'muted' }, 'لا توجد مسودات.') : h('table', { class: 't drafts' }, h('tbody', null, qs.docs.map((d) => {
      const x = d.data();
      return h('tr', { class: 'click', onclick: () => go(`#/admin/timetable?tab=import&d=${d.id}`) },
        h('td', null, h('b', null, x.fileName || 'مسودة')), h('td', { class: 'small muted' }, tsText(x.createdAt)),
        h('td', { class: 'num' }, `${(x.teachers || []).length} معلم`),
        h('td', null, d.id === act ? h('span', { class: 'status acknowledged' }, 'الجدول المفعّل') : x.status === 'active' ? h('span', { class: 'status cancelled' }, 'مفعّل سابقًا') : h('span', { class: 'status pending' }, 'بانتظار المراجعة')));
    }))));
  }, (e) => toast(fb.errorText(e), 'err')));
}

/* قراءة Excel: يدعم شكل "الجدول العام" (أيام × حصص) وشكل القائمة (معلم، يوم، حصة، صف) */
async function parseExcel(file) {
  await loadScript(LIBS.xlsx);
  let wb;
  try { wb = window.XLSX.read(await file.arrayBuffer(), { type: 'array' }); } catch { throw new Error('تعذرت قراءة الملف. احفظه بصيغة Excel ثم حاول مجددًا.'); }
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    const aoa = window.XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' });
    const rows = parseLong(aoa) || parseGrid(aoa, ws['!merges'] || []);
    if (rows && rows.length) return rows;
  }
  throw new Error('لم أتعرف على شكل الجدول في الملف. استخدم النموذج الفارغ أو تصدير "جدول المعلمين العام".');
}

const norm = (s) => L.toWesternDigits(String(s == null ? '' : s).normalize('NFKC')).trim();
const dayOf = (s) => DAYS.findIndex((d) => L.normalizeName(norm(s)).includes(L.normalizeName(d)));

function parseLong(aoa) {
  const hi = aoa.findIndex((r) => r.some((c) => /اليوم/.test(c)) && r.some((c) => /الحصة/.test(c)));
  if (hi < 0) return null;
  const hdr = aoa[hi].map(norm);
  const ci = (re) => hdr.findIndex((c) => re.test(c));
  const cName = ci(/المعلم|الاسم/), cDay = ci(/اليوم/), cP = ci(/^الحصة/), cCls = ci(/^الصف/), cSec = ci(/الشعبة/), cSub = ci(/المادة/), cId = ci(/المعرف|المعرّف/);
  if (cName < 0 || cDay < 0 || cP < 0 || cCls < 0) return null;
  const map = new Map();
  aoa.slice(hi + 1).forEach((r) => {
    const name = norm(r[cName]); if (!name) return;
    const sid = cId >= 0 ? norm(r[cId]) : '';
    const key = sid || L.normalizeName(name);
    if (!map.has(key)) map.set(key, { ...(sid ? { sourceId: sid } : {}), name, subject: cSub >= 0 ? norm(r[cSub]) : '', schedule: {}, flagged: [] });
    const t = map.get(key);
    const d = dayOf(r[cDay]); const p = parseInt(norm(r[cP]), 10);
    let v = norm(r[cCls]);
    if (cSec >= 0 && norm(r[cSec])) v = fmt() === 'grade/section' ? `${norm(r[cCls])}/${norm(r[cSec])}` : `${norm(r[cSec])}/${norm(r[cCls])}`;
    if (d < 0 || !(p >= 1 && p <= P)) return;
    if (!v) return; // معلم بلا حصص في هذا الصف من الملف
    if (t.schedule[L.slotKey(d, p)]) { t.flagged.push(L.slotKey(d, p)); t.schedule[L.slotKey(d, p)] += '؟' + v; return; }
    t.schedule[L.slotKey(d, p)] = v;
  });
  return [...map.values()];
}

function parseGrid(aoa, merges) {
  // صف الأيام: يحتوي على اسمين على الأقل من أسماء الأيام
  const dRow = aoa.findIndex((r) => r.filter((c) => dayOf(c) >= 0).length >= 2);
  if (dRow < 0) return null;
  // صف أرقام الحصص: أول صف بعده فيه أرقام 1..8 متكررة
  let pRow = -1;
  for (let i = dRow + 1; i < Math.min(aoa.length, dRow + 4); i++) {
    if (aoa[i].filter((c) => /^[1-8]$/.test(norm(c))).length >= 8) { pRow = i; break; }
  }
  if (pRow < 0) return null;
  const width = Math.max(...aoa.slice(0, pRow + 40).map((r) => r.length));
  // اليوم لكل عمود: من الخلايا المدمجة أو من أقرب عنوان يوم ضمن مجموعة الحصص
  const dayCol = new Array(width).fill(-1);
  aoa[dRow].forEach((c, ci) => { const d = dayOf(c); if (d >= 0) dayCol[ci] = d; });
  merges.filter((m) => m.s.r <= dRow && m.e.r >= dRow).forEach((m) => {
    const d = dayOf(aoa[m.s.r][m.s.c]); if (d >= 0) for (let c = m.s.c; c <= m.e.c; c++) dayCol[c] = d;
  });
  // مجموعات أعمدة متتالية فيها أرقام الحصص
  const runs = []; let cur = null;
  for (let c = 0; c < width; c++) {
    const v = norm(aoa[pRow][c]);
    if (/^[1-8]$/.test(v)) { if (!cur) { cur = []; runs.push(cur); } cur.push(c); } else cur = null;
  }
  // قد تكون المجموعات متصلة: نقسمها عند تكرار رقم الحصة
  const groups = [];
  runs.forEach((run) => { let g = []; const seen = new Set(); run.forEach((c) => { const p = norm(aoa[pRow][c]); if (seen.has(p)) { groups.push(g); g = []; seen.clear(); } seen.add(p); g.push(c); }); if (g.length) groups.push(g); });
  const colMap = {};
  groups.forEach((g, gi) => {
    let d = -1;
    for (const c of g) if (dayCol[c] >= 0) { d = dayCol[c]; break; }
    if (d < 0) {
      // عنوان اليوم في خلية واحدة غير مدمجة: الأقرب لمنتصف المجموعة
      const mid = (g[0] + g[g.length - 1]) / 2; let best = -1, bd = 1e9;
      dayCol.forEach((dd, c) => { if (dd >= 0 && Math.abs(c - mid) < bd) { bd = Math.abs(c - mid); best = dd; } });
      d = best;
    }
    if (d < 0 && groups.length === 5) d = gi; // ترتيب افتراضي
    g.forEach((c) => { colMap[c] = { d, p: parseInt(norm(aoa[pRow][c]), 10) }; });
  });
  const days = new Set(Object.values(colMap).map((x) => x.d));
  if (days.has(-1) || days.size < 5) throw new Error('لم أتمكن من تحديد الأيام الخمسة في الملف. تأكد أن صف الأيام موجود.');
  // عمود الاسم: أكثر عمود فيه نص عربي خارج أعمدة الحصص
  const score = new Array(width).fill(0);
  aoa.slice(pRow + 1).forEach((r) => r.forEach((c, ci) => { if (!colMap[ci] && /[؀-ۿ]{2,}/.test(c)) score[ci]++; }));
  const nameCol = score.indexOf(Math.max(...score));
  if (score[nameCol] === 0) return null;
  const out = [];
  aoa.slice(pRow + 1).forEach((r) => {
    const name = norm(r[nameCol]);
    if (!name || !/[؀-ۿ]/.test(name)) return;
    const t = { name: name.replace(/\s+/g, ' '), subject: '', schedule: {}, flagged: [] };
    Object.entries(colMap).forEach(([c, { d, p }]) => { const v = norm(r[c]); if (v) t.schedule[L.slotKey(d, p)] = v; });
    out.push(t);
  });
  return out;
}

/* PDF: يعمل فقط مع ملفات PDF نصية؛ الملفات المصوّرة تحتاج Excel */
async function parsePdf(file) {
  const at = (f) => new URL(f, document.baseURI).href;
  let pdfjs;
  try { pdfjs = await import(at(LIBS.pdfjs)); } catch { throw new Error('تعذر تحميل مكتبة مطلوبة. تحقق من الاتصال.'); }
  pdfjs.GlobalWorkerOptions.workerSrc = at(LIBS.pdfjsWorker);
  let doc;
  try { doc = await pdfjs.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false, useWasm: false }).promise; } catch { throw new Error('تعذر فتح ملف PDF. تأكد أنه سليم وغير محمي بكلمة سر.'); }
  const items = []; // المطابقة بمنتصف النص: رقم الحصة أضيق من «2/7»، فبداية كل منهما في مكان مختلف
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    tc.items.forEach((it) => { if (it.str && it.str.trim()) items.push({ s: norm(it.str), x: it.transform[4] + (it.width || 0) / 2, y: it.transform[5] - i * 10000 }); }); // الصفحة الأولى أولًا، وإلا ضاع معلمو الصفحات التالية
  }
  if (items.length < 80) throw new Error('هذا الملف PDF مصوَّر (صورة وليس نصًا)، فلا يمكن قراءته بدقة. صدّر الجدول من البرنامج بصيغة Excel وارفعه.');
  // تجميع الأسطر حسب الارتفاع ثم بناء مصفوفة شبيهة بـ Excel
  items.sort((a, b) => b.y - a.y || a.x - b.x);
  const lines = [];
  items.forEach((it) => { const ln = lines.find((l) => Math.abs(l.y - it.y) < 3); if (ln) ln.items.push(it); else lines.push({ y: it.y, items: [it] }); });
  const pLine = lines.find((l) => l.items.filter((i) => /^[1-8]$/.test(i.s)).length >= 30);
  if (!pLine) throw new Error('لم أتعرف على صف أرقام الحصص في ملف PDF. استخدم Excel.');
  const cols = pLine.items.filter((i) => /^[1-8]$/.test(i.s)).sort((a, b) => a.x - b.x);
  const aoa = lines.map((l) => {
    const row = new Array(cols.length + 1).fill('');
    l.items.forEach((it) => {
      let best = -1, bd = 1e9;
      cols.forEach((c, ci) => { const dd = Math.abs(c.x - it.x); if (dd < bd) { bd = dd; best = ci; } });
      if (bd < 14) row[best] = row[best] ? row[best] + it.s : it.s; else row[cols.length] = (row[cols.length] + ' ' + it.s).trim();
    });
    return row;
  });
  const dRow = aoa.findIndex((r) => r.filter((c) => dayOf(c) >= 0).length >= 1 && aoa.indexOf(r) < lines.indexOf(pLine));
  if (dRow < 0) {
    // الترتيب من اليمين: الأحد أولًا
    const hdr = new Array(cols.length + 1).fill('');
    for (let g = 0; g < 5; g++) hdr[cols.length - 1 - g * P] = DAYS[g];
    aoa.splice(lines.indexOf(pLine), 0, hdr);
  }
  return parseGrid(aoa, []) || [];
}

/* مراجعة المسودة وتصحيحها وتفعيلها */
async function reviewDraft(body, id) {
  const ref = fb.F.doc(fb.db, 'timetableDrafts', id);
  const snap = await fb.F.getDoc(ref);
  if (!snap.exists()) return clear(body, h('div', { class: 'panel empty' }, h('b', null, 'المسودة غير موجودة')));
  const draft = snap.data();
  let rows = JSON.parse(JSON.stringify(draft.teachers || []));
  const isActive = ctx.store.settings.activeDraftId === id;
  const report = h('div');
  const gridBox = h('div');
  const reviewed = h('input', { type: 'checkbox', checked: !!draft.reviewed });
  const effDate = h('input', { class: 'input', type: 'date', value: draft.effectiveDate || L.todayMuscat() });
  const saveBtn = h('button', { class: 'btn ghost', type: 'button' }, 'حفظ التعديلات');
  const actBtn = h('button', { class: 'btn amber', type: 'button' }, 'تفعيل هذا الجدول');
  let dirty = false;

  clear(body,
    h('div', { class: 'row', style: { marginBottom: '12px' } }, h('a', { class: 'btn quiet sm', href: '#/admin/timetable?tab=import' }, 'كل المسودات'),
      h('b', null, h('bdi', null, draft.fileName || 'مسودة')), isActive ? h('span', { class: 'status acknowledged' }, 'الجدول المفعّل حاليًا') : null),
    report,
    h('section', { class: 'panel', style: { marginTop: '16px' } },
      h('div', { class: 'panel-head' }, h('h2', null, 'الجدول المستورد'),
        h('div', { class: 'row' }, h('button', { class: 'btn quiet sm', type: 'button', onclick: () => { rows.push({ name: '', subject: '', schedule: {}, flagged: [] }); dirty = true; drawGrid(); } }, icon('plus'), 'إضافة معلم'), saveBtn)),
      h('p', { class: 'small muted', style: { marginBottom: '10px' } }, 'الخلايا الحمراء تحتاج تحققًا يدويًا: صحّح القيمة ثم احفظ. اضغط Enter أو انتقل لخانة أخرى بعد كل تعديل.'),
      gridBox),
    h('section', { class: 'panel', style: { marginTop: '16px' } },
      h('div', { style: { maxWidth: '260px' } }, field('تاريخ سريان الجدول', effDate, 'التكليفات السابقة تبقى كما هي.')),
      h('label', { class: 'check' }, reviewed, h('span', null, 'راجعت أسماء المعلمين والأيام والحصص والصفوف، وأؤكد مطابقتها للجدول الرسمي.')),
      h('div', { class: 'row', style: { marginTop: '14px' } }, actBtn,
        h('span', { class: 'small muted' }, 'التفعيل يحدّث جداول المعلمين ويحافظ على حساباتهم وأرقامهم الوظيفية.'))));

  function drawReport() {
    const issues = L.verifyTimetable(rows, fmt());
    const errors = issues.filter((i) => i.level === 'error'), warns = issues.filter((i) => i.level === 'warning');
    let lessons = 0; const perDay = [0, 0, 0, 0, 0]; const periodsUsed = new Set(); const classes = new Set();
    rows.forEach((r) => Object.entries(r.schedule || {}).forEach(([k, v]) => {
      if (!v) return; lessons++; const [d, p] = k.split('-').map(Number); perDay[d]++; periodsUsed.add(p);
      const c = L.parseCell(v, fmt()); if (c && c.valid) classes.add(L.classLabel(c));
    }));
    perDay.forEach((n, d) => { if (!n) warns.push({ level: 'warning', teacher: '—', message: `لا توجد حصص يوم ${DAYS[d]}` }); });
    actBtn.disabled = errors.length > 0 || !reviewed.checked;
    clear(report, h('section', { class: 'panel' },
      h('h2', { style: { marginBottom: '12px' } }, 'تقرير التحقق من الاستيراد'),
      h('dl', { class: 'kv' },
        h('dt', null, 'عدد المعلمين'), h('dd', { class: 'num' }, rows.length),
        h('dt', null, 'عدد الحصص'), h('dd', { class: 'num' }, lessons),
        h('dt', null, 'الحصص حسب اليوم'), h('dd', { class: 'num' }, DAYS.map((d, i) => `${d} ${perDay[i]}`).join('، ')),
        h('dt', null, 'الحصص المستخدمة'), h('dd', { class: 'num' }, [...periodsUsed].sort((a, b) => a - b).join('، ') || '—'),
        h('dt', null, 'الصفوف'), h('dd', null, sortClasses([...classes]).join('، ') || '—'),
        h('dt', null, 'النتيجة'), h('dd', null, errors.length ? h('span', { class: 'status overdue' }, `${errors.length} خطأ يجب تصحيحه`) : h('span', { class: 'status acknowledged' }, 'لا توجد أخطاء'),
          warns.length ? h('span', { class: 'status pending', style: { marginInlineStart: '6px' } }, `${warns.length} ملاحظة`) : null)),
      issues.length || warns.length ? h('ul', { class: 'issues', style: { marginTop: '12px' } }, [...errors, ...warns.filter((w) => !issues.includes(w)), ...issues.filter((i) => i.level === 'warning')].slice(0, 200).map((i) =>
        h('li', { class: i.level }, `${i.teacher}${i.slot ? ` (${DAYS[+i.slot.split('-')[0]] || ''} ح${i.slot.split('-')[1] || ''})` : ''}: ${i.message}`))) : null,
      h('p', { class: 'small muted', style: { marginTop: '8px' } }, `طريقة قراءة الخلايا: ${fmt() === 'section/grade' ? 'الشعبة/الصف' : 'الصف/الشعبة'} (من الإعدادات).`)));
  }

  function drawGrid() {
    const table = h('table', { class: 'big-tt' },
      h('thead', null,
        h('tr', null, h('th', { class: 'name', rowspan: 2 }, 'المعلم'), DAYS.map((d) => h('th', { colspan: P, class: 'daysep' }, d)), h('th', { rowspan: 2 })),
        h('tr', null, DAYS.map(() => Array.from({ length: P }, (_, i) => h('th', { class: i === 0 ? 'daysep' : '' }, i + 1))))),
      h('tbody', null, rows.map((r, ri) => h('tr', null,
        h('td', { class: 'name', title: r.subject || '' }, r.sourceId ? h('span', { class: 'small muted', style: { marginInlineEnd: '4px' } }, r.sourceId) : null, (() => {
          const i = h('input', { value: r.name, style: { width: '150px', textAlign: 'right', direction: 'rtl' }, 'aria-label': 'اسم المعلم' });
          // التعديل أو مغادرة الخانة بعد مراجعتها يعني أن الاسم رُوجع
          const confirmName = () => { if (r.name === i.value.trim() && !r.nameUncertain) return; r.name = i.value.trim(); r.nameUncertain = false; dirty = true; drawReport(); i.closest('td').classList.remove('bad'); };
          i.addEventListener('change', confirmName);
          i.addEventListener('blur', confirmName);
          return i;
        })()),
        DAYS.map((_, d) => Array.from({ length: P }, (_, pi) => {
          const k = L.slotKey(d, pi + 1);
          const v = (r.schedule || {})[k] || '';
          const flagged = (r.flagged || []).includes(k);
          const c = v ? L.parseCell(v, fmt()) : null;
          const td = h('td', { class: `${pi === 0 ? 'daysep' : ''} ${flagged || (c && !c.valid) ? 'bad' : v ? 'on' : ''}` });
          const inp = h('input', { value: v, 'aria-label': `${r.name} ${DAYS[d]} ح${pi + 1}` });
          inp.addEventListener('change', () => {
            r.schedule = r.schedule || {};
            const nv = norm(inp.value);
            if (nv) r.schedule[k] = nv; else delete r.schedule[k];
            r.flagged = (r.flagged || []).filter((x) => x !== k);
            const cc = nv ? L.parseCell(nv, fmt()) : null;
            td.className = `${pi === 0 ? 'daysep' : ''} ${cc && !cc.valid ? 'bad' : nv ? 'on' : ''}`;
            dirty = true; drawReport();
          });
          td.append(inp);
          return td;
        })),
        h('td', null, h('button', { class: 'btn quiet sm', type: 'button', 'aria-label': 'حذف الصف', onclick: async () => {
          if (await confirmBox('حذف المعلم من المسودة', `حذف "${r.name || 'صف فارغ'}" من المسودة؟`, 'حذف', true)) { rows.splice(ri, 1); dirty = true; drawGrid(); }
        } }, icon('x')))))));
    clear(gridBox, h('div', { class: 'table-wrap', style: { maxHeight: '70vh' } }, table));
    gridBox.querySelectorAll('tr').forEach((tr, i) => { const r = rows[i - 2]; if (r && r.nameUncertain) tr.querySelector('td.name')?.classList.add('bad'); });
    drawReport();
  }

  async function save() {
    rows.forEach((r) => { r.name = String(r.name || '').replace(/\s+/g, ' ').trim(); });
    await fb.F.updateDoc(ref, { teachers: rows, reviewed: reviewed.checked, effectiveDate: effDate.value || null, reviewedAt: reviewed.checked ? fb.F.serverTimestamp() : null, updatedAt: fb.F.serverTimestamp() });
    dirty = false;
  }
  saveBtn.addEventListener('click', () => busy(saveBtn, async () => { try { await save(); toast('تم حفظ المسودة.', 'ok'); } catch (e) { toast(fb.errorText(e), 'err'); } }));
  reviewed.addEventListener('change', drawReport);
  actBtn.addEventListener('click', () => busy(actBtn, async () => {
    const ok = await confirmBox('تفعيل الجدول', `سيصبح هذا الجدول (${rows.length} معلم) أساس التوزيع من الآن. المعلمون غير الموجودين فيه سيُستبعدون من الاحتياط دون حذف بياناتهم.`, 'تفعيل');
    if (!ok) return;
    try {
      await save();
      const res = await fb.call('adminActivateTimetable', { draftId: id });
      toast(`تم تفعيل الجدول: ${res.updated} معلم محدَّث و ${res.created} جديد.`, 'ok');
      go('#/admin/teachers');
    } catch (e) { toast(e.message, 'err'); }
  }));
  const warnLeave = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
  window.addEventListener('beforeunload', warnLeave);
  ctx.onCleanup(() => window.removeEventListener('beforeunload', warnLeave));
  drawGrid();
}

function sortClasses(list) {
  const key = (c) => { const m = /(\S+)\s*\/\s*(\d+)$/.exec(c); const g = Object.entries({ 'الخامس': 5, 'السادس': 6, 'السابع': 7, 'الثامن': 8 }).find(([n]) => m && m[1] === n); return [(g ? g[1] : 99), m ? +m[2] : 0]; };
  return list.sort((a, b) => { const x = key(a), y = key(b); return x[0] - y[0] || x[1] - y[1]; });
}

/* ----------------------------------------------------------- Excel */
async function exportActive() {
  try {
    await loadScript(LIBS.xlsx);
    const X = window.XLSX;
    const head1 = ['المعرف', 'المعلم', 'المادة'], head2 = ['', '', ''];
    DAYS.forEach((d) => { for (let p = 1; p <= P; p++) { head1.push(p === 1 ? d : ''); head2.push(p); } });
    const data = [head1, head2, ...active().map((t) => {
      const row = [t.sourceId || '', t.name, t.subject || ''];
      DAYS.forEach((_, d) => { for (let p = 1; p <= P; p++) row.push((t.schedule || {})[L.slotKey(d, p)] || ''); });
      return row;
    })];
    const ws = X.utils.aoa_to_sheet(data);
    ws['!merges'] = DAYS.map((_, d) => ({ s: { r: 0, c: 3 + d * P }, e: { r: 0, c: 2 + (d + 1) * P } }));
    ws['!cols'] = [{ wch: 6 }, { wch: 24 }, { wch: 14 }, ...Array(40).fill({ wch: 5 })];
    const wb = X.utils.book_new();
    wb.Workbook = { Views: [{ RTL: true }] };
    X.utils.book_append_sheet(wb, ws, 'الجدول العام');
    X.writeFile(wb, `الجدول-المدرسي-${L.todayMuscat()}.xlsx`);
  } catch (e) { toast(e.message || 'تعذر التصدير.', 'err'); }
}

async function downloadTemplate() {
  try {
    await loadScript(LIBS.xlsx);
    const X = window.XLSX;
    const ws = X.utils.aoa_to_sheet([['المعرف', 'اسم المعلم', 'المادة', 'اليوم', 'الحصة', 'الصف', 'الشعبة'], ['T01', 'أحمد البلوشي', 'الرياضيات', 'الأحد', 1, 7, 2]]);
    ws['!cols'] = [{ wch: 24 }, { wch: 14 }, { wch: 10 }, { wch: 8 }, { wch: 8 }, { wch: 8 }];
    const wb = X.utils.book_new();
    wb.Workbook = { Views: [{ RTL: true }] };
    X.utils.book_append_sheet(wb, ws, 'الجدول');
    X.writeFile(wb, 'نموذج-الجدول.xlsx');
  } catch (e) { toast(e.message || 'تعذر التنزيل.', 'err'); }
}