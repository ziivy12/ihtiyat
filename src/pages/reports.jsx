import { useEffect, useMemo, useState } from 'preact/hooks';
import { Download, Printer, ChartColumn } from 'lucide-preact';
import * as api from '../lib/api.js';
import { clock, settings, teacherById, teachers, toast } from '../lib/store.js';
import { download, writeXlsx } from '../lib/xlsx.js';
import { ACK, DAYS, ORD, PERIODS, STATUS, addDays, cls, dateAr, dow, weekStart } from '../lib/util.js';
import { Btn, Empty, Field, Page, Seg, Skeleton } from '../ui/kit.jsx';

const F = 'select=id,date,day,period,classLabel,absentTeacherId,absentName,substituteTeacherId,substituteName,staffName,status,ack,declineReason,cancelReason';
export function summarize(rows, absences, list) {
  const m = new Map(list.map((t) => [t.id, { t, done: 0, declined: 0, absent: 0, covered: 0 }])), get = (id, name) => m.get(id) || (m.set(id, { t: { id, name }, done: 0, declined: 0, absent: 0, covered: 0 }), m.get(id));
  const day = [0, 0, 0, 0, 0], per = Array(9).fill(0);
  let total = 0, staff = 0;
  for (const a of rows) {
    if (a.ack === 'declined' && a.substituteTeacherId) get(a.substituteTeacherId, a.substituteName).declined++;
    if (a.status !== 'active' || a.ack === 'declined') continue;
    total++; day[a.day]++; per[a.period]++;
    if (a.substituteTeacherId) get(a.substituteTeacherId, a.substituteName).done++; else staff++;
    get(a.absentTeacherId, a.absentName).covered++;
  }
  for (const b of absences) get(b.teacherId, b.teacherName).absent++;
  return { people: [...m.values()], day, per, total, staff, absent: absences.length };
}
export function Reports() {
  const t = clock.value.date, y = +t.slice(0, 4) - (+t.slice(5, 7) < 8 ? 1 : 0);
  const ranges = { week: [weekStart(t), addDays(weekStart(t), 6)], month: [t.slice(0, 8) + '01', t.slice(0, 8) + '31'], year: [`${y}-08-01`, `${y + 1}-07-31`] };
  const [k, setK] = useState('month'), [own, setOwn] = useState([addDays(t, -30), t]), [d, setD] = useState(null), [sort, setSort] = useState('done'), [from, to] = k === 'own' ? own : ranges[k];
  useEffect(() => { let on = true; setD(null); if (!from || !to || from > to) { setD({ rows: [], abs: [] }); return; } const w = `date=gte.${from}&date=lte.${to}&order=date.asc,id.asc`; Promise.all([api.selectAll('assignments', `${F}&${w}`), api.selectAll('absences', `select=id,date,teacherId,teacherName,note&${w}`)]).then(([rows, abs]) => on && setD({ rows, abs })).catch((e) => { toast(e.message, 'bad'); if (on) setD({ rows: [], abs: [] }); }); return () => { on = false; }; }, [from, to]);
  const s = useMemo(() => d && summarize(d.rows, d.abs, teachers.value.filter((x) => x.active && x.inTimetable)), [d, teachers.value]);
  const people = s?.people.slice().sort((a, b) => (sort === 'name' ? 0 : b[sort] - a[sort]) || a.t.name.localeCompare(b.t.name, 'ar')), max = Math.max(1, ...(people || []).map((x) => x.done)), avg = s && people.length ? s.people.reduce((n, x) => n + x.done, 0) / people.length : 0;
  const Th = ({ id, children, c = 'c' }) => <th class={cls(c, sort === id && 'sorted')} aria-sort={sort === id ? (id === 'name' ? 'ascending' : 'descending') : undefined}><button type="button" onClick={() => setSort(id)}>{children}{sort === id ? ' ↓' : ''}</button></th>;
  const save = () => download(writeXlsx([
    { name: 'ملخص المعلمين', head: [['المعلم', 'المادة', 'النصاب', 'حصص الاحتياط', 'الاعتذارات', 'أيام الغياب', 'حصصه المغطاة']], rows: people.map((x) => [x.t.name, x.t.subject || '', x.t.weeklyPeriods ?? '', x.done, x.declined, x.absent, x.covered]), widths: [26, 20, 10, 14, 12, 12, 14] },
    { name: 'التكليفات', head: [['التاريخ', 'اليوم', 'الحصة', 'الصف', 'المعلم الغائب', 'المعلم البديل', 'الحالة', 'التأكيد', 'السبب']], rows: d.rows.map((a) => [a.date, DAYS[dow(a.date)], a.period, a.classLabel || '', a.absentName || '', a.substituteName || '', STATUS[a.status], ACK[a.ack], a.declineReason || a.cancelReason || '']), widths: [12, 10, 8, 14, 24, 24, 12, 16, 30] },
    { name: 'الغياب', head: [['التاريخ', 'اليوم', 'المعلم', 'ملاحظة']], rows: d.abs.map((a) => [a.date, DAYS[dow(a.date)], a.teacherName || '', a.note || '']), widths: [12, 10, 26, 40] }
  ]), `تقرير الاحتياط ${from} إلى ${to}.xlsx`);
  const Bars = ({ items }) => { const m = Math.max(1, ...items.map((x) => x[1])); return items.map(([l, n]) => <div class="meter" key={l}><span style={{ width: '72px' }}>{l}</span><span class="tr"><i style={{ width: (n / m) * 100 + '%' }} /></span><b class="num">{n}</b></div>); };
  return <Page title="التقارير" sub={`${dateAr(from, { year: true })} إلى ${dateAr(k === 'month' ? addDays(addDays(from, 31).slice(0, 8) + '01', -1) : to, { year: true })}`} actions={s && s.total > 0 && <><Btn icon={Download} onClick={save}>تنزيل Excel</Btn><Btn kind="line" icon={Printer} onClick={() => print()}>طباعة</Btn></>}>
    <div class="no-print"><Seg label="المدة" value={k} onChange={setK} items={[['week', 'هذا الأسبوع'], ['month', 'هذا الشهر'], ['year', 'العام الدراسي'], ['own', 'مدة محددة']]} /></div>
    {k === 'own' && <div class="grid2"><Field label="من"><input type="date" value={own[0]} onInput={(e) => setOwn([e.currentTarget.value, own[1]])} /></Field><Field label="إلى"><input type="date" value={own[1]} onInput={(e) => setOwn([own[0], e.currentTarget.value])} /></Field></div>}
    {!s ? <Skeleton /> : <>
      <div class="stats"><div><b>{s.total}</b><span>حصص احتياط</span></div><div><b>{s.absent}</b><span>أيام غياب</span></div><div><b>{people.reduce((n, x) => n + x.declined, 0)}</b><span>اعتذارات</span></div><div><b>{avg.toFixed(1)}</b><span>متوسط المعلم</span></div></div>
      {s.total + s.absent === 0 ? <div class="rows"><Empty icon={ChartColumn} title="لا بيانات في هذه المدة">تظهر الأرقام هنا بعد توزيع حصص الاحتياط.</Empty></div> : <>
        <div class="grid2"><section class="card"><h2>حسب اليوم</h2><Bars items={s.day.map((n, i) => [DAYS[i], n])} /></section><section class="card"><h2>حسب الحصة</h2><Bars items={PERIODS.map((p) => [ORD[p], s.per[p]])} /></section></div>
        <h2>عدل التوزيع</h2><div class="scroll"><table><thead><tr><Th id="name" c="name">المعلم</Th><Th id="done" c="">حصص الاحتياط</Th><Th id="declined">اعتذر</Th><Th id="absent">غاب</Th><Th id="covered">غُطّيت له</Th></tr></thead><tbody>{people.map((x) => <tr key={x.t.id}><td class="name">{x.t.name}</td><td style={{ minWidth: '130px' }}><div class="meter"><b class="num" style={{ width: '22px' }}>{x.done}</b><span class="tr"><i style={{ width: (x.done / max) * 100 + '%' }} /></span></div></td><td class="c">{x.declined || '·'}</td><td class="c">{x.absent || '·'}</td><td class="c">{x.covered || '·'}</td></tr>)}</tbody></table></div></>}
    </>}
  </Page>;
}
