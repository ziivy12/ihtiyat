// اختبارات دوال الخادم بكودها الفعلي: الصلاحيات، والإشعارات، وواتساب، والنسخ الاحتياطي
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { SERVICE, jwt, startServer } from '../tools/local/server.mjs';
import { PASS } from '../tools/local/db.mjs';

let s, A, B, H, T1, T2, teachers;
const mails = [], wa = [], sent = [];
const stub = async (url, o) => {
  if (String(url).includes('api.resend.com')) { mails.push(JSON.parse(o.body)); return Response.json({ id: 'm' }); }
  if (String(url).includes('graph.facebook.com')) { wa.push(JSON.parse(o.body)); return Response.json({ messages: [{ id: 'w' }] }); }
  return fetch(url, o);
};
const q = async (sql, v) => (await s.db.query(sql, v)).rows;
const post = async (path, body, token, headers = {}) => { const r = await fetch(s.url + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) }); const t = await r.text(); let d; try { d = JSON.parse(t); } catch { d = t; } return { status: r.status, d }; };
const login = async (e, p = PASS) => (await post('/auth/v1/token?grant_type=password', { email: e + '@staff.zbm.school', password: p })).d;
const fn = (n, b, t, h) => post('/functions/v1/' + n, b, t, h);
const rpc = async (n, b, t) => { const r = await post('/rest/v1/rpc/' + n, b, t); await s.drain(); return r.d; };
const DAY = '2027-01-05', idx = 2; // ثلاثاء
const cell = (t, p) => t.schedule[`${idx}-${p}`];
before(async () => {
  s = await startServer({ sent, fetchStub: stub, env: { RESEND_API_KEY: 'k', WHATSAPP_TOKEN: 'wt', WHATSAPP_PHONE_ID: '1', WHATSAPP_APP_SECRET: 'sec', WHATSAPP_VERIFY_TOKEN: 'vt' } });
  A = await login('900100'); B = await login('900101'); H = await login('900102'); T1 = await login('910001'); T2 = await login('910002');
  teachers = await q('select * from teachers order by "sourceId"');
});
after(() => s.close());

