// قاعدة Postgres محلية في الذاكرة ببنية القاعدة الحية نفسها وبيانات وهمية بالكامل
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..', '..');
const TABLES = ['profiles', 'teachers', 'settings', 'absences', 'assignments', 'notifications', 'timetableDrafts', 'absenceRequests'];
const sqlFile = (name) => fs.readFileSync(path.join(root, 'supabase/migrations', name), 'utf8');

export const PASS = 'Local-Test-2026';
const FIRST = ['سالم', 'خالد', 'ناصر', 'أحمد', 'يوسف', 'حمد', 'سعيد', 'عبدالله', 'ماجد', 'راشد', 'طلال', 'هلال', 'فهد', 'بدر', 'مازن', 'عمر', 'زاهر', 'وليد', 'حسن', 'إبراهيم'];
const LAST = ['النجار', 'الكاتب', 'البحّار', 'الصائغ', 'الخطيب', 'الرسّام', 'الوراق', 'الفلاح', 'العطار', 'النساج', 'الحداد'];
const SUBJECTS = [['الرياضيات', 11], ['اللغة العربية', 10], ['العلوم', 8], ['اللغة الإنجليزية', 7], ['التربية الإسلامية', 7], ['الدراسات الاجتماعية', 5], ['تقنية المعلومات', 3], ['التربية الفنية', 2], ['الرياضة المدرسية', 2]];

