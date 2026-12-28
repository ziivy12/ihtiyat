// طبقة البيانات: الجداول مع التحديث المباشر، ودوال الخادم، وإشعارات الجوال.
// تقدّم للصفحات نفس الواجهة البسيطة (doc / collection / query / onSnapshot …).
import * as api from './api.js';

export const db = {};
export const { rpc, fn, changePassword } = api;

/* --------------------------------------------------------------- التواريخ */
const TS = new Set(['createdAt', 'updatedAt', 'acknowledgedAt', 'notifiedAt', 'lastReminderAt', 'cancelledAt',
  'activatedAt', 'reviewedAt', 'supersededAt', 'accountUpdatedAt', 'decidedAt', 'declinedAt', 'at']);
const tsObj = (iso) => ({ toDate: () => new Date(iso), toMillis: () => new Date(iso).getTime(), iso });
export function fromRow(row) {
  const o = { ...row };
  for (const k of Object.keys(o)) if (TS.has(k) && typeof o[k] === 'string') o[k] = tsObj(o[k]);
  return o;
}
const SERVER_TS = { __serverTs: true };
function toRow(data) {
  const o = {};
  for (const [k, v] of Object.entries(data || {})) o[k] = v && v.__serverTs ? new Date().toISOString() : v && typeof v === 'object' && v.iso ? v.iso : v;
  return o;
}

/* ---------------------------------------------------------- قاعدة البيانات */
const tableOf = (name) => (name === 'users' ? 'profiles' : name);
const ref = (segments) => ({ path: segments.join('/'), segments, id: segments[segments.length - 1], type: segments.length % 2 === 0 ? 'doc' : 'col' });
const OPS = { '==': 'eq', '>=': 'gte', '<=': 'lte', '<': 'lt', '>': 'gt' };
const enc = encodeURIComponent;

function docSnap(r, row) {
  const data = row ? fromRow(row) : undefined;
  if (data) delete data.id;
  return { id: r.id, ref: r, exists: () => !!row, data: () => data };
}
function qSnap(rows, table) {
  const docs = (rows || []).map((row) => docSnap(ref([table, row.id]), row));
  return { docs, empty: !docs.length, size: docs.length };
}
async function readDoc(r) {
  const rows = await api.select(tableOf(r.segments[0]), `select=*&id=eq.${enc(r.id)}`);
  return docSnap(r, rows[0]);
}
async function readQuery(target) {
  const table = tableOf(target.segments[0]), cons = target.cons || [], q = ['select=*'], order = [];
  let max = Infinity;
  for (const c of cons) {
    if (c.t === 'where') q.push(`${enc(c.f)}=${OPS[c.op]}.${enc(c.v)}`);
    else if (c.t === 'order') order.push(`${c.f}.${c.dir === 'desc' ? 'desc' : 'asc'}`);
    else max = c.n;
  }
  q.push('order=' + order.concat('id.asc').join(','));
  // الخادم يحدّ الرد الواحد بألف صف، فتُقرأ الفترات الطويلة على دفعات بدل أن تُقص بصمت
  const out = [];
  for (;;) {
    const n = Math.min(1000, max - out.length), rows = await api.select(table, `${q.join('&')}&limit=${n}&offset=${out.length}`);
    out.push(...rows);
    if (rows.length < n || out.length >= max) return qSnap(out, table);
  }
}

