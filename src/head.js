// يعمل قبل رسم الصفحة: المظهر، وهل على الجهاز جلسة محفوظة
if (window.top !== window.self) document.documentElement.style.display = 'none'; // لا يُعرض التطبيق داخل موقع آخر
try {
  const z = localStorage.getItem('zbm-theme') || 'light';
  if (z === 'dark' || (z === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)) { document.documentElement.dataset.theme = 'dark'; document.querySelector('meta[name=theme-color]').content = '#0B1513'; }
  if (localStorage.getItem('zbm.session')) document.documentElement.classList.add('in');
} catch { /* التخزين محجوب */ }
