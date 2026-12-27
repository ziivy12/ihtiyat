// اختبارات القاعدة: من يرى ماذا، ومن يستطيع ماذا، وصحة دورة الاحتياط كاملة
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { createDb, rpc, as } from '../tools/local/db.mjs';

let db, A, B, H, T = [], teachers;
const DAY = '2027-01-03'; // أحد
const q = async (sql, v) => (await db.query(sql, v)).rows;
const fails = (p, re) => assert.rejects(p, (e) => { assert.match(e.message, re); return true; });
const DENIED = /permission denied|صلاحية|تسجيل الدخول/;

before(async () => {
  db = await createDb();
  const p = await q('select id, "employeeId" e from profiles');
  const id = (e) => p.find((x) => x.e === e).id;
  A = id('900100'); B = id('900101'); H = id('900102');
  teachers = await q('select * from teachers order by "sourceId"');
  T = teachers.map((t) => t.uid);
});
const busy = (t, k) => !!t.schedule[k];
const pick = (key, n = 1, not = []) => teachers.filter((t) => t.uid && !busy(t, key) && !not.includes(t.id)).slice(0, n);
const absentWith = (key, not = []) => teachers.find((t) => busy(t, key) && !not.includes(t.id));

test('الزائر غير المسجّل لا يقرأ أي جدول ولا ينفّذ أي دالة عدا setup_status', async () => {
  const tables = await q("select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'");
  assert.ok(tables.length >= 15);
  for (const { relname } of tables) await fails(as(db, null, (tx) => tx.query(`select * from public."${relname}" limit 1`)), /permission denied/);
  const open = await q("select proname from pg_proc where pronamespace = 'public'::regnamespace and has_function_privilege('anon', oid, 'execute')");
  assert.deepEqual(open.map((x) => x.proname), ['setup_status']);
});

test('كل الجداول محمية بـ RLS، ولا صلاحية تفريغ لأي مستخدم', async () => {
  assert.deepEqual(await q("select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity"), []);
  assert.deepEqual(await q("select c.relname from pg_class c, unnest(array['anon', 'authenticated']) r where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and has_table_privilege(r, c.oid, 'TRUNCATE')"), []);
});

test('كل دالة SECURITY DEFINER لها search_path ثابت', async () => {
  assert.deepEqual(await q("select proname from pg_proc where pronamespace = 'public'::regnamespace and not coalesce(array_to_string(proconfig, ',') like '%search_path%', false)"), []);
});

test('المعلم يرى بياناته فقط، ولا يصل إلى الأسرار والسجل والمسودات', async () => {
  await as(db, T[0], async (tx) => {
    assert.equal((await tx.query('select id from teachers')).rows.length, 1);
    assert.equal((await tx.query('select id from profiles')).rows.length, 1);
    assert.equal((await tx.query('select id from "auditLog"')).rows.length, 0);
    assert.equal((await tx.query('select id from "timetableDrafts"')).rows.length, 0);
    assert.equal((await tx.query('select id from absences')).rows.length, 0);
  });
  for (const t of ['server_secrets', 'account_security', 'wa_pending', 'slots', 'covers']) {
    for (const who of [T[0], A]) await fails(as(db, who, (tx) => tx.query(`select * from ${t}`)), /permission denied/);
  }
});

test('المعلم لا يرفع صلاحيته ولا يعدّل جدوله أو تكليفاته مباشرة', async () => {
  await fails(as(db, T[0], (tx) => tx.query(`update profiles set role = 'admin' where id = $1`, [T[0]])), /permission denied/);
  const r = await as(db, T[0], (tx) => tx.query(`update teachers set name = 'اسم جديد'`));
  assert.equal(r.affectedRows, 0);
  await fails(as(db, T[0], (tx) => tx.query(`update teachers set "subTotal" = 0`)), /permission denied/);
  await fails(as(db, T[0], (tx) => tx.query(`update assignments set ack = 'acknowledged'`)), /permission denied/);
  await fails(as(db, T[0], (tx) => tx.query(`insert into notifications(uid, title, body) values ($1, 'x', 'y')`, [A])), /permission denied/);
  await fails(as(db, T[0], (tx) => tx.query(`insert into absences(id, date, "teacherId") values ($1, $2, $3)`, [DAY + '_' + teachers[1].id, DAY, teachers[1].id])), /row-level security/);
});

