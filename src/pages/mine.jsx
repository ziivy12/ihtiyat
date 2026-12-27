import { useState } from 'preact/hooks';
import { CalendarOff, Send, Undo2 } from 'lucide-preact';
import { data, myRequests, settings, clock } from '../lib/store.js';
import { requestAbsence, withdrawRequest } from '../lib/actions.js';
import { DAYS, KINDS, PERIODS, REQ_STATUS, addDays, classLabel, count, dateAr, dow, isSchoolDay, nLessons, schoolDayFrom, timeAr } from '../lib/util.js';
import { ActBtn, Btn, Empty, Field, Page, Seg, Tag, ask } from '../ui/kit.jsx';

export function WeekTable({ schedule = {}, today }) {
  const per = settings.value.periods || [];
  return <table class="wt"><caption class="vh">الجدول الأسبوعي</caption><thead><tr><td />{PERIODS.map((p) => <th scope="col" key={p}>{p}<small>{timeAr(per[p - 1]?.start, false)}</small></th>)}</tr></thead>
    <tbody>{[0, 1, 2, 3, 4].map((d) => <tr key={d} class={d === today ? 'on' : ''}><th scope="row">{DAYS[d]}</th>{PERIODS.map((p) => { const v = schedule[`${d}-${p}`]; return <td key={p} class={v ? 'has' : 'no'}>{v && <bdi title={classLabel(v, settings.value.cellFormat)}>{v}</bdi>}</td>; })}</tr>)}</tbody></table>;
}
export function MyTable() {
  const me = data.value.me, n = Object.keys(me?.schedule || {}).length;
  return <Page title="جدولي" sub={`${nLessons(n)} في الأسبوع${me?.subject ? ' · ' + me.subject : ''}`}>{n ? <div class="card"><WeekTable schedule={me.schedule} today={dow(clock.value.date)} /><p class="muted"><small>الرقم 1/6 يعني {classLabel('1/6', settings.value.cellFormat)}.</small></p></div> : <Empty icon={CalendarOff} title="لا حصص في جدولك">سيظهر جدولك هنا عندما يضيفه مسؤول الاحتياط.</Empty>}</Page>;
}

export function MyAbsence() {
  const t = clock.value.date, first = schoolDayFrom(t), blank = { from: first, to: first, kind: 'sick', reason: '' };
  const [f, setF] = useState(blank), [err, setErr] = useState(''), [many, setMany] = useState(false), set = (k) => (e) => { const v = e.currentTarget.value; setF((x) => ({ ...x, [k]: v, ...(k === 'from' && (!many || x.to < v) ? { to: v } : {}) })); setErr(''); };
  let days = 0, lessons = 0;
  if (f.from && f.to && f.to >= f.from) for (let d = f.from, i = 0; d <= f.to && i < 20; d = addDays(d, 1), i++) if (isSchoolDay(d)) { days++; lessons += PERIODS.filter((p) => data.value.me?.schedule?.[`${dow(d)}-${p}`]).length; }
  const send = async () => {
    const bad = !f.from || !f.to ? 'حدد اليوم.' : f.from < t ? 'لا يمكن طلب غياب ليوم مضى.' : f.to < f.from ? 'تاريخ النهاية قبل تاريخ البداية.' : !days ? 'اختر يومًا دراسيًا من الأحد إلى الخميس.' : '';
    if (bad) return setErr(bad);
    if (await requestAbsence(f)) setF(blank);
  };
  return <Page title="غيابي" sub="يصل طلبك إلى مسؤول الاحتياط ليعتمده ويوزّع حصصك." narrow>
    <section class="card">
      <Seg label="المدة" value={many} onChange={(v) => { setMany(v); if (!v) setF({ ...f, to: f.from }); }} items={[[false, 'يوم واحد'], [true, 'أكثر من يوم']]} />
      <div class="grid2"><Field label={many ? 'من' : 'اليوم'} hint={f.from && dateAr(f.from)}><input type="date" min={t} value={f.from} onInput={set('from')} /></Field>{many && <Field label="إلى" hint={f.to && dateAr(f.to)}><input type="date" min={f.from || t} max={f.from ? addDays(f.from, 13) : undefined} value={f.to} onInput={set('to')} /></Field>}</div>
      <Field label="نوع الغياب"><select value={f.kind} onChange={set('kind')}>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
      <Field label="تفاصيل (اختياري)"><textarea rows="2" maxLength="300" value={f.reason} onInput={set('reason')} /></Field>
      {err ? <p class="alert" role="alert">{err}</p> : days > 0 && <p class="muted">{count(days, 'يوم دراسي واحد', 'يومان دراسيان', 'أيام دراسية')}، وتحتاج {lessons ? count(lessons, 'حصة واحدة', 'حصتان', 'حصص') : 'لا حصص'} إلى بديل.</p>}
      <ActBtn kind="primary" icon={Send} wide onAct={send}>إرسال الطلب</ActBtn>
    </section>
    <h2>طلباتي</h2>
    {myRequests.value.length ? <div class="rows">{myRequests.value.map((r) => <div class="item" key={r.id}><span class="grow"><b>{r.dateFrom === r.dateTo ? dateAr(r.dateFrom) : `${dateAr(r.dateFrom)} إلى ${dateAr(r.dateTo)}`}</b><small>{[KINDS[r.kind], r.reason, r.decisionNote && `رد المسؤول: ${r.decisionNote}`].filter(Boolean).join(' · ')}</small></span>
      <Tag tone={{ pending: 'wait', approved: 'ok', rejected: 'bad' }[r.status]}>{REQ_STATUS[r.status]}</Tag>
      {r.status === 'pending' && <Btn small kind="ghost" icon={Undo2} aria-label="سحب الطلب" onClick={async () => { if (await ask({ title: 'سحب طلب الغياب؟', yes: 'سحب الطلب', danger: true })) await withdrawRequest(r); }} />}</div>)}</div> : <Empty icon={CalendarOff} title="لا طلبات سابقة" />}
  </Page>;
}
