// عميل خفيف لـ Supabase: الدخول وتجديد الجلسة والاستعلامات والدوال
/* global __API__, __KEY__ */
export const API = __API__, KEY = __KEY__;
const SK = 'zbm.session', DOMAIN = '@staff.zbm.school';

export class ApiError extends Error {
  constructor(message, { status = 0, code = '', offline = false } = {}) { super(message); this.status = status; this.code = code; this.offline = offline; }
}
const OFFLINE = () => new ApiError('لا يوجد اتصال بالإنترنت. تحقق من الشبكة ثم حاول مرة أخرى.', { offline: true });

// إن كان تخزين المتصفح محجوبًا تبقى الجلسة في الذاكرة حتى إغلاق الصفحة
const stored = (() => { try { localStorage.setItem('zbm.t', '1'); localStorage.removeItem('zbm.t'); return true; } catch { return false; } })();
let memory = null, onEnd = () => {};
function current() {
  if (!stored) return memory;
  try { return JSON.parse(localStorage.getItem(SK)) || null; } catch { return null; }
}
function save(s) {
  if (!stored) { memory = s; return; }
  if (s) localStorage.setItem(SK, JSON.stringify(s)); else localStorage.removeItem(SK);
}
const pack = (r) => ({ access_token: r.access_token, refresh_token: r.refresh_token, expires_at: Date.now() + (r.expires_in || 3600) * 1000, uid: r.user.id });

export const session = () => current();
export const onSessionEnd = (f) => { onEnd = f; };
export function endSession(message) { if (!current()) return; save(null); onEnd(message); }

async function http(path, { method = 'GET', body, headers = {}, timeout = 20000 } = {}) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), timeout);
  try {
    return await fetch(API + path, { method, headers: { apikey: KEY, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: body !== undefined ? JSON.stringify(body) : undefined, signal: ctl.signal, cache: 'no-store', credentials: 'omit' });
  } catch { throw ctl.signal.aborted ? new ApiError('الاتصال بطيء ولم يصل الرد. حاول مرة أخرى.', { offline: true }) : OFFLINE(); } finally { clearTimeout(timer); }
}
const parse = async (r) => { const t = await r.text(); try { return t ? JSON.parse(t) : null; } catch { return null; } };