test('المعلم والحساب بلا ملف لا ينفذان دوال المسؤول ولا الدوال الداخلية', async () => {
  const nobody = '00000000-0000-4000-8000-000000000001', u = teachers[0].id;
  const calls = [['admin_add_absences', { p_date: DAY, p_teachers: [u] }], ['admin_create_assignments', { p_date: DAY, p_absent: u, p_items: [] }], ['admin_cancel_absence', { p_id: 'x' }],
    ['admin_cancel_assignment', { p_id: u, p_reason: '' }], ['admin_reassign_assignment', { p_id: u, p_sub: u }], ['admin_send_reminders', { p_ids: [u] }], ['admin_decide_absence_request', { p_id: u, p_approve: true, p_note: '' }],
    ['admin_save_teacher', { p_id: u, p_name: 'abc', p_subject: '', p_phone: '', p_schedule: {} }], ['admin_add_teacher', { p_name: 'abc', p_subject: '' }], ['admin_assign_staff', { p_date: DAY, p_absent: u, p_period: 1, p_name: 'abc' }],
    ['admin_activate_timetable', { p_draft: u }], ['admin_save_school_settings', { p: {} }], ['admin_set_auto_remind', { p_on: true, p_minutes: 30 }],
    ['zbm_ack_core', { p_id: u, p_extra: {} }], ['zbm_decline_core', { p_id: u, p_reason: 'abc', p_extra: {} }], ['zbm_mark_initial_password', { p_uid: u }], ['zbm_auto_remind', {}], ['zbm_notify', { p_uid: A, p_title: 'x', p_body: 'x', p_assignment: null, p_kind: 'x' }],
    ['zbm_create_assignments', { p_date: DAY, p_absent: u, p_items: [], p_replaces: null }]];
  for (const [n, a] of calls) for (const who of [T[0], nobody]) await fails(rpc(db, who, n, a), DENIED);
  assert.deepEqual(await rpc(db, nobody, 'app_boot', { p_date: DAY }), { profile: null });
  await fails(rpc(db, null, 'app_boot', { p_date: DAY }), /permission denied/);
});

test('app_boot يعطي كل مستخدم ما يخصه فقط', async () => {
  const a = await rpc(db, A, 'app_boot', { p_date: DAY });
  assert.equal(a.teachers.length, 55); assert.equal(a.profile.role, 'admin'); assert.equal(a.initialPassword, false);
  const t = await rpc(db, T[0], 'app_boot', { p_date: DAY });
  assert.equal(t.teachers, undefined); assert.equal(t.me.id, teachers[0].id); assert.equal(t.settings.periods.length, 8);
});

