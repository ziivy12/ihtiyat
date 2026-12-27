// اختبار التطبيق كاملًا في متصفح كروم حقيقي: مسؤول ومعلم في الوقت نفسه، وبلا اتصال، وعلى كل المقاسات
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { build } from '../build.mjs';
import { ANON, startServer } from '../tools/local/server.mjs';
import { PASS } from '../tools/local/db.mjs';
import { sheetOf } from '../src/lib/timetable.js';
import { writeXlsx } from '../src/lib/xlsx.js';

let s, b, teachers;
const bad = [], q = async (sql, v) => (await s.db.query(sql, v)).rows;
const open = async (o = {}) => {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar', timezoneId: 'Asia/Muscat', isMobile: true, hasTouch: true, ...o }), p = await ctx.newPage();
  p.setDefaultTimeout(12000);
  p.on('pageerror', (e) => bad.push('pageerror ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/ERR_|Failed to load resource/.test(m.text())) bad.push(m.text()); });
  await p.addInitScript(() => document.addEventListener('securitypolicyviolation', (e) => console.error('CSP ' + e.violatedDirective + ' ' + e.blockedURI)));
  return p;
};
const login = async (p, emp, pass = PASS) => { await p.goto(s.url + '/'); await p.getByLabel('الرقم الوظيفي').fill(emp); await p.getByLabel('الرمز السري', { exact: true }).fill(pass); await p.getByRole('button', { name: 'تسجيل الدخول' }).click(); };
const goto = async (p, h) => { await p.evaluate((x) => { location.hash = x; }, h); await p.waitForTimeout(250); };
const later = async (p) => { const l = p.getByRole('button', { name: 'لاحقًا' }); if (await l.isVisible().catch(() => false)) await l.click(); };

before(async () => {
  s = await startServer({ dir: '.e2e' });
  await build({ out: '.e2e', api: s.url, key: ANON, quiet: true });
  teachers = await q('select * from teachers order by "sourceId"');
  b = await chromium.launch({ channel: 'chrome' });
});
after(async () => { await b.close(); await s.close(); });

let admin, sub;
test('الدخول: رمز خاطئ ثم صحيح بأرقام عربية', async () => {
  admin = await open(); await login(admin, '900100', 'wrong-pass'); await admin.getByText('الرقم الوظيفي أو الرمز السري غير صحيح.').waitFor();
  await login(admin, '٩٠٠١٠٠'); await admin.getByRole('heading', { name: 'لا غياب مسجّل' }).waitFor();
});
test('غياب ثم توزيع مقترح ثم إرسال', async () => {
  // يوم الأحد القادم حتى لا تؤثر ساعة تشغيل الاختبار
  await admin.getByRole('button', { name: 'الأسبوع التالي' }).click(); await admin.waitForTimeout(300);
  await admin.getByRole('button', { name: 'تسجيل غياب' }).click();
  for (const t of [teachers[20], teachers[30]]) { await admin.getByPlaceholder('ابحث باسم المعلم أو المادة').fill(t.name); await admin.locator('.sheet .item', { hasText: t.name }).first().click(); }
  await admin.getByRole('button', { name: 'تسجيل غياب معلمَين' }).click();
  await admin.locator('.hl').waitFor(); const need = await admin.locator('button.cell.open').count(); assert.ok(need > 0);
  await admin.locator('.cta .btn').click(); await admin.getByRole('heading', { name: 'التوزيع المقترح' }).waitFor(); assert.equal(await admin.locator('.plan .item').count(), need);
  await admin.getByRole('button', { name: /^إرسال/ }).click(); await admin.getByRole('heading', { name: 'كل الحصص موزّعة' }).waitFor(); assert.equal(await admin.locator('button.cell.wait').count(), need);
  assert.equal((await q(`select id from assignments where status = 'active'`)).length, need);
});
test('المعلم يرى التكليف ويؤكده، فتتغير شاشة المسؤول وحدها بلا تحديث', async () => {
  const [a] = await q(`select t."employeeId" e, a.id, a.period from assignments a join teachers t on t.id = a."substituteTeacherId" where a.status = 'active' order by a.period limit 1`);
  sub = await open(); await login(sub, a.e); await sub.locator('.duty.pending').first().waitFor(); await later(sub);
  await admin.waitForTimeout(900); const done = admin.locator('button.cell.done'), was = await done.count();
  await sub.getByRole('button', { name: 'تأكيد الحصة' }).first().click(); await sub.getByText('شكرًا لك، تم التأكيد').waitFor();
  await admin.waitForFunction((n) => document.querySelectorAll('button.cell.done').length > n, was);
});
test('الاعتذار يظهر للمسؤول مباشرة، ورابطه يفتح التكليف، وتغيير البديل ينجح', async () => {
  await sub.getByRole('button', { name: 'لم أعد أستطيع الحضور' }).first().click(); await sub.getByRole('button', { name: 'إرسال الاعتذار' }).click(); await sub.getByText('اكتب سبب الاعتذار.').waitFor();
  await sub.getByLabel('السبب').fill('<img src=x onerror=alert(1)> ظرف'); await sub.getByRole('button', { name: 'إرسال الاعتذار' }).click(); await sub.getByText('وصل اعتذارك إلى مسؤول الاحتياط').waitFor();
  await admin.locator('button.cell.declined').first().waitFor();
  const [d] = await q(`select id from assignments where ack = 'declined'`); await goto(admin, '#/admin/a/' + d.id);
  await admin.locator('.facts', { hasText: '<img src=x onerror=alert(1)> ظرف' }).waitFor(); assert.equal(await admin.locator('.sheet img').count(), 0, 'النص لا يتحول إلى كود');
  await admin.getByRole('button', { name: 'تغيير البديل' }).click(); await admin.locator('.cand').first().click(); await admin.waitForFunction(() => !document.querySelector('button.cell.declined') && !document.querySelector('dialog[open]'));
});
test('زر الرجوع يغلق النافذة ولا يخرج من الصفحة', async () => {
  await admin.locator('button.cell.wait').first().click(); await admin.locator('dialog[open]').waitFor(); await admin.goBack(); await admin.waitForFunction(() => !document.querySelector('dialog[open]')); assert.ok(await admin.locator('.board').isVisible());
});
test('طلب غياب من المعلم يصل فورًا، واعتماده يسجّل الغياب', async () => {
  await goto(sub, '#/my/absence'); const day = await sub.evaluate(() => { const d = new Date(Date.now() + 9 * 864e5); while (d.getDay() > 4) d.setDate(d.getDate() + 1); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); });
  await sub.getByLabel('اليوم', { exact: true }).fill(day); await sub.getByRole('button', { name: 'إرسال الطلب' }).click(); await sub.getByText('أُرسل الطلب إلى مسؤول الاحتياط').waitFor();
  await goto(admin, '#/admin/absences?req=1'); await admin.getByRole('button', { name: 'اعتماد', exact: true }).click(); await admin.getByText('اعتُمد الطلب وسُجّل الغياب').waitFor();
  await sub.locator('.tag.ok', { hasText: 'معتمد' }).waitFor(); assert.equal((await q('select id from absences where date = $1', [day])).length, 1);
});
test('إسناد حصة إلى إداري، وإلغاء الغياب بكل تكليفاته', async () => {
  await goto(admin, '#/admin'); await admin.locator('button.cell').first().click(); await admin.getByRole('button', { name: 'تغيير البديل' }).click(); await admin.getByRole('radio', { name: 'إداري' }).click(); await admin.getByLabel('اسم الإداري').fill('الأخصائي الاجتماعي'); await admin.getByRole('button', { name: 'إسناد الحصة' }).click(); await admin.waitForFunction(() => !document.querySelector('dialog[open]'));
  assert.equal((await q(`select id from assignments where "staffName" is not null and status = 'active'`)).length, 1);
  await admin.getByRole('button', { name: /إلغاء غياب/ }).first().click(); await admin.getByRole('button', { name: 'إلغاء الغياب', exact: true }).click(); await admin.waitForFunction(() => document.querySelectorAll('.abs').length === 1);
});
test('تحديث الجدول من ملف Excel: مراجعة ثم تفعيل', async () => {
  const rows = teachers.map((t) => ({ ...t, schedule: { ...t.schedule } })); const k = Object.keys(rows[0].schedule)[0]; rows[0].schedule[k] = 'خطأ';
  const buf = Buffer.from(await writeXlsx([sheetOf(rows)]).arrayBuffer());
  await goto(admin, '#/admin/timetable/import'); await admin.locator('input[type=file]').setInputFiles({ name: 'جدول.xlsx', mimeType: 'application/octet-stream', buffer: buf });
  await admin.getByText('يجب تصحيحها قبل التفعيل').waitFor(); assert.ok(await admin.getByRole('button', { name: 'تفعيل الجدول' }).isDisabled());
  await admin.getByText(/قيمة غير مفهومة/).first().click(); await admin.locator('.tt input.bad').fill(''); await admin.getByRole('button', { name: 'تم', exact: true }).click(); await admin.getByRole('button', { name: 'تفعيل الجدول' }).click(); await admin.getByRole('button', { name: 'تفعيل', exact: true }).click();
  await admin.getByRole('heading', { name: 'الجدول المدرسي' }).waitFor(); assert.equal((await q('select schedule from teachers where "sourceId" = $1', ['T01']))[0].schedule[k], undefined);
});
test('ملف غير مفهوم يعطي رسالة واضحة ولا يعطل الصفحة', async () => {
  await goto(admin, '#/admin/timetable/import'); await admin.locator('input[type=file]').setInputFiles({ name: 'x.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('not a zip') }); await admin.getByText(/تعذرت قراءة الملف/).waitFor();
});
test('التقارير وتنزيل Excel، والطباعة', async () => {
  await goto(admin, '#/admin/reports'); await admin.getByRole('radio', { name: 'العام الدراسي' }).click(); await admin.getByText('عدل التوزيع').waitFor();
  const [d] = await Promise.all([admin.waitForEvent('download'), admin.getByRole('button', { name: 'تنزيل Excel' }).click()]); assert.match(d.suggestedFilename(), /\.xlsx$/); assert.ok(fs.statSync(await d.path()).size > 3000);
});
test('انتهاء صلاحية الجلسة يُجدَّد بصمت', async () => {
  await admin.evaluate(() => { const x = JSON.parse(localStorage.getItem('zbm.session')); x.expires_at = Date.now() - 1000; x.access_token = 'expired.token.x'; localStorage.setItem('zbm.session', JSON.stringify(x)); });
  await goto(admin, '#/admin/log'); await admin.locator('.rows .item').first().waitFor(); assert.ok(await admin.evaluate(() => JSON.parse(localStorage.getItem('zbm.session')).expires_at > Date.now()));
});
test('بلا اتصال: يفتح من المحفوظ ويعرض آخر بيانات، والحفظ يشرح السبب', async () => {
  await admin.goto(s.url + '/'); await admin.evaluate(() => navigator.serviceWorker.ready); await admin.waitForTimeout(800); await admin.reload(); await admin.locator('.week').waitFor(); await admin.waitForTimeout(600);
  s.state.offline = true; await admin.context().setOffline(true); await admin.reload(); await admin.locator('.week').waitFor(); await admin.getByText(/غير متصل/).waitFor();
  await goto(admin, '#/admin/teachers'); await admin.locator('.rows .item').first().waitFor(); assert.ok((await admin.locator('.rows .item').count()) > 40, 'الصفحات الأخرى تعمل أيضًا');
  await goto(admin, '#/admin'); await admin.getByRole('button', { name: 'تسجيل غياب' }).first().click(); await admin.locator('.sheet .item').first().click(); await admin.locator('.sheet-foot .btn').click(); await admin.getByText(/لا يوجد اتصال بالإنترنت/).first().waitFor();
  s.state.offline = false; await admin.context().setOffline(false); await admin.waitForFunction(() => !document.querySelector('.net')); await admin.keyboard.press('Escape');
});
test('نسخة جديدة: يظهر زر التحديث ويعمل، وتُحذف النسخة القديمة وحدها', async () => {
  await admin.evaluate(() => caches.open('other-site-1')); await build({ out: '.e2e', api: s.url, key: ANON, quiet: true, stamp: '-next' });
  await admin.evaluate(() => navigator.serviceWorker.ready.then((r) => r.update())); await admin.getByText('نسخة أحدث من التطبيق جاهزة.').waitFor();
  await Promise.all([admin.waitForEvent('load'), admin.getByRole('button', { name: 'تحديث', exact: true }).click()]); await admin.locator('.week').waitFor(); await admin.waitForTimeout(400);
  const k = await admin.evaluate(() => caches.keys()); assert.ok(k.includes('other-site-1'), 'نسخ المواقع الأخرى لا تُمس'); assert.deepEqual(k.filter((x) => x.startsWith('ihtiyat-')).map((x) => x.endsWith('-next')), [true]);
});
test('ورقة الطباعة تحتوي الكشف وحده', async () => {
  await goto(admin, '#/admin'); await admin.getByRole('button', { name: 'الأسبوع التالي' }).click(); await admin.locator('.board').waitFor(); await admin.emulateMedia({ media: 'print' }); assert.ok(await admin.locator('.print-only table').isVisible()); assert.equal(await admin.locator('.week').isVisible(), false); assert.equal(await admin.locator('.board').isVisible(), false); assert.equal(await admin.locator('.tabs').isVisible(), false); await admin.emulateMedia({ media: 'screen' });
});
test('أول دخول للمسؤول برمز أولي يُلزم بتغييره', async () => {
  const p = await open(); await login(p, '900102'); await p.getByRole('heading', { name: 'اختر رمزًا سريًا خاصًا بك' }).waitFor(); assert.equal(await p.getByRole('button', { name: 'لاحقًا' }).count(), 0);
  await p.getByLabel('الرمز الجديد', { exact: true }).fill('12345678'); await p.getByLabel('أعد كتابة الرمز الجديد', { exact: true }).fill('12345678'); await p.getByRole('button', { name: 'حفظ الرمز الجديد' }).click(); await p.getByText(/سهل التخمين/).waitFor();
  await p.getByLabel('الرمز الجديد', { exact: true }).fill('nakhla-2745'); await p.getByLabel('أعد كتابة الرمز الجديد', { exact: true }).fill('nakhla-2745'); await p.getByRole('button', { name: 'حفظ الرمز الجديد' }).click(); await p.getByText('تغيّر الرمز السري').waitFor(); await p.reload(); await p.locator('.week').waitFor(); assert.equal(await p.locator('dialog[open]').count(), 0); await p.context().close();
});
test('الأسماء الخبيثة تظهر نصًا في كل الشاشات', async () => {
  const x = '"><script>window.hacked=1</script><img src=x onerror=window.hacked=1>'; await q('update teachers set name = $1 where id = $2', [x, teachers[20].id]); await q('update absences set "teacherName" = $1', [x]);
  for (const h of ['/admin', '/admin/teachers', '/admin/teachers/' + teachers[20].id, '/admin/timetable', '/admin/absences', '/admin/reports', '/admin/follow']) { await goto(admin, '#' + h); await admin.waitForTimeout(400); assert.equal(await admin.evaluate(() => window.hacked), undefined, h); }
  await q('update teachers set name = $1 where id = $2', [teachers[20].name, teachers[20].id]); await q('update absences set "teacherName" = $1', [teachers[20].name]);
});
const ADMIN = ['/admin', '/admin/absences', '/admin/follow', '/admin/teachers', '/admin/teachers/ID', '/admin/accounts', '/admin/timetable', '/admin/timetable/import', '/admin/reports', '/admin/settings', '/admin/admins', '/admin/backup', '/admin/log', '/more', '/account', '/notifications'], TEACHER = ['/my', '/my/table', '/my/absence', '/account', '/notifications'];
test('كل الشاشات بلا تمرير أفقي من 320 إلى 1440', async () => {
  for (const [p, list] of [[admin, ADMIN], [sub, TEACHER]]) for (const [w, h] of [[320, 640], [360, 740], [430, 932], [768, 1024], [1440, 900]]) {
    await p.setViewportSize({ width: w, height: h });
    for (const r of list) { await goto(p, '#' + r.replace('ID', teachers[3].id)); await p.waitForTimeout(120); const o = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); assert.ok(o <= 0, `${r} على ${w}: ${o}`); }
  }
  await admin.setViewportSize({ width: 390, height: 844 }); await sub.setViewportSize({ width: 390, height: 844 });
});
test('إمكانية الوصول: لا مخالفات في الفاتح والداكن (axe)', async () => {
  const axe = fs.readFileSync('node_modules/axe-core/axe.min.js', 'utf8'), out = [];
  for (const [emp, list] of [['900100', ADMIN], ['910003', TEACHER]]) {
    const p = await open({ bypassCSP: true, serviceWorkers: 'block' }); await login(p, emp); await p.locator('.tabs').waitFor(); await later(p); await p.evaluate(axe);
    for (const scheme of ['light', 'dark']) { await p.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' }); for (const r of list) { await goto(p, '#' + r.replace('ID', teachers[3].id)); await p.waitForTimeout(500); const v = await p.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] }).then((x) => x.violations.map((y) => `${y.id}: ${y.nodes.slice(0, 2).map((n) => n.target + ' ' + (n.any[0]?.message || '')).join(' | ')}`))); if (v.length) out.push(`${scheme} ${r}\n  ` + v.join('\n  ')); } }
    await p.context().close();
  }
  assert.equal(out.join('\n'), '');
});
test('الخروج يمسح بيانات الجهاز ويعود إلى الدخول', async () => {
  await goto(admin, '#/account'); await admin.getByRole('button', { name: 'تسجيل الخروج' }).click(); await admin.getByRole('dialog').getByRole('button', { name: 'تسجيل الخروج' }).click(); await admin.getByLabel('الرقم الوظيفي').waitFor();
  assert.deepEqual(await admin.evaluate(() => Object.keys(localStorage).filter((k) => /session|cache/.test(k))), []);
});
test('لا أخطاء في المتصفح ولا مخالفات لسياسة الأمان طوال الاختبار', () => assert.deepEqual(bad, []));