test('دالة اختبار واتساب القديمة أُغلقت حتى مع مفتاحها', async () => {
  const r = await fetch(s.url + '/functions/v1/wa-send-test?key=old&mode=check'); assert.equal(r.status, 410); assert.equal(wa.length, 0);
});
test('لا دالة تعمل بلا دخول أو برمز مزوّر', async () => {
  const forged = jwt({ sub: A.user.id, role: 'authenticated', exp: 9e9 }).replace(/\.[^.]+$/, '.AAAA'), old = jwt({ sub: A.user.id, role: 'authenticated', exp: 1000 });
  for (const n of ['admin-users', 'send-push', 'send-whatsapp', 'weekly-backup']) for (const t of [undefined, 'x', forged, old]) assert.equal((await fn(n, { action: 'download' }, t)).status, 401, n);
  assert.equal((await fn('weekly-backup', { action: 'ping' }, null, { 'x-backup-token': 'wrong' })).status, 403);
  assert.equal((await fn('send-push', { notificationIds: [] }, null, { 'x-internal-token': 'wrong' })).status, 403);
});
test('المعلم لا يصل إلى دوال المسؤول', async () => {
  for (const b of [{ action: 'setAdmin', employeeId: '777777', name: 'متسلل', password: 'abcdefgh1' }, { action: 'setAccount', teacherId: teachers[1].id, employeeId: '910002', password: 'abcdefgh1' }, { action: 'bulkImport', password: 'abcdefgh1', items: [] }, { action: 'setActive', teacherId: teachers[1].id, active: false }]) assert.equal((await fn('admin-users', b, T1.access_token)).status, 403);
  for (const [n, b] of [['send-whatsapp', { assignmentIds: ['x'] }], ['weekly-backup', { action: 'download' }], ['weekly-backup', { action: 'backup' }], ['send-push', { action: 'test' }]]) assert.equal((await fn(n, b, T1.access_token)).status, 403, n);
});
test('لا مسؤول آخر يستولي على حساب المسؤول الرئيسي أو يوقفه، من أي باب', async () => {
  const tries = [{ action: 'setAdmin', uid: A.user.id, employeeId: '900100', name: 'مسؤول الاحتياط', password: 'hacked-123' }, { action: 'setAdmin', uid: A.user.id, employeeId: '900199', name: 'مسؤول الاحتياط' }, { action: 'setAdminActive', uid: A.user.id, active: false }, { action: 'deleteAdmin', uid: A.user.id }];
  for (const b of tries) { const r = await fn('admin-users', b, B.access_token); assert.ok(r.status === 403 || r.status === 400, JSON.stringify(b)); }
  // ومن باب صفحة المعلمين إن كان المسؤول معلمًا أيضًا
  const t = teachers[40]; await q('update teachers set uid = $1 where id = $2', [A.user.id, t.id]);
  for (const b of [{ action: 'setAccount', teacherId: t.id, employeeId: '900111', password: 'hacked-123' }, { action: 'setActive', teacherId: t.id, active: false }]) assert.equal((await fn('admin-users', b, B.access_token)).status, 403);
  assert.match((await fn('admin-users', { action: 'setActive', teacherId: t.id, active: false }, A.access_token)).d.error, /إيقاف حسابك/);
  const bulk = await fn('admin-users', { action: 'bulkImport', password: 'hacked-123', items: [{ employeeId: '900155', name: 'محاولة نقل', sourceId: t.sourceId }] }, B.access_token); assert.match(bulk.d.errors[0].error, /حساب مسؤول/);
  assert.equal((await q('select role from profiles where id = $1', [A.user.id]))[0].role, 'admin');
  await q('update teachers set uid = null where id = $1', [t.id]);
  assert.ok((await login('900100')).access_token, 'الرمز لم يتغير');
});
test('إنشاء الحساب وتغييره وإيقافه، وتنبيه الرمز الأولي', async () => {
  const t = teachers[40];
  assert.equal((await fn('admin-users', { action: 'setAccount', teacherId: t.id, employeeId: '910001', password: 'newpass-1' }, A.access_token)).status, 400);
  assert.equal((await fn('admin-users', { action: 'setAccount', teacherId: t.id, employeeId: '٩١٠٠٤١', password: 'newpass-1' }, A.access_token)).status, 200);
  const n = await login('910041', 'newpass-1'); assert.equal((await rpc('app_boot', { p_date: DAY }, n.access_token)).initialPassword, true);
  assert.equal((await fetch(s.url + '/auth/v1/user', { method: 'PUT', headers: { Authorization: 'Bearer ' + n.access_token }, body: JSON.stringify({ password: 'my-own-pass-9' }) })).status, 200);
  assert.equal((await rpc('app_boot', { p_date: DAY }, n.access_token)).initialPassword, false);
  await fn('admin-users', { action: 'setActive', teacherId: t.id, active: false }, A.access_token);
  assert.equal((await rpc('app_boot', { p_date: DAY }, n.access_token)).profile, null, 'الموقوف يفقد الوصول فورًا رغم أن جلسته قائمة');
  assert.equal((await login('910041', 'my-own-pass-9')).error_code, 'user_banned');
});
test('الاستيراد دفعة واحدة لا يغيّر رمز حساب موجود', async () => {
  const r = await fn('admin-users', { action: 'bulkImport', password: 'bulk-pass-1', items: [{ employeeId: '910001', name: teachers[0].name, sourceId: 'T01' }, { employeeId: '900100', name: 'محاولة', sourceId: 'T02' }, { employeeId: '12', name: 'خطأ', sourceId: 'T03' }] }, A.access_token);
  assert.deepEqual([r.d.exists, r.d.created, r.d.errors.length], [1, 0, 2]); assert.ok((await login('910001')).access_token);
});

