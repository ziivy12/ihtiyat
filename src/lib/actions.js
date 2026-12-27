// إجراءات المسؤول والمعلم: تنفيذ، ثم رسالة، ثم تحديث، ثم نتيجة وصول الإشعارات
import * as api from './api.js';
import { extraDay, day, loadDay, refresh, toast } from './store.js';
import { nTeachersAcc, count } from './util.js';

export async function run(work, ok) {
  try {
    const r = await work();
    if (ok) toast(typeof ok === 'function' ? ok(r) : ok, 'good');
    await sync();
    return r || true;
  } catch (e) { toast(e.message || 'تعذر تنفيذ العملية.', 'bad'); if (!e.offline) sync(); return null; }
}
async function sync() { await refresh(); if (extraDay.value) await loadDay(day.value, true); }

let wa = null;
export const whatsappReady = () => (wa ||= api.fn('send-whatsapp', { action: 'status' }).then((r) => !!r?.configured).catch(() => { wa = null; return false; }));

export async function deliver(res, { assignmentIds = [], kind = 'new' } = {}) {
  const ids = res?.notificationIds || [];
  if (!ids.length) return;
  try {
    const r = await api.fn('send-push', { notificationIds: ids });
    let text = r.sent ? `وصل الإشعار إلى ${nTeachersAcc(r.sent)}` : '';
    const missed = (r.noDevice || 0) + (r.failed || 0);
    if (missed) {
      let w = 0;
      if (assignmentIds.length && await whatsappReady()) w = (await api.fn('send-whatsapp', { assignmentIds, kind })).sent || 0;
      if (w) text += `${text ? '، و' : ''}أُرسل عبر واتساب إلى ${nTeachersAcc(w)}`;
      if (missed - w > 0) text += `${text ? '. ' : ''}${missed - w === 1 ? 'معلم واحد' : nTeachersAcc(missed - w)} بلا إشعارات مفعّلة، وسيظهر التكليف عند فتح التطبيق`;
    }
    if (text) toast(text + '.', missed && !r.sent ? 'warn' : '');
  } catch { /* الإشعار محفوظ في التطبيق ويُدفع من الخادم */ }
}

export const addAbsences = (date, ids, note) => run(() => api.rpc('admin_add_absences', { p_date: date, p_teachers: ids, p_note: note || null }), ids.length === 1 ? 'سُجّل الغياب' : `سُجّل غياب ${nTeachersAcc(ids.length)}`);
export const cancelAbsence = async (id) => { const r = await run(() => api.rpc('admin_cancel_absence', { p_id: id }), (x) => (x.cancelled ? `أُلغي الغياب ومعه ${count(x.cancelled, 'تكليف', 'تكليفان', 'تكليفات')}` : 'أُلغي الغياب')); deliver(r); return r; };

// items: [{ absent, period, sub | staff, replaces }]
export async function assign(date, items) {
  const notif = [], ids = [], errors = [];
  let done = 0;
  const fresh = items.filter((x) => x.sub && !x.replaces);
  for (const absent of new Set(fresh.map((x) => x.absent))) {
    const list = fresh.filter((x) => x.absent === absent);
    try {
      const r = await api.rpc('admin_create_assignments', { p_date: date, p_absent: absent, p_items: list.map((x) => ({ period: x.period, substituteTeacherId: x.sub })) });
      notif.push(...r.notificationIds); ids.push(...r.ids); done += list.length;
    } catch (e) { errors.push(e.message); if (e.offline) break; }
  }
  for (const x of items.filter((i) => i.sub && i.replaces)) {
    try { const r = await api.rpc('admin_reassign_assignment', { p_id: x.replaces, p_sub: x.sub }); notif.push(...r.notificationIds); ids.push(r.id); done++; }
    catch (e) { errors.push(e.message); if (e.offline) break; }
  }
  for (const x of items.filter((i) => i.staff)) {
    try {
      if (x.replaces) { const c = await api.rpc('admin_cancel_assignment', { p_id: x.replaces, p_reason: 'أُسندت الحصة إلى إداري' }); notif.push(...c.notificationIds); }
      await api.rpc('admin_assign_staff', { p_date: date, p_absent: x.absent, p_period: x.period, p_name: x.staff }); done++;
    } catch (e) { errors.push(e.message); if (e.offline) break; }
  }
  if (done) toast(done === 1 ? 'أُسندت الحصة' : `أُسندت ${count(done, 'حصة', 'حصتان', 'حصص')}`, 'good');
  for (const m of new Set(errors)) toast(m, 'bad');
  await sync();
  deliver({ notificationIds: notif }, { assignmentIds: ids });
  return errors.length === 0;
}
export const cancelAssignment = async (a, reason) => { const r = await run(() => api.rpc('admin_cancel_assignment', { p_id: a.id, p_reason: reason || '' }), 'أُلغي التكليف'); deliver(r, { assignmentIds: [a.id], kind: 'cancel' }); return r; };
export const remind = async (list) => { const r = await run(() => api.rpc('admin_send_reminders', { p_ids: list.map((a) => a.id) }), (x) => (x.sent ? `أُرسل ${count(x.sent, 'تذكير', 'تذكيران', 'تذكيرات')}` : 'لا يوجد من يحتاج إلى تذكير')); if (r?.sent) deliver(r, { assignmentIds: list.map((a) => a.id) }); return r; };
export const sendWhatsapp = (a) => run(() => api.fn('send-whatsapp', { assignmentIds: [a.id], kind: 'new', force: true }), (r) => (r.sent ? 'أُرسل عبر واتساب' : r.noPhone ? 'لا يوجد رقم جوال لهذا المعلم' : 'تعذر الإرسال عبر واتساب'));
export const decide = async (req, approve, note) => { const r = await run(() => api.rpc('admin_decide_absence_request', { p_id: req.id, p_approve: approve, p_note: note || '' }), approve ? 'اعتُمد الطلب وسُجّل الغياب' : 'رُفض الطلب'); deliver(r); return r; };

export const acknowledge = (a) => run(() => api.rpc('acknowledge_assignment', { p_id: a.id }), 'شكرًا لك، تم التأكيد');
export const decline = async (a, reason) => { const r = await run(() => api.rpc('decline_assignment', { p_id: a.id, p_reason: reason }), 'وصل اعتذارك إلى مسؤول الاحتياط'); if (r?.notificationIds?.length) api.fn('send-push', { notificationIds: r.notificationIds }).catch(() => {}); return r; };
export const requestAbsence = async (f) => { const r = await run(() => api.rpc('teacher_request_absence', { p_from: f.from, p_to: f.to, p_kind: f.kind, p_reason: f.reason }), 'أُرسل الطلب إلى مسؤول الاحتياط'); if (r?.notificationIds?.length) api.fn('send-push', { notificationIds: r.notificationIds }).catch(() => {}); return r; };
export const withdrawRequest = (r) => run(() => api.rpc('teacher_cancel_absence_request', { p_id: r.id }), 'سُحب الطلب');
