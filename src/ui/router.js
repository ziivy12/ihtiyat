// مسارات بعلامة # لأن الموقع ملفات ثابتة، وروابط الإشعارات القديمة تبقى تعمل
import { signal } from '@preact/signals';
const parse = () => {
  const raw = location.hash.replace(/^#/, '') || '/', [p, q = ''] = raw.split('?');
  return { path: p.replace(/\/+$/, '') || '/', seg: p.split('/').filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return s; } }), q: new URLSearchParams(q) };
};
export const route = signal(parse());
addEventListener('hashchange', () => {
  const was = route.value.path;
  route.value = parse();
  if (route.value.path !== was) scrollTo(0, 0);
});
export const go = (path, replace) => { if (replace) { history.replaceState(null, '', '#' + path); route.value = parse(); } else location.hash = path; };
