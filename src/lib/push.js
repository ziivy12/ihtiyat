// إشعارات الجوال والتثبيت على الشاشة الرئيسية
import { signal } from '@preact/signals';
import * as api from './api.js';
import { settings, user } from './store.js';

export const pushState = signal('checking'); // on | off | denied | unsupported | install
export const installPrompt = signal(null);
export const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

const b64 = (s) => Uint8Array.from(atob((s + '==='.slice((s.length + 3) % 4)).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const sameKey = (sub, key) => { const k = sub.options?.applicationServerKey; if (!k) return true; const a = new Uint8Array(k); return a.length === key.length && a.every((x, i) => x === key[i]); };
const registration = () => Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error('sw')), 8000))]);

export async function checkPush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) { pushState.value = isIOS && !installed() ? 'install' : 'unsupported'; return; }
  if (Notification.permission === 'denied') { pushState.value = 'denied'; return; }
  try {
    const sub = await (await registration()).pushManager.getSubscription();
    pushState.value = sub && Notification.permission === 'granted' ? 'on' : 'off';
    if (pushState.value === 'on' && user.value) await sync(sub);
  } catch { pushState.value = 'off'; }
}
// يربط اشتراك الجهاز بالمستخدم الحالي، مرة في اليوم أو عند تغيّر المستخدم
async function sync(sub, force) {
  const mark = `${user.value.uid}|${sub.endpoint.slice(-24)}|${new Date().toDateString()}`;
  try { if (!force && localStorage.getItem('zbm.push') === mark) return; } catch { /* نكمل */ }
  await api.rpc('save_push_subscription', { p_sub: sub.toJSON(), p_ua: navigator.userAgent.slice(0, 200) });
  try { localStorage.setItem('zbm.push', mark); } catch { /* لا يؤثر */ }
}

export async function enablePush() {
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') { pushState.value = perm === 'denied' ? 'denied' : 'off'; throw new Error('لم يُسمح بالإشعارات. اسمح بها من إعدادات المتصفح ثم حاول مرة أخرى.'); }
  let key = settings.value.vapidKey;
  if (!key) key = (await api.fn('send-push', { action: 'init' })).publicKey;
  const reg = await registration(), raw = b64(key);
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub, raw)) { await sub.unsubscribe(); sub = null; }
  try { sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw }); }
  catch { throw new Error('تعذر تفعيل الإشعارات على هذا الجهاز. جرّب متصفحًا آخر أو أضف التطبيق إلى الشاشة الرئيسية.'); }
  await sync(sub, true);
  pushState.value = 'on';
}
export async function disablePush(silent) {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await api.remove('push_subscriptions', 'endpoint=eq.' + encodeURIComponent(sub.endpoint)).catch((e) => { if (!silent) throw e; });
    await sub.unsubscribe().catch(() => {});
  }
  try { localStorage.removeItem('zbm.push'); } catch { /* لا يؤثر */ }
  pushState.value = 'off';
}
export function setBadge(n) { try { if (n) navigator.setAppBadge?.(n)?.catch?.(() => {}); else navigator.clearAppBadge?.()?.catch?.(() => {}); } catch { /* غير مدعوم */ } }

addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt.value = e; });
addEventListener('appinstalled', () => { installPrompt.value = null; });
export async function install() { const e = installPrompt.value; if (!e) return; installPrompt.value = null; await e.prompt(); }
