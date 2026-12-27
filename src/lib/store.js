// حالة التطبيق: نسخة محفوظة على الجهاز تظهر فورًا، ثم تحديث من الخادم، ثم تحديث مباشر عند أي تغيير
import { signal, computed, batch } from '@preact/signals';
import * as api from './api.js';
import { parts, schoolDayFrom, today, addDays, dow } from './util.js';
import { dayBoard } from './assign.js';

export const user = signal(api.session());
export const data = signal(null);
export const extraDay = signal(null); // بيانات يوم خارج نافذة التحميل
export const day = signal(schoolDayFrom(today()));
export const clock = signal(parts());
export const online = signal(navigator.onLine !== false);
export const syncing = signal(false);
export const syncedAt = signal(0);
export const syncError = signal('');
export const toasts = signal([]);
export const notice = signal('');
export const live = signal(false); // التحديث المباشر متصل

const cacheKey = (uid) => 'zbm.cache.' + uid;
const loadCache = (uid) => { try { const c = JSON.parse(localStorage.getItem(cacheKey(uid))); return c?.v === 2 ? c : null; } catch { return null; } };
const saveCache = (uid, d) => { try { localStorage.setItem(cacheKey(uid), JSON.stringify({ v: 2, at: Date.now(), d })); } catch { /* المساحة ممتلئة: يعمل التطبيق بلا نسخة محفوظة */ } };
export function wipeLocal() {
  try { for (const k of Object.keys(localStorage)) if (k.startsWith('zbm.cache.')) localStorage.removeItem(k); } catch { /* لا شيء محفوظ */ }
}

if (user.value) { const c = loadCache(user.value.uid); if (c) { data.value = c.d; syncedAt.value = c.at; } }

export const profile = computed(() => data.value?.profile || null);
export const isAdmin = computed(() => profile.value?.role === 'admin');
export const isTeacher = computed(() => !!profile.value?.teacherId);
export const settings = computed(() => data.value?.settings || { periods: [], subjects: [], cellFormat: 'section/grade' });
export const teachers = computed(() => data.value?.teachers || []);
export const teacherById = computed(() => new Map(teachers.value.map((t) => [t.id, t])));
export const requests = computed(() => data.value?.requests || []);
export const myRequests = computed(() => requests.value.filter((r) => r.uid === profile.value?.id));
export const pendingRequests = computed(() => (isAdmin.value ? requests.value.filter((r) => r.status === 'pending' && r.dateTo >= clock.value.date) : []));
export const mine = computed(() => data.value?.mine || []);
export const myPending = computed(() => mine.value.filter((a) => a.status === 'active' && a.ack === 'pending' && a.date >= clock.value.date));
export const notifications = computed(() => data.value?.notifications || []);
export const unread = computed(() => data.value?.unread || 0);

const inWindow = (d) => { const w = data.value?.window; return !!w && d >= w[0] && d <= w[1]; };
export const board = computed(() => {
  const d = day.value, src = inWindow(d) ? data.value : extraDay.value?.date === d ? extraDay.value : null;
  if (!src || !isAdmin.value) return null;
  return dayBoard({ date: d, teachers: teachers.value, absences: src.absences || [], assignments: src.assignments || [] });
});
export const boardLoad = computed(() => (inWindow(day.value) && data.value?.loadFor === monthWeek(day.value) ? data.value.load : extraDay.value?.date === day.value ? extraDay.value.load : data.value?.load) || {});
const monthWeek = (d) => d.slice(0, 7) + '|' + addDays(d, -dow(d));
export const dayAssignments = computed(() => ((inWindow(day.value) ? data.value : extraDay.value)?.assignments || []).filter((a) => a.date === day.value));

