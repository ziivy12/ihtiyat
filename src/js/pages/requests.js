// طلبات الغياب: يرسلها المعلم من صفحته، ويقرر فيها المسؤول من صفحة إدارة الغياب
import { h, clear, icon, toast, modal, confirmBox, field, busy, nameOf, dayLabel, tsText, addDays, nextSchoolDay, periodsAr, L } from '../ui.js';

export const KINDS = { sick: 'إجازة مرضية', personal: 'ظرف خاص', official: 'مهمة رسمية', other: 'أخرى' };
const STATE = { pending: ['pending', 'بانتظار الموافقة'], approved: ['acknowledged', 'تمت الموافقة'], rejected: ['declined', 'لم تتم الموافقة'], cancelled: ['cancelled', 'سحبته'] };
const day = (d) => `${dayLabel(d)} ${L.formatDateAr(d)}`;
const span = (r) => (r.dateFrom === r.dateTo ? day(r.dateFrom) : `من ${day(r.dateFrom)} إلى ${day(r.dateTo)}`);
const badge = (r) => h('span', { class: `status ${STATE[r.status][0]}` }, STATE[r.status][1]);

/** الطلبات التي تنتظر قرار المسؤول ولم يمضِ موعدها */
export function liveRequests(fb, cb) {
  return fb.F.onSnapshot(fb.F.query(fb.F.collection(fb.db, 'absenceRequests'), fb.F.where('status', '==', 'pending'), fb.F.orderBy('createdAt', 'desc')),
    (qs) => cb(qs.docs.map((d) => ({ id: d.id, ...d.data() })).filter((r) => r.dateTo >= L.todayMuscat())), () => {});
}

export function requestsPanel(fb, { store, onCleanup, go }, focus) {
  const box = h('div', { id: 'requests' });
  let first = true;
  const lessons = (r) => {
    const t = store.teachersById.get(r.teacherId);
    let n = 0;
    if (t && t.schedule) for (let d = r.dateFrom, i = 0; d <= r.dateTo && i < 20; d = addDays(d, 1), i++) { const di = L.schoolDayIndex(d); if (di >= 0) n += L.lessonsOnDay(t, di); }
    return n;
  };
  const decide = async (r, approve, note) => {
    await fb.call('adminDecideRequest', { id: r.id, approve, note });
    toast(approve ? 'تمت الموافقة وسُجّل الغياب. وزّع حصصه من القائمة أدناه.' : 'أُبلغ المعلم بعدم الموافقة.', 'ok');
    if (approve) go(`#/admin/absences?date=${nextSchoolDay(r.dateFrom)}`);
  };
  const no = (r) => {
    const note = h('input', { class: 'input', maxlength: '300', placeholder: 'اختياري' });
    modal({ title: 'عدم الموافقة على الطلب', body: h('div', null, h('p', { style: { marginBottom: '12px' } }, `سيصل إشعار إلى ${r.teacherName} بعدم الموافقة على غيابه.`), field('السبب', note)), okText: 'عدم الموافقة', cancelText: 'تراجع', danger: true, onOk: () => decide(r, false, note.value.trim()) });
  };
  onCleanup(liveRequests(fb, (list) => {
    clear(box, list.length ? h('section', { class: 'panel', style: { marginBottom: '16px' } },
      h('div', { class: 'panel-head' }, h('h2', null, `طلبات الغياب بانتظار قرارك (${list.length})`)),
      h('div', { class: 'stack' }, list.map((r) => {
        const yes = h('button', { class: 'btn', type: 'button' }, icon('check'), 'موافقة'), n = lessons(r);
        yes.addEventListener('click', () => busy(yes, () => decide(r, true).catch((e) => toast(e.message, 'err'))));
        return h('article', { class: 'assign-card pending' },
          h('div', { class: 'top' }, h('div', null, h('div', { class: 'small muted' }, 'طلب غياب'), h('div', { class: 'cls' }, nameOf(store.teachersById, r.teacherId, r.teacherName))), h('span', { class: 'status pending' }, KINDS[r.kind] || KINDS.other)),
          h('p', null, span(r)),
          h('div', { class: 'foot' }, n ? `${periodsAr(n)} تحتاج إلى بديل` : 'لا حصص له في هذه الفترة', ` — أُرسل ${tsText(r.createdAt)}`, r.reason ? h('div', null, `السبب: ${r.reason}`) : null),
          h('div', { class: 'row' }, yes, h('button', { class: 'btn danger', type: 'button', onclick: () => no(r) }, 'عدم الموافقة')));
      }))) : null);
    if (focus && first) { first = false; if (list.length) box.scrollIntoView({ block: 'start' }); else toast('لا توجد طلبات غياب بانتظار قرارك.'); }
  }));
  return box;
}

