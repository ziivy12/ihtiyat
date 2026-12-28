// واجهة مسؤول الاحتياط
import {
  h, clear, icon, toast, modal, confirmBox, field, passwordInput, busy, statusBadge, STATE_TEXT, themePicker,
  withSubject, nameOf, nextSchoolDay, weekRange, dayLabel, tsText, addDays, dayRail, periodsAr, redraw, closeModals, L
} from '../ui.js';
import { store, onCleanup, logout, go, failed } from '../app.js';
import { liveRequests, requestsPanel } from './requests.js';
import { pushButton } from './push.js';

let fb;
const NAV = [
  ['', 'home', 'الرئيسية'],
  ['absences', 'absent', 'إدارة غياب المعلمين'],
  ['distribute', 'swap', 'توزيع حصص الاحتياط'],
  ['tracking', 'checkCircle', 'متابعة تأكيد الاطلاع'],
  ['notifications', 'bell', 'الإشعارات'],
  ['teachers', 'users', 'إدارة المعلمين'],
  ['timetable', 'grid', 'الجدول المدرسي'],
  ['reports', 'chart', 'التقارير والإحصائيات'],
  ['users', 'users', 'إدارة حسابات المستخدمين'],
  ['admins', 'key', 'المسؤولون والصلاحيات'],
  ['settings', 'settings', 'الإعدادات']
];
const TABS = ['', 'distribute', 'tracking', 'teachers'];

export async function render(root, r, fbMod, alive) {
  fb = fbMod;
  const section = r.parts[1] || '';
  if (section === 'a' && r.parts[2]) return openAssignment(r.parts[2]);
  const main = h('main', { class: 'main', id: 'main' });
  const navLinks = NAV.map(([k, ic, label]) => h('a', { href: `#/admin${k ? '/' + k : ''}`, 'aria-current': k === section ? 'page' : null }, icon(ic), label));
  const pendingBadge = h('span', { class: 'badge', hidden: true }), requestBadge = h('span', { class: 'badge', hidden: true });
  navLinks[3].append(pendingBadge); navLinks[1].append(requestBadge);

  const tabbar = h('nav', { class: 'tabbar', 'aria-label': 'التنقل' },
    TABS.map((k) => {
      const n = NAV.find((x) => x[0] === k);
      const short = { '': 'الرئيسية', distribute: 'التوزيع', tracking: 'المتابعة', teachers: 'المعلمون' }[k];
      return h('a', { href: `#/admin${k ? '/' + k : ''}`, 'aria-current': k === section ? 'page' : null }, icon(n[1]), short);
    }),
    h('button', { type: 'button', 'aria-current': TABS.includes(section) ? null : 'page', onclick: openMore }, icon('menu'), 'المزيد'));

  clear(root, h('div', { class: 'shell' },
    h('aside', { class: 'nav', 'aria-label': 'القائمة الرئيسية' },
      h('div', { class: 'brand' }, h('img', { src: 'icons/logo-256.png', alt: 'شعار المدرسة', width: '56', height: '56' }), h('b', null, 'الاحتياط الإلكتروني'), h('span', null, 'مدرسة زياد بن المهلب')),
      navLinks,
      h('div', { class: 'grow' }),
      h('div', { class: 'who' },
        h('div', null, (store.profile && store.profile.displayName && store.profile.title) ? `${store.profile.displayName} — ${store.profile.title}` : 'مسؤول الاحتياط'),
        store.teacherId ? h('a', { class: 'btn ghost sm', href: '#/my', style: { marginBottom: '6px' } }, icon('calendar'), 'حصصي كمعلم') : null,
        h('button', { class: 'btn ghost sm', onclick: logout }, icon('logout'), 'تسجيل الخروج'))),
    h('div', null,
      h('header', { class: 'mobile-top' },
        h('div', { class: 'head-id' }, h('img', { class: 'mini-logo', src: 'icons/logo-256.png', alt: '', width: '32', height: '32' }),
          h('b', null, NAV.find((x) => x[0] === section)?.[2] || 'الاحتياط الإلكتروني')),
        h('div', { class: 'row', style: { gap: '2px', flexWrap: 'nowrap' } },
          store.teacherId ? h('a', { class: 'btn quiet sm', href: '#/my', 'aria-label': 'حصصي كمعلم', title: 'حصصي كمعلم' }, icon('calendar')) : null,
          h('button', { class: 'btn quiet sm', onclick: logout, 'aria-label': 'تسجيل الخروج' }, icon('logout')))),
      main),
    tabbar));

  // عداد التأكيدات المعلقة اليوم
  const today = L.todayMuscat();
  onCleanup(fb.F.onSnapshot(fb.F.query(fb.F.collection(fb.db, 'assignments'), fb.F.where('date', '==', today)), (qs) => {
    const n = qs.docs.filter((d) => { const st = L.ackState(d.data()); return st === 'pending' || st === 'overdue'; }).length;
    pendingBadge.textContent = n; pendingBadge.hidden = n === 0;
  }, () => {}));
  onCleanup(liveRequests(fb, (list) => { requestBadge.textContent = list.length; requestBadge.hidden = !list.length; }));

  const pages = { '': dashboard, absences, distribute, tracking, notifications, teachers, timetable, reports, users, admins, settings };
  const page = pages[section];
  if (!page) return go('#/admin');
  document.title = `${NAV.find((x) => x[0] === section)[2]} — الاحتياط الإلكتروني`;
  try { await page(main, r, alive); } catch (e) { if (alive()) failed(e, main); }
}

// رابط إشعار الاعتذار: يفتح صفحة المتابعة على يوم التكليف نفسه
async function openAssignment(id) {
  let date = '';
  try { const s = await fb.F.getDoc(fb.F.doc(fb.db, 'assignments', id)); date = s.exists() ? s.data().date : ''; } catch { /* نفتح المتابعة على اليوم */ }
  go(`#/admin/tracking${date ? `?from=${date}&to=${date}` : ''}`);
}

function openMore() {
  const list = h('div', { class: 'stack' }, NAV.filter(([k]) => !TABS.includes(k)).map(([k, ic, label]) =>
    h('a', { class: 'btn ghost', style: { justifyContent: 'flex-start' }, href: `#/admin/${k}`, onclick: closeModals }, icon(ic), label)));
  modal({ title: 'المزيد', body: list, onOk: false, cancelText: 'إغلاق' });
}

function head(title, sub, ...actions) {
  return h('div', { class: 'page-head' },
    h('div', null, h('h1', null, title), sub ? h('p', null, sub) : null),
    actions.length ? h('div', { class: 'actions' }, actions) : null);
}

/* ------------------------------------------------------------ أدوات البيانات */

function liveQuery(q, cb) {
  onCleanup(fb.F.onSnapshot(q, (qs) => cb(qs.docs.map((d) => ({ id: d.id, ...d.data() }))), (e) => {
    console.warn(e.message); toast(fb.errorText(e), 'err');
  }));
}
const col = (name) => fb.F.collection(fb.db, name);
const byDate = (name, date) => fb.F.query(col(name), fb.F.where('date', '==', date));
const byRange = (name, a, b) => fb.F.query(col(name), fb.F.where('date', '>=', a), fb.F.where('date', '<=', b));

function timetableTeachers() { return store.teachers.filter((t) => t.inTimetable !== false && t.active !== false); }

function lessonsOf(teacher, day) {
  const out = [];
  if (!teacher || day < 0) return out;
  for (let p = 1; p <= L.PERIODS; p++) {
    const raw = teacher.schedule && teacher.schedule[L.slotKey(day, p)];
    if (raw) out.push({ period: p, raw, cell: L.parseCell(raw, store.settings.cellFormat) });
  }
  return out;
}
function periodTime(p) {
  const pt = (store.settings.periods || [])[p - 1];
  return pt && pt.start && pt.end ? L.formatRangeAr(pt.start, pt.end) : '';
}
function currentPeriod() {
  const now = new Date(Date.now() + 4 * 3600 * 1000).toISOString().slice(11, 16);
  const ps = store.settings.periods || [];
  for (let i = 0; i < ps.length; i++) if (ps[i] && ps[i].start && ps[i].end && now >= ps[i].start && now < ps[i].end) return i + 1;
  return null;
}
function dateInput(value, onchange) {
  const i = h('input', { class: 'input', type: 'date', value });
  i.addEventListener('change', () => onchange(i.value));
  return i;
}

/* ================================================================ الرئيسية */