let seq = 0, again = false, running = null;
export function refresh() {
  if (!user.value) return Promise.resolve();
  if (running) { again = true; return running; }
  syncing.value = true;
  const my = ++seq, uid = user.value.uid;
  running = (async () => {
    try {
      const base = today(), d = await api.rpc('app_boot', { p_date: base }, true);
      if (my !== seq || user.value?.uid !== uid) return;
      if (!d?.profile) { api.endSession('هذا الحساب غير مفعّل. تواصل مع مسؤول الاحتياط.'); return; }
      d.window = [addDays(base, -7), addDays(base, 21)]; d.loadFor = monthWeek(base);
      batch(() => { data.value = d; syncedAt.value = Date.now(); syncError.value = ''; online.value = true; });
      saveCache(uid, d);
      if (d.profile.role === 'admin' && (!inWindow(day.value) || monthWeek(day.value) !== d.loadFor)) await loadDay(day.value, true);
    } catch (e) {
      if (my !== seq) return;
      if (e.offline) online.value = false;
      syncError.value = e.message;
    } finally {
      running = null; syncing.value = false;
      if (again) { again = false; refresh(); }
    }
  })();
  return running;
}

// يوم خارج نافذة التحميل، أو أسبوع مختلف يحتاج رصيده الصحيح
export async function loadDay(d, force) {
  if (!isAdmin.value || (!force && inWindow(d) && data.value.loadFor === monthWeek(d)) || (!force && extraDay.value?.date === d)) return;
  try {
    const r = await api.rpc('app_boot', { p_date: d }, true);
    if (day.value === d) extraDay.value = { date: d, absences: r.absences, assignments: r.assignments, load: r.load };
  } catch (e) { toast(e.message, 'bad'); }
}
export function setDay(d) { day.value = d; loadDay(d); }

export function patchData(f) { if (data.value) data.value = { ...data.value, ...f(data.value) }; }

let tid = 0;
export function toast(text, tone = '', action) {
  const id = ++tid;
  toasts.value = [...toasts.value.slice(-2), { id, text, tone, action }];
  if (!action?.sticky) setTimeout(() => dismiss(id), tone === 'bad' ? 7000 : 4200);
}
export const dismiss = (id) => { toasts.value = toasts.value.filter((t) => t.id !== id); };

export async function signIn(emp, pass) {
  const s = await api.login(emp, pass);
  notice.value = '';
  const c = loadCache(s.uid);
  batch(() => { user.value = s; data.value = c?.d || null; day.value = schoolDayFrom(today()); extraDay.value = null; });
  await refresh();
  if (!data.value) { const m = syncError.value; if (m && user.value) { user.value = null; await api.logout(); } throw new Error(notice.value || m || 'تعذر تحميل البيانات. حاول مرة أخرى.'); }
}
export async function signOut() {
  await import('./push.js').then((m) => m.disablePush(true)).catch(() => {});
  await api.logout();
  clear('');
}
function clear(message) {
  seq++; running = null; again = false;
  wipeLocal();
  batch(() => { user.value = null; data.value = null; extraDay.value = null; syncing.value = false; notice.value = message || ''; });
  if (location.hash.length > 2) history.replaceState(null, '', '#/');
}
api.onSessionEnd(clear);

// نافذة أخرى سجّلت الخروج أو الدخول بحساب مختلف
addEventListener('storage', (e) => {
  if (e.key !== 'zbm.session') return;
  const s = api.session();
  if (!s && user.value) clear('');
  else if (s && s.uid !== user.value?.uid) location.reload();
});
addEventListener('online', () => { online.value = true; refresh(); });
addEventListener('offline', () => { online.value = false; });
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  const was = clock.value.date;
  clock.value = parts();
  if (clock.value.date !== was && day.value < clock.value.date) day.value = schoolDayFrom(clock.value.date);
  if (Date.now() - hiddenAt > 15000) refresh();
});
setInterval(() => {
  const n = parts();
  if (n.min !== clock.value.min || n.date !== clock.value.date) clock.value = n;
  // شبكة أمان إن انقطع التحديث المباشر
  if (!document.hidden && user.value && Date.now() - syncedAt.value > (live.value ? 300000 : 60000)) refresh();
}, 10000);

export async function markRead(ids) {
  if (!ids.length) return;
  patchData((d) => ({ notifications: d.notifications.map((n) => (ids.includes(n.id) ? { ...n, read: true } : n)), unread: Math.max(0, d.unread - ids.length) }));
  await api.update('notifications', `id=in.(${ids.join(',')})`, { read: true }).catch(() => {});
}