/** قسم «طلب الغياب» في صفحة المعلم */
export function myRequests(fb, { store, onCleanup }, focus) {
  const box = h('div', { class: 'stack' });
  let shown = false, rows = [];
  const add = () => {
    const today = L.todayMuscat(), start = nextSchoolDay(today);
    const from = h('input', { class: 'input', type: 'date', min: today, value: start, required: true }), to = h('input', { class: 'input', type: 'date', min: today, value: start, required: true });
    const kind = h('select', { class: 'select' }, Object.entries(KINDS).map(([k, v]) => h('option', { value: k }, v))), reason = h('textarea', { class: 'input', rows: 2, maxlength: '300', placeholder: 'اختياري' });
    from.addEventListener('change', () => { to.min = from.value; if (to.value < from.value) to.value = from.value; });
    modal({
      title: 'طلب غياب', okText: 'إرسال الطلب',
      body: h('div', null, h('p', { class: 'small muted', style: { marginBottom: '12px' } }, 'يصل الطلب إلى مسؤول الاحتياط، ويصلك إشعار بقراره.'), h('div', { class: 'grid-2 tight' }, field('من تاريخ', from), field('إلى تاريخ', to)), field('نوع الغياب', kind), field('السبب', reason)),
      onOk: async () => {
        if (!from.value || !to.value) throw new Error('حدد تاريخ الغياب.');
        await fb.call('requestAbsence', { from: from.value, to: to.value, kind: kind.value, reason: reason.value.trim() });
        toast('أُرسل طلبك إلى مسؤول الاحتياط.', 'ok');
      }
    });
  };
  const withdraw = async (r) => {
    if (!await confirmBox('سحب طلب الغياب', `هل تريد سحب طلب غيابك ${span(r)}؟`, 'سحب الطلب', true)) return;
    try { await fb.call('cancelAbsenceRequest', { id: r.id }); toast('تم سحب الطلب.', 'ok'); } catch (e) { toast(e.message, 'err'); }
  };
  const draw = () => {
    const today = L.todayMuscat(), list = rows.filter((r) => r.status !== 'cancelled' && (r.dateTo >= addDays(today, -14))).slice(0, 10);
    clear(box, list.length ? list.map((r) => h('div', { class: 'panel request' }, h('div', { class: 'panel-head' }, h('b', null, span(r)), badge(r)),
      h('p', { class: 'small muted' }, KINDS[r.kind] || KINDS.other, r.reason ? ` — ${r.reason}` : ''), r.decisionNote ? h('p', { class: 'small' }, `ملاحظة المسؤول: ${r.decisionNote}`) : null,
      r.status === 'pending' ? h('div', { class: 'row', style: { marginTop: '8px' } }, h('button', { class: 'btn quiet sm', type: 'button', style: { color: 'var(--red)' }, onclick: () => withdraw(r) }, 'سحب الطلب')) : null)) : h('div', { class: 'panel empty' }, h('b', null, 'لا توجد طلبات غياب'), 'اضغط «طلب غياب» لإرسال طلبك إلى مسؤول الاحتياط.'));
  };
  const el = h('section', { id: 'my-requests' }, h('div', { class: 't-section' }, h('h2', null, 'طلبات الغياب'), h('button', { class: 'btn ghost sm', type: 'button', onclick: add }, icon('plus'), 'طلب غياب')), box);
  onCleanup(fb.F.onSnapshot(fb.F.query(fb.F.collection(fb.db, 'absenceRequests'), fb.F.where('uid', '==', store.user.uid), fb.F.orderBy('createdAt', 'desc'), fb.F.limit(30)), (qs) => {
    rows = qs.docs.map((d) => ({ id: d.id, ...d.data() }));
    draw();
    if (focus && !shown) { shown = true; el.scrollIntoView({ block: 'start' }); }
  }, () => {}));
  draw();
  return el;
}