async function dashboard(main) {
  const today = L.todayMuscat();
  const day = L.schoolDayIndex(today);
  const [ws, we] = weekRange(today);
  let todays = [], weeks = [], absent = [], upcoming = [], requests = [];

  const figures = h('div', { class: 'figures' });
  const railBox = h('div');
  const listBox = h('div');
  const notes = h('div', { class: 'stack', style: { marginBottom: '16px' } });
  let filter = 'all';
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'تصفية حسب الحالة' },
    [['all', 'الكل'], ['pending', 'بانتظار التأكيد'], ['acknowledged', 'تم التأكيد'], ['overdue', 'لم يتم التأكيد'], ['declined', 'اعتذر']].map(([k, l]) =>
      h('button', { class: 'chip', type: 'button', 'aria-pressed': String(k === filter), onclick: (e) => { filter = k; chips.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', 'false')); e.target.setAttribute('aria-pressed', 'true'); draw(); } }, l)));

  clear(main,
    head('لوحة تحكم مسؤول الاحتياط', `${dayLabel(today)}، ${L.formatDateAr(today)}`,
      h('a', { class: 'btn', href: `#/admin/absences?date=${nextSchoolDay(today)}` }, icon('plus'), 'تسجيل غياب')),
    notes, figures,
    h('section', { class: 'panel', style: { marginTop: '16px' } },
      h('div', { class: 'panel-head' }, h('h2', null, 'حصص اليوم التي تحتاج تغطية'),
        h('span', { class: 'small muted' }, 'اضغط على حصة لتوزيعها')),
      railBox),
    h('section', { class: 'panel' },
      h('div', { class: 'panel-head' }, h('h2', null, 'تكليفات اليوم'), chips),
      listBox));

  function draw() {
    const teachers = timetableTeachers();
    clear(notes);
    if (!store.teachers.some((t) => t.inTimetable)) notes.append(h('div', { class: 'note warn' }, 'لم يُفعَّل الجدول المدرسي بعد. ', h('a', { href: '#/admin/timetable' }, 'استورد الجدول وراجعه'), ' حتى يعمل التوزيع.'));
    if (requests.length) notes.append(h('div', { class: 'note warn' }, h('b', null, requests.length === 1 ? 'طلب غياب واحد بانتظار قرارك. ' : requests.length === 2 ? 'طلبا غياب بانتظار قرارك. ' : `${requests.length} طلبات غياب بانتظار قرارك. `), h('a', { href: '#/admin/absences?req=1' }, 'افتح الطلبات')));
    const dec = upcoming.filter((a) => a.status === 'active' && a.ack === 'declined');
    if (dec.length) notes.append(h('div', { class: 'note err' },
      h('b', null, `${dec.length} معلم اعتذر عن حصة احتياط. `), 'أعد إسناد الحصة لمعلم آخر: ',
      ...dec.slice(0, 5).map((a, i) => h('span', null, i ? '، ' : '', h('button', { class: 'btn quiet sm', type: 'button', style: { color: 'var(--red)', padding: '0 4px', minHeight: '0' }, onclick: () => reassignDialog(a) },
        `${nameOf(store.teachersById, a.substituteTeacherId, a.substituteName)} (${dayLabel(a.date)} – الحصة ${L.periodName(a.period)})`)))));
    if (!(store.settings.periods || []).some((p) => p && p.start)) notes.append(h('div', { class: 'note' }, 'أوقات الحصص غير محددة، فلن تظهر الأوقات في الإشعارات. ', h('a', { href: '#/admin/settings' }, 'حدد أوقات الحصص')));

    const active = todays.filter((a) => a.status === 'active');
    const st = active.map((a) => L.ackState(a));
    const absentIds = new Set(absent.map((a) => a.teacherId));
    const cp = day >= 0 ? currentPeriod() : null;
    let freeNow = '—';
    if (day >= 0 && cp) {
      const busy = active.filter((a) => a.period === cp).map((a) => a.substituteTeacherId);
      freeNow = L.availability(teachers, { day, period: cp, absentIds, busyIds: busy }).available.length;
    }
    clear(figures,
      fig(store.teachers.filter((t) => t.active !== false).length, 'إجمالي المعلمين'),
      fig(absent.length, 'المعلمون الغائبون اليوم'),
      fig(active.length, 'حصص الاحتياط اليوم'),
      fig(st.filter((s) => s === 'acknowledged').length, 'الحصص المؤكدة', 'ok'),
      fig(st.filter((s) => s === 'pending' || s === 'overdue').length, 'الحصص بانتظار التأكيد', 'warn'),
      fig(freeNow, cp ? `المعلمون المتاحون (الحصة ${L.periodName(cp)})` : 'المعلمون المتاحون الآن'),
      fig(weeks.filter((a) => a.status === 'active').length, 'إجمالي حصص الاحتياط لهذا الأسبوع'));

    // شريط الحصص: كم حصة تحتاج تغطية وكم غُطّي
    if (day < 0) clear(railBox, h('p', { class: 'muted' }, 'اليوم ليس يومًا دراسيًا.'));
    else {
      const slots = [];
      for (let p = 1; p <= L.PERIODS; p++) {
        let need = 0, covered = 0, target = null;
        absent.forEach((ab) => {
          const t = store.teachersById.get(ab.teacherId);
          if (t && t.schedule && t.schedule[L.slotKey(day, p)]) {
            need++;
            if (active.some((a) => a.absentTeacherId === ab.teacherId && a.period === p)) covered++;
            else if (!target) target = ab.teacherId;
          }
        });
        const cls = need === 0 ? '' : covered === need ? 'done' : 'need';
        slots.push(h('button', {
          class: `slot ${cls} ${cp === p ? 'now' : ''}`, type: 'button',
          onclick: () => go(`#/admin/distribute?date=${today}${target ? '&t=' + target : ''}`),
          'aria-label': `الحصة ${L.periodName(p)}: ${need} تحتاج تغطية، ${covered} موزعة`
        },
        h('span', { class: 'p' }, h('span', { class: 'hide-sm' }, 'الحصة '), p),
        h('span', { class: 'v num' }, need ? `${covered}/${need}` : '—'),
        h('span', { class: 't' }, need === 0 ? 'لا شيء' : covered === need ? 'مكتملة' : 'ناقصة'),
        h('span', { class: 't num' }, ((store.settings.periods || [])[p - 1] || {}).start ? L.formatTimeAr(store.settings.periods[p - 1].start) : '')));
      }
      clear(railBox, dayRail(slots, store.settings),
        h('p', { class: 'small muted', style: { marginTop: '10px' } }, absent.length
          ? `الغائبون: ${absent.map((a) => nameOf(store.teachersById, a.teacherId, a.teacherName)).join('، ')}`
          : 'لا يوجد غياب مسجل اليوم.'));
    }

    const rows = active.filter((a) => filter === 'all' || L.ackState(a) === filter).sort((a, b) => a.period - b.period);
    clear(listBox, rows.length ? assignmentsTable(rows, { compact: true }) :
      h('div', { class: 'empty' }, h('b', null, active.length ? 'لا توجد تكليفات بهذه الحالة' : 'لا توجد تكليفات اليوم'),
        active.length ? null : 'سجّل غياب معلم ثم وزّع حصصه على المعلمين المتاحين.'));
  }
  function fig(v, label, cls = '') { return h('div', { class: `figure ${cls}` }, h('b', { class: 'num' }, v), h('span', null, label)); }

  liveQuery(byDate('assignments', today), (x) => { todays = x; draw(); });
  liveQuery(byRange('assignments', ws, we), (x) => { weeks = x; draw(); });
  liveQuery(byRange('assignments', today, addDays(today, 21)), (x) => { upcoming = x; draw(); });
  liveQuery(byDate('absences', today), (x) => { absent = x; draw(); });
  onCleanup(liveRequests(fb, (x) => { requests = x; draw(); }));
  onCleanup(store.on(draw));
  const tick = setInterval(draw, 60000);
  onCleanup(() => clearInterval(tick));
  draw();
}

function assignmentsTable(rows, { compact = false, selectable = null } = {}) {
  const t = h('table', { class: 't cards asg' },
    h('thead', null, h('tr', null,
      selectable ? h('th', null, h('span', { class: 'sr' }, 'تحديد')) : null,
      compact ? null : h('th', null, 'التاريخ'),
      h('th', null, 'الحصة'), h('th', null, 'المعلم البديل'), h('th', null, 'الصف'), h('th', null, 'بدلًا من'),
      h('th', null, 'الوقت'), h('th', null, 'الحالة'), h('th', null, h('span', { class: 'sr' }, 'إجراءات')))),
    h('tbody', null, rows.map((a) => {
      const st = L.ackState(a);
      return h('tr', null,
        selectable ? h('td', null, (st === 'pending' || st === 'overdue')
          ? h('input', { type: 'checkbox', 'aria-label': `تحديد ${a.substituteName}`, checked: selectable.has(a.id), onchange: (e) => e.target.checked ? selectable.add(a.id) : selectable.delete(a.id) }) : '') : null,
        compact ? null : h('td', { 'data-l': 'التاريخ' }, `${dayLabel(a.date)} ${L.formatDateAr(a.date)}`),
        h('td', { 'data-l': 'الحصة' }, L.periodName(a.period)),
        h('td', null, h('b', null, nameOf(store.teachersById, a.substituteTeacherId, a.substituteName)), a.substituteUid ? null : h('div', { class: 'small', style: { color: 'var(--amber-ink)' } }, 'لا يملك حسابًا')),
        h('td', { 'data-l': 'الصف' }, a.classLabel),
        h('td', { 'data-l': 'بدلًا من', class: 'muted' }, nameOf(store.teachersById, a.absentTeacherId, a.absentName)),
        h('td', { 'data-l': 'الوقت', class: 'num small' }, a.start ? L.formatRangeAr(a.start, a.end) : '—'),
        h('td', null, statusBadge(st), a.acknowledgedAt ? h('div', { class: 'small muted' }, tsText(a.acknowledgedAt)) : null,
          st === 'declined' && a.declineReason ? h('div', { class: 'decline-reason' }, `السبب: ${a.declineReason}`) : null,
          null),
        h('td', null, a.status === 'active' ? h('div', { class: 'row', style: { flexWrap: 'nowrap' } },
          h('button', { class: 'btn quiet sm', type: 'button', onclick: () => reassignDialog(a) }, 'إعادة إسناد'),
          h('button', { class: 'btn quiet sm', type: 'button', style: { color: 'var(--red)' }, onclick: () => cancelDialog(a) }, 'إلغاء')) : null));
    })));
  return h('div', { class: 'table-wrap' }, t);
}

async function cancelDialog(a) {
  const reason = h('input', { class: 'input', maxlength: '200', placeholder: 'اختياري' });
  await modal({
    title: 'إلغاء حصة الاحتياط',
    body: h('div', null,
      h('p', { style: { marginBottom: '12px' } }, `سيُلغى تكليف ${nameOf(store.teachersById, a.substituteTeacherId, a.substituteName)} بالحصة ${L.periodName(a.period)} (${a.classLabel}) وسيصله إشعار بالإلغاء. يبقى السجل محفوظًا.`),
      field('سبب الإلغاء', reason)),
    okText: 'إلغاء التكليف', cancelText: 'تراجع', danger: true,
    onOk: async () => { await fb.call('adminCancelAssignment', { id: a.id, reason: reason.value }); toast('تم إلغاء التكليف وإبلاغ المعلم.', 'ok'); }
  });
}

async function reassignDialog(a) {
  const [abs, asg] = await Promise.all([
    fb.F.getDocs(byDate('absences', a.date)), fb.F.getDocs(byDate('assignments', a.date))]);
  const absentIds = abs.docs.map((d) => d.data().teacherId);
  const busyIds = asg.docs.map((d) => d.data()).filter((x) => x.status === 'active' && x.period === a.period).map((x) => x.substituteTeacherId);
  const av = L.availability(timetableTeachers(), { day: a.day, period: a.period, absentIds, busyIds });
  const name = 'reassign';
  const list = av.available.length ? candidateList(av, name) : h('div', { class: 'note warn' }, 'لا يوجد معلم متاح في هذه الحصة.');
  await modal({
    title: 'إعادة إسناد الحصة',
    body: h('div', { class: 'stack' },
      h('p', null, `${a.classLabel}، الحصة ${L.periodName(a.period)}، ${dayLabel(a.date)} ${L.formatDateAr(a.date)}. المكلّف حاليًا: ${nameOf(store.teachersById, a.substituteTeacherId, a.substituteName)}.`),
      list),
    okText: 'إعادة الإسناد وإرسال الإشعار',
    onOk: async (form) => {
      const v = form.querySelector(`input[name="${name}"]:checked`);
      if (!v) throw new Error('اختر المعلم البديل.');
      await fb.call('adminReassignAssignment', { id: a.id, substituteTeacherId: v.value });
      toast('تمت إعادة الإسناد وإبلاغ المعلمين.', 'ok');
    }
  });
}

function candidateList(av, name, selected) {
  const item = (t, i) => h('label', null,
    h('input', { type: 'radio', name, value: t.id, checked: selected ? selected === t.id : false }),
    h('span', null, h('span', { class: 'nm' }, withSubject(t)),
      i === 0 ? h('span', { class: 'tag' }, 'الأقل عبئًا') : null,
      t.uid ? null : h('div', { class: 'noacc' }, 'لا يملك حسابًا، لن يصله إشعار')),
    h('span', { class: 'load num' }, `${t.subTotal || 0} احتياط`, h('br'), `${L.weeklyLoad(t)} حصة أسبوعيًا`));
  const top = av.available.slice(0, 6), rest = av.available.slice(6);
  // إن كان المختار ضمن البقية يُعرض مفتوحًا
  const openRest = selected && rest.some((t) => t.id === selected);
  return h('div', { class: 'stack' },
    h('div', { class: 'cand', role: 'radiogroup' }, top.map(item)),
    rest.length ? h('details', { class: 'unavail', open: openRest, 'data-k': `rest-${name}` }, h('summary', null, `متاحون آخرون (${rest.length})`),
      h('div', { class: 'cand' }, rest.map((t, i) => item(t, i + 6)))) : null,
    av.unavailable.length ? h('details', { class: 'unavail', 'data-k': `off-${name}` },
      h('summary', null, `غير متاحين (${av.unavailable.length})`),
      h('ul', null, av.unavailable.map((u) => h('li', null, `${u.teacher.name}: ${u.reason}`)))) : null);
}

/* ============================================================ إدارة الغياب */

async function absences(main, r) {
  let date = r.q.get('date') || nextSchoolDay(L.todayMuscat());
  let absent = [], asg = [];
  const listBox = h('div', { class: 'stack' });
  const chosen = new Set();
  const pickBtn = h('button', { class: 'select picker-btn', type: 'button' });
  const chips = h('div', { class: 'picker-chips' });
  const addBtn = h('button', { class: 'btn', type: 'button' }, icon('plus'), 'تسجيل الغياب');
  const autoAllBtn = h('button', { class: 'btn amber', type: 'button' }, icon('swap'), 'توزيع تلقائي');
  const dateEl = dateInput(date, (v) => go(`#/admin/absences?date=${v}`));

  clear(main,
    head('إدارة غياب المعلمين', 'سجّل المعلمين الغائبين لترى حصصهم المتأثرة وتوزعها. يمكنك اختيار أكثر من معلم مرة واحدة.'),
    requestsPanel(fb, { store, onCleanup, go }, r.q.has('req')),
    h('section', { class: 'panel' },
      h('div', { class: 'filters' },
        field('تاريخ الغياب', dateEl),
        h('div', { class: 'field', style: { flex: '1', minWidth: '220px' } }, h('span', { class: 'label' }, 'المعلمون الغائبون'), pickBtn),
        addBtn, autoAllBtn),
      chips),
    h('div', { style: { marginTop: '16px' } }, listBox));

  const available = () => { const ids = new Set(absent.map((a) => a.teacherId)); return timetableTeachers().filter((t) => !ids.has(t.id)); };
  function drawPicker() {
    [...chosen].forEach((id) => { if (!available().some((t) => t.id === id)) chosen.delete(id); });
    pickBtn.textContent = chosen.size ? `تم اختيار ${chosen.size === 1 ? 'معلم واحد' : chosen.size === 2 ? 'معلمَين' : chosen.size + (chosen.size <= 10 ? ' معلمين' : ' معلمًا')}` : 'اختر المعلمين الغائبين';
    clear(chips, [...chosen].map((id) => {
      const t = store.teachersById.get(id);
      return h('span', { class: 'chip picker-chip' }, t ? withSubject(t) : id,
        h('button', { type: 'button', 'aria-label': 'إزالة', onclick: () => { chosen.delete(id); drawPicker(); } }, '×'));
    }));
  }
  pickBtn.addEventListener('click', async () => {
    const temp = new Set(chosen);
    const search = h('input', { class: 'input', type: 'search', 'aria-label': 'بحث', placeholder: 'ابحث بالاسم أو المادة' });
    const count = h('span', { class: 'small muted' });
    const list = h('div', { class: 'picker-list' });
    const drawList = () => {
      const q = L.normalizeName(search.value || '');
      const items = available().filter((t) => !q || L.normalizeName(withSubject(t)).includes(q));
      clear(list, items.length ? items.map((t) => h('label', { class: 'picker-row' },
        h('input', { type: 'checkbox', checked: temp.has(t.id), onchange: (e) => { e.target.checked ? temp.add(t.id) : temp.delete(t.id); count.textContent = `المحدد: ${temp.size}`; } }),
        h('span', null, withSubject(t)))) : h('p', { class: 'muted' }, 'لا توجد نتائج.'));
      count.textContent = `المحدد: ${temp.size}`;
    };
    search.addEventListener('input', drawList);
    drawList();
    const res = await modal({ title: 'اختيار المعلمين الغائبين', okText: 'تم', body: h('div', { class: 'stack' }, search, count, list), onOk: () => true });
    if (res) { chosen.clear(); temp.forEach((id) => chosen.add(id)); drawPicker(); }
  });

  // توزيع تلقائي عادل لكل الغائبين (المسجلين والمختارين): الأقل عبئًا أولًا بحسب حصص الاحتياط السابقة والنصاب،
  // بلا تعارض في الحصة نفسها، وبحد أقصى 6 حصص يوميًا للمعلم، وتُبدأ بالحصص الأصعب تغطية
  autoAllBtn.addEventListener('click', () => busy(autoAllBtn, async () => {
    const day = L.schoolDayIndex(date);
    if (day < 0) return toast('اختر يومًا دراسيًا (الأحد إلى الخميس).', 'err');
    const registered = new Set(absent.map((a) => a.teacherId));
    const absTeachers = [...new Set([...registered, ...chosen])].map((id) => store.teachersById.get(id)).filter(Boolean);
    if (!absTeachers.length) return toast('اختر المعلمين الغائبين أولًا.', 'err');
    const allAbsent = new Set(absTeachers.map((t) => t.id));
    const active = asg.filter((a) => a.status === 'active');
    const busy = {}, dayExtra = {};
    active.forEach((a) => { (busy[a.period] = busy[a.period] || new Set()).add(a.substituteTeacherId); dayExtra[a.substituteTeacherId] = (dayExtra[a.substituteTeacherId] || 0) + 1; });
    const slots = [];
    absTeachers.forEach((t) => lessonsOf(t, day).forEach((l) => {
      if (!active.some((a) => a.absentTeacherId === t.id && a.period === l.period)) slots.push({ t, l });
    }));
    const pool = timetableTeachers();
    const extra = {};
    const dayLoad = (x) => L.lessonsOnDay(x, day) + (dayExtra[x.id] || 0) + (extra[x.id] || 0);
    const score = (x) => L.fairScore(x) + (extra[x.id] || 0);
    // المتاحون لكل حصة يُحسبون مرة، ويُستبعد منهم من كُلِّف أثناء التوزيع. كان يُعاد حسابهم في كل مقارنة فتتجمد الشاشة عند كثرة الغائبين
    const free = new Map([...new Set(slots.map((s) => s.l.period))].map((p) => [p, L.availability(pool, { day, period: p, absentIds: allAbsent, busyIds: busy[p] }).available]));
    const avail = (sl) => free.get(sl.l.period);
    const picks = [], unfilled = [];
    const left = slots.slice();
    while (left.length) {
      left.sort((a, b) => avail(a).length - avail(b).length || a.l.period - b.l.period);
      const sl = left.shift();
      let cand = avail(sl);
      const under = cand.filter((x) => dayLoad(x) < 6);
      if (under.length) cand = under;
      if (!cand.length) { unfilled.push(sl); continue; }
      cand = cand.slice().sort((a, b) => score(a) - score(b) || dayLoad(a) - dayLoad(b) || L.weeklyLoad(a) - L.weeklyLoad(b) || (a.uid ? 0 : 1) - (b.uid ? 0 : 1) || String(a.name).localeCompare(String(b.name), 'ar'));
      const pick = cand[0];
      picks.push({ ...sl, sub: pick });
      extra[pick.id] = (extra[pick.id] || 0) + 1;
      free.set(sl.l.period, avail(sl).filter((x) => x.id !== pick.id));
    }
    const noLessons = absTeachers.filter((t) => !registered.has(t.id) && !lessonsOf(t, day).length);
    if (!picks.length && !unfilled.length && !noLessons.length) return toast('كل حصص الغائبين موزعة مسبقًا.', 'ok');
    const byAbsent = new Map();
    picks.forEach((p) => { if (!byAbsent.has(p.t.id)) byAbsent.set(p.t.id, []); byAbsent.get(p.t.id).push(p); });
    const preview = h('div', { class: 'stack' },
      h('p', { class: 'small muted' }, `${dayLabel(date)} ${L.formatDateAr(date)}: سيُوزَّع ${periodsAr(picks.length)} على المعلمين الأقل عبئًا (حسب حصص الاحتياط السابقة والنصاب الأسبوعي)، بلا تعارض في الحصة نفسها، ويصل لكل معلم مكلَّف إشعار فوري.`),
      picks.length ? h('div', { class: 'table-wrap' }, h('table', { class: 't' },
        h('thead', null, h('tr', null, h('th', null, 'المعلم الغائب'), h('th', null, 'الحصة'), h('th', null, 'الصف'), h('th', null, 'المعلم البديل'))),
        h('tbody', null, picks.slice().sort((a, b) => a.l.period - b.l.period || String(a.t.name).localeCompare(String(b.t.name), 'ar')).map((p) => h('tr', null,
          h('td', null, withSubject(p.t)), h('td', null, L.periodName(p.l.period)),
          h('td', null, p.l.cell && p.l.cell.valid ? L.classLabel(p.l.cell) : p.l.raw),
          h('td', null, h('b', null, withSubject(p.sub)), h('div', { class: 'small muted' }, `احتياط سابق: ${p.sub.subTotal || 0}، نصاب: ${L.weeklyLoad(p.sub)}`))))))) : null,
      unfilled.length ? h('div', { class: 'note warn' }, `لا يوجد معلم متاح لـ ${periodsAr(unfilled.length)}: `, unfilled.map((u) => `${withSubject(u.t)} – الحصة ${L.periodName(u.l.period)}`).join('، '), '. وزّعها يدويًا من صفحة التوزيع.') : null,
      noLessons.length ? h('div', { class: 'note' }, `سيُسجَّل غياب ${noLessons.map(withSubject).join('، ')} فقط (لا حصص لهم هذا اليوم).`) : null);
    const ok = await modal({ title: 'التوزيع التلقائي لحصص الغائبين', body: preview, okText: picks.length ? 'تأكيد التوزيع وإرسال الإشعارات' : 'تسجيل الغياب', wide: true, onOk: () => true });
    if (!ok) return;
    let made = 0;
    const pushes = [];
    const errs = [];
    for (const [tid, list] of byAbsent) {
      try {
        const res = await fb.call('adminCreateAssignments', { date, absentTeacherId: tid, items: list.map((p) => ({ period: p.l.period, substituteTeacherId: p.sub.id })) });
        made += (res.ids || []).length;
        pushes.push(res.push);
        chosen.delete(tid);
      } catch (e) { errs.push(`${withSubject(store.teachersById.get(tid))}: ${e.message}`); }
    }
    // المختارون بلا حصص أو بلا متاحين: يُسجَّل غيابهم
    for (const t of absTeachers) {
      if (registered.has(t.id) || byAbsent.has(t.id)) continue;
      try {
        await fb.F.setDoc(fb.F.doc(fb.db, 'absences', `${date}_${t.id}`), { date, teacherId: t.id, teacherName: (t.label || t.name), createdBy: store.user.uid, createdAt: fb.F.serverTimestamp() });
        chosen.delete(t.id);
      } catch (e) { errs.push(`${withSubject(t)}: ${fb.errorText(e)}`); }
    }
    drawPicker();
    if (made) toast(`تم توزيع ${periodsAr(made)} تلقائيًا وإرسال الإشعارات.`, 'ok');
    reportPush(pushes);
    if (unfilled.length) toast(`بقيت ${periodsAr(unfilled.length)} بلا معلم متاح. وزّعها يدويًا.`, 'err');
    if (errs.length) toast(errs.join(' | '), 'err');
  }));

  addBtn.addEventListener('click', () => busy(addBtn, async () => {
    const day = L.schoolDayIndex(date);
    if (day < 0) return toast('اختر يومًا دراسيًا (الأحد إلى الخميس).', 'err');
    const list = [...chosen].map((id) => store.teachersById.get(id)).filter(Boolean);
    if (!list.length) return toast('اختر المعلمين الغائبين.', 'err');
    const duty = list.map((t) => ({ t, n: asg.filter((a) => a.status === 'active' && a.substituteTeacherId === t.id).length })).filter((x) => x.n);
    if (duty.length) {
      const ok = await confirmBox('معلمون مكلّفون باحتياط', `${duty.map((x) => `${withSubject(x.t)}: ${x.n}`).join('، ')} مكلّفون بحصص احتياط في هذا اليوم. ستحتاج لإعادة إسنادها بعد تسجيل غيابهم. هل تريد المتابعة؟`, 'تسجيل الغياب');
      if (!ok) return;
    }
    const okNames = [], bad = [];
    let why = '';
    await Promise.all(list.map(async (t) => {
      try {
        await fb.F.setDoc(fb.F.doc(fb.db, 'absences', `${date}_${t.id}`), {
          date, teacherId: t.id, teacherName: (t.label || t.name), createdBy: store.user.uid, createdAt: fb.F.serverTimestamp()
        });
        okNames.push(withSubject(t)); chosen.delete(t.id);
      } catch (e) { bad.push(withSubject(t)); why = fb.errorText(e); }
    }));
    drawPicker();
    if (okNames.length) toast(okNames.length === 1 ? `تم تسجيل غياب ${okNames[0]}.` : `تم تسجيل الغياب: ${okNames.join('، ')}.`, 'ok');
    if (bad.length) toast(`تعذر تسجيل غياب: ${bad.join('، ')}. ${why}`, 'err');
  }));

  function draw() {
    const day = L.schoolDayIndex(date);
    drawPicker();
    if (day < 0) return clear(listBox, h('div', { class: 'note warn' }, 'التاريخ المختار ليس يومًا دراسيًا.'));
    if (!absent.length) return clear(listBox, h('div', { class: 'panel empty' }, h('b', null, `لا يوجد غياب مسجل يوم ${dayLabel(date)} ${L.formatDateAr(date)}`), 'اختر المعلم الغائب من الأعلى.'));
    clear(listBox, absent.map((ab) => {
      const t = store.teachersById.get(ab.teacherId);
      const lessons = lessonsOf(t, day);
      const covered = lessons.filter((l) => asg.some((a) => a.status === 'active' && a.absentTeacherId === ab.teacherId && a.period === l.period));
      return h('section', { class: 'panel' },
        h('div', { class: 'panel-head' },
          h('div', null, h('h2', null, nameOf(store.teachersById, ab.teacherId, ab.teacherName)), h('p', { class: 'small muted' }, `${dayLabel(date)}، ${L.formatDateAr(date)}، ${periodsAr(lessons.length)}، وُزِّع منها ${covered.length}`)),
          h('div', { class: 'row' },
            lessons.length > covered.length ? h('a', { class: 'btn', href: `#/admin/distribute?date=${date}&t=${ab.teacherId}` }, icon('swap'), 'توزيع الحصص') : h('span', { class: 'status acknowledged' }, 'كل الحصص موزعة'),
            h('button', { class: 'btn danger sm', type: 'button', onclick: () => removeAbsence(ab) }, 'إلغاء الغياب'))),
        lessons.length ? h('div', { class: 'table-wrap', tabIndex: 0, role: 'region', 'aria-label': 'حصص المعلم الغائب' }, h('table', { class: 't' },
          h('thead', null, h('tr', null, h('th', null, 'اسم المعلم الغائب'), h('th', null, 'اليوم'), h('th', null, 'التاريخ'), h('th', null, 'رقم الحصة'), h('th', null, 'الصف'), h('th', null, 'الشعبة'), h('th', null, 'التغطية'))),
          h('tbody', null, lessons.map((l) => {
            const a = asg.find((x) => x.status === 'active' && x.absentTeacherId === ab.teacherId && x.period === l.period);
            return h('tr', null, h('td', null, nameOf(store.teachersById, ab.teacherId, ab.teacherName)), h('td', null, dayLabel(date)), h('td', null, L.formatDateAr(date)),
              h('td', null, `${l.period} (${L.periodName(l.period)})`),
              h('td', null, l.cell && l.cell.valid ? L.gradeName(l.cell.grade) : l.raw),
              h('td', null, l.cell && l.cell.valid ? l.cell.section : '—'),
              h('td', null, a ? h('span', null, nameOf(store.teachersById, a.substituteTeacherId, a.substituteName), ' ', statusBadge(L.ackState(a))) : h('span', { class: 'status pending' }, 'غير موزعة')));
          })))) : h('p', { class: 'muted' }, 'ليس لهذا المعلم حصص في هذا اليوم حسب الجدول.'));
    }));
  }
  async function removeAbsence(ab) {
    const linked = asg.filter((a) => a.status === 'active' && a.absentTeacherId === ab.teacherId);
    const ok = await confirmBox('إلغاء الغياب', linked.length
      ? `سيُحذف غياب ${nameOf(store.teachersById, ab.teacherId, ab.teacherName)} يوم ${L.formatDateAr(date)}، وتُلغى معه ${periodsAr(linked.length)} احتياط مرتبطة به، ويصل لكل معلم مكلَّف إشعار بالإلغاء.`
      : `هل تريد حذف غياب ${nameOf(store.teachersById, ab.teacherId, ab.teacherName)} يوم ${L.formatDateAr(date)}؟`, 'إلغاء الغياب', true);
    if (!ok) return;
    try {
      const data = await fb.call('adminCancelAbsence', { id: ab.id });
      toast(data.cancelled ? `تم إلغاء الغياب و${periodsAr(data.cancelled)} احتياط، وأُبلغ المعلمون المكلفون.` : 'تم حذف الغياب.', 'ok');
    } catch (e) { toast(e.message, 'err'); }
  }
  liveQuery(byDate('absences', date), (x) => { absent = x.sort((a, b) => String(a.teacherName).localeCompare(String(b.teacherName), 'ar')); draw(); });
  liveQuery(byDate('assignments', date), (x) => { asg = x; draw(); });
  onCleanup(store.on(draw));
  draw();
}

/* ============================================================ توزيع الاحتياط */

async function distribute(main, r) {
  let date = r.q.get('date') || nextSchoolDay(L.todayMuscat());
  let tid = r.q.get('t') || '';
  let absent = [], asg = [];
  const choices = new Map(); // period → teacherId
  const sel = h('select', { class: 'select', id: 'absent-teacher' });
  sel.addEventListener('change', () => go(`#/admin/distribute?date=${date}&t=${sel.value}`));
  const body = h('div');
  const sendBtn = h('button', { class: 'btn amber block', type: 'button' }, icon('send'), 'تأكيد التوزيع وإرسال الإشعارات');

  clear(main,
    head('توزيع حصص الاحتياط', 'اختر المعلم الغائب، ثم اختر لكل حصة معلمًا متاحًا. الترتيب يبدأ بالأقل عبئًا، والقرار النهائي لك.'),
    h('section', { class: 'panel' }, h('div', { class: 'filters' },
      field('التاريخ', dateInput(date, (v) => go(`#/admin/distribute?date=${v}&t=${tid}`))),
      h('div', { class: 'field', style: { flex: '1', minWidth: '220px' } }, h('label', { for: 'absent-teacher' }, 'المعلم الغائب'), sel))),
    h('div', { style: { marginTop: '16px' } }, body));

  sendBtn.addEventListener('click', () => busy(sendBtn, async () => {
    const items = [...choices.entries()].map(([period, substituteTeacherId]) => ({ period, substituteTeacherId }));
    if (!items.length) return toast('اختر معلمًا بديلًا لحصة واحدة على الأقل.', 'err');
    const t = store.teachersById.get(tid);
    const ok = await confirmBox('تأكيد التوزيع',
      `ستُوزَّع ${periodsAr(items.length)} من حصص ${withSubject(t)} يوم ${dayLabel(date)} ${L.formatDateAr(date)}، ويصل لكل معلم مكلَّف إشعار فوري.`, 'تأكيد وإرسال');
    if (!ok) return;
    try {
      const res = await fb.call('adminCreateAssignments', { date, absentTeacherId: tid, items });
      choices.clear();
      toast(`تم توزيع ${periodsAr(res.ids.length)} وإرسال الإشعارات.`, 'ok');
      if (res.withoutAccount && res.withoutAccount.length) toast(`لم يُرسل إشعار إلى: ${res.withoutAccount.join('، ')} (بدون حساب). أبلغهم يدويًا.`, 'err');
      reportPush([res.push]);
    } catch (e) { toast(e.message, 'err'); }
  }));

  // لا يضيع اسم الإداري المكتوب ولا القوائم المفتوحة عند وصول تحديث مباشر
  const draw = () => redraw(body, paint);
  function paint() {
    const day = L.schoolDayIndex(date);
    const absentIds = new Set(absent.map((a) => a.teacherId));
    // القائمة: الغائبون أولًا ثم بقية المعلمين
    const list = timetableTeachers();
    const abs = list.filter((t) => absentIds.has(t.id)), rest = list.filter((t) => !absentIds.has(t.id));
    clear(sel, h('option', { value: '' }, 'اختر المعلم الغائب'),
      abs.length ? h('optgroup', { label: 'المسجلون غائبين في هذا اليوم' }, abs.map((t) => h('option', { value: t.id, selected: t.id === tid }, withSubject(t)))) : null,
      h('optgroup', { label: abs.length ? 'بقية المعلمين' : 'المعلمون' }, rest.map((t) => h('option', { value: t.id, selected: t.id === tid }, withSubject(t)))));
    if (day < 0) return clear(body, h('div', { class: 'note warn' }, 'التاريخ المختار ليس يومًا دراسيًا.'));
    const t = store.teachersById.get(tid);
    if (!t) return clear(body, h('div', { class: 'panel empty' }, h('b', null, 'اختر المعلم الغائب'), 'ستظهر حصصه في هذا اليوم والمعلمون المتاحون لكل حصة.'));
    const lessons = lessonsOf(t, day);
    if (!lessons.length) return clear(body, h('div', { class: 'panel empty' }, h('b', null, `ليس لـ ${withSubject(t)} حصص يوم ${dayLabel(date)}`), 'لا يوجد ما يحتاج توزيعًا.'));
    const activeAsg = asg.filter((a) => a.status === 'active');
    const allAbsent = new Set([...absentIds, t.id]);
    const open = lessons.some((l) => !activeAsg.some((a) => a.absentTeacherId === t.id && a.period === l.period));
    const autoBtn = h('button', { class: 'btn ghost', type: 'button', onclick: () => {
      const periods = lessons.filter((l) => !activeAsg.some((a) => a.absentTeacherId === t.id && a.period === l.period)).map((l) => l.period);
      const busyByPeriod = {}, dayExtra = {};
      activeAsg.forEach((a) => { (busyByPeriod[a.period] = busyByPeriod[a.period] || []).push(a.substituteTeacherId); dayExtra[a.substituteTeacherId] = (dayExtra[a.substituteTeacherId] || 0) + 1; });
      const res = L.autoAssign(list, periods, { day, absentIds: allAbsent, busyByPeriod, dayExtra });
      choices.clear();
      Object.entries(res.picks).forEach(([p, id]) => choices.set(+p, id));
      draw();
      const n = Object.keys(res.picks).length;
      if (n) toast(`تم اقتراح ${periodsAr(n)} بتوزيع عادل. راجع الاختيارات ويمكنك تغيير أي منها، ثم اضغط تأكيد التوزيع.`, 'ok');
      if (res.unfilled.length) toast(`لا يوجد معلم متاح للحصة: ${res.unfilled.map((p) => L.periodName(p)).join('، ')}.`, 'err');
    } }, icon('swap'), 'توزيع تلقائي');

    const rows = lessons.map((l) => {
      const existing = activeAsg.find((a) => a.absentTeacherId === t.id && a.period === l.period);
      const pt = periodTime(l.period);
      const left = h('div', { class: 'lp' }, h('b', null, `الحصة ${L.periodName(l.period)}`),
        h('span', null, L.classLabel(l.cell)), pt ? h('span', { class: 'num', style: { display: 'block' } }, pt) : null);
      if (existing) {
        choices.delete(l.period);
        return h('div', { class: 'lesson-row' }, left, h('div', { class: 'stack' },
          h('div', { class: 'row' }, h('b', null, nameOf(store.teachersById, existing.substituteTeacherId, existing.substituteName)), statusBadge(L.ackState(existing))),
          h('div', { class: 'row' },
            h('button', { class: 'btn ghost sm', onclick: () => reassignDialog(existing) }, 'إعادة إسناد'),
            h('button', { class: 'btn danger sm', onclick: () => cancelDialog(existing) }, 'إلغاء'))));
      }
      // المكلّفون في الحصة نفسها، بما فيهم اختيارات هذه الصفحة
      const busyIds = activeAsg.filter((a) => a.period === l.period).map((a) => a.substituteTeacherId);
      // احتساب اختيارات هذه الصفحة في العبء حتى لا يُرشَّح نفس المعلم لكل الحصص
      const pending = new Map();
      choices.forEach((tid2, per) => { if (per !== l.period) pending.set(tid2, (pending.get(tid2) || 0) + 1); });
      const adjusted = list.map((x) => (pending.has(x.id) ? { ...x, subTotal: (x.subTotal || 0) + pending.get(x.id) } : x));
      const av = L.availability(adjusted, { day, period: l.period, absentIds: allAbsent, busyIds });
      const name = `p${l.period}`;
      const cl = av.available.length ? candidateList(av, name, choices.get(l.period)) : h('div', { class: 'note warn' }, 'لا يوجد معلم متاح في هذه الحصة.');
      cl.addEventListener('change', (e) => { if (e.target.name === name) { choices.set(l.period, e.target.value); draw(); } });
      // تكليف أحد الإداريين بالاسم فقط (بلا حساب ولا إشعار)
      const staffIn = h('input', { class: 'input', type: 'text', 'data-k': `staff-${l.period}`, 'aria-label': 'اسم الإداري', placeholder: 'اسم الإداري', list: 'staff-names', maxlength: '80', style: { flex: '1', minWidth: '0' } });
      const staffBtn = h('button', { class: 'btn ghost sm', type: 'button' }, 'تكليف');
      staffBtn.addEventListener('click', () => busy(staffBtn, async () => {
        const nm = staffIn.value.replace(/\s+/g, ' ').trim();
        if (nm.length < 3) return toast('اكتب اسم الإداري.', 'err');
        const ok = await confirmBox('تكليف إداري', `سيُكلَّف ${nm} بالحصة ${L.periodName(l.period)} بدلًا من ${withSubject(t)} يوم ${dayLabel(date)}. لن يصله إشعار، ويُسجَّل التكليف مؤكدًا.`, 'تكليف');
        if (!ok) return;
        try { await fb.call('adminAssignStaff', { date, absentTeacherId: tid, period: l.period, name: nm }); } catch (e) { return toast(e.message, 'err'); }
        choices.delete(l.period);
        try { const s = JSON.parse(localStorage.getItem('zbm-staff-names') || '[]').filter((x) => x !== nm); s.unshift(nm); localStorage.setItem('zbm-staff-names', JSON.stringify(s.slice(0, 20))); } catch {}
        toast(`تم تكليف ${nm} بالحصة ${L.periodName(l.period)}.`, 'ok');
      }));
      const staffBox = h('details', { class: 'unavail', 'data-k': `staffbox-${l.period}` }, h('summary', null, 'تكليف أحد الإداريين بالاسم'),
        h('div', { class: 'row', style: { marginTop: '8px', flexWrap: 'nowrap' } }, staffIn, staffBtn),
        h('p', { class: 'small muted', style: { marginTop: '6px' } }, 'لا يصله إشعار، ولا يُحسب في عبء المعلمين.'));
      return h('div', { class: 'lesson-row' }, left, h('div', { class: 'stack' }, cl, staffBox));
    });
    let staffNames = [];
    try { staffNames = JSON.parse(localStorage.getItem('zbm-staff-names') || '[]'); } catch {}
    clear(body, h('datalist', { id: 'staff-names' }, staffNames.map((x) => h('option', { value: x }))), h('section', { class: 'panel' },
      h('div', { class: 'panel-head' },
        h('div', null, h('h2', null, `حصص ${withSubject(t)}`), h('p', { class: 'small muted' }, `${dayLabel(date)}، ${L.formatDateAr(date)}`)),
        h('div', { class: 'row' }, absentIds.has(t.id) ? null : h('span', { class: 'status pending' }, 'سيُسجَّل غائبًا عند التأكيد'), open ? autoBtn : null)),
      open ? h('p', { class: 'small muted', style: { marginBottom: '6px' } }, 'التوزيع التلقائي يختار لكل حصة معلمًا فارغًا ومتاحًا، ويقدّم الأقل في حصص الاحتياط مع مراعاة نصابه الأسبوعي وعدد حصصه في اليوم. لا يُرسل شيء قبل أن تؤكد.') : null,
      rows),
    open ? h('div', { class: 'send-bar' }, sendBtn, counter) : null);
    count();
  }
  const counter = h('p', { class: 'small muted', style: { textAlign: 'center', marginTop: '6px' } });
  function count() { counter.textContent = choices.size ? `تم اختيار ${periodsAr(choices.size)}` : 'لم تختر أي حصة بعد'; }

  liveQuery(byDate('absences', date), (x) => { absent = x; draw(); });
  liveQuery(byDate('assignments', date), (x) => { asg = x; draw(); });
  onCleanup(store.on(draw));
  draw();
}

/* ============================================================ متابعة التأكيد */

async function tracking(main, r) {
  const today = L.todayMuscat();
  let from = r.q.get('from') || today, to = r.q.get('to') || today;
  let rows = [];
  let unsub = null;
  const selected = new Set();
  const fTeacher = h('select', { class: 'select' });
  const fClass = h('select', { class: 'select' });
  const fStatus = h('select', { class: 'select' },
    h('option', { value: '' }, 'كل الحالات'),
    ['pending', 'acknowledged', 'overdue', 'declined', 'cancelled'].map((k) => h('option', { value: k }, STATE_TEXT[k])));
  const box = h('div');
  const remindBtn = h('button', { class: 'btn amber', type: 'button' }, icon('bell'), 'تذكير المحددين');
  const remindAll = h('button', { class: 'btn ghost', type: 'button' }, 'تذكير كل من لم يؤكد');

  const fromEl = dateInput(from, (v) => { from = v; if (to < from) { to = from; toEl.value = to; } subscribe(); });
  const toEl = dateInput(to, (v) => { to = v; if (to < from) { from = to; fromEl.value = from; } subscribe(); });
  [fTeacher, fClass, fStatus].forEach((s) => s.addEventListener('change', draw));

  clear(main,
    head('متابعة تأكيد الاطلاع', 'تتحدّث الحالات مباشرة عند تأكيد المعلم.', remindAll, remindBtn),
    h('div', { class: 'filters' },
      field('من تاريخ', fromEl), field('إلى تاريخ', toEl), field('المعلم', fTeacher), field('الصف', fClass), field('الحالة', fStatus)),
    box);

  const send = (btn, ids) => busy(btn, async () => {
    if (!ids.length) return toast('لا يوجد معلمون بحاجة لتذكير.', 'err');
    try {
      const res = await fb.call('adminSendReminders', { ids });
      selected.clear(); draw();
      toast(res.sent ? `تم إرسال ${res.sent === 1 ? 'تذكير واحد' : res.sent === 2 ? 'تذكيرين' : res.sent <= 10 ? `${res.sent} تذكيرات` : `${res.sent} تذكيرًا`}.` : 'لا يوجد من يحتاج إلى تذكير.', 'ok');
      reportPush([res.push]);
    } catch (e) { toast(e.message, 'err'); }
  });
  remindBtn.addEventListener('click', () => send(remindBtn, [...selected]));
  remindAll.addEventListener('click', () => send(remindAll, filtered().filter((a) => ['pending', 'overdue'].includes(L.ackState(a))).map((a) => a.id)));


  function filtered() {
    return rows.filter((a) => (!fTeacher.value || a.substituteTeacherId === fTeacher.value)
      && (!fClass.value || a.classLabel === fClass.value)
      && (fStatus.value ? L.ackState(a) === fStatus.value : a.status === 'active'))
      .sort((a, b) => (a.date === b.date ? a.period - b.period : a.date < b.date ? -1 : 1));
  }
  let optKey = '';
  function draw() {
    const tsel = fTeacher.value, csel = fClass.value;
    const subs = new Map(rows.filter((a) => a.substituteTeacherId).map((a) => [a.substituteTeacherId, nameOf(store.teachersById, a.substituteTeacherId, a.substituteName)]));
    const classes = [...new Set(rows.map((a) => a.classLabel))].sort();
    // القوائم لا تُعاد إلا إذا تغيّر محتواها، فلا تُغلق وهي مفتوحة
    const key = JSON.stringify([[...subs], classes]);
    if (key !== optKey) {
      optKey = key;
      clear(fTeacher, h('option', { value: '' }, 'كل المعلمين'), [...subs].map(([id, n]) => h('option', { value: id, selected: id === tsel }, n)));
      clear(fClass, h('option', { value: '' }, 'كل الصفوف'), classes.map((c) => h('option', { value: c, selected: c === csel }, c)));
    }
    const list = filtered();
    clear(box, list.length ? assignmentsTable(list, { selectable: selected }) : h('div', { class: 'panel empty' }, h('b', null, 'لا توجد تكليفات'), 'غيّر الفترة أو عوامل التصفية.'));
  }
  function subscribe() {
    if (unsub) unsub();
    unsub = fb.F.onSnapshot(byRange('assignments', from, to), (qs) => { rows = qs.docs.map((d) => ({ id: d.id, ...d.data() })); draw(); }, (e) => toast(fb.errorText(e), 'err'));
  }
  onCleanup(() => unsub && unsub());
  const tick = setInterval(draw, 60000);
  onCleanup(() => clearInterval(tick));
  subscribe();
}

/* ============================================================ الإشعارات */

async function notifications(main) {
  const today = L.todayMuscat();
  const from = addDays(today, -14);
  let rows = [];
  const box = h('div');
  clear(main, head('الإشعارات', 'سجل ما أُرسل للمعلمين خلال الأسبوعين الماضيين والأيام القادمة.'),
    h('div', { class: 'note', style: { marginBottom: '16px' } },
      'يصل الإشعار فورًا لكل معلم فعّل الإشعارات على جهازه، ويظهر أيضًا داخل التطبيق في مركز الإشعارات. المعلم الذي لا يملك حسابًا لا يصله شيء.'),
    box);
  function draw() {
    const events = [];
    rows.forEach((a) => (a.history || []).forEach((ev) => {
      const label = { created: 'إشعار تكليف جديد', 'reassigned-in': 'إشعار تكليف (إعادة إسناد)', cancelled: 'إشعار إلغاء', reassigned: 'إشعار بإسناد الحصة لغيره', acknowledged: 'أكّد المعلم الاطلاع', declined: `اعتذر المعلم عن الحصة${ev.reason ? ': ' + ev.reason : ''}` }[ev.action];
      if (label) events.push({ at: ev.at, label, a });
    }));
    rows.forEach((a) => { if (a.reminders) events.push({ at: a.lastReminderAt?.toDate?.().toISOString() || '', label: `تذكير (${a.reminders})`, a }); });
    events.sort((x, y) => (x.at < y.at ? 1 : -1));
    clear(box, events.length ? h('div', { class: 'table-wrap' }, h('table', { class: 't cards' },
      h('thead', null, h('tr', null, h('th', null, 'الوقت'), h('th', null, 'النوع'), h('th', null, 'المعلم'), h('th', null, 'التكليف'), h('th', null, 'الحالة'))),
      h('tbody', null, events.slice(0, 300).map((e) => h('tr', null,
        h('td', { class: 'small num' }, e.at ? new Date(e.at).toLocaleString('ar-OM', { timeZone: 'Asia/Muscat', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', numberingSystem: 'latn' }) : '—'),
        h('td', null, e.label),
        h('td', null, h('b', null, nameOf(store.teachersById, e.a.substituteTeacherId, e.a.substituteName)), e.a.substituteUid ? null : h('div', { class: 'small', style: { color: 'var(--amber-ink)' } }, 'بدون حساب')),
        h('td', { 'data-l': 'التكليف', class: 'small' }, `${e.a.classLabel}، الحصة ${L.periodName(e.a.period)}، ${L.formatDateAr(e.a.date)}`),
        h('td', null, statusBadge(L.ackState(e.a)))))))) : h('div', { class: 'panel empty' }, h('b', null, 'لا توجد إشعارات بعد')));
  }
  liveQuery(byRange('assignments', from, addDays(today, 30)), (x) => { rows = x; draw(); });
}

/* ============================================================ المعلمون */

async function teachers(main) {
  const search = h('input', { class: 'input', id: 'teacher-search', type: 'search', placeholder: 'ابحث بالاسم أو الرقم الوظيفي' });
  const show = h('select', { class: 'select' },
    h('option', { value: 'all' }, 'كل المعلمين'), h('option', { value: 'noacc' }, 'بدون حساب'),
    h('option', { value: 'inactive' }, 'الموقوفون'), h('option', { value: 'out' }, 'غير موجودين في الجدول'));
  const box = h('div');
  const addBtn = h('button', { class: 'btn', type: 'button', onclick: addTeacher }, icon('plus'), 'إضافة معلم');
  clear(main, head('إدارة المعلمين', 'أنشئ حساب دخول لكل معلم برقمه الوظيفي ورمز سري أولي.', addBtn),
    h('div', { class: 'filters' }, h('div', { class: 'field', style: { flex: '1', minWidth: '220px' } }, h('label', { for: 'teacher-search' }, 'بحث'), search), field('عرض', show)),
    box);
  [search, show].forEach((e) => e.addEventListener('input', draw));

  function draw() {
    const q = L.normalizeName(search.value);
    const list = store.teachers.filter((t) => {
      if (show.value === 'noacc' && t.uid) return false;
      if (show.value === 'inactive' && t.active !== false) return false;
      if (show.value === 'out' && t.inTimetable !== false) return false;
      return !q || L.normalizeName(t.name).includes(q) || String(t.employeeId || '').includes(q);
    });
    const noacc = store.teachers.filter((t) => !t.uid && t.active !== false).length;
    clear(box,
      noacc ? h('div', { class: 'note warn', style: { marginBottom: '12px' } }, `${noacc} معلم بدون حساب دخول، ولن تصلهم إشعارات حتى تنشئ حساباتهم.`) : null,
      list.length ? h('div', { class: 'table-wrap' }, h('table', { class: 't cards' },
        h('thead', null, h('tr', null, h('th', null, 'المعلم'), h('th', null, 'المادة'), h('th', null, 'الرقم الوظيفي'), h('th', null, 'الحصص الأسبوعية'), h('th', null, 'حصص الاحتياط'), h('th', null, 'الحساب'), h('th', null, h('span', { class: 'sr' }, 'إجراءات')))),
        h('tbody', null, list.map((t) => h('tr', null,
          h('td', null, h('b', null, t.label || t.name), t.sourceId ? h('span', { class: 'small muted', style: { marginInlineStart: '6px' } }, t.sourceId) : null, t.inTimetable === false ? h('div', { class: 'small muted' }, 'غير موجود في الجدول') : null),
          h('td', { 'data-l': 'المادة' }, t.subject || '—'),
          h('td', { 'data-l': 'الرقم الوظيفي', class: 'num' }, t.employeeId || '—'),
          h('td', { 'data-l': 'الحصص الأسبوعية', class: 'num' }, L.weeklyLoad(t)),
          h('td', { 'data-l': 'حصص الاحتياط', class: 'num' }, t.subTotal || 0),
          h('td', null, t.active === false ? h('span', { class: 'status cancelled' }, 'موقوف') : t.uid ? h('span', { class: 'status acknowledged' }, 'مفعّل') : h('span', { class: 'status pending' }, 'بدون حساب')),
          h('td', { class: 'acts' }, h('div', { class: 'row' },
            h('button', { class: 'btn quiet sm', onclick: () => accountDialog(t) }, icon('key'), t.uid ? 'الحساب' : 'إنشاء حساب'),
            h('button', { class: 'btn quiet sm', onclick: () => editTeacher(t) }, 'تعديل'),
            h('button', { class: 'btn quiet sm', onclick: () => go(`#/admin/timetable?tab=teacher&t=${t.id}`) }, 'الجدول')))))))) :
        h('div', { class: 'panel empty' }, h('b', null, 'لا توجد نتائج'), store.teachers.length ? 'غيّر كلمة البحث.' : 'استورد الجدول المدرسي لإنشاء قائمة المعلمين تلقائيًا.'));
  }
  onCleanup(store.on(draw));
  draw();
}

function testPushPanel() {
  const btn = h('button', { class: 'btn ghost', type: 'button' }, icon('bell'), 'إرسال إشعار تجريبي لكل المعلمين');
  const out = h('div');
  btn.addEventListener('click', () => busy(btn, async () => {
    const ok = await confirmBox('تجربة الإشعارات', 'سيصل الآن إشعار تجريبي لكل معلم فعّل الإشعارات على جهازه، ولأجهزتك أيضًا. لا يُسجَّل في التكليفات ولا يتطلب أي إجراء من المعلمين.', 'إرسال');
    if (!ok) return;
    try {
      const data = await fb.call('testPush');
      clear(out, h('div', { class: data.reached ? 'note' : 'note warn', style: { marginTop: '10px' } },
        h('div', null, `وصل الإشعار إلى ${data.reached} من ${data.teachers} معلم لديه حساب (${data.devicesSent} جهاز).`),
        data.noDevice ? h('div', null, `${data.noDevice} معلم لم يفعّل الإشعارات على جهازه بعد.`) : null,
        data.devicesFailed ? h('div', null, `تعذر الوصول إلى ${data.devicesFailed} جهاز (قد يكون الاشتراك قديمًا وحُذف تلقائيًا).`) : null,
        h('div', null, data.me ? 'وصل الإشعار إلى جهازك أيضًا.' : 'جهازك الحالي غير مشترك في الإشعارات.')));
      toast('تم إرسال الإشعار التجريبي.', 'ok');
    } catch (e) { toast(e.message, 'err'); }
  }));
  return h('section', { class: 'panel' },
    h('h2', { style: { marginBottom: '6px' } }, 'تجربة الإشعارات'),
    h('p', { class: 'small muted', style: { marginBottom: '10px' } }, 'يرسل إشعارًا تجريبيًا فوريًا لكل المعلمين المشتركين للتأكد من وصول الإشعارات إلى أجهزتهم.'),
    btn, pushButton(fb, store), out);
}

function backupPanel() {
  const backupCall = (action) => fb.call('adminBackup', { action });
  const sendBtn = h('button', { class: 'btn ghost', type: 'button' }, icon('send'), 'إرسال نسخة الآن للبريد');
  const dlBtn = h('button', { class: 'btn quiet', type: 'button' }, 'تنزيل نسخة على هذا الجهاز');
  sendBtn.addEventListener('click', () => busy(sendBtn, async () => {
    try {
      const r = await backupCall('backup');
      if (r.emailed) toast('تم إنشاء النسخة وإرسالها إلى البريد.', 'ok');
      else if (r.stored) toast('حُفظت النسخة، لكن تعذر إرسال البريد' + (r.emailError ? ': ' + r.emailError : '.'), 'err');
      else toast('تعذر إنشاء النسخة الاحتياطية.', 'err');
    } catch (e) { toast(e.message, 'err'); }
  }));
  dlBtn.addEventListener('click', () => busy(dlBtn, async () => {
    try {
      const r = await backupCall('download');
      const blob = new Blob([JSON.stringify(r.snapshot, null, 1)], { type: 'application/json' });
      const a = h('a', { href: URL.createObjectURL(blob), download: `zbm-backup-${r.date}.json` });
      document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      toast('تم تنزيل النسخة الاحتياطية.', 'ok');
    } catch (e) { toast(e.message, 'err'); }
  }));
  return h('section', { class: 'panel' },
    h('h2', { style: { marginBottom: '6px' } }, 'النسخ الاحتياطي'),
    h('p', { class: 'small muted', style: { marginBottom: '10px' } }, 'تُرسل نسخة كاملة تلقائيًا كل خميس الساعة 2 ظهرًا إلى البريد (ملف Excel وملف للاسترجاع)، وتُحفظ آخر 8 نسخ في مساحة تخزين خاصة.'),
    h('div', { class: 'row' }, sendBtn, dlBtn));
}

async function addTeacher() {
  const name = h('input', { class: 'input', required: true });
  const subject = h('input', { class: 'input', list: 'subjects-list' });
  await modal({
    title: 'إضافة معلم',
    body: h('div', null, field('الاسم الكامل', name), field('المادة', subject), subjectsDatalist(),
      h('p', { class: 'small muted' }, 'المعلم المضاف يدويًا لا يملك جدولًا، فلن يظهر متاحًا للاحتياط حتى تضيف حصصه من الجدول المدرسي.')),
    okText: 'إضافة',
    onOk: async () => { await fb.call('adminAddTeacher', { name: name.value, subject: subject.value }); toast('تمت إضافة المعلم.', 'ok'); }
  });
}
function subjectsDatalist() {
  return h('datalist', { id: 'subjects-list' }, (store.settings.subjects || []).map((s) => h('option', { value: s })));
}

async function editTeacher(t) {
  const name = h('input', { class: 'input', required: true, value: t.name });
  const subject = h('input', { class: 'input', list: 'subjects-list', value: t.subject || '' });
  await modal({
    title: 'تعديل بيانات المعلم',
    body: h('div', null, field('الاسم الكامل', name), field('المادة', subject), subjectsDatalist()),
    onOk: async () => {
      if (name.value.trim().length < 3) throw new Error('اكتب الاسم كاملًا.');
      await fb.F.updateDoc(fb.F.doc(fb.db, 'teachers', t.id), { name: name.value.trim(), subject: subject.value.trim(), updatedAt: fb.F.serverTimestamp() });
      toast('تم حفظ البيانات.', 'ok');
    }
  });
}

export async function accountDialog(t) {
  const emp = h('input', { class: 'input ltr', inputmode: 'numeric', value: t.employeeId || '', required: true, maxlength: '12' });
  const pw = passwordInput({ autocomplete: 'new-password', minlength: '8' });
  const gen = h('button', { class: 'btn ghost sm', type: 'button' }, 'توليد رمز');
  gen.addEventListener('click', () => {
    const a = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
    const r = crypto.getRandomValues(new Uint32Array(10));
    pw.input.value = [...r].map((x) => a[x % a.length]).join('');
    pw.input.type = 'text';
  });
  const toggle = t.uid ? h('button', { class: `btn ${t.active === false ? '' : 'danger'} sm`, type: 'button' }, t.active === false ? 'إعادة تفعيل الحساب' : 'إيقاف الحساب') : null;
  if (toggle) toggle.addEventListener('click', async () => {
    const act = t.active === false;
    const ok = await confirmBox(act ? 'إعادة تفعيل الحساب' : 'إيقاف الحساب',
      act ? `سيتمكن ${withSubject(t)} من الدخول مجددًا.` : `لن يتمكن ${withSubject(t)} من الدخول، وسيُسجَّل خروجه من كل الأجهزة، ولن يظهر ضمن المتاحين للاحتياط.`, act ? 'تفعيل' : 'إيقاف', !act);
    if (!ok) return;
    try { await fb.call('adminSetTeacherActive', { teacherId: t.id, active: act }); toast(act ? 'تم تفعيل الحساب.' : 'تم إيقاف الحساب.', 'ok'); document.querySelector('dialog.modal')?.dispatchEvent(new Event('cancel')); }
    catch (e) { toast(e.message, 'err'); }
  });
  await modal({
    title: t.uid ? `حساب ${withSubject(t)}` : `إنشاء حساب ${withSubject(t)}`,
    body: h('div', null,
      field('الرقم الوظيفي', emp),
      field(t.uid ? 'رمز سري جديد' : 'الرمز السري الأولي', pw, t.uid ? 'اتركه فارغًا إن لم ترد تغييره. تغييره يُخرج المعلم من أجهزته.' : '8 خانات على الأقل. سلّمه للمعلم بشكل شخصي.'),
      h('div', { class: 'row' }, gen),
      toggle ? h('div', null, h('div', { class: 'divider' }), toggle) : null),
    okText: t.uid ? 'حفظ التغييرات' : 'إنشاء الحساب',
    onOk: async () => {
      const id = L.toWesternDigits(emp.value).trim();
      if (!/^\d{4,12}$/.test(id)) throw new Error('الرقم الوظيفي أرقام فقط.');
      if (!t.uid && pw.input.value.length < 8) throw new Error('الرمز السري الأولي 8 خانات على الأقل.');
      if (pw.input.value && pw.input.value.length < 8) throw new Error('الرمز السري 8 خانات على الأقل.');
      await fb.call('adminSetTeacherAccount', { teacherId: t.id, employeeId: id, password: pw.input.value || null });
      toast(t.uid ? 'تم تحديث الحساب.' : 'تم إنشاء الحساب.', 'ok');
    }
  });
}

/* ============================================================ المسؤولون والصلاحيات */

const ADMIN_TITLES = ['مسؤول الاحتياط', 'مسؤول احتياط بديل', 'مدير المدرسة', 'مساعد مدير المدرسة'];

async function admins(main) {
  const box = h('div');
  const addBtn = h('button', { class: 'btn', type: 'button', onclick: () => adminDialog(null, load) }, icon('plus'), 'إضافة مسؤول');
  clear(main, head('المسؤولون والصلاحيات', 'كل حساب هنا يملك صلاحيات مسؤول الاحتياط كاملة.', addBtn),
    h('div', { class: 'note', style: { marginBottom: '16px' } },
      'أضف مسؤول احتياط بديلًا ليحل مكانك عند غيابك، وكذلك مدير المدرسة ومساعده. يدخل كل واحد برقمه الوظيفي ورمزه السري، ويستطيع التوزيع وإدارة الجدول والمعلمين والتقارير والإعدادات.'),
    box);
  async function load() {
    try {
      const qs = await fb.F.getDocs(fb.F.query(fb.F.collection(fb.db, 'users'), fb.F.where('role', '==', 'admin')));
      const list = qs.docs.map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (b.active === true) - (a.active === true) || String(a.displayName || '').localeCompare(String(b.displayName || ''), 'ar'));
      clear(box, h('div', { class: 'table-wrap' }, h('table', { class: 't cards' },
        h('thead', null, h('tr', null, h('th', null, 'الاسم'), h('th', null, 'المنصب'), h('th', null, 'الرقم الوظيفي'), h('th', null, 'الحالة'), h('th', null, h('span', { class: 'sr' }, 'إجراءات')))),
        h('tbody', null, list.map((p) => {
          const me = p.id === store.user.uid;
          const toggle = me ? null : h('button', { class: `btn quiet sm`, type: 'button', style: p.active === false ? null : { color: 'var(--red)' }, onclick: async () => {
            const act = p.active === false;
            const ok = await confirmBox(act ? 'إعادة تفعيل المسؤول' : 'إيقاف المسؤول',
              act ? `سيتمكن ${p.displayName || p.employeeId} من الدخول بصلاحيات المسؤول مجددًا.` : `لن يتمكن ${p.displayName || p.employeeId} من الدخول، وسيُسجَّل خروجه من كل الأجهزة.`, act ? 'تفعيل' : 'إيقاف', !act);
            if (!ok) return;
            try { await fb.call('adminSetAdminActive', { uid: p.id, active: act }); toast(act ? 'تم تفعيل الحساب.' : 'تم إيقاف الحساب.', 'ok'); load(); }
            catch (e) { toast(e.message, 'err'); }
          } }, p.active === false ? 'إعادة تفعيل' : 'إيقاف');
          const del = (me || p.title == null) ? null : /* الحساب الرئيسي بلا منصب، والخادم يرفض حذفه أيضًا */ h('button', { class: 'btn quiet sm', type: 'button', style: { color: 'var(--red)' }, onclick: async () => {
            const ok = await confirmBox('حذف حساب المسؤول',
              `سيُحذف حساب ${p.displayName || p.employeeId} نهائيًا ولن يتمكن من الدخول. لا يمكن التراجع عن الحذف، ويمكنك إضافته من جديد لاحقًا إن احتجت.`, 'حذف نهائي', true);
            if (!ok) return;
            try {
              await fb.call('adminDeleteAdmin', { uid: p.id });
              toast('تم حذف الحساب.', 'ok'); load();
            } catch (e) { toast(e.message, 'err'); }
          } }, 'حذف');
          return h('tr', null,
            h('td', null, h('b', null, p.displayName || 'مسؤول الاحتياط'), me ? h('span', { class: 'small muted', style: { marginInlineStart: '6px' } }, '(أنت)') : null),
            h('td', { 'data-l': 'المنصب' }, p.title || 'مسؤول الاحتياط'),
            h('td', { 'data-l': 'الرقم الوظيفي', class: 'num' }, p.employeeId || '—'),
            h('td', null, p.active === false ? h('span', { class: 'status cancelled' }, 'موقوف') : h('span', { class: 'status acknowledged' }, 'مفعّل')),
            h('td', null, h('div', { class: 'row', style: { flexWrap: 'nowrap' } },
              h('button', { class: 'btn quiet sm', type: 'button', onclick: () => adminDialog(p, load) }, icon('key'), 'تعديل'), toggle, del)));
        })))));
    } catch (e) { clear(box, h('div', { class: 'note err' }, fb.errorText(e))); }
  }
  load();
}

export async function adminDialog(p, after) {
  const name = h('input', { class: 'input', required: true, value: (p && p.displayName) || '' });
  const title = h('input', { class: 'input', list: 'admin-titles', value: (p && p.title) || '', placeholder: 'مثال: مسؤول احتياط بديل' });
  const emp = h('input', { class: 'input ltr', inputmode: 'numeric', maxlength: '12', value: (p && p.employeeId) || '' });
  const pw = passwordInput({ autocomplete: 'new-password', minlength: '8' });
  const gen = h('button', { class: 'btn ghost sm', type: 'button' }, 'توليد رمز');
  gen.addEventListener('click', () => {
    const a = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
    const r = crypto.getRandomValues(new Uint32Array(10));
    pw.input.value = [...r].map((x) => a[x % a.length]).join('');
    pw.input.type = 'text';
  });
  await modal({
    title: p ? 'تعديل حساب المسؤول' : 'إضافة مسؤول',
    body: h('div', null,
      field('الاسم الكامل', name),
      field('المنصب', title), h('datalist', { id: 'admin-titles' }, ADMIN_TITLES.map((t) => h('option', { value: t }))),
      field('الرقم الوظيفي', emp),
      field(p ? 'رمز سري جديد' : 'الرمز السري الأولي', pw, p ? 'اتركه فارغًا إن لم ترد تغييره.' : '8 خانات على الأقل. سلّمه لصاحب الحساب بشكل شخصي.'),
      h('div', { class: 'row' }, gen),
      h('p', { class: 'small muted', style: { marginTop: '10px' } }, 'هذا الحساب يملك كل صلاحيات مسؤول الاحتياط.')),
    okText: p ? 'حفظ التغييرات' : 'إنشاء الحساب',
    onOk: async () => {
      const id = L.toWesternDigits(emp.value).trim();
      if (name.value.trim().length < 3) throw new Error('اكتب الاسم كاملًا.');
      if (!/^\d{4,12}$/.test(id)) throw new Error('الرقم الوظيفي أرقام فقط.');
      if (!p && pw.input.value.length < 8) throw new Error('الرمز السري الأولي 8 خانات على الأقل.');
      if (pw.input.value && pw.input.value.length < 8) throw new Error('الرمز السري 8 خانات على الأقل.');
      await fb.call('adminSetAdmin', { uid: p ? p.id : null, name: name.value.trim(), title: title.value.trim(), employeeId: id, password: pw.input.value || null });
      toast(p ? 'تم تحديث حساب المسؤول.' : 'تم إنشاء حساب المسؤول.', 'ok');
      after && after();
    }
  });
}

/* ============================================================ صفحات منفصلة */

const lazy = (load, extra) => async (main, r, alive) => { const m = await load(); if (alive()) return m.render(main, r, fb, { head, store, onCleanup, ...extra }); };
const timetable = lazy(() => import('./timetable.js'));
const users = lazy(() => import('./users.js'), { accountDialog, adminDialog });
const reports = lazy(() => import('./reports.js'), { assignmentsTable });

/** نتيجة إشعارات الجوال تصل بعد الحفظ بلحظات، ولا ينتظرها المسؤول */
async function reportPush(list) {
  const res = (await Promise.all(list)).filter(Boolean), n = res.reduce((s, r) => s + (r.noDevice || 0), 0);
  if (n) toast(`${n === 1 ? 'معلم واحد لم يفعّل' : n === 2 ? 'معلمان لم يفعّلا' : `${n} ${n <= 10 ? 'معلمين' : 'معلمًا'} لم يفعّلوا`} إشعارات الجوال بعد؛ يظهر التكليف عند فتح التطبيق.`);
}

/* ============================================================ الإعدادات */

async function settings(main) {
  const s = store.settings;
  const timeIn = (v, label) => h('input', { class: 'input', type: 'time', value: v || '', step: 300, 'aria-label': label });
  const rows = [];
  for (let p = 1; p <= L.PERIODS; p++) {
    const pt = (s.periods || [])[p - 1] || {};
    rows.push({ p, start: timeIn(pt.start, `بداية الحصة ${L.periodName(p)}`), end: timeIn(pt.end, `نهاية الحصة ${L.periodName(p)}`) });
  }
  const asm = { start: timeIn(s.assembly && s.assembly.start, 'بداية الطابور'), end: timeIn(s.assembly && s.assembly.end, 'نهاية الطابور') };
  const rec = { start: timeIn(s.recess && s.recess.start, 'بداية الفسحة'), end: timeIn(s.recess && s.recess.end, 'نهاية الفسحة') };
  const eff = h('input', { class: 'input', type: 'date', value: s.bellEffectiveDate || '' });
  const check = h('div');
  const collect = () => ({
    periods: rows.map((r) => ({ start: r.start.value || null, end: r.end.value || null })),
    assembly: asm.start.value ? { start: asm.start.value, end: asm.end.value || null } : null,
    recess: rec.start.value ? { start: rec.start.value, end: rec.end.value || null } : null
  });
  const validate = () => {
    const v = L.validateBell(collect());
    clear(check, v.errors.length ? h('div', { class: 'note err' }, v.errors.map((e) => h('div', null, e)))
      : v.warnings.length ? h('div', { class: 'note warn' }, v.warnings.map((e) => h('div', null, e)))
        : h('div', { class: 'note' }, 'الأوقات سليمة: ثماني حصص بلا تداخل.'));
    return v;
  };
  [...rows.flatMap((r) => [r.start, r.end]), asm.start, asm.end, rec.start, rec.end].forEach((i) => i.addEventListener('change', validate));
  const preset = (label, b) => h('button', { class: 'btn quiet sm', type: 'button', onclick: () => {
    rows.forEach((r, i) => { r.start.value = b.periods[i].start; r.end.value = b.periods[i].end; });
    asm.start.value = b.assembly.start; asm.end.value = b.assembly.end; rec.start.value = b.recess.start; rec.end.value = b.recess.end;
    validate(); toast(`عُبّئت أوقات ${label}. اضغط «حفظ الإعدادات» لاعتمادها.`);
  } }, label);
  const official = h('div', { class: 'row', style: { gap: '4px' } }, preset('التوقيت الشتوي', L.WINTER_BELL), preset('التوقيت المعتاد', L.OFFICIAL_BELL));

  const fmt = s.cellFormat || 'section/grade';
  const sample = h('span', { class: 'num' });
  const fmtSel = h('select', { class: 'select' },
    h('option', { value: 'section/grade', selected: fmt === 'section/grade' }, 'الرقم الأول الشعبة والثاني الصف'),
    h('option', { value: 'grade/section', selected: fmt === 'grade/section' }, 'الرقم الأول الصف والثاني الشعبة'));
  const upd = () => { sample.textContent = `الخلية "2/7" تعني: الصف ${L.classLabel(L.parseCell('2/7', fmtSel.value))}`; };
  fmtSel.addEventListener('change', upd); upd();
  const subjects = h('textarea', { class: 'input', rows: 3 });
  subjects.value = (s.subjects || []).join('، ');
  const saveBtn = h('button', { class: 'btn', type: 'button' }, 'حفظ الإعدادات');
  saveBtn.addEventListener('click', () => busy(saveBtn, async () => {
    const v = validate();
    if (v.errors.length) return toast('صحّح أخطاء أوقات الحصص أولًا.', 'err');
    const timesChanged = JSON.stringify(collect().periods) !== JSON.stringify((store.settings.periods || []).map((p) => ({ start: p.start || null, end: p.end || null })));
    if (timesChanged && !(await confirmBox('تعديل أوقات الحصص', 'ستُستخدم الأوقات الجديدة في التكليفات القادمة فقط، وتبقى أوقات التكليفات السابقة كما هي. يُسجَّل التعديل في سجل التدقيق.', 'حفظ'))) return;
    try {
      const res = await fb.call('adminSaveSchoolSettings', {
        ...collect(), cellFormat: fmtSel.value, bellEffectiveDate: eff.value || null,
        subjects: subjects.value.split(/[،,\n]/).map((x) => x.trim()).filter(Boolean)
      });
      toast(res.changed.length ? 'تم حفظ الإعدادات وتسجيل التعديل.' : 'تم الحفظ، لم تتغير الأوقات.', 'ok');
    } catch (e) { toast(e.message, 'err'); }
  }));

  const cur = passwordInput({ autocomplete: 'current-password' });
  const n1 = passwordInput({ autocomplete: 'new-password' });
  const n2 = passwordInput({ autocomplete: 'new-password' });
  const pwBtn = h('button', { class: 'btn ghost', type: 'button' }, 'تغيير الرمز السري');
  pwBtn.addEventListener('click', () => busy(pwBtn, async () => {
    if (n1.input.value.length < 8) return toast('الرمز السري الجديد 8 خانات على الأقل.', 'err');
    if (n1.input.value !== n2.input.value) return toast('الرمزان الجديدان غير متطابقين.', 'err');
    try {
      await fb.changePassword(cur.input.value, n1.input.value);
      [cur, n1, n2].forEach((x) => (x.input.value = ''));
      toast('تم تغيير الرمز السري.', 'ok');
    } catch (e) { toast(e.message, 'err'); }
  }));

  const special = (label, x) => h('tr', { class: 'non-teaching' }, h('td', null, label), h('td', null, x.start), h('td', null, x.end));
  const body = [special('الطابور', asm)];
  rows.forEach((r) => {
    body.push(h('tr', null, h('td', null, `الحصة ${L.periodName(r.p)}`), h('td', null, r.start), h('td', null, r.end)));
    if (r.p === 4) body.push(special('الفسحة', rec));
  });

  clear(main, head('الإعدادات', 'أوقات اليوم الدراسي وطريقة قراءة الجدول.', saveBtn),
    h('div', { class: 'grid-2' },
      h('section', { class: 'panel' },
        h('div', { class: 'panel-head' }, h('h2', null, 'أوقات اليوم الدراسي'), official),
        h('p', { class: 'small muted', style: { marginBottom: '14px' } }, 'تظهر في الإشعارات وبطاقات المعلمين والتقارير. الطابور والفسحة ليسا حصصًا ولا يُوزَّع عليهما احتياط.'),
        h('table', { class: 't bell' }, h('thead', null, h('tr', null, h('th', null, ''), h('th', null, 'البداية'), h('th', null, 'النهاية'))), h('tbody', null, body)),
        h('div', { style: { marginTop: '14px' } }, field('تاريخ سريان الأوقات', eff, 'اختياري: من أي تاريخ تُعتمد هذه الأوقات.')),
        check),
      h('div', { class: 'stack' },
        testPushPanel(),
        backupPanel(),
        h('section', { class: 'panel' },
          h('h2', { style: { marginBottom: '6px' } }, 'المظهر'),
          h('p', { class: 'small muted', style: { marginBottom: '10px' } }, 'الوضع الداكن مريح للعين ليلًا. يُحفظ اختيارك على هذا الجهاز ويُطبَّق فورًا.'),
          themePicker()),
        h('section', { class: 'panel' },
          h('h2', { style: { marginBottom: '10px' } }, 'قراءة خلايا الجدول'),
          field('صيغة الخلية في الجدول', fmtSel), h('p', { class: 'small' }, sample)),
        h('section', { class: 'panel' },
          h('h2', { style: { marginBottom: '10px' } }, 'المواد الدراسية'),
          field('قائمة المواد (افصل بينها بفاصلة)', subjects)),
        h('section', { class: 'panel' },
          h('h2', { style: { marginBottom: '10px' } }, 'الرمز السري لحسابي'),
          field('الرمز السري الحالي', cur), field('الرمز السري الجديد', n1), field('تأكيد الرمز الجديد', n2), pwBtn))));
  validate();
}