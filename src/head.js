// يعمل قبل رسم الصفحة: المظهر، وهل على الجهاز جلسة محفوظة
if (window.top !== window.self) document.documentElement.style.display = 'none'; // لا يُعرض التطبيق داخل موقع آخر
try {
  const z = localStorage.getItem('zbm-theme') || 'light';
  if (z === 'dark' || (z === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)) { document.documentElement.dataset.theme = 'dark'; document.querySelector('meta[name=theme-color]').content = '#0B1513'; }
  if (localStorage.getItem('zbm.session')) document.documentElement.classList.add('in');
} catch { /* التخزين محجوب */ }
// من الشاشة الرئيسية لا تكبير إطلاقًا كأي تطبيق، وفي المتصفح يُلغى التكبير بالضغط مرتين فقط
const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
if (installed) {
  document.documentElement.classList.add('installed');
  document.querySelector('meta[name=viewport]').content += ', maximum-scale=1, user-scalable=no';
  // الآيفون قد يتجاهل السطر السابق، فتُمنع حركة الإصبعين نفسها
  for (const t of ['gesturestart', 'gesturechange']) document.addEventListener(t, (e) => e.preventDefault(), { passive: false });
  document.addEventListener('touchmove', (e) => { if (e.touches.length > 1 && e.cancelable) e.preventDefault(); }, { passive: false });
}
// سفاري يكبّر أحيانًا رغم touch-action؛ وما يُضغط عليه يُستثنى حتى يُحسب الضغط السريع
let lastTap = 0;
document.addEventListener('touchend', (e) => {
  const quick = e.timeStamp - lastTap < 350; lastTap = e.timeStamp;
  if (quick && e.cancelable && !e.target.closest('button, a, input, select, textarea, label, summary') && getComputedStyle(e.target).cursor !== 'pointer') e.preventDefault();
}, { passive: false });
