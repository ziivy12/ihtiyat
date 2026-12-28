// نقطة البداية: الجلسة، التوجيه حسب الدور، والتنقل.
import * as api from './api.js';
import * as fb from './fb.js';
import { h, clear, toast, closeModals, applyTheme, L } from './ui.js';
import * as login from './pages/login.js';

const root = document.getElementById('app');

/* ----------------------------------------------------------- المخزن العام */
export const store = {
  user: null, role: null, teacherId: null, profile: null,
  teachers: [], teachersById: new Map(), settings: { periods: [], cellFormat: 'section/grade' },
  listeners: new Set(),
  emit() { this.listeners.forEach((f) => { try { f(); } catch (e) { console.error(e); } }); },
  on(f) { this.listeners.add(f); return () => this.listeners.delete(f); }
};

/* نسخة محفوظة من آخر فتح: تظهر فورًا ثم تُحدَّث من الخادم في الخلفية */
const BOOT_KEY = 'zbm-boot-v3';
function readBoot(uid) {
  try { const b = JSON.parse(localStorage.getItem(BOOT_KEY)); return b && b.uid === uid && b.d.profile ? b : null; } catch { return null; }
}
function saveBoot(uid, base, d) {
  // لا تُحفظ البيانات الحساسة (الرقم الوظيفي والهاتف) في ذاكرة الجهاز؛ تصل من الخادم بعد لحظة
  const safe = ({ employeeId, phone, ...t }) => t;
  try { localStorage.setItem(BOOT_KEY, JSON.stringify({ uid, base, d: { ...d, profile: safe(d.profile), me: d.me && safe(d.me), teachers: (d.teachers || []).map(safe) } })); } catch { /* المساحة ممتلئة: يعمل التطبيق بلا نسخة محفوظة */ }
}
function clearLocal() {
  try { for (const k of Object.keys(localStorage)) if (k.startsWith('zbm-boot') || k.startsWith('zbm.cache')) localStorage.removeItem(k); } catch { /* لا شيء محفوظ */ }
}
try { for (const k of Object.keys(localStorage)) if (k.startsWith('zbm.cache') || k === 'zbm-boot-v1') localStorage.removeItem(k); } catch { /* لا شيء محفوظ */ }

function applyBoot(uid, base, d) {
  fb.setBoot(d, base);
  store.user = { uid };
  store.profile = fb.fromRow(d.profile);
  store.role = d.profile.role; store.teacherId = d.profile.teacherId || null;
  store.settings = { periods: [], cellFormat: 'section/grade', ...(d.settings || {}) };
  const list = store.role === 'admin' ? L.withLabels(d.teachers.map((t) => ({ ...t }))) : d.me ? [d.me] : [];
  store.teachers = list.sort((a, b) => String(a.sourceId || '~').localeCompare(String(b.sourceId || '~')) || String(a.name).localeCompare(String(b.name), 'ar'));
  store.teachersById = new Map(store.teachers.map((t) => [t.id, t]));
}
function reset() {
  fb.offLive(); fb.setBoot(null); closeModals();
  Object.assign(store, { user: null, role: null, teacherId: null, profile: null, teachers: [], teachersById: new Map(), settings: { periods: [], cellFormat: 'section/grade' } });
}

/* ----------------------------------------------------------- الجلسة */
/** كل ما يحتاجه أول عرض في طلب واحد: الملف والإعدادات والمعلمون وتكليفات الأسابيع القريبة */
async function loadBoot(uid) {
  const base = L.todayMuscat();
  let d = await api.rpc('app_boot', { p_date: base }, true);
  if (!d.profile && await api.rpc('claim_coordinator').catch(() => false)) d = await api.rpc('app_boot', { p_date: base }, true);
  if (!d.profile || (d.profile.role !== 'admin' && !d.profile.teacherId)) throw Object.assign(new Error('هذا الحساب غير مفعّل في النظام. راجع مسؤول الاحتياط.'), { inactive: true });
  if (api.session()?.uid !== uid) throw Object.assign(new Error(''), { stale: true });
  applyBoot(uid, base, d);
  saveBoot(uid, base, d);
}
let loading = null, more = false;
function refreshBoot() {
  if (!store.user) return Promise.resolve();
  if (loading) { more = true; return loading; }
  const uid = store.user.uid, was = store.role + store.teacherId;
  return (loading = loadBoot(uid).then(() => {
    if (store.role + store.teacherId !== was) { fb.goLive(store.role === 'admin'); route(); } else store.emit();
  }).catch((e) => {
    if (e.inactive) return signOut(e.message);
    if (!e.stale && e.status !== 401) console.warn(e.message);
  }).finally(() => { loading = null; if (more) { more = false; refreshBoot(); } }));
}
let bt = null;
for (const t of ['profiles', 'settings', 'teachers']) fb.watch(t, () => { clearTimeout(bt); bt = setTimeout(refreshBoot, 200); });