test('الدورة كاملة: غياب ← توزيع ← تأكيد ← اعتذار ← إعادة إسناد ← إلغاء، مع رصيد صحيح', async () => {
  const total = async () => Number((await q('select sum("subTotal") s from teachers'))[0].s);
  const ab = absentWith('0-1'), periods = [1, 2, 3, 4, 5, 6, 7, 8].filter((p) => busy(ab, '0-' + p)).slice(0, 2);
  assert.equal(periods.length, 2);
  assert.equal((await rpc(db, A, 'admin_add_absences', { p_date: DAY, p_teachers: [ab.id], p_note: 'مرضي' })).added, 1);
  assert.equal((await rpc(db, A, 'admin_add_absences', { p_date: DAY, p_teachers: [ab.id] })).existed, 1);
  const s1 = pick('0-' + periods[0], 1, [ab.id])[0], s2 = pick('0-' + periods[1], 1, [ab.id, s1.id])[0];
  await q('delete from net.queue');
  const r = await rpc(db, A, 'admin_create_assignments', { p_date: DAY, p_absent: ab.id, p_items: [{ period: periods[0], substituteTeacherId: s1.id }, { period: periods[1], substituteTeacherId: s2.id }] });
  assert.equal(r.ids.length, 2); assert.equal(r.notificationIds.length, 2); assert.equal(await total(), 2);
  const queued = await q('select url, headers, body from net.queue order by id');
  assert.deepEqual(queued.flatMap((x) => x.body.notificationIds).sort(), [...r.notificationIds].sort(), 'الدفع التلقائي يشمل كل إشعار');
  // لا توزيع مكرر للحصة نفسها، ولا حصتان في وقت واحد للبديل
  await fails(rpc(db, A, 'admin_create_assignments', { p_date: DAY, p_absent: ab.id, p_items: [{ period: periods[0], substituteTeacherId: s2.id }] }), /موزعة مسبقًا|لديه حصة|مكلّف/);
  const other = absentWith('0-' + periods[0], [ab.id, s1.id]);
  await fails(rpc(db, A, 'admin_create_assignments', { p_date: DAY, p_absent: other.id, p_items: [{ period: periods[0], substituteTeacherId: s1.id }] }), /مكلّف باحتياط آخر/);
  await fails(rpc(db, A, 'admin_create_assignments', { p_date: DAY, p_absent: other.id, p_items: [{ period: periods[0], substituteTeacherId: ab.id }] }), /حصة|غائبًا/);
  await q('delete from absences where "teacherId" = $1', [other.id]);
  // معلم آخر لا يؤكد ولا يرى تكليف غيره
  const stranger = T.find((x) => x && x !== s1.uid && x !== s2.uid);
  await fails(rpc(db, stranger, 'acknowledge_assignment', { p_id: r.ids[0] }), /ليس لك/);
  assert.equal((await as(db, stranger, (tx) => tx.query('select id from assignments'))).rows.length, 0);
  assert.equal((await as(db, s1.uid, (tx) => tx.query('select id from assignments'))).rows.length, 1);
  assert.equal((await rpc(db, s1.uid, 'acknowledge_assignment', { p_id: r.ids[0] })).already, false);
  assert.equal((await rpc(db, s1.uid, 'acknowledge_assignment', { p_id: r.ids[0] })).already, true);
  // الاعتذار يصل إلى كل المسؤولين ويُخصم من الرصيد، وتكراره لا يخصم مرتين
  await fails(rpc(db, s2.uid, 'decline_assignment', { p_id: r.ids[1], p_reason: ' ' }), /اكتب سبب/);
  const dec = await rpc(db, s2.uid, 'decline_assignment', { p_id: r.ids[1], p_reason: 'اجتماع رسمي' });
  assert.equal(dec.notificationIds.length, 3); assert.equal(await total(), 1);
  assert.equal((await rpc(db, s2.uid, 'decline_assignment', { p_id: r.ids[1], p_reason: 'اجتماع رسمي مطول' })).notificationIds.length, 0);
  assert.equal(await total(), 1);
  assert.equal((await as(db, B, (tx) => tx.query(`select body from notifications where kind = 'declined'`))).rows.length, 1);
  await rpc(db, s2.uid, 'acknowledge_assignment', { p_id: r.ids[1] }); assert.equal(await total(), 2);
  await rpc(db, s2.uid, 'decline_assignment', { p_id: r.ids[1], p_reason: 'ظرف طارئ' }); assert.equal(await total(), 1);
  const s3 = pick('0-' + periods[1], 1, [ab.id, s1.id, s2.id])[0];
  const re = await rpc(db, A, 'admin_reassign_assignment', { p_id: r.ids[1], p_sub: s3.id }); assert.equal(await total(), 2);
  await fails(rpc(db, s2.uid, 'acknowledge_assignment', { p_id: r.ids[1] }), /لم يعد قائمًا/);
  assert.equal((await rpc(db, A, 'admin_send_reminders', { p_ids: [re.id, r.ids[0]] })).sent, 1);
  await rpc(db, A, 'admin_cancel_assignment', { p_id: re.id, p_reason: 'حضر المعلم' }); assert.equal(await total(), 1);
  const st = await rpc(db, A, 'admin_assign_staff', { p_date: DAY, p_absent: ab.id, p_period: periods[1], p_name: 'الأخصائي الاجتماعي' }); assert.ok(st.id);
  const c = await rpc(db, A, 'admin_cancel_absence', { p_id: DAY + '_' + ab.id });
  assert.equal(c.cancelled, 2); assert.equal(await total(), 0);
  assert.equal((await q('select * from slots')).length + (await q('select * from covers')).length, 0);
});

test('الاعتذار عبر واتساب يضبط الرصيد مثل التطبيق تمامًا', async () => {
  const day = '2027-01-04', ab = absentWith('1-1'), s = pick('1-1', 1, [ab.id])[0];
  const r = await rpc(db, A, 'admin_create_assignments', { p_date: day, p_absent: ab.id, p_items: [{ period: 1, substituteTeacherId: s.id }] });
  await rpc(db, null, 'zbm_decline_core', { p_id: r.ids[0], p_reason: 'مريض', p_extra: { by: s.uid, via: 'whatsapp' } }, 'service_role');
  const [a] = await q('select ack, history from assignments where id = $1', [r.ids[0]]);
  assert.equal(a.ack, 'declined'); assert.equal(a.history.at(-1).via, 'whatsapp'); assert.equal(a.history.at(-1).by, s.uid);
  await rpc(db, A, 'admin_cancel_absence', { p_id: day + '_' + ab.id });
  assert.equal(Number((await q('select sum("subTotal") s from teachers'))[0].s), 0);
});

