// من ضغط «دخول» قبل اكتمال التحميل يُنفَّذ طلبه عند اكتماله
document.addEventListener('submit', (e) => { if (e.target.closest('#login0')) { e.preventDefault(); window.__submit = 1; e.target.querySelector('[type=submit]').textContent = 'جارٍ التنفيذ…'; } });
// إذا تعثر التحميل يظهر زر إعادة المحاولة بدل شاشة لا تنتهي
setTimeout(() => {
  const b = document.getElementById('boot0');
  if (!b || !document.documentElement.classList.contains('in')) return;
  const p = document.createElement('p'), a = document.createElement('button');
  p.className = 'boot-retry'; p.textContent = 'التحميل يأخذ وقتًا أطول من المعتاد.'; a.className = 'btn ghost'; a.textContent = 'إعادة المحاولة'; a.onclick = () => location.reload();
  p.append(document.createElement('br'), a); b.append(p);
}, 8000);
