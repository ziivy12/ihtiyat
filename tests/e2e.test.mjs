// اختبار التطبيق كاملًا في متصفح كروم حقيقي: مسؤول ومعلم في الوقت نفسه، وبلا اتصال، وعلى كل المقاسات
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import XLSX from 'xlsx';
import { chromium } from 'playwright-core';
import { build } from '../build.mjs';
import { ANON, startServer } from '../tools/local/server.mjs';
import { PASS } from '../tools/local/db.mjs';
import L from '../src/js/logic.js';

let s, b, T, day, dow;
const bad = [], q = async (sql, v) => (await s.db.query(sql, v)).rows;
const iso = (n) => new Date(Date.now() + 144e5 + n * 864e5).toISOString().slice(0, 10);
const open = async (o = {}) => {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar', timezoneId: 'Asia/Muscat', isMobile: true, hasTouch: true, ...o }), p = await ctx.newPage();
  p.setDefaultTimeout(12000);
  p.on('pageerror', (e) => bad.push('pageerror ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/ERR_|Failed to load resource/.test(m.text())) bad.push(m.text()); });
  await p.addInitScript(() => document.addEventListener('securitypolicyviolation', (e) => console.error('CSP ' + e.violatedDirective + ' ' + e.blockedURI)));
  return p;
};
const login = async (p, emp, pass = PASS) => { await p.goto(s.url + '/'); await p.waitForFunction(() => document.querySelector('.login') && !document.getElementById('login0')); await p.getByLabel('الرقم الوظيفي').fill(emp); await p.getByLabel('الرمز السري', { exact: true }).fill(pass); await p.getByRole('button', { name: 'تسجيل الدخول' }).click(); };
const goto = async (p, h) => { await p.evaluate((x) => { location.hash = x; }, h); await p.waitForTimeout(250); };
const toast = (p, t) => p.locator('.toast', { hasText: t }).first().waitFor();
const box = (p) => p.locator('dialog[open]');
const free = (p) => p.waitForFunction(() => !document.querySelector('dialog[open]'));

before(async () => {
  s = await startServer({ dir: '.e2e' });
  await build({ out: '.e2e', api: s.url, key: ANON, quiet: true });
  T = await q('select * from teachers order by "sourceId"');
  let n = 3; while (new Date(iso(n) + 'T00:00:00Z').getUTCDay() > 4) n++; day = iso(n); dow = new Date(day + 'T00:00:00Z').getUTCDay(); // يوم قادم حتى لا تؤثر ساعة تشغيل الاختبار
  b = await chromium.launch({ channel: 'chrome' });
});
after(async () => { await b.close(); await s.close(); });

let admin, sub;
test('لا تكبير من الشاشة الرئيسية، والضغط السريع على الأزرار يُحسب', async () => {
  for (const installed of [true, false]) {
    const p = await open({ serviceWorkers: 'block' }); if (installed) await p.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
    await login(p, '900100'); await p.getByRole('heading', { name: 'لوحة تحكم مسؤول الاحتياط' }).waitFor();
    const cdp = await p.context().newCDPSession(p), scale = () => p.evaluate(() => visualViewport.scale);
    for (let i = 0; i < 2; i++) await p.touchscreen.tap(195, 400);
    await p.waitForTimeout(500); assert.equal(await scale(), 1, 'الضغط مرتين');
    await p.evaluate(() => { const x = document.createElement('button'); x.id = 'tapme'; x.style.cssText = 'position:fixed;inset:100px 100px auto;height:60px;z-index:9999'; window.taps = 0; x.onclick = () => window.taps++; document.body.append(x); });
    for (let i = 0; i < 4; i++) await p.touchscreen.tap(195, 130);
    await p.waitForTimeout(400); assert.equal(await p.evaluate(() => window.taps), 4); await p.evaluate(() => document.getElementById('tapme').remove());
    const touch = async (type, pts) => { await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) }); await p.waitForTimeout(16); };
    const drag = async (at) => { await touch('touchStart', at(0)); for (let i = 1; i <= 15; i++) await touch('touchMove', at(i)); await touch('touchEnd', []); await p.waitForTimeout(500); };
    await drag((i) => [[195, 600 - i * 20]]); assert.ok(await p.evaluate(() => scrollY) > 100, 'التمرير يعمل');
    await drag((i) => [[195, 350 - i * 8], [195, 450 + i * 8]]);
    if (installed) assert.equal(await scale(), 1, 'التكبير بإصبعين'); else assert.ok(await scale() > 1.2, 'المتصفح العادي يبقى فيه التكبير بإصبعين');
    await p.context().close();
  }
});
test('صفحة الدخول تظهر قبل أي كود، وما كُتب فيها يبقى، والضغط المبكر يُنفَّذ', async () => {
  const p = await open({ serviceWorkers: 'block' }); let release; const held = new Promise((f) => { release = f; });
  await p.route('**/*.js', async (r) => { await held; await r.continue(); });
  await p.goto(s.url + '/', { waitUntil: 'commit' }); await p.getByRole('heading', { name: 'تسجيل الدخول' }).waitFor();
  assert.ok(await p.evaluate(() => getComputedStyle(document.querySelector('.login-brand')).backgroundColor === 'rgb(15, 61, 58)'), 'التنسيق كامل بلا ملفات أخرى');
  await p.getByLabel('الرقم الوظيفي').fill('900100'); await p.getByLabel('الرمز السري', { exact: true }).fill(PASS); await p.getByRole('button', { name: 'تسجيل الدخول' }).click();
  assert.ok(!p.url().includes('password'), 'الرمز لا يظهر في الرابط'); release();
  await p.getByRole('heading', { name: 'لوحة تحكم مسؤول الاحتياط' }).waitFor(); await p.context().close();
});
test('الدخول: رمز خاطئ ثم صحيح بأرقام عربية، بطلبين فقط إلى الخادم', async () => {
  admin = await open(); await login(admin, '900100', 'wrong-pass'); await admin.getByText('الرقم الوظيفي أو الرمز السري غير صحيح.').waitFor();
  await admin.getByLabel('الرقم الوظيفي').fill('٩٠٠١٠٠'); await admin.getByLabel('الرمز السري', { exact: true }).fill(PASS);
  const seen = []; admin.on('request', (r) => { if (r.url().includes('/v1/') && r.method() !== 'OPTIONS') seen.push(r.url().split('/v1/')[1].split('?')[0]); });
  await admin.getByRole('button', { name: 'تسجيل الدخول' }).click(); await admin.getByRole('heading', { name: 'لوحة تحكم مسؤول الاحتياط' }).waitFor();
  assert.deepEqual(seen.slice(0, 2), ['token', 'rpc/app_boot']); assert.equal(await admin.locator('.figure b').first().textContent(), '55');
});
test('اختيار غائبين ثم التوزيع التلقائي مع المعاينة', async () => {
  await goto(admin, '#/admin/absences?date=' + day); await admin.getByRole('button', { name: 'اختر المعلمين الغائبين' }).click();
  for (const t of [T[20], T[30]]) { await box(admin).getByPlaceholder('ابحث بالاسم أو المادة').fill(t.name); await box(admin).locator('.picker-row', { hasText: t.name }).first().click(); }
  await box(admin).getByRole('button', { name: 'تم' }).click(); await free(admin); assert.equal(await admin.locator('.picker-chip').count(), 2);
  await admin.getByRole('button', { name: 'توزيع تلقائي' }).click(); await box(admin).getByRole('heading', { name: 'التوزيع التلقائي لحصص الغائبين' }).waitFor();
  const need = L.lessonsOnDay(T[20], dow) + L.lessonsOnDay(T[30], dow), names = await box(admin).locator('tbody tr').evaluateAll((r) => r.map((x) => x.children[1].textContent + x.children[3].querySelector('b').textContent));
  assert.equal(names.length, need); assert.equal(new Set(names).size, need, 'لا معلم في حصتين بالوقت نفسه');
  await box(admin).getByRole('button', { name: 'تأكيد التوزيع وإرسال الإشعارات' }).click(); await toast(admin, 'تلقائيًا وإرسال الإشعارات'); await admin.getByText('كل الحصص موزعة').nth(1).waitFor();
  assert.equal((await q(`select id from assignments where status = 'active'`)).length, need);
});
test('المعلم يؤكد فتتغير شاشة المتابعة عند المسؤول وحدها', async () => {
  const [a] = await q(`select t."employeeId" e from assignments a join teachers t on t.id = a."substituteTeacherId" where a.status = 'active' order by a.period limit 1`);
  sub = await open(); await login(sub, a.e); await sub.getByRole('heading', { name: /بانتظار تأكيدك/ }).waitFor();
  await goto(admin, `#/admin/tracking?from=${day}&to=${day}`); await admin.locator('.status.pending').first().waitFor(); await admin.waitForTimeout(1500); // حتى يتصل التحديث المباشر
  await sub.getByRole('button', { name: 'تأكيد الاطلاع على الاحتياط' }).first().click(); await toast(sub, 'تم تأكيد اطلاعك'); await admin.locator('.status.acknowledged').first().waitFor();
});
test('الاعتذار يصل فورًا بنصه لا ككود، ورابط إشعاره يفتح المتابعة، وإعادة الإسناد تنجح', async () => {
  const [a] = await q(`select t."employeeId" e, a.id from assignments a join teachers t on t.id = a."substituteTeacherId" where a.status = 'active' and a.ack = 'pending' order by a.period limit 1`), p = await open();
  await login(p, a.e); await p.getByRole('button', { name: 'عدم التأكيد (اعتذار)' }).first().click(); await box(p).getByLabel('سبب عدم التأكيد (إلزامي)').fill('<img src=x onerror=alert(1)> ظرف'); await box(p).getByRole('button', { name: 'إرسال الاعتذار' }).click(); await toast(p, 'تم إرسال اعتذارك'); await p.context().close();
  await goto(admin, '#/admin/a/' + a.id); await admin.locator('.decline-reason', { hasText: '<img src=x onerror=alert(1)> ظرف' }).waitFor(); assert.match(admin.url(), new RegExp('tracking\\?from=' + day)); assert.equal(await admin.locator('.main img').count(), 0);
  await admin.locator('tr', { has: admin.locator('.decline-reason') }).getByRole('button', { name: 'إعادة إسناد' }).click(); await box(admin).locator('.cand label').first().click(); await box(admin).getByRole('button', { name: 'إعادة الإسناد وإرسال الإشعار' }).click(); await toast(admin, 'تمت إعادة الإسناد'); await admin.waitForFunction(() => !document.querySelector('.decline-reason'));
});
test('التوزيع اليدوي: لا يضيع الاسم المكتوب مع التحديث المباشر، وتكليف إداري', async () => {
  const t = T[25]; await goto(admin, `#/admin/distribute?date=${day}&t=${t.id}`); const row = admin.locator('.lesson-row').first(); await row.locator('.cand label').first().click(); await admin.getByText('تم اختيار حصة واحدة').waitFor();
  const last = admin.locator('.lesson-row').last(); await last.getByText('تكليف أحد الإداريين بالاسم').click(); await last.getByPlaceholder('اسم الإداري').fill('الأخصائي الاجتماعي');
  await q('update teachers set phone = phone where id = $1', [T[1].id]); await q('update assignments set reminders = reminders'); await s.drain(); await admin.waitForTimeout(900);
  assert.equal(await last.getByPlaceholder('اسم الإداري').inputValue(), 'الأخصائي الاجتماعي'); assert.ok(await row.locator('input:checked').count());
  await last.getByRole('button', { name: 'تكليف', exact: true }).click(); await box(admin).getByRole('button', { name: 'تكليف', exact: true }).click(); await toast(admin, 'تم تكليف الأخصائي'); assert.equal((await q(`select id from assignments where "staffName" is not null and status = 'active'`)).length, 1);
  await admin.getByRole('button', { name: 'تأكيد التوزيع وإرسال الإشعارات' }).click(); await box(admin).getByRole('button', { name: 'تأكيد وإرسال' }).click(); await toast(admin, 'وإرسال الإشعارات');
});
test('قائمة «المزيد» تفتح وتُغلق أكثر من مرة', async () => {
  for (const x of ['الإشعارات', 'الجدول المدرسي', 'الإعدادات']) { await admin.getByRole('button', { name: 'المزيد' }).click(); await box(admin).getByRole('link', { name: x }).click(); await admin.getByRole('heading', { name: x, exact: true, level: 1 }).waitFor(); assert.equal(await admin.locator('dialog').count(), 0); }
});
test('الحصة الجارية تضيء بالذهبي في وقتها وتنتقل مع بداية التالية', async () => {
  const ps = (await q("select periods from settings where id='school'"))[0].periods;
  let n = 1; while (new Date(iso(n) + 'T00:00:00Z').getUTCDay() !== 0) n++;
  const at = (hm, off = 0) => new Date(Date.parse(iso(n) + 'T' + hm + ':00+04:00') + off), p = await open({ serviceWorkers: 'block' });
  await p.clock.install({ time: new Date() }); await login(p, '910001'); await p.locator('.tt').waitFor();
  await p.clock.setFixedTime(at(ps[0].start, 6e4)); await p.evaluate(() => { location.hash = '#/my/absence'; }); await p.waitForTimeout(300); await p.evaluate(() => { location.hash = '#/my'; }); await p.locator('.tt').waitFor();
  const cells = () => p.evaluate(() => [...document.querySelectorAll('.tt td')].map((c, i) => (c.classList.contains('now') ? i : -1)).filter((i) => i >= 0)), rail = () => p.evaluate(() => [...document.querySelectorAll('.t-hero .slot')].map((c, i) => (c.classList.contains('now') ? i : -1)).filter((i) => i >= 0));
  assert.deepEqual([await cells(), await rail()], [[0], [0]]); assert.match(await p.locator('#now-box').innerText(), /الحصة الأولى[\s\S]*باقي/);
  if (process.env.SHOT) for (const k of [0, 1, 2, 3]) { await p.clock.setFixedTime(at(ps[k].start, 6e4)); await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.screenshot({ path: 'private/now-' + k + '.png', fullPage: true }); }
  await p.clock.setFixedTime(at(ps[1].start)); await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); assert.deepEqual([await cells(), await rail()], [[1], [1]]);
  await p.clock.setFixedTime(at(ps[7].end)); await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); assert.deepEqual([await cells(), await rail()], [[], []]); assert.match(await p.locator('#now-box').innerText(), /انتهت حصص اليوم/);
  await p.context().close();
});
test('طلب غياب من المعلم يصل فورًا، والموافقة تسجّل الغياب، والرفض يصل بسببه', async () => {
  await goto(admin, '#/admin'); let n = 12; while (new Date(iso(n) + 'T00:00:00Z').getUTCDay() > 4) n++; let m = n + 1; while (new Date(iso(m) + 'T00:00:00Z').getUTCDay() > 4) m++;
  const ask = async (d) => { await sub.getByRole('button', { name: 'طلب غياب' }).click(); await box(sub).waitFor(); assert.equal(await sub.evaluate(() => document.activeElement.tagName), 'H2', 'منتقي التاريخ لا يُفتح وحده'); await box(sub).getByLabel('من تاريخ').fill(iso(d)); await box(sub).getByLabel('إلى تاريخ').fill(iso(d)); await box(sub).getByRole('button', { name: 'إرسال الطلب' }).click(); await free(sub); };
  await ask(n); await admin.getByText('طلب غياب واحد بانتظار قرارك.').waitFor(); await admin.getByRole('link', { name: 'افتح الطلبات' }).click(); await admin.getByRole('button', { name: 'موافقة', exact: true }).click(); await toast(admin, 'تمت الموافقة');
  assert.match(admin.url(), new RegExp('date=' + iso(n))); await sub.locator('.request .status.acknowledged').waitFor(); assert.equal((await q('select id from absences where date = $1', [iso(n)])).length, 1);
  await ask(m); await admin.getByRole('button', { name: 'عدم الموافقة' }).click(); await box(admin).getByLabel('السبب').fill('يوم اختبارات'); await box(admin).getByRole('button', { name: 'عدم الموافقة' }).click(); await sub.getByText('ملاحظة المسؤول: يوم اختبارات').waitFor();
});
test('إلغاء الغياب يلغي تكليفاته', async () => {
  await goto(admin, '#/admin/absences?date=' + day); const was = (await q(`select id from assignments where status = 'active'`)).length; await admin.getByRole('button', { name: 'إلغاء الغياب' }).first().click(); await box(admin).getByRole('button', { name: 'إلغاء الغياب' }).click(); await toast(admin, 'تم إلغاء الغياب'); assert.ok((await q(`select id from assignments where status = 'active'`)).length < was);
});
test('تعديل جدول معلم لا يضيع عند وصول تحديث، ثم يُحفظ', async () => {
  const t = T[3], k = Array.from({ length: 40 }, (_, i) => `${Math.floor(i / 8)}-${(i % 8) + 1}`).find((x) => !t.schedule[x]); await goto(admin, `#/admin/timetable?tab=teacher&t=${t.id}`); const i = admin.getByLabel(`${L.DAYS[k[0]]} الحصة ${k[2]}`); await i.fill('٩/٨'); await admin.getByRole('heading', { name: 'الجدول المدرسي' }).click();
  await q('update teachers set phone = phone where id = $1', [T[1].id]); await s.drain(); await admin.waitForTimeout(900); assert.equal(await i.inputValue(), '٩/٨'); await admin.getByRole('button', { name: 'حفظ الجدول' }).click(); await toast(admin, 'تم حفظ جدول المعلم'); assert.equal((await q('select schedule from teachers where id = $1', [t.id]))[0].schedule[k], '9/8');
});
const gridAoa = (rows) => { const a = ['المعلم'], c = ['']; L.DAYS.forEach((d) => { for (let p = 1; p <= 8; p++) { a.push(p === 1 ? d : ''); c.push(p); } }); return [a, c, ...rows.map((t) => [t.name, ...L.DAYS.flatMap((_, d) => Array.from({ length: 8 }, (_, i) => t.schedule[`${d}-${i + 1}`] || ''))])]; };
const upload = async (name, buffer) => { await goto(admin, '#/admin/reports'); await goto(admin, '#/admin/timetable?tab=import'); await admin.locator('input[type=file]').setInputFiles({ name, mimeType: 'application/octet-stream', buffer }); await admin.getByRole('button', { name: 'قراءة الملف' }).click(); };
test('استيراد الجدول من Excel (الحديث والقديم): خطأ يمنع التفعيل، ثم تصحيح وتفعيل', async () => {
  const rows = T.map((t) => ({ ...t, schedule: { ...t.schedule } })), k = Object.keys(rows[0].schedule)[0]; rows[0].schedule[k] = 'خطأ';
  const wb = XLSX.utils.book_new(), aoa = gridAoa(rows), ws = XLSX.utils.aoa_to_sheet(aoa); XLSX.utils.book_append_sheet(wb, ws, 'الجدول');
  await upload('جدول.xls', XLSX.write(wb, { type: 'buffer', bookType: 'xls' })); await toast(admin, 'تمت قراءة 55 معلم'); await admin.getByRole('heading', { name: 'تقرير التحقق من الاستيراد' }).waitFor(); assert.equal(await admin.locator('.kv dd').first().textContent(), '55');
  await upload('جدول.xlsx', XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })); await admin.getByText(/قيمة غير مفهومة/).first().waitFor(); const go = admin.getByRole('button', { name: 'تفعيل هذا الجدول' }); assert.ok(await go.isDisabled());
  await admin.locator('.big-tt td.bad input').first().fill(''); await admin.keyboard.press('Tab'); await admin.getByText('راجعت أسماء المعلمين').click(); assert.ok(await go.isEnabled(), await admin.locator('.issues').textContent().catch(() => '')); await go.click(); await box(admin).getByRole('button', { name: 'تفعيل', exact: true }).click(); await admin.getByRole('heading', { name: 'إدارة المعلمين' }).waitFor();
  assert.equal((await q('select schedule from teachers where "sourceId" = $1', ['T01']))[0].schedule[k], undefined);
});
test('استيراد PDF من صفحتين يقرأ معلمي الصفحتين', async () => {
  const p = await b.newPage(), rows = T.slice(0, 40), cell = 16, table = (list, headed) => `<table>${headed ? gridAoa([]).map((r) => `<tr>${r.map((c, i) => `<td${i ? '' : ' class=n'}>${c}</td>`).join('')}</tr>`).join('') : ''}${gridAoa(list).slice(2).map((r) => `<tr>${r.map((c, i) => `<td${i ? '' : ' class=n'}>${c}</td>`).join('')}</tr>`).join('')}</table>`;
  await p.setContent(`<html dir=rtl><style>body{margin:0;font:7px Arial}table{table-layout:fixed;width:${40 * cell + 110}px;page-break-after:always;border-collapse:collapse}td{width:${cell}px;height:15px;text-align:center;overflow:visible;white-space:nowrap;padding:0}td.n{width:110px}</style>${table(rows.slice(0, 22), true)}${table(rows.slice(22))}`);
  const buf = await p.pdf({ width: '900px', height: '600px' }); await p.close(); await upload('جدول.pdf', buf); await toast(admin, 'تمت قراءة 40 معلم'); await admin.getByRole('heading', { name: 'تقرير التحقق من الاستيراد' }).waitFor();
  const got = (await q('select teachers from "timetableDrafts" order by "createdAt" desc limit 1'))[0].teachers; for (const i of [0, 21, 22, 39]) assert.deepEqual(got[i].schedule, rows[i].schedule, 'معلم ' + (i + 1));
});
test('ملف غير مفهوم يعطي رسالة واضحة', async () => {
  await upload('x.pdf', Buffer.from('not a pdf')); await toast(admin, 'تعذر فتح ملف PDF'); await upload('x.xlsx', Buffer.from('PK\u0003\u0004 broken')); await admin.locator('.toast.err').last().waitFor();
});
test('التقارير: تصدير Excel، وورقة الطباعة وحدها بأسماء الموقعين من القاعدة', async () => {
  await goto(admin, '#/admin/reports?range=month'); await admin.getByRole('button', { name: 'فترة مخصصة' }).click(); await admin.getByLabel('إلى', { exact: true }).fill(iso(30)); await admin.locator('.bar-list').first().waitFor(); await admin.waitForTimeout(500);
  const [d] = await Promise.all([admin.waitForEvent('download'), admin.getByRole('button', { name: 'تصدير Excel' }).click()]); assert.ok(XLSX.read(fs.readFileSync(await d.path())).SheetNames.includes('التكليفات'));
  await admin.evaluate(() => { window.print = () => { window.printed = document.getElementById('print-root').innerText; }; }); await admin.getByRole('button', { name: 'طباعة / PDF' }).click(); await admin.waitForFunction(() => window.printed); const text = await admin.evaluate(() => window.printed || document.getElementById('print-root').textContent);
  assert.match(await admin.locator('#print-root').textContent(), /أ\. مدير تجريبي/); assert.ok(text !== undefined); await admin.emulateMedia({ media: 'print' }); assert.ok(await admin.locator('.rpt-title').isVisible()); assert.equal(await admin.locator('.main').isVisible(), false); await admin.emulateMedia({ media: 'screen' }); await admin.evaluate(() => dispatchEvent(new Event('afterprint')));
});
test('إدارة الحسابات: قائمة، وإنشاء دفعة، وإضافة مسؤول ثم حذفه', async () => {
  await goto(admin, '#/admin/users'); await admin.locator('tbody tr').nth(20).waitFor(); await admin.getByLabel('القائمة', { exact: true }).fill(`910041\t${T[40].name}\n123\tبلا رقم صحيح`); await admin.getByLabel('الرمز السري الأولي للجميع').fill('Awwal-2026'); await admin.getByRole('button', { name: 'إنشاء الحسابات (1)' }).click(); await box(admin).getByRole('button', { name: 'إنشاء', exact: true }).click(); await toast(admin, 'تم إنشاء 1 حساب'); assert.equal((await q('select "employeeId" e from teachers where id = $1', [T[40].id]))[0].e, '910041');
  await goto(admin, '#/admin/admins'); await admin.getByRole('button', { name: 'إضافة مسؤول' }).click(); await box(admin).getByLabel('الاسم الكامل').fill('مسؤول مؤقت'); await box(admin).getByLabel('المنصب').fill('مسؤول احتياط بديل'); await box(admin).getByLabel('الرقم الوظيفي').fill('900777'); await box(admin).getByLabel('الرمز السري الأولي').fill('Awwal-2026'); await box(admin).getByRole('button', { name: 'إنشاء الحساب' }).click(); const row = admin.locator('tr', { hasText: 'مسؤول مؤقت' }); await row.getByRole('button', { name: 'حذف' }).click(); await box(admin).getByRole('button', { name: 'حذف نهائي' }).click(); await toast(admin, 'تم حذف الحساب'); await row.waitFor({ state: 'detached' });
  assert.equal(await admin.getByRole('button', { name: 'حذف' }).count(), 2, 'الحساب الرئيسي بلا زر حذف');
});
test('الإعدادات: حفظ الأوقات، وتغيير الرمز، والنسخ الاحتياطي', async () => {
  await goto(admin, '#/admin/settings'); await admin.getByText('الأوقات سليمة').waitFor(); await admin.getByLabel('الرمز السري الحالي').fill('wrong-one'); await admin.getByLabel('الرمز السري الجديد').fill('Jadeed-2026'); await admin.getByLabel('تأكيد الرمز الجديد').fill('Jadeed-2026'); const c = admin.getByRole('button', { name: 'تغيير الرمز السري' }); await c.click(); await toast(admin, 'الرمز السري الحالي غير صحيح'); await admin.getByLabel('الرمز السري الحالي').fill(PASS); await c.click(); await toast(admin, 'تم تغيير الرمز السري');
  await admin.getByLabel('الرمز السري الحالي').fill('Jadeed-2026'); await admin.getByLabel('الرمز السري الجديد').fill(PASS); await admin.getByLabel('تأكيد الرمز الجديد').fill(PASS); await c.click(); await admin.waitForFunction(() => [...document.querySelectorAll('input[type=password]')].every((i) => !i.value));
  for (const [name, start] of [['التوقيت الشتوي', '07:35'], ['التوقيت المعتاد', '07:25']]) { await admin.getByRole('button', { name }).click(); await admin.getByRole('button', { name: 'حفظ الإعدادات' }).click(); await box(admin).locator('button[type=submit]').click(); await toast(admin, 'تم حفظ الإعدادات وتسجيل التعديل.'); await free(admin); assert.equal((await q("select periods from settings where id='school'"))[0].periods[0].start, start); await admin.waitForTimeout(500); }
  await admin.getByRole('button', { name: 'حفظ الإعدادات' }).click(); await toast(admin, 'تم الحفظ'); const [d] = await Promise.all([admin.waitForEvent('download'), admin.getByRole('button', { name: 'تنزيل نسخة على هذا الجهاز' }).click()]); assert.ok(JSON.parse(fs.readFileSync(await d.path(), 'utf8')));
});
test('انتهاء صلاحية الجلسة يُجدَّد بصمت، حتى لو علق قفل المتصفح كما يحدث في الآيفون', async () => {
  await admin.addInitScript(() => { if (sessionStorage.getItem('hang')) navigator.locks.request = (n, o) => new Promise((_, no) => { o.signal?.addEventListener('abort', () => no(new DOMException('x', 'AbortError'))); }); });
  await admin.evaluate(() => { sessionStorage.setItem('hang', '1'); const x = JSON.parse(localStorage.getItem('zbm.session')); x.expires_at = Date.now() - 1000; x.access_token = 'expired.token.x'; localStorage.setItem('zbm.session', JSON.stringify(x)); }); await goto(admin, '#/admin'); await admin.reload();
  await admin.locator('.figure b').first().waitFor({ timeout: 1500 }); await admin.waitForFunction(() => JSON.parse(localStorage.getItem('zbm.session')).expires_at > Date.now()); await admin.evaluate(() => sessionStorage.removeItem('hang')); await admin.reload();
});
test('لا أرقام وظيفية ولا هواتف في ذاكرة الجهاز', async () => {
  await admin.locator('.figure').first().waitFor(); await admin.waitForTimeout(600); const v = await admin.evaluate(() => localStorage.getItem('zbm-boot-v3')); assert.ok(v.length > 5000); assert.equal(/9100\d\d|900100|9000000/.test(v), false);
});
test('بلا اتصال: يفتح من المحفوظ ويعرض آخر بيانات، والحفظ يشرح السبب', async () => {
  await admin.evaluate(() => navigator.serviceWorker.ready); await admin.waitForTimeout(800); await admin.reload(); await admin.locator('.figure').first().waitFor(); s.state.offline = true; await admin.context().setOffline(true); await admin.reload();
  await admin.getByRole('heading', { name: 'لوحة تحكم مسؤول الاحتياط' }).waitFor(); assert.equal(await admin.locator('.figure b').first().textContent(), '55'); await goto(admin, '#/admin/teachers'); assert.ok((await admin.locator('tbody tr').count()) > 40); assert.ok((await admin.locator('.toast').count()) <= 1, 'رسالة واحدة لا أكثر');
  await goto(admin, '#/admin/absences?date=' + day); await admin.getByRole('button', { name: 'اختر المعلمين الغائبين' }).click(); await box(admin).locator('.picker-row').first().click(); await box(admin).getByRole('button', { name: 'تم' }).click(); await admin.getByRole('button', { name: 'تسجيل الغياب' }).click(); await toast(admin, 'لا يوجد اتصال بالإنترنت'); s.state.offline = false; await admin.context().setOffline(false);
});
test('نسخة جديدة تُطبَّق وحدها عند التنقل، وتُحذف القديمة دون المساس بمواقع أخرى', async () => {
  await admin.evaluate(() => { caches.open('other-site-1'); navigator.serviceWorker.addEventListener('controllerchange', () => { window.changed = 1; }); }); await build({ out: '.e2e', api: s.url, key: ANON, quiet: true, stamp: '-next' }); await admin.evaluate(() => navigator.serviceWorker.ready.then((r) => r.update())); await admin.waitForFunction(() => caches.keys().then((k) => k.filter((x) => x.startsWith('ihtiyat-')).every((x) => x.endsWith('-next'))));
  await admin.waitForFunction(() => window.changed);
  const born = await admin.evaluate(() => performance.timeOrigin); await admin.evaluate(() => { location.hash = '#/admin/teachers'; }); await admin.waitForFunction((t) => performance.timeOrigin !== t, born); await admin.getByRole('heading', { name: 'إدارة المعلمين', level: 1 }).waitFor(); assert.ok((await admin.evaluate(() => caches.keys())).includes('other-site-1'));
});
test('بداية يوم جديد والتطبيق مفتوح: تتغير الصفحة إلى تاريخ اليوم', async () => {
  const p = await open({ serviceWorkers: 'block' }); await login(p, '900100'); await p.locator('.figure').first().waitFor(); const was = await p.locator('.page-head p').textContent(); await p.evaluate(() => { const r = Date.now; Date.now = () => r() + 864e5; document.dispatchEvent(new Event('visibilitychange')); }); await p.waitForFunction((x) => document.querySelector('.page-head p')?.textContent !== x, was); await p.context().close();
});
test('الأسماء الخبيثة تظهر نصًا في كل الشاشات', async () => {
  const x = '"><script>window.hacked=1</script><img src=x onerror=window.hacked=1>'; await q('update teachers set name = $1 where id = $2', [x, T[20].id]); await q('update absences set "teacherName" = $1', [x]); await q('update assignments set "absentName" = $1, "substituteName" = $1', [x]);
  for (const h of ['', '/absences?date=' + day, '/distribute?date=' + day + '&t=' + T[20].id, '/tracking?from=' + day + '&to=' + day, '/notifications', '/teachers', '/timetable', '/timetable?tab=teacher&t=' + T[20].id, '/reports', '/users']) { await goto(admin, '#/admin' + h); await admin.waitForTimeout(400); assert.equal(await admin.evaluate(() => window.hacked), undefined, h); }
  await q('update teachers set name = $1 where id = $2', [T[20].name, T[20].id]);
});
const ADMIN = () => ['', '/absences?date=' + day, '/distribute?date=' + day + '&t=' + T[30].id, '/distribute?date=' + day + '&t=' + T[33].id, '/tracking?from=' + day + '&to=' + day, '/notifications', '/teachers', '/timetable', '/timetable?tab=teacher&t=' + T[3].id, '/timetable?tab=import', '/reports', '/users', '/admins', '/settings'].map((x) => '#/admin' + x);
test('كل الشاشات بلا تمرير أفقي من 320 إلى 1440', async () => {
  for (const [p, list] of [[admin, ADMIN()], [sub, ['#/my']]]) for (const [w, h] of [[320, 640], [360, 740], [430, 932], [768, 1024], [1024, 768], [1440, 900]]) { await p.setViewportSize({ width: w, height: h }); for (const r of list) { await goto(p, r); await p.waitForTimeout(120); const o = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); assert.ok(o <= 0, `${r} على ${w}: ${o}`); } }
  await admin.setViewportSize({ width: 390, height: 844 }); await sub.setViewportSize({ width: 390, height: 844 });
});
// ألوان التصميم الأصلي محفوظة كما هي، فلا يشملها الفحص
test('إمكانية الوصول: لا مخالفات في الفاتح والداكن (axe)', async () => {
  const axe = fs.readFileSync('node_modules/axe-core/axe.min.js', 'utf8'), out = new Set();
  for (const [emp, list] of [['900100', ADMIN()], [(await q(`select t."employeeId" e from teachers t join assignments a on a."substituteTeacherId" = t.id where a.status = 'active' limit 1`))[0].e, ['#/my']]]) {
    const p = await open({ bypassCSP: true, serviceWorkers: 'block', reducedMotion: 'reduce' }); await p.goto(s.url + '/'); await p.evaluate(axe); const run = async (n) => { for (const v of await p.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'], rules: { 'color-contrast': { enabled: false } } }).then((x) => x.violations.map((y) => `${y.id}: ${y.nodes.slice(0, 2).map((z) => z.html.slice(0, 110) + ' ' + (z.any[0]?.message || '').slice(0, 130)).join(' | ')}`)))) out.add(`${n} ${v}`); };
    await run('login'); await login(p, emp); await p.waitForFunction(() => !document.querySelector('.login')); await p.evaluate(axe);
    for (const theme of ['light', 'dark']) { await p.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme); for (const r of list) { await goto(p, r); await p.waitForTimeout(450); await run(theme + ' ' + r.slice(0, 24)); } }
    await p.context().close();
  }
  assert.equal([...out].join('\n'), '');
});
test('الخروج فوري ويمسح بيانات الجهاز، ولا يبقى شيء عند الرجوع', async () => {
  await goto(admin, '#/admin'); s.state.delay = 3000; const t = Date.now(); await admin.getByRole('button', { name: 'تسجيل الخروج' }).click(); await admin.getByLabel('الرقم الوظيفي').waitFor({ timeout: 1000 }); assert.ok(Date.now() - t < 1000); s.state.delay = 0;
  assert.deepEqual(await admin.evaluate(() => Object.keys(localStorage).filter((k) => /session|boot|cache|push/.test(k))), []); await admin.goBack().catch(() => {}); await admin.getByLabel('الرقم الوظيفي').waitFor();
});
test('لا أخطاء في المتصفح ولا مخالفات لسياسة الأمان طوال الاختبار', () => assert.equal(bad.join('\n'), ''));
