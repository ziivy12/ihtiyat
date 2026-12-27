import { useMemo, useState } from 'preact/hooks';
import { Download, FileUp, UserSearch } from 'lucide-preact';
import { clock, data, settings, teachers } from '../lib/store.js';
import { lessonsOn } from '../lib/assign.js';
import { sheetOf } from '../lib/timetable.js';
import { download, writeXlsx } from '../lib/xlsx.js';
import { DAYS, ORD, PERIODS, classLabel, cls, dow, matches, parseCell, timeAr, today, nLessons, nTeachers } from '../lib/util.js';
import { Btn, Empty, Page, SearchBox, Seg } from '../ui/kit.jsx';
import { nowPeriod } from './today.jsx';

export function Timetable() {
  const t = clock.value.date, now = nowPeriod(t), [mode, setMode] = useState('t'), [d, setD] = useState(Math.min(dow(t), 4)), [p, setP] = useState(now || 1), [c, setC] = useState(''), [q, setQ] = useState('');
  const st = settings.value, fmt = st.cellFormat, all = teachers.value.filter((x) => x.inTimetable), out = new Set((data.value.absences || []).filter((a) => a.date === t).map((a) => a.teacherId));
  const classes = useMemo(() => [...new Set(all.flatMap((x) => Object.values(x.schedule || {})))].map((r) => [r, parseCell(r, fmt)]).filter((x) => x[1].valid).sort((a, b) => a[1].grade - b[1].grade || a[1].section - b[1].section).map((x) => x[0]), [teachers.value, fmt]);
  const cur = classes.includes(c) ? c : classes[0], isToday = d === dow(t);
  const save = () => download(writeXlsx([sheetOf([...all].sort((a, b) => (a.sourceId || 'Z').localeCompare(b.sourceId || 'Z')))]), `الجدول المدرسي ${st.academicYear?.replace('/', '-') || ''}.xlsx`);
  const free = all.filter((x) => x.active && !x.schedule?.[`${d}-${p}`]);
  return <Page title="الجدول المدرسي" sub={`${nTeachers(all.length)}${st.academicYear ? ` · العام ${st.academicYear}` : ''}`} actions={<><Btn icon={Download} kind="line" onClick={save}>تنزيل Excel</Btn><a class="btn soft" href="#/admin/timetable/import"><FileUp size={18} aria-hidden="true" /><span>تحديث الجدول</span></a></>}>
    <Seg label="العرض" value={mode} onChange={setMode} items={[['t', 'المعلمون'], ['c', 'الصفوف'], ['f', 'المتاحون']]} />
    {mode !== 'c' && <Seg label="اليوم" value={d} onChange={setD} items={[0, 1, 2, 3, 4].map((i) => [i, DAYS[i]])} />}
    {mode === 't' && <><SearchBox value={q} onInput={setQ} placeholder="ابحث باسم المعلم أو المادة" />
      <div class="scroll"><table><thead><tr><th class="name">المعلم</th>{PERIODS.map((x) => <th class={cls('c', isToday && x === now && 'sorted')} key={x}>{x}<br /><small class="muted">{timeAr(st.periods?.[x - 1]?.start, false)}</small></th>)}<th class="c">اليوم</th></tr></thead>
        <tbody>{all.filter((x) => matches(q, x.name, x.subject)).map((x) => <tr key={x.id}><td class="name"><a href={'#/admin/teachers/' + x.id} style={{ color: 'inherit', textDecoration: 'none' }}>{x.name}</a></td>{PERIODS.map((y) => { const v = x.schedule?.[`${d}-${y}`]; return <td key={y} class={cls('c', v ? 'les' : 'free', v && isToday && out.has(x.id) && 'off')}>{v ? <span><bdi>{v}</bdi></span> : '·'}</td>; })}<td class="c">{lessonsOn(x, d).length}</td></tr>)}</tbody></table></div></>}
    {mode === 'c' && (cur ? <><div class="chips">{classes.map((x) => <button type="button" key={x} class={cls('chip', x === cur && 'on')} aria-pressed={x === cur} onClick={() => setC(x)}><bdi>{x}</bdi></button>)}</div>
      <h2>{classLabel(cur, fmt)}</h2><div class="scroll"><table><thead><tr><th class="name">اليوم</th>{PERIODS.map((x) => <th key={x} class="c">{x}</th>)}</tr></thead><tbody>{[0, 1, 2, 3, 4].map((i) => <tr key={i}><td class="name">{DAYS[i]}</td>{PERIODS.map((y) => { const w = all.filter((x) => x.schedule?.[`${i}-${y}`] === cur); return <td key={y} class="c">{w.length ? w.map((x) => <div key={x.id}><b>{x.name}</b><br /><small class="muted">{x.subject}</small></div>) : <span class="muted">·</span>}</td>; })}</tr>)}</tbody></table></div></> : <Empty title="لا صفوف في الجدول" />)}
    {mode === 'f' && <><div class="chips" role="group" aria-label="الحصة">{PERIODS.map((x) => <button type="button" key={x} class={cls('chip', x === p && 'on')} aria-pressed={x === p} onClick={() => setP(x)}>ح{x}</button>)}</div>
      <p class="muted">{nTeachers(free.length)} بلا حصة يوم {DAYS[d]} في الحصة {ORD[p]}{isToday && now === p ? '، الآن' : ''}.</p>
      <div class="rows">{free.sort((a, b) => lessonsOn(a, d).length - lessonsOn(b, d).length || a.name.localeCompare(b.name, 'ar')).map((x) => <a class="item" key={x.id} href={'#/admin/teachers/' + x.id}><span class="grow"><b>{x.name}</b><small>{x.subject} · {nLessons(lessonsOn(x, d).length)} في اليوم</small></span>{isToday && out.has(x.id) && <span class="tag bad">غائب اليوم</span>}</a>)}{!free.length && <Empty icon={UserSearch} title="لا يوجد معلم متاح" />}</div></>}
  </Page>;
}
