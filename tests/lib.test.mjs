// اختبارات المنطق المشترك: الجدول والأيام والتوزيع العادل ومطابقة الحسابات
import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeTimetable } from '../tools/local/db.mjs';
import L from '../src/js/logic.js';

const T = fakeTimetable().map((t, i) => ({ ...t, id: 't' + i, sourceId: 'T' + String(i + 1).padStart(2, '0'), active: true, inTimetable: true, uid: 'u' + i, subTotal: 0 }));

test('خلية الجدول: أرقام عربية ومسافات، وصيغتا الشعبة والصف', () => {
  assert.equal(L.classLabel(L.parseCell(' ٢ / ٧ ')), 'السابع / 2'); assert.equal(L.classLabel(L.parseCell('7/2', 'grade/section')), 'السابع / 2'); assert.equal(L.parseCell('x').valid, false); assert.equal(L.parseCell(''), null);
});
test('اليوم الدراسي والتاريخ بتوقيت مسقط', () => {
  assert.equal(L.schoolDayIndex('2026-12-27'), 0); assert.equal(L.schoolDayIndex('2027-01-01'), -1); assert.equal(L.schoolDayIndex('2026-02-30'), -1);
  assert.equal(L.todayMuscat(new Date('2026-12-27T21:30:00Z')), '2026-12-28'); assert.equal(L.formatTimeAr('13:00'), '1:00 م'); assert.equal(L.formatTimeAr('00:05'), '12:05 ص');
});
test('حالة التأكيد تتغير عند بداية الحصة', () => {
  const a = { status: 'active', ack: 'pending', date: '2026-12-28', start: '08:10' }, at = Date.UTC(2026, 11, 28, 4, 10);
  assert.equal(L.ackState(a, at - 1000), 'pending'); assert.equal(L.ackState(a, at + 1000), 'overdue'); assert.equal(L.ackState({ ...a, ack: 'declined' }, at), 'declined'); assert.equal(L.ackState({ ...a, status: 'cancelled' }), 'cancelled');
});
test('أوقات الحصص: الرسمي سليم، والتداخل يُكتشف', () => {
  assert.deepEqual(L.validateBell(L.OFFICIAL_BELL), { errors: [], warnings: [] }); assert.deepEqual(L.validateBell(L.WINTER_BELL), { errors: [], warnings: [] });
  const b = structuredClone(L.OFFICIAL_BELL); b.periods[1].start = '08:00'; assert.ok(L.validateBell(b).errors.length);
});
test('التوزيع التلقائي: لا تعارض ولا غائب، والأقل عبئًا أولًا', () => {
  for (let day = 0; day < 5; day++) for (const n of [1, 4, 9]) {
    const out = T.slice(3, 3 + n).map((t) => t.id), t = T[3], periods = [1, 2, 3, 4, 5, 6, 7, 8].filter((p) => t.schedule[`${day}-${p}`]), r = L.autoAssign(T, periods, { day, absentIds: out });
    assert.deepEqual(r.unfilled, []); for (const [p, id] of Object.entries(r.picks)) { assert.ok(!out.includes(id)); assert.ok(!T.find((x) => x.id === id).schedule[`${day}-${p}`]); }
    assert.equal(new Set(Object.values(r.picks)).size, periods.length, 'لا أحد يأخذ حصتين والمتاحون كثر');
  }
  const free = L.availability(T, { day: 1, period: 2, absentIds: [], busyIds: [] }).available, busy = T.map((t) => (t.id === free[0].id ? { ...t, subTotal: 5 } : t));
  assert.ok(L.availability(busy, { day: 1, period: 2, absentIds: [], busyIds: [] }).available.findIndex((t) => t.id === free[0].id) > 5);
});
test('التحقق من الجدول المستورد', () => {
  const rows = [{ name: 'سالم النجار', schedule: { '0-1': '1/5' } }, { name: 'سالم  النجار', schedule: { '0-1': '1/5' } }, { name: '', schedule: {} }, { name: 'خالد', schedule: { '0-2': 'س', '6-1': '1/5' } }];
  const m = L.verifyTimetable(rows).map((i) => i.level + ':' + i.message.slice(0, 12)); for (const x of ['error:اسم مكرر مع ', 'warning:الصف الخامس ', 'error:اسم المعلم ف', 'error:قيمة غير مفه', 'error:يوم أو حصة خ']) assert.ok(m.includes(x), x + '\n' + m.join('\n'));
});
test('مطابقة قائمة الحسابات بأسماء الجدول', async () => {
  Object.assign(globalThis, { document: { documentElement: { dataset: {} } }, matchMedia: () => ({ matches: false, addEventListener() {} }) }); const { matchRows } = await import('../src/js/pages/users.js');
  const t = [{ id: 1, name: 'سالم النجار', sourceId: 'T01' }, { id: 2, name: 'خالد الكاتب', sourceId: 'T02' }, { id: 3, name: 'ناصر', sourceId: 'T03' }, { id: 4, name: 'ناصر', sourceId: 'T04' }];
  const r = matchRows([['٩١٠٠٠١', 'سالم بن حمد النجّار'], ['خالد الكاتب', 910002], ['910003', 'ناصر'], ['T04', '910004', 'ناصر'], ['بلا رقم'], ['910005', 'غير موجود هنا']], t);
  assert.deepEqual(r.map((x) => [x.employeeId, x.t?.id ?? null]), [['910001', 1], ['910002', 2], ['910003', null], ['910004', 4], ['910005', null]]);
});