// جدول وهمي بلا تعارض: 25 صفًا، 39 حصة أسبوعيًا لكل صف تقريبًا
export function fakeTimetable() {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const teachers = [];
  let k = 0;
  for (const [subject, n] of SUBJECTS) {
    for (let i = 0; i < n; i++) {
      teachers.push({ name: `${FIRST[k % 20]} ${LAST[(k * 7 + Math.floor(k / 20)) % 11]}`, subject, schedule: {} });
      k++;
    }
  }
  const classes = [];
  for (const [g, n] of [[5, 7], [6, 6], [7, 6], [8, 6]]) for (let s = 1; s <= n; s++) classes.push(`${s}/${g}`);
  for (let d = 0; d < 5; d++) {
    for (let p = 1; p <= 8; p++) {
      const key = `${d}-${p}`;
      const order = classes.map((c) => [rnd(), c]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
      const free = teachers.map((t) => ({ t, w: Object.keys(t.schedule).length + rnd() * 5 })).sort((a, b) => a.w - b.w).map((x) => x.t);
      order.slice(0, d === 4 && p > 4 ? 23 : 25).forEach((c, i) => { free[i].schedule[key] = c; });
    }
  }
  return teachers;
}

export async function createDb({ migrations = ['0001_baseline.sql', '0002_hardening.sql', '0003_v2.sql', '0004_save_settings_fix.sql'], seed = true, base = 'http://localhost/functions/v1', between } = {}) {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(fs.readFileSync(path.join(here, 'stubs.sql'), 'utf8'));
  await db.exec('create extension if not exists pgcrypto with schema extensions;');
  await db.exec(sqlFile(migrations[0]));
  if (seed) await seedDb(db, base);
  for (const m of migrations.slice(1)) {
    if (between) await between(db, m);
    await db.exec(sqlFile(m));
  }
  await db.exec('create function net.mark() returns trigger language plpgsql security definer as $$ begin insert into net.changes(tbl) values (tg_table_name); return null; end $$;');
  for (const t of TABLES) await db.exec(`create trigger zz_mark after insert or update or delete on public."${t}" for each statement execute function net.mark();`);
  return db;
}

export async function seedDb(db, base) {
  const { rows: [{ h }] } = await db.query("select extensions.crypt($1, extensions.gen_salt('bf', 4)) h", [PASS]);
  const user = async (emp, signed = true) => {
    const r = await db.query('insert into auth.users(email, encrypted_password, last_sign_in_at) values ($1, $2, $3) returning id', [emp + '@staff.zbm.school', h, signed ? new Date() : null]);
    return r.rows[0].id;
  };
  await db.query("insert into public.server_secrets(key, value) values ('coordinator_id', '900100'), ('internal_token', repeat('t', 40)), ('backup_token', repeat('b', 40)), ('functions_url', $1), ('backup_email', 'backup@example.com')", [base]);
  await db.query(`insert into public.settings(id, periods, assembly, recess, subjects, "academicYear", "timetableEffectiveDate")
    select 'school', b->'periods', b->'assembly', b->'recess', $1::jsonb, '2026/2027', '2026-10-24' from public.zbm_official_bell() b`, [JSON.stringify(SUBJECTS.map((s) => s[0]))]);
  const main = await user('900100'), deputy = await user('900101'), head = await user('900102', false);
  await db.query(`insert into public.profiles(id, role, "employeeId", "displayName", title) values
    ($1, 'admin', '900100', 'مسؤول الاحتياط', null), ($2, 'admin', '900101', 'نائب تجريبي', 'مسؤول احتياط بديل'), ($3, 'admin', '900102', 'مدير تجريبي', 'مدير المدرسة')`, [main, deputy, head]);
  const list = fakeTimetable();
  for (let i = 0; i < list.length; i++) {
    const t = list[i], emp = String(910001 + i), uid = i === 40 ? null : await user(emp, i < 6);
    const { rows: [{ id }] } = await db.query(`insert into public.teachers(name, subject, "employeeId", uid, schedule, "weeklyPeriods", "sourceId", phone)
      values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
    [t.name, t.subject, uid ? emp : null, uid, JSON.stringify(t.schedule), Object.keys(t.schedule).length, 'T' + String(i + 1).padStart(2, '0'), i < 3 ? '9000000' + i : null]);
    if (uid) await db.query(`insert into public.profiles(id, role, "teacherId", "employeeId", "displayName") values ($1, 'teacher', $2, $3, $4)`, [uid, id, emp, t.name]);
  }
  const draft = list.map((t, i) => ({ name: t.name, subject: t.subject, schedule: t.schedule, sourceId: 'T' + String(i + 1).padStart(2, '0'), flagged: [], expectedWeekly: Object.keys(t.schedule).length }));
  const dr = await db.query(`insert into public."timetableDrafts"("fileName", source, teachers, reviewed, status, "effectiveDate")
    values ('الجدول التجريبي', 'text', $1, true, 'active', '2026-10-24') returning id`, [JSON.stringify(draft)]);
  await db.query('update public.settings set "activeDraftId" = $1', [dr.rows[0].id]);
}

// تنفيذ استعلام بدور وهوية محددين، كما يفعل PostgREST
export async function as(db, uid, fn, role = uid ? 'authenticated' : 'anon') {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(uid ? { sub: uid, role } : { role })]);
    await tx.exec(`set local role ${role}`);
    return fn(tx);
  });
}

// أنواع معاملات الدوال، لأن مصفوفة JSON تختلف عن مصفوفة Postgres
const types = new WeakMap();
async function argTypes(db, name) {
  if (!types.has(db)) types.set(db, new Map());
  const m = types.get(db);
  if (!m.has(name)) {
    const r = await db.query(`select p.proargnames[1:p.pronargs] n, array(select format_type(t, null) from unnest(p.proargtypes) t) t
      from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = $1`, [name]);
    m.set(name, r.rows[0] ? Object.fromEntries((r.rows[0].n || []).map((k, i) => [k, r.rows[0].t[i]])) : null);
  }
  return m.get(name);
}

export async function call(db, tx, name, args) {
  const t = await argTypes(db, name);
  if (!t) throw Object.assign(new Error('Could not find the function public.' + name), { code: 'PGRST202' });
  const keys = Object.keys(args);
  for (const k of keys) if (!t[k]) throw Object.assign(new Error('Could not find the function public.' + name + ' with argument ' + k), { code: 'PGRST202' });
  const vals = keys.map((k) => (t[k] === 'jsonb' && args[k] !== null ? JSON.stringify(args[k]) : args[k]));
  const set = /^(teacher_subjects)$/.test(name);
  const sql = set ? `select * from public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`)})` : `select public.${name}(${keys.map((k, i) => `${k} => $${i + 1}::${t[k]}`).join(', ')}) r`;
  const r = await tx.query(sql, vals);
  return set ? r.rows : r.rows[0].r;
}
export async function rpc(db, uid, name, args = {}, role) {
  await argTypes(db, name);
  return as(db, uid, (tx) => call(db, tx, name, args), role);
}