test('طلب الغياب: إرسال ومنع التكرار واعتماد وسحب وحد يومي', async () => {
  const day = (await q(`select to_char(d, 'YYYY-MM-DD') d from generate_series((now() at time zone 'Asia/Muscat')::date + 7, (now() at time zone 'Asia/Muscat')::date + 14, '1 day') d where extract(dow from d) = 0 limit 1`))[0].d;
  const r = await rpc(db, T[1], 'teacher_request_absence', { p_from: day, p_to: day, p_kind: 'sick', p_reason: 'موعد' });
  assert.equal(r.notificationIds.length, 3);
  await fails(rpc(db, T[1], 'teacher_request_absence', { p_from: day, p_to: day, p_kind: 'sick', p_reason: '' }), /طلب غياب سابق/);
  await fails(rpc(db, T[2], 'teacher_cancel_absence_request', { p_id: r.id }), /غير موجود/);
  assert.equal((await as(db, T[2], (tx) => tx.query('select id from "absenceRequests"'))).rows.length, 0);
  assert.equal((await rpc(db, B, 'admin_decide_absence_request', { p_id: r.id, p_approve: true, p_note: '' })).approved, true);
  assert.equal((await q('select id from absences where id = $1', [day + '_' + teachers[1].id])).length, 1);
  await fails(rpc(db, T[1], 'teacher_request_absence', { p_from: '2020-01-05', p_to: '2020-01-05', p_kind: 'sick', p_reason: '' }), /تاريخ مضى/);
  for (let i = 0; i < 8; i++) { const x = await rpc(db, T[3], 'teacher_request_absence', { p_from: day, p_to: day, p_kind: 'other', p_reason: '' }); await rpc(db, T[3], 'teacher_cancel_absence_request', { p_id: x.id }); }
  await fails(rpc(db, T[3], 'teacher_request_absence', { p_from: day, p_to: day, p_kind: 'other', p_reason: '' }), /طلبات كثيرة/);
});

test('اشتراك الإشعارات: عناوين موثوقة فقط، وينتقل مع الجهاز إلى المستخدم الجديد', async () => {
  const sub = (e) => ({ endpoint: e, keys: { p256dh: 'k', auth: 'a' } });
  for (const bad of ['http://web.push.apple.com/x', 'https://evil.example/x', 'https://web.push.apple.com.evil.example/x', 'https://169.254.169.254/latest', 'https://evilgoogleapis.com/x', 'https://user@evil.example/fcm.googleapis.com/x'])
    await fails(rpc(db, T[0], 'save_push_subscription', { p_sub: sub(bad), p_ua: 'x' }), /تعذر تفعيل/);
  await fails(as(db, T[0], (tx) => tx.query('insert into push_subscriptions(uid, endpoint, subscription) values ($1, $2, $3)', [T[0], 'https://fcm.googleapis.com/fcm/send/1', JSON.stringify(sub('https://evil.example/'))])), /endpoint_ck/);
  const ok = 'https://web.push.apple.com/abc';
  await rpc(db, T[0], 'save_push_subscription', { p_sub: sub(ok), p_ua: 'iPhone' });
  await rpc(db, T[1], 'save_push_subscription', { p_sub: sub(ok), p_ua: 'iPhone' });
  assert.deepEqual((await q('select uid from push_subscriptions where endpoint = $1', [ok])).map((x) => x.uid), [T[1]]);
  for (const e of ['https://fcm.googleapis.com/fcm/send/z', 'https://updates.push.services.mozilla.com/wpush/v2/z', 'https://sg2p.notify.windows.com/w/?token=z']) await rpc(db, T[0], 'save_push_subscription', { p_sub: sub(e), p_ua: 'x' });
});

test('الرمز الأولي يُكتشف، ويزول التنبيه بعد تغييره', async () => {
  assert.equal(await rpc(db, H, 'password_is_initial'), true);
  assert.equal(await rpc(db, A, 'password_is_initial'), false);
  await q(`update auth.users set encrypted_password = 'changed' where id = $1`, [H]);
  assert.equal(await rpc(db, H, 'password_is_initial'), false);
  await rpc(db, null, 'zbm_mark_initial_password', { p_uid: H }, 'service_role');
  assert.equal(await rpc(db, H, 'password_is_initial'), true);
});