/* نسخة الفتح: رد واحد من الخادم فيه كل ما تحتاجه الصفحة الأولى. تظهر منه البيانات فورًا ثم تُقرأ الأحدث. */
let boot = null;
export function setBoot(d, base) { boot = d && { d, from: addDays(base, -7), to: addDays(base, 21) }; }
const addDays = (s, n) => new Date(Date.parse(s + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const TEST = { '==': (a, b) => a === b, '>=': (a, b) => a >= b, '<=': (a, b) => a <= b, '<': (a, b) => a < b, '>': (a, b) => a > b };
function early(target) {
  if (!boot) return null;
  const { d, from, to } = boot, col = target.segments[0];
  if (target.type === 'doc') {
    const row = col === 'settings' ? d.settings : null;
    return row ? docSnap(target, row) : null;
  }
  const cons = target.cons || [], w = cons.filter((c) => c.t === 'where'), dates = w.filter((c) => c.f === 'date');
  let rows = null;
  if (col === 'assignments' && w.some((c) => c.f === 'substituteUid')) rows = d.mine;
  else if (col === 'notifications') rows = (d.notifications || []).map((n) => ({ ...n, uid: d.profile.id }));
  else if (col === 'absenceRequests') rows = d.requests;
  else if ((col === 'assignments' || col === 'absences') && dates.length && dates.every((c) => c.v >= from && c.v <= to)) rows = d[col];
  if (!rows) return null;
  rows = rows.filter((r) => w.every((c) => TEST[c.op](r[c.f], c.v)));
  const o = cons.find((c) => c.t === 'order'), l = cons.find((c) => c.t === 'limit');
  if (o) rows = rows.slice().sort((a, b) => (a[o.f] < b[o.f] ? -1 : a[o.f] > b[o.f] ? 1 : 0) * (o.dir === 'desc' ? -1 : 1));
  return qSnap(l ? rows.slice(0, l.n) : rows, col);
}

/* التحديث المباشر: يعيد قراءة ما يخص الجدول الذي تغيّر فقط */
const subs = new Map();
let stopLive = null, live = false, starting = 0;
const notify = (table) => { for (const [t, set] of subs) if (!table || t === table) set.forEach((f) => f()); };
export function watch(table, f) {
  if (!subs.has(table)) subs.set(table, new Set());
  subs.get(table).add(f);
  return () => subs.get(table).delete(f);
}
export function goLive(admin) {
  offLive();
  const my = ++starting;
  setTimeout(() => import('./live.js').then((m) => {
    if (my !== starting) return;
    stopLive = m.startLive({ tables: ['profiles', 'settings', 'teachers', 'assignments', 'notifications', 'absenceRequests', ...(admin ? ['absences', 'timetableDrafts'] : [])], onChange: notify, onStatus: (s) => { live = s; } });
  }).catch(() => {}), 1200);
}
export function offLive() { starting++; if (stopLive) stopLive(); stopLive = null; live = false; }
// عند عودة التطبيق للواجهة، وعند رجوع الشبكة، وكشبكة أمان إن انقطع التحديث المباشر
let hiddenAt = 0, lastAll = Date.now();
const all = () => { lastAll = Date.now(); notify(null); };
document.addEventListener('visibilitychange', () => { if (document.hidden) hiddenAt = Date.now(); else if (Date.now() - hiddenAt > 4000) all(); });
addEventListener('online', all);
setInterval(() => { if (!document.hidden && navigator.onLine !== false && Date.now() - lastAll > (live ? 300000 : 60000)) all(); }, 15000);

export const F = {
  doc: (_db, ...seg) => ref(seg),
  collection: (_db, ...seg) => ref(seg),
  query: (c, ...cons) => ({ ...c, cons }),
  where: (f, op, v) => ({ t: 'where', f, op, v }),
  orderBy: (f, dir = 'asc') => ({ t: 'order', f, dir }),
  limit: (n) => ({ t: 'limit', n }),
  serverTimestamp: () => SERVER_TS,
  getDoc: (r) => readDoc(r),
  getDocs: (q) => readQuery(q),
  // ما يحفظه المستخدم يظهر فورًا، ولا ينتظر وصول التحديث المباشر
  async setDoc(r, data) { await api.insert(tableOf(r.segments[0]), { id: r.id, ...toRow(data) }); notify(tableOf(r.segments[0])); },
  async updateDoc(r, data) {
    const out = await api.update(tableOf(r.segments[0]), 'id=eq.' + enc(r.id), toRow(data));
    if (!out || !out.length) throw new Error('ليست لديك صلاحية لهذا الإجراء.');
    notify(tableOf(r.segments[0]));
  },
  async addDoc(c, data) {
    const [out] = await api.insert(tableOf(c.segments[0]), toRow(data), 'id');
    return ref([c.segments[0], out.id]);
  },
  onSnapshot(target, next, onError) {
    let alive = true, timer = null, running = false, again = false, fresh = false;
    const run = async () => {
      if (!alive) return;
      if (running) { again = true; return; }
      running = true;
      try {
        const snap = target.type === 'doc' ? await readDoc(target) : await readQuery(target);
        if (alive) { fresh = true; next(snap); }
      } catch (e) { if (alive && onError && e.status !== 401) onError(e); }
      running = false;
      if (again) { again = false; run(); }
    };
    const stop = watch(tableOf(target.segments[0]), () => { clearTimeout(timer); timer = setTimeout(run, 150); });
    const first = early(target);
    if (first) queueMicrotask(() => { if (alive && !fresh) next(first); });
    run();
    return () => { alive = false; clearTimeout(timer); stop(); };
  }
};

/* ----------------------------------------------------------- دوال الخادم */
// الإشعارات يرسلها الخادم نفسه بعد الحفظ. هنا نسأل عن النتيجة فقط، دون أن ينتظرها المستخدم.
const pushed = (ids) => (ids && ids.length ? api.fn('send-push', { notificationIds: ids }).catch(() => ({ error: true })) : Promise.resolve(null));
export async function call(name, d) {
  const r = await run(name, d);
  if (!['testPush', 'adminBackup'].includes(name)) notify(null);
  return r;
}
async function run(name, d = {}) {
  const withPush = async (p) => { const r = await p; r.push = pushed(r.notificationIds); return r; };
  switch (name) {
    case 'adminAddTeacher': return rpc('admin_add_teacher', { p_name: d.name, p_subject: d.subject || '' });
    case 'adminSetTeacherAccount': return fn('admin-users', { action: 'setAccount', ...d });
    case 'adminSetTeacherActive': return fn('admin-users', { action: 'setActive', ...d });
    case 'adminSetAdmin': return fn('admin-users', { action: 'setAdmin', ...d });
    case 'adminSetAdminActive': return fn('admin-users', { action: 'setAdminActive', ...d });
    case 'adminDeleteAdmin': return fn('admin-users', { action: 'deleteAdmin', ...d });
    case 'adminBulkImport': return fn('admin-users', { action: 'bulkImport', ...d }, 150000);
    case 'adminSaveSchoolSettings': return rpc('admin_save_school_settings', { p: d });
    case 'adminActivateTimetable': return rpc('admin_activate_timetable', { p_draft: d.draftId });
    case 'acknowledgeAssignment': return rpc('acknowledge_assignment', { p_id: d.id });
    case 'declineAssignment': return rpc('decline_assignment', { p_id: d.id, p_reason: d.reason });
    case 'adminCreateAssignments': return withPush(rpc('admin_create_assignments', { p_date: d.date, p_absent: d.absentTeacherId, p_items: d.items }));
    case 'adminCancelAssignment': return withPush(rpc('admin_cancel_assignment', { p_id: d.id, p_reason: d.reason || '' }));
    case 'adminReassignAssignment': return withPush(rpc('admin_reassign_assignment', { p_id: d.id, p_sub: d.substituteTeacherId }));
    case 'adminSendReminders': return withPush(rpc('admin_send_reminders', { p_ids: d.ids }));
    case 'adminCancelAbsence': return withPush(rpc('admin_cancel_absence', { p_id: d.id }));
    case 'adminAssignStaff': return rpc('admin_assign_staff', { p_date: d.date, p_absent: d.absentTeacherId, p_period: d.period, p_name: d.name });
    case 'adminDecideRequest': return withPush(rpc('admin_decide_absence_request', { p_id: d.id, p_approve: d.approve, p_note: d.note || '' }));
    case 'requestAbsence': return rpc('teacher_request_absence', { p_from: d.from, p_to: d.to, p_kind: d.kind, p_reason: d.reason || '' });
    case 'cancelAbsenceRequest': return rpc('teacher_cancel_absence_request', { p_id: d.id });
    case 'testPush': return fn('send-push', { action: 'test' });
    case 'adminBackup': return fn('weekly-backup', { action: d.action }, 90000);
    default: throw new Error('عملية غير معروفة.');
  }
}

export const errorText = (e) => (e && e.message && /[\u0600-\u06FF]/.test(e.message) ? e.message : 'تعذر الاتصال. تحقق من الإنترنت وحاول مجددًا.');

/* ------------------------------------------------- إشعارات الجوال (Web Push) */
export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const bytes = (b64) => Uint8Array.from(atob((b64 + '==='.slice((b64.length + 3) % 4)).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
// مهلة لكل خطوة حتى لا يبقى الزر يدور بلا نهاية إذا تأخرت الشبكة أو تجهيز التطبيق
const within = (p, ms, code) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(Object.assign(new Error(code), { name: code })), ms))]);
// تجهيز مسبق قبل ضغط الزر: الآيفون يرفض الاشتراك إن سبقه انتظار للشبكة بعد الضغط
let prepared = null;
export function preparePush(vapidKey) {
  if (!prepared) {
    prepared = (async () => ({ key: vapidKey || (await api.fn('send-push', { action: 'init' })).publicKey, reg: await within(navigator.serviceWorker.ready, 20000, 'sw-timeout') }))();
    prepared.catch(() => { prepared = null; });
  }
  return prepared;
}
async function link(sub, uid, force) {
  const mark = `${uid}|${sub.endpoint.slice(-24)}|${new Date().toDateString()}`;
  try { if (!force && localStorage.getItem('zbm.push') === mark) return; } catch { /* نكمل */ }
  await within(api.rpc('save_push_subscription', { p_sub: sub.toJSON(), p_ua: navigator.userAgent.slice(0, 200) }), 15000, 'net-timeout');
  try { localStorage.setItem('zbm.push', mark); } catch { /* لا يؤثر */ }
}
/** هل هذا الجهاز مشترك فعلًا؟ ويجدد ربط الاشتراك بالحساب الحالي بصمت */
export async function pushOn(uid) {
  if (!pushSupported() || Notification.permission !== 'granted') return false;
  try {
    const sub = await (await within(navigator.serviceWorker.ready, 8000, 'sw-timeout')).pushManager.getSubscription();
    if (sub) link(sub, uid).catch(() => {});
    return !!sub;
  } catch { return false; }
}
export async function enablePush(uid, vapidKey) {
  // طلب الإذن أولًا ومباشرة داخل ضغطة المستخدم
  const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('denied');
  const { key, reg } = await preparePush(vapidKey), raw = bytes(key);
  let sub = await within(reg.pushManager.getSubscription(), 10000, 'push-timeout');
  const k = sub && sub.options && sub.options.applicationServerKey;
  if (k) { const a = new Uint8Array(k); if (a.length !== raw.length || a.some((x, i) => x !== raw[i])) { await sub.unsubscribe(); sub = null; } }
  if (!sub) sub = await within(reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw }), 60000, 'push-timeout');
  await link(sub, uid, true);
}
/** يلغي اشتراك هذا الجهاز ويرجع عنوانه، حتى لا تصله إشعارات صاحب الحساب بعد الخروج */
export async function dropPush() {
  try {
    localStorage.removeItem('zbm.push');
    const reg = await navigator.serviceWorker?.getRegistration(), sub = await reg?.pushManager?.getSubscription();
    if (!sub) return null;
    await sub.unsubscribe().catch(() => {});
    return sub.endpoint;
  } catch { return null; }
}
