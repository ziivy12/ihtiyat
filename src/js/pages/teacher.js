// واجهة المعلم: حصص الاحتياط الخاصة بي
import { h, clear, icon, toast, modal, field, busy, statusBadge, dayLabel, monthRange, tsText, dayRail, periodHead, periodsAr, themeToggle, closeModals, L } from '../ui.js';
import { store, onCleanup, logout, go } from '../app.js';
import { myRequests } from './requests.js';
import { pushNotice } from './push.js';

let fb;

export async function render(root, r, fbMod) {
  fb = fbMod;
  document.title = 'الاحتياط الإلكتروني — حصصي';
  let focusId = r.parts[1] === 'a' ? r.parts[2] : null;
  let tab = 'today';
  let assignments = [], notes = [];
  const subjects = new Map(); // مواد المعلمين الغائبين
  const bellDot = h('span', { class: 'dot', hidden: true });
  const bell = h('button', { class: 'btn quiet bell', type: 'button', 'aria-label': 'الإشعارات', onclick: openNotifications }, icon('bell'), bellDot);

  const hero = h('section', { class: 't-hero' });
  const pushBox = h('div');
  const summary = h('div', { class: 't-summary' });
  const pendingBox = h('div', { class: 'stack' });
  const listBox = h('div', { class: 'stack' });
  const ttBox = h('section', { class: 'panel' });
  const tabsEl = h('div', { class: 'chips', role: 'tablist' }, [['today', 'اليوم'], ['upcoming', 'القادمة'], ['past', 'السابقة']].map(([k, l]) =>
    h('button', { class: 'chip', type: 'button', role: 'tab', 'aria-selected': String(k === tab), onclick: (e) => { tab = k; [...tabsEl.children].forEach((c) => c.setAttribute('aria-selected', String(c === e.currentTarget))); drawList(); } }, l)));

  clear(root, h('div', { class: 'teacher' },
    h('header', { class: 't-top' },
      h('div', { class: 'head-id' }, h('img', { class: 'mini-logo', src: 'icons/logo-256.png', alt: 'شعار المدرسة', width: '44', height: '44' }),
        h('div', null, h('b', null, 'الاحتياط الإلكتروني'), h('div', { class: 'who' }, 'مدرسة زياد بن المهلب'))),
      h('div', { class: 'row', style: { gap: '4px' } },
        store.role === 'admin' ? h('a', { class: 'btn quiet', href: '#/admin', 'aria-label': 'لوحة المسؤول', title: 'لوحة المسؤول' }, icon('grid')) : null,
        themeToggle(), bell,
        h('button', { class: 'btn quiet', type: 'button', onclick: logout, 'aria-label': 'تسجيل الخروج' }, icon('logout'), h('span', { class: 'hide-sm' }, 'تسجيل الخروج')))),
    hero, pushBox, summary,
    h('div', { id: 'pending' }, pendingBox),
    h('div', { class: 't-section' }, h('h2', null, 'حصص الاحتياط'), tabsEl),
    listBox,
    myRequests(fb, { store, onCleanup }, r.parts[1] === 'absence'),
    h('div', { class: 't-section' }, h('h2', null, 'جدولي الأسبوعي')),
    ttBox));

  const me = () => store.teachersById.get(store.teacherId) || { name: store.profile?.displayName || '', schedule: {} };
  const today = L.todayMuscat();

  function drawHero() {
    const t = me();
    const day = L.schoolDayIndex(today);
    const nowHM = new Date(Date.now() + 4 * 3600 * 1000).toISOString().slice(11, 16);
    const ps = store.settings.periods || [];
    const todaySubs = assignments.filter((a) => a.date === today && a.status === 'active' && a.ack !== 'declined');
    const slots = [];
    for (let p = 1; p <= L.PERIODS; p++) {
      const raw = day >= 0 && t.schedule ? t.schedule[L.slotKey(day, p)] : null;
      const sub = todaySubs.find((a) => a.period === p);
      const pt = ps[p - 1];
      const now = pt && pt.start && pt.end && nowHM >= pt.start && nowHM < pt.end;
      slots.push(h('div', { class: `slot ${sub ? 'sub' : raw ? 'lesson' : ''} ${now ? 'now' : ''}`, title: sub ? `احتياط: ${sub.classLabel || ''}` : '' },
        h('span', { class: 'p' }, `ح${p}`),
        h('span', { class: 'v num' }, sub ? (sub.cellRaw || '★') : raw || '—'),
        h('span', { class: 't num' }, pt && pt.start ? L.formatTimeAr(pt.start).replace(/ [صم]$/, '') : '')));
    }
    clear(hero,
      h('h1', null, `مرحبًا، أستاذ ${firstName(t.name)}`),
      h('div', { class: 'date' }, `${dayLabel(today)}، ${L.formatDateAr(today)}`),
      day >= 0 ? dayRail(slots, store.settings) : h('p', { style: { marginTop: '14px', color: '#B9D6D1' } }, 'اليوم عطلة نهاية الأسبوع.'),
      day >= 0 ? h('div', { class: 'legend' },
        h('span', null, h('i', { style: { background: 'rgba(255,255,255,.3)' } }), 'حصصي'),
        h('span', null, h('i', { style: { background: 'var(--amber)' } }), 'احتياط')) : null);
  }
  function firstName(n) { return String(n || '').split(' ')[0] || ''; }

  function drawSummary() {
    const act = assignments.filter((a) => a.status === 'active');
    const counted = act.filter((a) => a.ack !== 'declined'); // الحصص التي اعتذر عنها لا تُحسب
    const [ms, me2] = monthRange(today);
    clear(summary,
      h('div', null, h('b', { class: 'num' }, counted.filter((a) => a.date === today).length), h('span', null, 'احتياط اليوم')),
      h('div', null, h('b', { class: 'num', style: { color: 'var(--amber-ink)' } }, act.filter((a) => a.ack === 'pending').length), h('span', null, 'بانتظار تأكيدي')),
      h('div', null, h('b', { class: 'num' }, counted.filter((a) => a.date >= ms && a.date <= me2).length), h('span', null, 'هذا الشهر')));
  }

  function card(a) {
    const st = L.ackState(a);
    const isNew = a.status === 'active' && a.ack !== 'acknowledged';
    const ackBtn = isNew ? h('button', { class: 'btn block', type: 'button' }, icon('check'), a.ack === 'declined' ? 'تراجعت؟ تأكيد الاطلاع على الاحتياط' : 'تأكيد الاطلاع على الاحتياط') : null;
    const decBtn = a.status === 'active' && a.ack === 'pending' ? h('button', { class: 'btn block decline', type: 'button', onclick: () => declineDialog(a) }, icon('x'), 'عدم التأكيد (اعتذار)') : null;
    if (ackBtn) ackBtn.addEventListener('click', () => busy(ackBtn, async () => {
      try {
        await fb.call('acknowledgeAssignment', { id: a.id });
        toast('تم تأكيد اطلاعك على حصة الاحتياط بنجاح.', 'ok');
      } catch (e) { toast(e.message, 'err'); }
    }));
    const el = h('article', { class: `assign-card ${st}`, id: `a-${a.id}` },
      h('div', { class: 'top' },
        h('div', null,
          h('div', { class: 'small muted' }, a.ack === 'pending' && a.status === 'active' ? '🔔 حصة احتياط جديدة' : 'حصة احتياط'),
          h('div', { class: 'cls' }, `الصف: ${a.classLabel}`)),
        statusBadge(st)),
      h('dl', null,
        h('div', null, h('dt', null, 'الحصة'), h('dd', null, L.periodName(a.period))),
        h('div', null, h('dt', null, 'التاريخ'), h('dd', null, `${dayLabel(a.date)} ${L.formatDateAr(a.date)}`)),
        h('div', null, h('dt', null, 'الوقت'), h('dd', { class: 'num' }, L.formatRangeAr(a.start, a.end)))),
      h('div', { class: 'foot' }, `بدلًا من: ${a.absentName}${subjects.get(a.absentTeacherId) ? ` (${subjects.get(a.absentTeacherId)})` : ''}`,
        a.ack === 'acknowledged' && a.acknowledgedAt ? ` — أكدت الاطلاع ${tsText(a.acknowledgedAt)}` : '',
        a.status === 'cancelled' ? ` — أُلغي التكليف${a.cancelReason ? ': ' + a.cancelReason : ''}` : '',
        a.status === 'reassigned' ? ' — أُسند لمعلم آخر' : ''),
      a.ack === 'declined' && a.declineReason ? h('div', { class: 'decline-reason' }, `اعتذرت عن هذه الحصة. السبب: ${a.declineReason}`) : null,
      ackBtn, decBtn);
    return el;
  }

  function declineDialog(a) {
    const reason = h('textarea', { class: 'input', rows: 3, maxlength: '300', required: true, placeholder: 'مثال: لدي حصة نشاط في نفس الوقت' });
    modal({
      title: 'عدم تأكيد حصة الاحتياط',
      body: h('div', null,
        h('p', { style: { marginBottom: '12px' } }, `${a.classLabel}، الحصة ${L.periodName(a.period)}، ${dayLabel(a.date)} ${L.formatDateAr(a.date)}.`),
        field('سبب عدم التأكيد (إلزامي)', reason, 'سيظهر السبب لمسؤول الاحتياط ليعيد إسناد الحصة.')),
      okText: 'إرسال الاعتذار', cancelText: 'تراجع', danger: true,
      onOk: async () => {
        const r = reason.value.trim();
        if (r.length < 3) throw new Error('اكتب سبب عدم التأكيد.');
        await fb.call('declineAssignment', { id: a.id, reason: r });
        toast('تم إرسال اعتذارك إلى مسؤول الاحتياط.', 'ok');
      }
    });
  }

  function drawPending() {
    const p = assignments.filter((a) => a.status === 'active' && a.ack === 'pending')
      .sort((a, b) => (a.date === b.date ? a.period - b.period : a.date < b.date ? -1 : 1));
    clear(pendingBox, p.length ? [h('div', { class: 't-section' }, h('h2', null, `بانتظار تأكيدك (${p.length})`)), ...p.map(card)] : null);
  }

  function drawList() {
    let list;
    const pendingIds = new Set(assignments.filter((a) => a.status === 'active' && a.ack === 'pending').map((a) => a.id));
    if (tab === 'today') list = assignments.filter((a) => a.date === today);
    else if (tab === 'upcoming') list = assignments.filter((a) => a.date > today);
    else list = assignments.filter((a) => a.date < today);
    list = list.filter((a) => !pendingIds.has(a.id) && (tab === 'past' || a.status === 'active'));
    list.sort((a, b) => (a.date === b.date ? a.period - b.period : (a.date < b.date ? -1 : 1) * (tab === 'past' ? -1 : 1)));
    const msg = { today: 'لا توجد حصص احتياط مؤكدة اليوم', upcoming: 'لا توجد حصص احتياط قادمة مؤكدة', past: 'لا توجد حصص احتياط سابقة' }[tab];
    clear(listBox, list.length ? list.map(card) : h('div', { class: 'panel empty' }, h('b', null, msg), pendingIds.size && tab !== 'past' ? 'الحصص التي لم تؤكدها تظهر في الأعلى.' : null));
    // حصة فُتحت من إشعار: يُمرَّر إليها مرة واحدة فقط، لا مع كل تحديث
    const el = focusId && document.getElementById(`a-${focusId}`);
    if (el) { focusId = null; el.scrollIntoView({ block: 'center' }); el.style.outline = '3px solid var(--amber)'; }
  }

  function drawTimetable() {
    const t = me();
    const subsThisWeek = new Map();
    const di = new Date(today + 'T00:00:00Z').getUTCDay();
    assignments.filter((a) => a.status === 'active' && a.ack !== 'declined').forEach((a) => {
      const diff = (new Date(a.date + 'T00:00:00Z') - new Date(today + 'T00:00:00Z')) / 864e5;
      if (diff >= -di && diff <= 6 - di) subsThisWeek.set(L.slotKey(a.day, a.period), a);
    });
    const load = L.weeklyLoad(t);
    clear(ttBox,
      h('div', { class: 'table-wrap', style: { border: 0 } }, h('table', { class: 'tt' },
        h('thead', null, h('tr', null, h('th'), Array.from({ length: L.PERIODS }, (_, i) => periodHead(i + 1, store.settings)))),
        h('tbody', null, L.DAYS.map((dn, d) => h('tr', null, h('th', { class: 'day' }, dn),
          Array.from({ length: L.PERIODS }, (_, i) => {
            const k = L.slotKey(d, i + 1);
            const raw = (t.schedule || {})[k];
            const sub = subsThisWeek.get(k);
            if (sub) return h('td', { class: 'sub', title: `احتياط: ${sub.classLabel}` }, 'احتياط');
            return h('td', { class: raw ? 'on' : '', title: raw ? L.classLabel(L.parseCell(raw, store.settings.cellFormat)) : 'فراغ' }, raw || '');
          })))))),
      h('p', { class: 'small muted', style: { marginTop: '10px' } }, `${periodsAr(load)} أسبوعيًا. الخانات البرتقالية حصص احتياط هذا الأسبوع.`));
  }

  function openNotifications() {
    const list = h('div', null, notes.length ? notes.map((n) => h('div', { class: `notif-item ${n.read ? '' : 'unread'}` },
      h('b', null, n.title), h('div', { class: 'small muted' }, tsText(n.createdAt)), h('p', null, n.body),
      n.assignmentId ? h('button', { class: 'btn quiet sm', type: 'button', onclick: () => { closeModals(); go(`#/my/a/${n.assignmentId}`); } }, 'عرض حصة الاحتياط') : null))
      : h('div', { class: 'empty' }, h('b', null, 'لا توجد إشعارات')));
    modal({ title: 'الإشعارات', body: list, onOk: false, cancelText: 'إغلاق' });
    notes.filter((n) => !n.read).forEach((n) => fb.F.updateDoc(fb.F.doc(fb.db, 'notifications', n.id), { read: true }).catch(() => {}));
  }

  function drawAll() { drawHero(); drawSummary(); drawPending(); drawList(); drawTimetable(); }

  const uid = store.user.uid;
  onCleanup(fb.F.onSnapshot(fb.F.query(fb.F.collection(fb.db, 'assignments'), fb.F.where('substituteUid', '==', uid), fb.F.orderBy('date', 'desc'), fb.F.limit(300)), (qs) => {
    assignments = qs.docs.map((d) => ({ id: d.id, ...d.data() }));
    // مواد المعلمين الغائبين لإظهارها بجانب أسمائهم
    assignments.forEach((a) => { if (a.absentSubject != null) subjects.set(a.absentTeacherId, a.absentSubject); });
    const missing = [...new Set(assignments.map((a) => a.absentTeacherId).filter((x) => x && !subjects.has(x)))];
    if (missing.length) fb.rpc('teacher_subjects', { p_ids: missing.slice(0, 100) }, true).then((data) => {
      missing.forEach((x) => subjects.set(x, ''));
      (data || []).forEach((r) => subjects.set(r.id, r.subject || ''));
      drawAll();
    }).catch(() => {});
    drawAll();
  }, (e) => { console.warn(e.message); toast(fb.errorText(e), 'err'); }));
  onCleanup(fb.F.onSnapshot(fb.F.query(fb.F.collection(fb.db, 'notifications'), fb.F.where('uid', '==', uid), fb.F.orderBy('createdAt', 'desc'), fb.F.limit(50)), (qs) => {
    notes = qs.docs.map((d) => ({ id: d.id, ...d.data() }));
    bellDot.hidden = !notes.some((n) => !n.read);
  }, () => {}));
  onCleanup(store.on(drawAll));
  const tick = setInterval(drawAll, 60000);
  onCleanup(() => clearInterval(tick));
  drawAll();
  pushNotice(pushBox, fb, store);
}