// عميل خفيف لـ Supabase: الدخول وتجديد الجلسة والاستعلامات والدوال. يغني عن مكتبة كاملة كانت تؤخر أول فتح.
/* global __API__, __KEY__ */
export const API = __API__, KEY = __KEY__;
const SK = 'zbm.session', DOMAIN = '@staff.zbm.school';

export class ApiError extends Error {
  constructor(message, { status = 0, code = '', offline = false } = {}) { super(message); this.status = status; this.code = code; this.offline = offline; }
}
const offline = () => new ApiError('لا يوجد اتصال بالإنترنت.', { offline: true });

// إن كان تخزين المتصفح محجوبًا تبقى الجلسة في الذاكرة حتى إغلاق الصفحة
const stored = (() => { try { localStorage.setItem('zbm.t', '1'); localStorage.removeItem('zbm.t'); return true; } catch { return false; } })();
let memory = null, onEnd = () => {};
export function session() {
  if (!stored) return memory;
  try { return JSON.parse(localStorage.getItem(SK)) || null; } catch { return null; }
}
function save(s) {
  if (!stored) { memory = s; return; }
  if (s) localStorage.setItem(SK, JSON.stringify(s)); else localStorage.removeItem(SK);
}
const pack = (r) => ({ access_token: r.access_token, refresh_token: r.refresh_token, expires_at: Date.now() + (r.expires_in || 3600) * 1000, uid: r.user.id });
const claims = (t) => { try { return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)))); } catch { return {}; } };

export const onSessionEnd = (f) => { onEnd = f; };
export const forget = () => save(null);
function expire(message) { if (!session()) return; save(null); onEnd(message); }

async function http(path, { method = 'GET', body, headers = {}, timeout = 20000 } = {}) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), timeout);
  try {
    return await fetch(API + path, { method, headers: { apikey: KEY, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: body !== undefined ? JSON.stringify(body) : undefined, signal: ctl.signal, cache: 'no-store', credentials: 'omit' });
  } catch { throw ctl.signal.aborted ? new ApiError('الاتصال بطيء ولم يصل الرد. حاول مجددًا.', { offline: true }) : offline(); } finally { clearTimeout(timer); }
}
const parse = async (r) => { const t = await r.text(); try { return t ? JSON.parse(t) : null; } catch { return null; } };

const TOKEN = '/auth/v1/token?grant_type=password', BOOT = '/rest/v1/rpc/app_boot';
/** يفتح الاتصال بالخادم ويُنهي طلبات الإذن المسبقة أثناء كتابة الرمز، فلا تُضاف إلى وقت الدخول. لا يرسل أي بيانات. */
let warmedAt = 0;
export function warm() {
  if (Date.now() - warmedAt < 45000 || navigator.onLine === false) return;
  warmedAt = Date.now();
  for (const [p, h] of [[TOKEN, {}], [BOOT, { Authorization: 'Bearer ' + KEY }]]) fetch(API + p, { method: 'OPTIONS', headers: { apikey: KEY, 'Content-Type': 'application/json', ...h }, credentials: 'omit' }).catch(() => { warmedAt = 0; });
}

async function signIn(email, password) {
  const r = await http(TOKEN, { method: 'POST', body: { email, password }, timeout: 15000 }), d = await parse(r);
  if (r.ok) return pack(d);
  const code = d?.error_code || d?.msg || '';
  if (r.status === 429) throw new ApiError('محاولات كثيرة. انتظر قليلًا ثم حاول مجددًا.', { status: 429, code: 'rate' });
  if (/banned/i.test(code)) throw new ApiError('هذا الحساب موقوف. راجع مسؤول الاحتياط.', { status: r.status, code: 'banned' });
  if (r.status < 500) throw new ApiError('الرقم الوظيفي أو الرمز السري غير صحيح.', { status: r.status, code: 'credentials' });
  throw new ApiError('تعذر الاتصال بالخادم. حاول بعد قليل.', { status: r.status });
}
export async function login(employeeId, password) { save(await signIn(employeeId + DOMAIN, password)); return session(); }

