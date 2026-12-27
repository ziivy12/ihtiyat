import { render } from 'preact';
import './app.css';
import './lib/push.js';
import { applyTheme } from './lib/theme.js';
import { App } from './app.jsx';
import { toast } from './lib/store.js';

// لا يُعرض التطبيق داخل موقع آخر، حتى لا تُسرق النقرات
let framed = true;
try { framed = window.top !== window.self; } catch { /* إطار من موقع آخر */ }
if (framed) document.body.textContent = 'افتح التطبيق في نافذة مستقلة.';
else {
  applyTheme();
  const root = document.getElementById('app');
  root.textContent = '';
  render(<App />, root);
}

if ('serviceWorker' in navigator && !framed) {
  let had = !!navigator.serviceWorker.controller, reloading = false; // أول تثبيت لا يحتاج إلى إعادة تحميل
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !reloading) { reloading = true; location.reload(); } });
  navigator.serviceWorker.addEventListener('message', (e) => { if (e.data?.type === 'open' && typeof e.data.hash === 'string' && e.data.hash.startsWith('#/')) location.hash = e.data.hash; });
  addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
      const offer = (w) => { if (w && navigator.serviceWorker.controller) toast('نسخة أحدث من التطبيق جاهزة.', '', { label: 'تحديث', sticky: true, run: () => { had = true; w.postMessage('skip'); } }); };
      offer(reg.waiting);
      reg.addEventListener('updatefound', () => { const w = reg.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); }); });
      document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    } catch { /* يعمل التطبيق بلا وضع عدم الاتصال */ }
  });
}