/** بعد كتابة الرمز: يظهر التطبيق بمجرد وصول الرد الواحد */
export async function enter(employeeId, password) {
  const s = await api.login(employeeId, password);
  try { await loadBoot(s.uid); } catch (e) { api.forget(); reset(); throw e; }
  fb.goLive(store.role === 'admin');
  if (!location.hash.startsWith('#/admin') && !location.hash.startsWith('#/my')) history.replaceState(null, '', store.role === 'admin' ? '#/admin' : '#/my');
  await route();
}
function signOut(message) {
  const s = api.session();
  api.forget(); clearLocal(); reset();
  history.replaceState(null, '', '#/');
  route();
  if (message) toast(message, 'err');
  // الخادم يُبلَّغ في الخلفية، فلا ينتظر المستخدم الشبكة ليخرج
  if (s) fb.dropPush().then((endpoint) => api.revoke(s.access_token, endpoint));
}
export const logout = () => signOut('');
api.onSessionEnd((m) => { clearLocal(); reset(); fb.dropPush(); history.replaceState(null, '', '#/'); route(); toast(m, 'err'); });
// نافذة أخرى سجّلت الخروج أو الدخول بحساب مختلف
addEventListener('storage', (e) => { if (e.key === 'zbm.session' && (api.session()?.uid || null) !== (store.user?.uid || null)) location.reload(); });

/* ----------------------------------------------------------- التوجيه */
let pageCleanup = [], turn = 0;
export function onCleanup(fn) { pageCleanup.push(fn); }
function runPageCleanup() { pageCleanup.forEach((f) => { try { f(); } catch { /* نكمل */ } }); pageCleanup = []; }
export function go(hash) { if (location.hash !== hash) location.hash = hash; else route(); }
function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, qs] = raw.split('?');
  return { path, parts: path.split('/').filter(Boolean), q: new URLSearchParams(qs || '') };
}
const pages = { admin: () => import('./pages/admin.js'), teacher: () => import('./pages/teacher.js') };
async function route() {
  if (stale) return location.reload();
  const my = ++turn;
  runPageCleanup(); closeModals();
  if (!store.user || !store.role) return login.render(root, { warm: api.warm, enter, preload: () => { pages.admin().catch(() => {}); pages.teacher().catch(() => {}); } });
  const r = parseHash(), mine = r.parts[0] === 'my' && store.teacherId;
  if (!mine && !(store.role === 'admin' && r.parts[0] === 'admin')) return go(store.role === 'admin' ? '#/admin' : '#/my');
  let page;
  try { page = await pages[mine ? 'teacher' : 'admin'](); } catch (e) { return my === turn && failed(e); }
  if (my === turn) await page.render(root, r, fb, () => my === turn);
}
export function failed(e, box = root) {
  // نُشرت نسخة أحدث وحُذف ملف من القديمة: إعادة التحميل مرة واحدة تكفي
  try { if (navigator.onLine !== false && Date.now() - (+sessionStorage.getItem('zbm.reload') || 0) > 20000) { sessionStorage.setItem('zbm.reload', Date.now()); return location.reload(); } } catch { /* نعرض الرسالة */ }
  console.error(e);
  clear(box, h('div', { class: 'boot' }, h('b', null, 'تعذر فتح الصفحة'), h('p', { class: 'muted' }, 'تحقق من اتصالك بالإنترنت ثم أعد المحاولة.'),
    h('button', { class: 'btn', type: 'button', onclick: () => location.reload() }, 'إعادة المحاولة')));
}
addEventListener('hashchange', route);

// التطبيق يبقى مفتوحًا أيامًا على الجوال: عند بداية يوم جديد تُعاد الصفحة بتاريخ اليوم
let shownDay = L.todayMuscat();
function newDay() {
  if (document.hidden || shownDay === L.todayMuscat() || document.querySelector('dialog[open]')) return;
  shownDay = L.todayMuscat();
  if (store.user) refreshBoot().then(route);
}
setInterval(newDay, 30000);
document.addEventListener('visibilitychange', newDay);

/* ----------------------------------------------------------- التشغيل */
let stale = false;
applyTheme();
{
  const s = api.session(), b = s && readBoot(s.uid);
  if (!s) route();
  else if (b) { applyBoot(s.uid, b.base, b.d); route(); refreshBoot(); fb.goLive(store.role === 'admin'); }
  else loadBoot(s.uid).then(() => { fb.goLive(store.role === 'admin'); route(); }).catch((e) => {
    if (e.stale || !api.session()) return;
    if (e.inactive) signOut(e.message); else failed(e);
  });
}

// أندرويد يعرض التثبيت بهذا الحدث مبكرًا، فيُحفظ حتى يضغط المستخدم زر الإضافة إلى الشاشة الرئيسية
const install = (e) => { window.__install = e; dispatchEvent(new Event('zbm-install')); };
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); install(e); });
addEventListener('appinstalled', () => install(null));

if ('serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller;
  // وصلت نسخة أحدث: تُطبَّق بصمت عند أول تنقل أو عند إخفاء التطبيق، فلا تقطع عمل المستخدم
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) { stale = true; if (document.hidden) location.reload(); } });
  document.addEventListener('visibilitychange', () => { if (stale && document.hidden && !document.querySelector('dialog[open]')) location.reload(); });
  // فتح رابط من إشعار والتطبيق مفتوح
  navigator.serviceWorker.addEventListener('message', (e) => { if (e.data?.type === 'open' && /^#\//.test(e.data.hash || '')) go(e.data.hash); });
  const reg = () => navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((r) => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) r?.update().catch(() => {}); });
  }).catch(() => {});
  if (document.readyState === 'complete') reg(); else addEventListener('load', reg, { once: true });
}
try { navigator.clearAppBadge?.()?.catch?.(() => {}); } catch { /* غير مدعوم */ }