let asg;
test('الإشعار يُدفع من الخادم وحده، مرة واحدة، والنتيجة دقيقة', async () => {
  const p = [1, 2, 3, 4, 5, 6, 7, 8].find((x) => !cell(teachers[0], x) && !cell(teachers[1], x)), abs = teachers.filter((t, i) => i > 5 && cell(t, p));
  assert.ok(p && abs.length > 1);
  await rpc('save_push_subscription', { p_sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/one', keys: { p256dh: 'a', auth: 'b' } }, p_ua: 'x' }, T1.access_token);
  await rpc('save_push_subscription', { p_sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/gone', keys: { p256dh: 'a', auth: 'b' } }, p_ua: 'x' }, T1.access_token);
  sent.length = 0;
  const r1 = await rpc('admin_create_assignments', { p_date: DAY, p_absent: abs[0].id, p_items: [{ period: p, substituteTeacherId: teachers[0].id }] }, A.access_token);
  const r2 = await rpc('admin_create_assignments', { p_date: DAY, p_absent: abs[1].id, p_items: [{ period: p, substituteTeacherId: teachers[1].id }] }, A.access_token);
  const ids = [...r1.notificationIds, ...r2.notificationIds], res = await Promise.all([1, 2, 3].map(() => fn('send-push', { notificationIds: ids }, A.access_token)));
  for (const x of res) assert.deepEqual(x.d, { sent: 1, failed: 0, noDevice: 1 });
  assert.equal(sent.filter((x) => x.endpoint.endsWith('/one')).length, 1, 'لا تكرار');
  assert.equal(sent[0].link, '/#/my/a/' + r1.ids[0]); assert.match(sent[0].body, /يرجى تأكيد/);
  assert.equal((await q(`select 1 from push_subscriptions where endpoint like '%gone'`)).length, 0, 'الجهاز المنتهي يُحذف');
  asg = { a1: r1.ids[0], a2: r2.ids[0], p };
});
test('المعلم لا يستطيع دفع إشعارات غيره', async () => {
  const [n] = await q(`insert into notifications(uid, title, body, kind) values ($1, 'x', 'y', 'new') returning id`, [T2.user.id]); await s.db.query('delete from net.queue');
  await fn('send-push', { notificationIds: [n.id] }, T1.access_token); assert.equal((await q('select "pushResult" r from notifications where id = $1', [n.id]))[0].r, null);
});
test('الاعتذار يصل إلى جوال المسؤول برابط يفتح التكليف', async () => {
  await rpc('save_push_subscription', { p_sub: { endpoint: 'https://web.push.apple.com/admin', keys: { p256dh: 'a', auth: 'b' } }, p_ua: 'x' }, A.access_token); sent.length = 0;
  await rpc('decline_assignment', { p_id: asg.a1, p_reason: 'موعد طبي' }, T1.access_token);
  assert.equal(sent.length, 1); assert.equal(sent[0].link, '/#/admin/a/' + asg.a1); assert.match(sent[0].body, /موعد طبي/);
});

const hook = (m, secret = 'sec') => { const raw = JSON.stringify({ entry: [{ changes: [{ value: { messages: [m] } }] }] }); return fn('wa-webhook', raw, null, { 'x-hub-signature-256': 'sha256=' + crypto.createHmac('sha256', secret).update(raw).digest('hex') }); };
test('واتساب: التوقيع المزوّر مرفوض، والمعلم المكلّف وحده يرد', async () => {
  const btn = (payload, from) => ({ type: 'button', button: { payload }, from });
  assert.equal((await hook(btn('ack:' + asg.a2, '96890000001'), 'wrong')).status, 401); assert.equal((await fn('wa-webhook', '{}', null)).status, 401);
  await hook(btn('ack:' + asg.a2, '96890000002')); assert.equal((await q('select ack from assignments where id = $1', [asg.a2]))[0].ack, 'pending');
  await hook(btn('ack:' + asg.a2, '96890000001')); assert.equal((await q('select ack from assignments where id = $1', [asg.a2]))[0].ack, 'acknowledged');
  const before = (await q('select "subTotal" n from teachers where id = $1', [teachers[1].id]))[0].n; sent.length = 0;
  await hook(btn('decline:' + asg.a2, '96890000001')); await hook({ type: 'text', text: { body: 'لدي اجتماع' }, from: '96890000001' }); await s.drain();
  const [a] = await q('select ack, "declineReason" r from assignments where id = $1', [asg.a2]); assert.deepEqual(a, { ack: 'declined', r: 'لدي اجتماع' });
  assert.equal((await q('select "subTotal" n from teachers where id = $1', [teachers[1].id]))[0].n, before - 1); assert.equal(sent.length, 1, 'وصل المسؤول');
  assert.equal((await fetch(s.url + '/functions/v1/wa-webhook?hub.mode=subscribe&hub.verify_token=bad&hub.challenge=1')).status, 403);
});
test('إرسال واتساب من المسؤول إلى رقم المعلم فقط', async () => {
  wa.length = 0; const r = await fn('send-whatsapp', { assignmentIds: [asg.a1], kind: 'new', force: true }, A.access_token);
  assert.equal(r.d.sent, 1); assert.equal(wa[0].to, '96890000000');
});
test('النسخة الاحتياطية كاملة: تشمل طلبات الغياب، وتُرسل إلى البريد المحفوظ فقط', async () => {
  await rpc('teacher_request_absence', { p_from: '2027-02-07', p_to: '2027-02-08', p_kind: 'personal', p_reason: '' }, T2.access_token);
  const r = await fn('weekly-backup', { action: 'backup' }, null, { 'x-backup-token': 'b'.repeat(40) });
  assert.deepEqual([r.d.stored, r.d.emailed], [true, true]); assert.deepEqual(mails[0].to, ['backup@example.com']); assert.equal(s.files.size, 2);
  const snap = (await fn('weekly-backup', { action: 'download' }, A.access_token)).d.snapshot;
  assert.equal(snap.tables.absenceRequests.length, 1); assert.equal(snap.tables.teachers.length, 55); assert.ok(!JSON.stringify(snap).includes('vapid_private')); assert.equal(snap.tables.server_secrets, undefined);
  await q(`delete from server_secrets where key = 'backup_email'`); assert.equal((await fn('weekly-backup', { action: 'backup' }, A.access_token)).d.emailed, false); assert.equal(mails.length, 1);
});
test('مفتاح الخدمة وحده يدير الحسابات مباشرة', async () => {
  assert.equal((await post('/auth/v1/admin/users', { email: 'x@y.z', password: 'x' }, A.access_token)).status, 403); assert.ok(SERVICE);
});