test('حفظ بيانات المعلم يتحقق من الجدول والرقم', async () => {
  const t = teachers[10], base = { p_id: t.id, p_name: t.name, p_subject: t.subject, p_phone: '', p_schedule: t.schedule };
  await fails(rpc(db, A, 'admin_save_teacher', { ...base, p_schedule: { '0-1': 'abc' } }), /غير مفهومة/);
  await fails(rpc(db, A, 'admin_save_teacher', { ...base, p_schedule: { '7-1': '1/6' } }), /خانة غير صالحة/);
  await fails(rpc(db, A, 'admin_save_teacher', { ...base, p_phone: '12' }), /الجوال/);
  await rpc(db, A, 'admin_save_teacher', { ...base, p_phone: '٩١٢٣ ٤٥٦٧', p_schedule: { '0-1': '١/٦', '0-2': '' } });
  const [x] = await q('select phone, schedule, "weeklyPeriods" w from teachers where id = $1', [t.id]);
  assert.equal(x.phone, '91234567'); assert.deepEqual(x.schedule, { '0-1': '1/6' }); assert.equal(x.w, 1);
  await q('update teachers set schedule = $1, "weeklyPeriods" = $2 where id = $3', [JSON.stringify(t.schedule), t.weeklyPeriods, t.id]);
});

test('التذكير التلقائي متوقف افتراضيًا، ويرسل مرة واحدة فقط عند تفعيله', async () => {
  assert.equal((await q('select zbm_auto_remind() n'))[0].n, 0);
  await fails(rpc(db, A, 'admin_set_auto_remind', { p_on: true, p_minutes: 5 }), /10 دقائق/);
  await rpc(db, A, 'admin_set_auto_remind', { p_on: true, p_minutes: 30 });
  const s = teachers.find((t) => t.uid);
  await q(`insert into assignments(date, day, period, start, "end", "absentTeacherId", "substituteTeacherId", "substituteUid", "createdAt")
    select to_char(n, 'YYYY-MM-DD'), 0, 1, to_char(n + interval '20 min', 'HH24:MI'), '23:59', $1, $2, $3, now() - interval '1 hour' from (select now() at time zone 'Asia/Muscat' n) z`, [teachers[5].id, s.id, s.uid]);
  const late = Number((await q(`select extract(hour from now() at time zone 'Asia/Muscat') * 60 + extract(minute from now() at time zone 'Asia/Muscat') m`))[0].m) > 1415;
  if (!late) { assert.equal((await q('select zbm_auto_remind() n'))[0].n, 1); assert.equal((await q('select zbm_auto_remind() n'))[0].n, 0); }
  await q('delete from assignments');
});

test('تفعيل جدول جديد يحدّث المعلمين ويرفض المسودة غير المراجعة أو الخاطئة', async () => {
  const rows = teachers.map((t) => ({ name: t.name, subject: t.subject, schedule: t.schedule, sourceId: t.sourceId, flagged: [] }));
  const mk = (list, reviewed) => as(db, A, async (tx) => (await tx.query(`insert into "timetableDrafts"("fileName", source, teachers, reviewed) values ('t', 'xlsx', $1, $2) returning id`, [JSON.stringify(list), reviewed])).rows[0].id);
  await fails(rpc(db, A, 'admin_activate_timetable', { p_draft: await mk(rows, false) }), /مراجعة/);
  await fails(rpc(db, A, 'admin_activate_timetable', { p_draft: await mk([{ ...rows[0], schedule: { '0-1': '??' } }], true) }), /ملاحظة/);
  const r = await rpc(db, A, 'admin_activate_timetable', { p_draft: await mk(rows, true) });
  assert.deepEqual([r.teachers, r.updated, r.created], [55, 55, 0]);
});

test('واجهة الدوال السابقة لم تتغير، فالتطبيق القديم يبقى يعمل', async () => {
  const old = await createDb({ migrations: ['0001_baseline.sql'], seed: false });
  const sig = "select p.proname || '(' || pg_get_function_identity_arguments(oid) || ') ' || pg_get_function_result(oid) s, has_function_privilege('authenticated', oid, 'execute') x from pg_proc p where pronamespace = 'public'::regnamespace";
  const now = new Map((await q(sig)).map((r) => [r.s, r.x]));
  for (const r of (await old.query(sig)).rows) { assert.ok(now.has(r.s), 'مفقودة: ' + r.s); assert.equal(now.get(r.s), r.x, 'تغيرت صلاحية: ' + r.s); }
  const cols = "select table_name || '.' || column_name || ' ' || data_type c from information_schema.columns where table_schema = 'public'";
  const cur = new Set((await q(cols)).map((r) => r.c));
  for (const r of (await old.query(cols)).rows) assert.ok(cur.has(r.c), 'عمود مفقود: ' + r.c);
});
