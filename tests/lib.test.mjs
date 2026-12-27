// اختبارات المكتبات: التاريخ واللغة، ومحرك التوزيع، وملفات Excel، وقراءة الجدول
import test from 'node:test';
import assert from 'node:assert/strict';
import XLSX from 'xlsx';
import { fakeTimetable } from '../tools/local/db.mjs';
import * as u from '../src/lib/util.js';
import { candidates, dayBoard, hungarian, lessonsOn, plan } from '../src/lib/assign.js';
import { readXlsx, writeXlsx } from '../src/lib/xlsx.js';
import { diff, findLayout, parseTsv, sheetOf, toDraft, verify } from '../src/lib/timetable.js';

const T = fakeTimetable().map((t, i) => ({ ...t, id: 't' + i, sourceId: 'T' + String(i + 1).padStart(2, '0'), active: true, inTimetable: true, uid: 'u' + i, weeklyPeriods: Object.keys(t.schedule).length }));

test('التاريخ: توقيت مسقط، وأيام الدراسة، والأسبوع يبدأ بالأحد', () => {
  assert.equal(u.parts(new Date('2026-12-27T21:30:00Z')).date, '2026-12-28');
  assert.equal(u.parts(new Date('2026-12-27T21:30:00Z')).min, 90);
  assert.equal(u.schoolDayFrom('2027-01-01'), '2027-01-03');
  assert.equal(u.stepSchoolDay('2027-01-03', -1), '2026-12-31');
  assert.deepEqual(u.weekDays('2026-12-30'), ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31']);
  assert.equal(u.isDate('2026-02-30'), false); assert.equal(u.timeAr('13:00'), '1:00 م'); assert.equal(u.timeAr('00:05'), '12:05 ص');
});
test('العدد والمعدود', () => {
  const l = [0, 1, 2, 3, 10, 11, 25, 100, 101, 103].map(u.nLessons);
  assert.deepEqual(l, ['لا حصص', 'حصة واحدة', 'حصتان', '3 حصص', '10 حصص', '11 حصة', '25 حصة', '100 حصة', '101 حصة', '103 حصص']);
  assert.deepEqual([1, 2, 3, 11, 55].map(u.nTeachers), ['معلم واحد', 'معلمان', '3 معلمين', '11 معلمًا', '55 معلمًا']);
});
test('خلية الجدول والبحث', () => {
  assert.deepEqual(u.parseCell(' ١ / ٦ '), { valid: true, clean: '1/6', grade: 6, section: 1 });
  assert.equal(u.classLabel('1/6'), 'السادس / 1'); assert.equal(u.classLabel('6/1', 'grade/section'), 'السادس / 1'); assert.equal(u.parseCell('x').valid, false);
  assert.ok(u.matches('احمد', 'أحمد الورّاق')); assert.ok(u.matches('٩١', '910001')); assert.ok(!u.matches('سعيد', 'سالم'));
});
test('الخوارزمية المجرية تجد أقل كلفة (مقارنة بالتجربة الشاملة)', () => {
  let s = 3; const r = () => (s = (s * 16807) % 2147483647) % 50;
  for (let k = 0; k < 60; k++) {
    const n = 1 + (r() % 4), m = n + (r() % 3), c = Array.from({ length: n }, () => Array.from({ length: m }, r)), a = hungarian(c);
    assert.equal(new Set(a).size, n);
    const best = (i, used) => (i === n ? 0 : Math.min(...c[i].map((v, j) => (used.has(j) ? Infinity : v + best(i + 1, new Set([...used, j]))))));
    assert.equal(a.reduce((x, j, i) => x + c[i][j], 0), best(0, new Set()));
  }
});
const ctx = (date, out, act = [], load = {}) => { const b = dayBoard({ date, teachers: T, absences: out.map((id) => ({ id, date, teacherId: id })), assignments: act }); return { b, c: { teachers: T, d: u.dow(date), out: b.out, act, load } }; };
test('الخطة: لا تعارض، لا غائب، لا حصتان معًا، وتوزيع عادل', () => {
  for (const date of ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31']) for (const n of [1, 4, 9, 14]) {
    const { b, c } = ctx(date, T.slice(3, 3 + n).map((t) => t.id)), r = plan({ ...c, needs: b.need }), seen = new Set(), per = {};
    assert.equal(r.length, b.total);
    for (const x of r) { if (!x.sub) continue; const k = x.sub.id + x.p; assert.ok(!seen.has(k)); seen.add(k); assert.ok(!x.sub.schedule[`${c.d}-${x.p}`]); assert.ok(!b.out.has(x.sub.id)); per[x.sub.id] = (per[x.sub.id] || 0) + 1; }
    assert.equal(r.filter((x) => !x.sub).length, 0, 'كل الحصص لها بديل');
    if (n <= 4) assert.equal(Math.max(...Object.values(per)), 1, 'لا أحد يأخذ حصتين والمتاحون كثر');
  }
});
test('من عليه احتياط أكثر يتأخر في الترتيب، ومن اعتذر لا يُقترح للحصة نفسها', () => {
  const { b, c } = ctx('2026-12-28', [T[5].id]), n = b.need[0], first = candidates({ ...c, p: n.p, cell: n.raw, absent: n.t }).free[0].t;
  const again = candidates({ ...c, load: { [first.id]: [3, 6] }, p: n.p, cell: n.raw, absent: n.t }).free;
  assert.ok(again.findIndex((x) => x.t.id === first.id) > 5);
  const r = plan({ ...c, needs: [{ ...n, a: { id: 'a', substituteTeacherId: first.id } }] });
  assert.notEqual(r[0].sub.id, first.id);
});
test('لوحة اليوم: الحالات والبديل الغائب', () => {
  const t = T[5], d = 1, [p1, p2, p3] = lessonsOn(t, d), mk = (p, ack, sub) => ({ id: 'a' + p, date: '2026-12-28', status: 'active', period: p, absentTeacherId: t.id, substituteTeacherId: sub, ack, cellRaw: t.schedule['1-' + p] });
  const { b } = ctx('2026-12-28', [t.id, T[9].id], [mk(p1, 'acknowledged', T[7].id), mk(p2, 'declined', T[8].id), mk(p3, 'pending', T[9].id)]);
  const st = Object.fromEntries(b.cells.filter((c) => c.t.id === t.id).map((c) => [c.p, c.state]));
  assert.deepEqual([st[p1], st[p2], st[p3]], ['done', 'declined', 'conflict']);
  // من هو غائب ومكلَّف معًا يظهر للمسؤول كحصة تحتاج إلى بديل
  assert.ok(b.need.some((c) => c.state === 'conflict'));
});
test('Excel: ما نكتبه يقرؤه Excel، وما يكتبه Excel نقرؤه', async () => {
  const s = sheetOf(T), blob = writeXlsx([s, { name: 'ثانٍ', head: [['أ']], rows: [['x & <y> "z"'], [5]] }]), buf = await blob.arrayBuffer();
  const wb = XLSX.read(buf), rows = XLSX.utils.sheet_to_json(wb.Sheets['الجدول المدرسي'], { header: 1, defval: '' });
  assert.equal(rows.length, T.length + 2); assert.equal(rows[2][1], T[0].name); assert.equal(wb.Sheets['ثانٍ'].A2.v, 'x & <y> "z"'); assert.equal(wb.Sheets['ثانٍ'].A3.v, 5);
  const mine = toDraft((await readXlsx(buf))[0].rows, 'section/grade');
  assert.deepEqual(mine.map((x) => x.schedule), T.map((x) => x.schedule)); assert.deepEqual(diff(mine, T), { added: [], changed: [], removed: [] });
  const w2 = XLSX.utils.book_new(), ws = XLSX.utils.aoa_to_sheet(rows); ws['!merges'] = wb.Sheets['الجدول المدرسي']['!merges']; XLSX.utils.book_append_sheet(w2, ws, 'جدول');
  const theirs = toDraft((await readXlsx(XLSX.write(w2, { type: 'array', bookType: 'xlsx', compression: true })))[0].rows, 'section/grade');
  assert.deepEqual(theirs.map((x) => x.schedule), T.map((x) => x.schedule));
});
test('Excel: الخلية 1/6 التي تحولت إلى تاريخ تعود إلى أصلها', async () => {
  const wb = XLSX.utils.book_new(), ws = { '!ref': 'A1:B1', A1: { t: 'n', v: 46174, z: 'd-mmm' }, B1: { t: 'n', v: 12 } };
  XLSX.utils.book_append_sheet(wb, ws, 's');
  const [s] = await readXlsx(XLSX.write(wb, { type: 'array', bookType: 'xlsx' })); assert.deepEqual(s.rows[0], ['1/6', '12']);
});
test('الجدول: نص ملصق بخلايا مدمجة، وترتيب معكوس، وأيام مكتوبة مع الحصص', () => {
  const t = T.slice(0, 6), P = [1, 2, 3, 4, 5, 6, 7, 8], keys = [0, 1, 2, 3, 4].flatMap((d) => P.map((p) => `${d}-${p}`)), want = t.map((x) => x.schedule);
  const day = ['الأحد', 'الإثنين', 'الثلاثاء', 'الاربعاء', 'الخميس'];
  const paste = [['', ...keys.map((k) => (k.endsWith('-1') ? day[k[0]] : ''))], ['الاسم', ...keys.map((k) => k[2])], ...t.map((x) => [x.name, ...keys.map((k) => x.schedule[k] || '')])].map((r) => r.join('\t')).join('\r\n');
  assert.deepEqual(toDraft(parseTsv(paste)).map((x) => x.schedule), want);
  const rev = [...keys].reverse(), back = [['', ...rev.map((k) => (k.endsWith('-8') ? day[k[0]] : ''))], ['', ...rev.map((k) => k[2])], ...t.map((x) => [x.name, ...rev.map((k) => x.schedule[k] || '')])];
  assert.deepEqual(toDraft(back).map((x) => x.schedule), want);
  const flat = [['المعلم', 'المادة', ...keys.map((k) => `${day[k[0]]} ${k[2]}`), 'النصاب'], ...t.map((x) => [x.name, x.subject, ...keys.map((k) => x.schedule[k] || ''), String(x.weeklyPeriods)])], r = toDraft(flat);
  assert.deepEqual(r.map((x) => x.schedule), want); assert.equal(r[0].expectedWeekly, t[0].weeklyPeriods); assert.equal(verify(r).errors.length, 0);
  assert.equal(findLayout([['أي', 'كلام'], ['1', '2']]), null);
});
test('التحقق: القيم الخاطئة والأسماء المكررة تمنع، وتعارض الصفوف ينبّه', () => {
  const r = verify([{ name: 'سالم النجار', schedule: { '0-1': '1/6', '0-2': 'زز' } }, { name: 'سالم  النجّار', schedule: { '0-1': '1/6' }, expectedWeekly: 3 }, { name: '', schedule: {} }]);
  assert.ok(r.errors.some((e) => /غير مفهومة/.test(e.text))); assert.ok(r.errors.some((e) => /مكرر/.test(e.text))); assert.ok(r.errors.some((e) => /المكتوب في الملف 3/.test(e.text))); assert.ok(r.errors.some((e) => /ناقص/.test(e.text)));
  assert.ok(r.warnings.some((e) => /في الوقت نفسه/.test(e.text)));
});