export async function login(employeeId, password) {
  const r = await http('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: employeeId + DOMAIN, password } });
  const d = await parse(r);
  if (!r.ok) {
    if (r.status === 429) throw new ApiError('محاولات كثيرة. انتظر دقيقة ثم حاول مرة أخرى.', { status: 429 });
    if (/banned/i.test(d?.error_code || d?.msg || '')) throw new ApiError('هذا الحساب موقوف. تواصل مع مسؤول الاحتياط.', { status: r.status });
    if (r.status === 400 || r.status === 401 || r.status === 422) throw new ApiError('الرقم الوظيفي أو الرمز السري غير صحيح.', { status: r.status });
    throw new ApiError('تعذر تسجيل الدخول الآن. حاول بعد قليل.', { status: r.status });
  }
  save(pack(d));
  return current();
}

const lock = (f) => (navigator.locks ? navigator.locks.request('zbm-refresh', f) : f());
let refreshing = null;
function refresh(force) {
  return (refreshing ||= lock(async () => {
    const s = current();
    if (!s) return null;
    // ربما جدّدتها نافذة أخرى أثناء الانتظار
    if (s.expires_at - Date.now() > 60000 && s.access_token !== force) return s;
    const r = await http('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: s.refresh_token } });
    if (r.ok) { save(pack(await parse(r))); return current(); }
    if (r.status >= 400 && r.status < 500 && r.status !== 429 && r.status !== 408) { endSession('انتهت الجلسة. سجّل الدخول مرة أخرى.'); return null; }
    throw new ApiError('الخادم لا يستجيب الآن. حاول بعد قليل.', { status: r.status, offline: true });
  }).finally(() => { refreshing = null; }));
}
export async function accessToken() {
  let s = current();
  if (s && s.expires_at - Date.now() < 60000) s = await refresh();
  if (!s) throw new ApiError('سجّل الدخول أولًا.', { status: 401 });
  return s.access_token;
}

async function call(path, opts = {}, retried = false) {
  const tok = await accessToken();
  let r;
  try { r = await http(path, { ...opts, headers: { ...opts.headers, Authorization: 'Bearer ' + tok } }); }
  catch (e) { if (opts.safe && !retried) { await new Promise((f) => setTimeout(f, 600)); return call(path, opts, true); } throw e; }
  const d = await parse(r);
  if (r.ok) return d;
  if (r.status === 401 && !retried && d?.code !== '42501') { await refresh(tok); return call(path, opts, true); }
  // رسائل P0001 مكتوبة بالعربية في القاعدة، وكذلك حقل error في دوال الخادم
  const msg = d?.code === 'P0001' ? d.message : typeof d?.error === 'string' && /[\u0600-\u06FF]/.test(d.error) ? d.error : r.status === 403 || d?.code === '42501' ? 'ليست لديك صلاحية لهذا الإجراء.' : 'تعذر تنفيذ العملية. حاول مرة أخرى.';
  throw new ApiError(msg, { status: r.status, code: d?.code });
}

export const rpc = (name, args = {}, safe = false) => call('/rest/v1/rpc/' + name, { method: 'POST', body: args, safe });
export const fn = (name, body = {}, timeout = 30000) => call('/functions/v1/' + name, { method: 'POST', body, timeout });
export const select = (table, query) => call(`/rest/v1/${table}?${query}`, { safe: true });
export const insert = (table, row) => call(`/rest/v1/${table}`, { method: 'POST', body: row, headers: { Prefer: 'return=representation' } });
export const update = (table, query, row) => call(`/rest/v1/${table}?${query}`, { method: 'PATCH', body: row, headers: { Prefer: 'return=minimal' } });
export const remove = (table, query) => call(`/rest/v1/${table}?${query}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
// كل الصفوف على دفعات، لأن الخادم يحدّ الرد الواحد بألف صف
export async function selectAll(table, query, page = 1000) {
  const out = [];
  for (let from = 0; ; from += page) {
    const rows = await select(table, `${query}&limit=${page}&offset=${from}`);
    out.push(...rows);
    if (rows.length < page) return out;
  }
}

export async function changePassword(employeeId, oldPass, newPass) {
  if (oldPass !== null) {
    const r = await http('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: employeeId + DOMAIN, password: oldPass } });
    if (r.status === 429) throw new ApiError('محاولات كثيرة. انتظر دقيقة ثم حاول مرة أخرى.', { status: 429 });
    if (!r.ok) throw new ApiError('الرمز الحالي غير صحيح.', { status: 400 });
    save(pack(await parse(r)));
  }
  const tok = await accessToken();
  const r = await http('/auth/v1/user', { method: 'PUT', body: { password: newPass, ...(oldPass !== null ? { current_password: oldPass } : {}) }, headers: { Authorization: 'Bearer ' + tok } });
  if (r.ok) return;
  const d = await parse(r), code = d?.error_code || '';
  throw new ApiError(code === 'same_password' ? 'اختر رمزًا مختلفًا عن الرمز الحالي.' : code === 'weak_password' ? 'الرمز ضعيف. اختر رمزًا أطول وأصعب.' : code === 'reauthentication_needed' ? 'سجّل الخروج ثم الدخول، وبعدها غيّر الرمز.' : 'تعذر تغيير الرمز. حاول مرة أخرى.', { status: r.status, code });
}

export async function logout() {
  const s = current();
  save(null);
  if (s) await http('/auth/v1/logout?scope=local', { method: 'POST', headers: { Authorization: 'Bearer ' + s.access_token }, timeout: 5000 }).catch(() => {});
}