// قفل بين النوافذ عند تجديد الجلسة. قد يعلق هذا القفل في تطبيقات الشاشة الرئيسية على الآيفون، فلا يُنتظر أكثر من ثانيتين.
async function lock(f) {
  if (!navigator.locks) return f();
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 2000);
  let ran = false;
  try { return await navigator.locks.request('zbm-refresh', { signal: ctl.signal }, () => { ran = true; clearTimeout(t); return f(); }); }
  catch (e) { if (!ran && e.name === 'AbortError') return f(); throw e; } finally { clearTimeout(t); }
}
let refreshing = null;
function refresh(force) {
  return (refreshing ||= lock(async () => {
    const s = session();
    if (!s) return null;
    if (s.expires_at - Date.now() > 60000 && s.access_token !== force) return s; // جدّدتها نافذة أخرى أثناء الانتظار
    const r = await http('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: s.refresh_token }, timeout: 12000 });
    if (r.ok) { save(pack(await parse(r))); return session(); }
    if (r.status >= 400 && r.status < 500 && r.status !== 429 && r.status !== 408) { expire('انتهت الجلسة. سجّل الدخول مرة أخرى.'); return null; }
    throw new ApiError('الخادم لا يستجيب الآن. حاول بعد قليل.', { status: r.status, offline: true });
  }).finally(() => { refreshing = null; }));
}
export async function accessToken() {
  let s = session();
  if (s && s.expires_at - Date.now() < 60000) s = await refresh();
  if (!s) throw new ApiError('يلزم تسجيل الدخول.', { status: 401 });
  return s.access_token;
}

async function call(path, opts = {}, retried = false) {
  const tok = await accessToken();
  let r;
  try { r = await http(path, { ...opts, headers: { ...opts.headers, Authorization: 'Bearer ' + tok } }); }
  catch (e) { if (opts.safe && !retried && navigator.onLine !== false) { await new Promise((f) => setTimeout(f, 600)); return call(path, opts, true); } throw e; }
  const d = await parse(r);
  if (r.ok) return d;
  if (r.status === 401 && !retried && d?.code !== '42501') { await refresh(tok); return call(path, opts, true); }
  // رسائل القاعدة ودوال الخادم مكتوبة بالعربية، وما عداها لا يفيد المستخدم
  const own = d?.code === 'P0001' ? d.message : typeof d?.error === 'string' ? d.error : '';
  throw new ApiError(/[\u0600-\u06FF]/.test(own) ? own : r.status === 403 || d?.code === '42501' ? 'ليست لديك صلاحية لهذا الإجراء.' : 'تعذر تنفيذ العملية. حاول مجددًا.', { status: r.status, code: d?.code });
}

export const rpc = (name, args = {}, safe = false) => call('/rest/v1/rpc/' + name, { method: 'POST', body: args, safe });
export const fn = (name, body = {}, timeout = 60000) => call('/functions/v1/' + name, { method: 'POST', body, timeout });
export const select = (table, query) => call(`/rest/v1/${table}?${query}`, { safe: true });
export const insert = (table, row, cols) => call(`/rest/v1/${table}${cols ? '?select=' + cols : ''}`, { method: 'POST', body: row, headers: { Prefer: cols ? 'return=representation' : 'return=minimal' } });
export const update = (table, query, row) => call(`/rest/v1/${table}?${query}&select=id`, { method: 'PATCH', body: row, headers: { Prefer: 'return=representation' } });

export async function changePassword(oldPass, newPass) {
  let s;
  try { s = await signIn(claims(await accessToken()).email, oldPass); } catch (e) { throw e.code === 'credentials' ? new ApiError('الرمز السري الحالي غير صحيح.', { status: 400 }) : e; }
  save(s);
  const r = await http('/auth/v1/user', { method: 'PUT', body: { password: newPass, current_password: oldPass }, headers: { Authorization: 'Bearer ' + s.access_token } });
  if (r.ok) return;
  const code = (await parse(r))?.error_code;
  throw new ApiError(code === 'same_password' ? 'اختر رمزًا مختلفًا عن الرمز الحالي.' : code === 'weak_password' ? 'الرمز السري ضعيف. اختر رمزًا أطول.' : 'تعذر تغيير الرمز السري.', { status: r.status });
}

/** ما يلزم الخادم بعد الخروج: حذف اشتراك إشعارات الجهاز وإنهاء الجلسة. الجلسة مُسحت من الجهاز قبل ذلك. */
export async function revoke(token, endpoint) {
  const headers = { Authorization: 'Bearer ' + token };
  if (endpoint) await http('/rest/v1/push_subscriptions?endpoint=eq.' + encodeURIComponent(endpoint), { method: 'DELETE', headers, timeout: 8000 }).catch(() => {});
  await http('/auth/v1/logout?scope=local', { method: 'POST', headers, timeout: 8000 }).catch(() => {});
}
