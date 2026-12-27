// شاشة اليوم للمسؤول: من غاب، وأي حصصه بلا بديل، وتوزيعها
import { useEffect, useMemo, useState } from 'preact/hooks';
import { ChevronLeft, ChevronRight, Check, Clock, X, TriangleAlert, UserPlus, Sparkles, Printer, Share2, Trash2, CalendarCheck2, UserX, BellRing, Repeat2, Ban, MessageCircle, BriefcaseBusiness } from 'lucide-preact';
import * as api from '../lib/api.js';
import { board, boardLoad, clock, data, day, dayAssignments, pendingRequests, profile, setDay, settings, teachers, toast, loadDay } from '../lib/store.js';
import { addAbsences, assign, cancelAbsence, cancelAssignment, remind, sendWhatsapp, whatsappReady } from '../lib/actions.js';
import { availability, candidates, lessonsOn, plan } from '../lib/assign.js';
import { ACK, DAYS, ORD, PERIODS, STATUS, addDays, classLabel, cls, count, dateAr, dow, firstTwo, matches, mins, nLessons, nLessonsAcc, nTeachers, parseCell, rangeAr, relDay, stampAr, stepSchoolDay, timeAr, weekDays, today } from '../lib/util.js';
import { ActBtn, Btn, Empty, Field, SearchBox, Seg, Sheet, Skeleton, Tag, ask, copy } from '../ui/kit.jsx';
import { go } from '../ui/router.js';

export const breakAfter = () => {
  const { periods = [], recess } = settings.value, r = mins(recess?.start);
  if (r === null) return 0;
  return periods.filter((p) => mins(p?.end) !== null && mins(p.end) <= r).length % 8;
};
export const nowPeriod = (date) => (date === clock.value.date ? (settings.value.periods || []).findIndex((p) => clock.value.min >= mins(p?.start) && clock.value.min < mins(p?.end)) + 1 : 0);
export const isPast = (date, p) => date < clock.value.date || (date === clock.value.date && clock.value.min >= (mins(settings.value.periods?.[p - 1]?.end) ?? 1e9));

export function Eight({ children }) {
  const b = breakAfter(), vars = b ? { '--before': String(b), '--after': String(8 - b) } : { '--before': '8', '--after': '1' };
  const list = [...children];
  if (b) list.splice(b, 0, <i class="gap" key="gap" />);
  return <div class="p8" style={b ? vars : { gridTemplateColumns: 'repeat(8, 1fr)' }}>{list}</div>;
}

function Week() {
  const d = day.value, t = clock.value.date, abs = data.value.absences || [], as = data.value.assignments || [], byId = teachers.value;
  const info = useMemo(() => new Map(weekDays(d).map((x) => {
    const out = abs.filter((a) => a.date === x);
    const need = out.reduce((n, a) => { const tt = byId.find((z) => z.id === a.teacherId); return n + (tt ? lessonsOn(tt, dow(x)).length : 0); }, 0) - as.filter((a) => a.date === x && a.ack !== 'declined').length;
    return [x, out.length ? (need > 0 ? 'need' : 'ok') : ''];
  })), [d, abs, as, byId]);
  return <div class="week" role="group" aria-label="اختيار اليوم">
    <Btn kind="ghost" icon={ChevronRight} aria-label="الأسبوع السابق" onClick={() => setDay(addDays(weekDays(d)[0], -7))} />
    {weekDays(d).map((x) => <button type="button" key={x} class={cls('d', x === d && 'on', x === t && 'today')} aria-pressed={x === d} aria-label={dateAr(x) + (info.get(x) === 'need' ? '، فيه حصص بلا بديل' : info.get(x) ? '، فيه غياب' : '')} onClick={() => setDay(x)}>{DAYS[dow(x)]}<b>{+x.slice(8)}</b>{info.get(x) && <i class={info.get(x)} />}</button>)}
    <Btn kind="ghost" icon={ChevronLeft} aria-label="الأسبوع التالي" onClick={() => setDay(addDays(weekDays(d)[0], 7))} />
  </div>;
}

const CELL = { open: ['بلا بديل', null], wait: ['بانتظار التأكيد', Clock], done: ['مؤكدة', Check], declined: ['اعتذر البديل', X], conflict: ['البديل غائب', TriangleAlert] };
function Cell({ c, t, onOpen }) {
  if (!c) return <span class="cell none" aria-hidden="true" />;
  const [label, Icon] = CELL[c.state], past = isPast(day.value, c.p), who = c.a?.substituteName;
  return <button type="button" class={cls('cell', c.state, past && 'past')} onClick={() => onOpen(c, t)} aria-label={`الحصة ${ORD[c.p]}، صف ${classLabel(c.raw, settings.value.cellFormat)}، ${t.name}: ${label}${who ? '، ' + who : ''}`}>
    <bdi>{c.raw}</bdi>{Icon ? <Icon size={14} strokeWidth={2.6} aria-hidden="true" /> : null}<span class="who">{who ? firstTwo(who) : 'اختر بديلًا'}</span>
  </button>;
}

export function Today({ open, add }) {
  const b = board.value, d = day.value, [view, setView] = useState('grid'), [sheet, setSheet] = useState(add ? { k: 'add' } : null), fmt = settings.value.cellFormat;
  useEffect(() => { loadDay(d); }, [d]);
  // رابط إشعار يفتح تكليفًا محددًا
  useEffect(() => {
    if (!open) return;
    let on = true;
    api.select('assignments', `id=eq.${encodeURIComponent(open)}&select=*`).then(([a]) => { if (!on) return; if (!a) { toast('لم يُعثر على هذا التكليف.', 'warn'); return; } setDay(a.date); setSheet({ k: 'as', id: a.id, row: a }); }).catch((e) => toast(e.message, 'bad'));
    go('/admin', true);
    return () => { on = false; };
  }, [open]);
  const openCell = (c, t) => setSheet(c.a ? { k: 'as', id: c.a.id, row: c.a } : { k: 'pick', p: c.p, raw: c.raw, t });
  const close = () => setSheet(null);
  const needNow = b ? b.need.filter((c) => !isPast(d, c.p)) : [];
  const toPlan = needNow.length ? needNow : b?.need || [];
  const reqs = pendingRequests.value;
  const waitList = b ? b.cells.filter((c) => c.state === 'wait' && c.a.substituteUid && !isPast(d, c.p)).map((c) => c.a) : [];

  return <div class="page">
    <Week />
    {reqs.length > 0 && <a class="banner mark" href="#/admin/absences?req=1"><UserX size={22} aria-hidden="true" /><div><b>{count(reqs.length, 'طلب غياب ينتظر قرارك', 'طلبا غياب ينتظران قرارك', 'طلبات غياب تنتظر قرارك')}</b>{reqs.slice(0, 3).map((r) => r.teacherName).join('، ')}</div><span class="btn small soft">مراجعة</span></a>}
    {!b ? <Skeleton rows={4} /> : <>
      <Headline b={b} d={d} />
      {b.rows.length > 0 && <>
        <Seg label="طريقة العرض" value={view} onChange={setView} items={[['grid', 'حسب المعلم'], ['list', 'كشف الحصص']]} />
        {view === 'grid' ? <Grid b={b} d={d} onCell={openCell} /> : <Kashf b={b} onCell={openCell} />}
        <div class="row-acts no-print">
          <Btn icon={UserPlus} kind="line" onClick={() => setSheet({ k: 'add' })}>تسجيل غياب</Btn>
          {waitList.length > 0 && <ActBtn icon={BellRing} kind="line" onAct={() => remind(waitList)}>تذكير غير المؤكدين ({waitList.length})</ActBtn>}
          <Btn icon={Share2} kind="line" onClick={() => share(b)}>مشاركة الكشف</Btn>
          <Btn icon={Printer} kind="line" onClick={() => print()}>طباعة</Btn>
        </div>
        <PrintSheet b={b} />
      </>}
      {b.rows.length === 0 && <Empty icon={CalendarCheck2} title="لا غياب مسجّل" action={<Btn kind="primary" icon={UserPlus} onClick={() => setSheet({ k: 'add' })}>تسجيل غياب</Btn>}>سجّل المعلمين الغائبين لتظهر حصصهم هنا وتوزعها على البدلاء.</Empty>}
      {toPlan.length > 0 && <div class="cta no-print"><Btn kind="primary" icon={Sparkles} onClick={() => setSheet({ k: 'plan', list: toPlan })}>توزيع {nLessonsAcc(toPlan.length)}</Btn></div>}
    </>}
    {sheet?.k === 'add' && <AddAbsence date={d} onClose={close} />}
    {sheet?.k === 'pick' && <Picker {...sheet} date={d} fmt={fmt} onClose={close} />}
    {sheet?.k === 'as' && <AssignmentSheet id={sheet.id} row={sheet.row} onClose={close} onReassign={(a) => setSheet({ k: 'pick', p: a.period, raw: a.cellRaw, t: teachers.value.find((t) => t.id === a.absentTeacherId) || { id: a.absentTeacherId, name: a.absentName, schedule: {} }, a })} />}
    {sheet?.k === 'plan' && <PlanSheet list={sheet.list} date={d} onClose={close} />}
  </div>;
}

function Headline({ b, d }) {
  const n = b.need.length;
  if (!b.rows.length) return <header class="headline"><p class="muted">{dateAr(d, { year: true })}</p></header>;
  const bits = [nTeachers(b.rows.length) + (b.rows.length === 2 ? ' غائبان' : b.rows.length === 1 ? ' غائب' : ' غائبون').replace('غائبون', b.rows.length <= 10 ? 'غائبون' : 'غائبًا'), nLessons(b.total)];
  if (b.wait) bits.push(`${b.wait} بانتظار التأكيد`);
  if (b.declined) bits.push(count(b.declined, 'اعتذار واحد', 'اعتذاران', 'اعتذارات'));
  if (b.conflict) bits.push(`${b.conflict} بديلها غائب`);
  return <header class="headline"><p class="muted">{dateAr(d, { year: true })}</p>
    <h1>{n ? <><span class="hl">{n === 1 ? 'حصة واحدة' : count(n, 'حصة', 'حصتان', 'حصص')}</span> بلا بديل</> : b.total === 0 ? 'لا حصص للغائبين في هذا اليوم' : b.wait ? 'كل الحصص موزّعة' : 'كل الحصص موزّعة ومؤكدة'}</h1>
    {b.total > 0 && <div class="bar" role="img" aria-label={`${b.done} مؤكدة، ${b.wait} بانتظار التأكيد، ${n} بلا بديل`}>{[['done', b.done], ['wait', b.wait], ['need', n]].filter((x) => x[1]).map(([k, v]) => <i key={k} class={k} style={{ flexGrow: v }} />)}</div>}
    <p class="muted">{bits.join(' · ')}</p></header>;
}

function Grid({ b, d, onCell }) {
  const now = nowPeriod(d), per = settings.value.periods || [];
  return <section class="board">
    <div class="ph"><Eight>{PERIODS.map((p) => <span key={p} class={p === now ? 'now' : ''}>{p}<small>{timeAr(per[p - 1]?.start, false)}</small></span>)}</Eight></div>
    {b.rows.map((r) => <article class="abs" key={r.ab.id}>
      <header><div><h3>{r.t.name}</h3><small>{[r.t.subject, r.cells.some(Boolean) ? '' : 'لا حصص له في هذا اليوم', r.ab.note].filter(Boolean).join(' · ')}</small></div>
        <Btn kind="ghost" small icon={Trash2} aria-label={`إلغاء غياب ${r.t.name}`} onClick={() => dropAbsence(r)} /></header>
      <Eight>{r.cells.map((c, i) => <Cell key={i} c={c} t={r.t} onOpen={onCell} />)}</Eight>
    </article>)}
    <footer class="legend" aria-hidden="true"><span><i class="open" />بلا بديل</span><span><i class="wait" />بانتظار التأكيد</span><span><i class="done" />مؤكدة</span><span><i class="declined" />اعتذار أو بديل غائب</span></footer>
  </section>;
}
async function dropAbsence(r) {
  const n = r.cells.filter((c) => c?.a).length;
  if (await ask({ title: `إلغاء غياب ${r.t.name}؟`, body: n ? `سيُلغى معه ${count(n, 'تكليف واحد', 'تكليفان', 'تكليفات')} ويصل إشعار إلى المعلمين البدلاء.` : 'لن يُحسب غائبًا في هذا اليوم.', yes: 'إلغاء الغياب', danger: true })) await cancelAbsence(r.ab.id);
}

function Kashf({ b, onCell }) {
  const per = settings.value.periods || [];
  return <section class="rows kashf no-print">{PERIODS.map((p) => { const list = b.cells.filter((c) => c.p === p); return list.length > 0 && <section key={p}>
    <h3>الحصة {ORD[p]} <small>{rangeAr(per[p - 1]?.start, per[p - 1]?.end)}</small></h3>
    {list.map((c) => <button type="button" class="item" key={c.t.id} onClick={() => onCell(c, c.t)}><bdi class="code">{c.raw}</bdi><span class="grow"><b>{c.a?.substituteName || 'بلا بديل'}</b><small>بدلًا من {c.t.name}</small></span><StateTag c={c} /></button>)}
  </section>; })}</section>;
}
const StateTag = ({ c }) => { const tone = { open: 'mark', wait: 'wait', done: 'ok', declined: 'bad', conflict: 'bad' }[c.state], [t, I] = CELL[c.state]; return <Tag tone={tone} icon={I}>{t}</Tag>; };

function PrintSheet({ b }) {
  const per = settings.value.periods || [];
  return <section class="print-only"><h1>كشف حصص الاحتياط</h1><p>مدرسة زياد بن المهلب للتعليم الأساسي — {dateAr(b.date, { year: true })}</p>
    <table><thead><tr><th>الحصة</th><th>الوقت</th><th>الصف</th><th>المعلم الغائب</th><th>المادة</th><th>المعلم البديل</th><th>التوقيع</th></tr></thead>
      <tbody>{b.cells.slice().sort((x, y) => x.p - y.p).map((c) => <tr key={c.t.id + c.p}><td>{ORD[c.p]}</td><td>{rangeAr(per[c.p - 1]?.start, per[c.p - 1]?.end)}</td><td>{classLabel(c.raw, settings.value.cellFormat)}</td><td>{c.t.name}</td><td>{c.t.subject}</td><td>{c.state === 'declined' || c.state === 'conflict' ? '' : c.a?.substituteName || ''}</td><td /></tr>)}</tbody></table></section>;
}
async function share(b) {
  const lines = [`حصص الاحتياط — ${dateAr(b.date)}`, ''];
  for (const p of PERIODS) { const l = b.cells.filter((c) => c.p === p); if (!l.length) continue; lines.push(`الحصة ${ORD[p]} (${rangeAr(settings.value.periods?.[p - 1]?.start, settings.value.periods?.[p - 1]?.end)}):`, ...l.map((c) => `• ${classLabel(c.raw, settings.value.cellFormat)}: ${['done', 'wait'].includes(c.state) ? c.a.substituteName : 'لم يُحدَّد بعد'} (بدلًا من ${c.t.name})`), ''); }
  const text = lines.join('\n').trim();
  if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ text }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  toast(await copy(text) ? 'نُسخ الكشف، ألصقه في المحادثة' : 'تعذر النسخ', 'good');
}

function AddAbsence({ date, onClose }) {
  const [q, setQ] = useState(''), [sel, setSel] = useState([]), [note, setNote] = useState(''), [dt, setDt] = useState(date), [busy, setBusy] = useState(false);
  const d = dow(dt), ok = d <= 4, already = new Set((data.value.absences || []).filter((a) => a.date === dt).map((a) => a.teacherId));
  const list = teachers.value.filter((t) => t.active && matches(q, t.name, t.subject, t.employeeId, t.sourceId));
  const subs = (data.value.assignments || []).filter((a) => a.date === dt && sel.includes(a.substituteTeacherId));
  const save = async () => { setBusy(true); const r = await addAbsences(dt, sel, note); setBusy(false); if (r) { if (dt !== day.value) setDay(dt); onClose(); } };
  return <Sheet title="تسجيل غياب" sub={dateAr(dt)} onClose={onClose} footer={<Btn kind="primary" busy={busy} disabled={!sel.length || !ok} onClick={save}>{sel.length ? `تسجيل غياب ${sel.length === 1 ? 'معلم واحد' : count(sel.length, 'معلم', 'معلمَين', 'معلمين', 'معلم', 'معلمًا')}` : 'اختر المعلمين'}</Btn>}>
    <Field label="اليوم" error={ok ? '' : 'اختر يومًا دراسيًا من الأحد إلى الخميس.'}><input type="date" value={dt} onInput={(e) => e.currentTarget.value && setDt(e.currentTarget.value)} /></Field>
    <SearchBox auto value={q} onInput={setQ} placeholder="ابحث باسم المعلم أو المادة" />
    {sel.length > 0 && <div class="chips">{sel.map((id) => { const t = teachers.value.find((x) => x.id === id); return <button type="button" class="chip on" key={id} aria-label={`إزالة ${t.name}`} onClick={() => setSel(sel.filter((x) => x !== id))}>{t.name} ×</button>; })}</div>}
    {subs.length > 0 && <p class="alert warn">{subs.map((a) => a.substitutePlainName || a.substituteName).filter((x, i, l) => l.indexOf(x) === i).join('، ')}: لديه احتياط في هذا اليوم، وستحتاج حصته إلى بديل آخر.</p>}
    <div class="rows">{list.map((t) => { const n = ok ? lessonsOn(t, d).length : 0, dis = already.has(t.id), on = sel.includes(t.id); return <button type="button" key={t.id} class={cls('item', on && 'cand pick')} disabled={dis} aria-pressed={on} onClick={() => setSel(on ? sel.filter((x) => x !== t.id) : [...sel, t.id])}><span class="grow"><b>{t.name}</b><small>{[t.subject, dis ? 'مسجّل غائبًا' : nLessons(n)].filter(Boolean).join(' · ')}</small></span>{on && <Check size={20} aria-hidden="true" />}</button>; })}{!list.length && <Empty title="لا نتائج">جرّب جزءًا من الاسم.</Empty>}</div>
    <Field label="ملاحظة (اختياري)"><input value={note} maxLength="200" onInput={(e) => setNote(e.currentTarget.value)} /></Field>
  </Sheet>;
}

const ctxOf = (date, extra) => ({ teachers: teachers.value, d: dow(date), out: board.value?.out || new Set(), act: dayAssignments.value.filter((a) => a.status === 'active'), load: boardLoad.value, fmt: settings.value.cellFormat, ...extra });
const why = (s) => [s.sameSubject && ['نفس المادة', 'brand'], s.knows && ['يدرّس هذا الصف', 'brand'], [s.own + s.subs ? `${nLessons(s.own + s.subs)} في اليوم` : 'بلا حصص في اليوم'], [s.month ? `احتياط الشهر: ${s.month}` : 'لا احتياط هذا الشهر'], s.run >= 5 && [`${s.run} حصص متتالية`, 'wait']].filter(Boolean);

function Picker({ date, p, raw, t: absent, a, fmt, planned, onClose, onPick }) {
  const [q, setQ] = useState(''), [mode, setMode] = useState('t'), [staff, setStaff] = useState(''), [busy, setBusy] = useState('');
  const c = useMemo(() => candidates(ctxOf(date, { p, cell: raw, absent, ignore: a?.id, planned })), [date, p, raw, teachers.value, dayAssignments.value]);
  const free = c.free.filter((x) => x.t.id !== a?.substituteTeacherId && matches(q, x.t.name, x.t.subject));
  const pick = async (sub, staffName) => {
    if (onPick) { onPick(sub, staffName); return; }
    setBusy(sub?.id || 'staff');
    const ok = await assign(date, [{ absent: absent.id, period: p, sub: sub?.id, staff: staffName, replaces: a?.id }]);
    setBusy('');
    if (ok) onClose();
  };
  return <Sheet title={a ? 'تغيير البديل' : 'اختيار بديل'} sub={`الحصة ${ORD[p]} · ${classLabel(raw, fmt)} · بدلًا من ${absent.name}`} onClose={onClose}>
    <Seg label="نوع البديل" value={mode} onChange={setMode} items={[['t', 'معلم'], ['s', 'إداري']]} />
    {mode === 's' ? <form class="page" onSubmit={(e) => { e.preventDefault(); if (staff.trim().length > 2) pick(null, staff.trim()); }}><Field label="اسم الإداري" hint="مثل الأخصائي أو أمين المصادر. تُسجَّل الحصة مؤكدة مباشرة، ولا يصله إشعار."><input value={staff} maxLength="80" onInput={(e) => setStaff(e.currentTarget.value)} /></Field><Btn type="submit" kind="primary" icon={BriefcaseBusiness} busy={busy === 'staff'} disabled={staff.trim().length < 3}>إسناد الحصة</Btn></form> : <>
      <SearchBox value={q} onInput={setQ} placeholder="ابحث باسم المعلم أو المادة" />
      {!free.length && <Empty title={q ? 'لا نتائج بين المتاحين' : 'لا يوجد معلم متاح في هذه الحصة'}>{q ? '' : 'يمكنك إسنادها إلى إداري.'}</Empty>}
      {free.length > 0 && <div class="rows">{free.map(({ t, s }, i) => <button type="button" key={t.id} class="item cand" disabled={!!busy} aria-busy={busy === t.id} onClick={() => pick(t)}><span class={cls('rank', !q && i < 3 && 'best')}>{q ? '' : i + 1}</span><span class="grow"><b>{t.name}</b><small>{t.subject}</small><span class="tags">{why(s).map(([x, tone]) => <Tag key={x} tone={tone}>{x}</Tag>)}{!t.uid && <Tag tone="wait">بلا حساب</Tag>}</span></span></button>)}</div>}
      <details><summary class="muted">غير متاحين ({c.busy.length})</summary><div class="rows">{c.busy.filter((x) => matches(q, x.t.name, x.t.subject)).map(({ t, why: w }) => <div class="item" key={t.id}><span class="grow"><b>{t.name}</b><small>{t.subject}</small></span><small class="muted"><bdi>{w}</bdi></small></div>)}</div></details>
    </>}
  </Sheet>;
}

function PlanSheet({ list, date, onClose }) {
  const make = () => { const c = ctxOf(date); return plan({ ...c, needs: list }); };
  const [rows, setRows] = useState(make), [edit, setEdit] = useState(-1), [busy, setBusy] = useState(false);
  const ready = rows.filter((r) => r.sub || r.staff), miss = rows.length - ready.length;
  const save = async () => {
    setBusy(true);
    const ok = await assign(date, ready.map((r) => ({ absent: r.t.id, period: r.p, sub: r.sub?.id, staff: r.staff, replaces: r.a?.id })));
    setBusy(false);
    if (ok) onClose();
  };
  const set = (sub, staff) => {
    const r = rows[edit], clash = sub && rows.some((x, i) => i !== edit && x.p === r.p && x.sub?.id === sub.id);
    // اختيار معلم موزّع على حصة أخرى في الوقت نفسه: تُترك تلك الحصة بلا بديل ليُختار لها غيره
    setRows(rows.map((x, i) => (i === edit ? { ...x, sub: sub || null, staff } : clash && x.p === r.p && x.sub?.id === sub.id ? { ...x, sub: null } : x)));
    if (clash) toast('نُقل المعلم من حصة أخرى في الوقت نفسه، فاختر لها بديلًا.', 'warn');
    setEdit(-1);
  };
  return <><Sheet title="التوزيع المقترح" sub="راجع البدلاء وغيّر من تشاء، ثم أرسل." onClose={onClose} footer={<Btn kind="primary" busy={busy} disabled={!ready.length} onClick={save}>إرسال {ready.length ? count(ready.length, 'تكليف واحد', 'تكليفين', 'تكليفات', 'تكليف', 'تكليفًا') : ''}</Btn>}>
    {miss > 0 && <p class="alert warn">{count(miss, 'حصة واحدة', 'حصتان', 'حصص')} لا يوجد لها معلم متاح. اضغط عليها لإسنادها إلى إداري.</p>}
    <div class="rows plan">{rows.map((r, i) => <button type="button" class="item" key={r.t.id + r.p} onClick={() => setEdit(i)}><span class="code"><bdi>{r.raw}</bdi><br /><small>ح{r.p}</small></span><span class="grow"><b>{r.sub?.name || (r.staff ? r.staff + ' (إداري)' : 'اختر بديلًا')}</b><small>{r.sub?.subject ? r.sub.subject + ' · ' : ''}بدلًا من {r.t.name}</small></span><Repeat2 size={18} class="muted" aria-label="تغيير" /></button>)}</div>
  </Sheet>
    {edit >= 0 && <Picker key={edit} date={date} p={rows[edit].p} raw={rows[edit].raw} t={rows[edit].t} a={rows[edit].a} fmt={settings.value.cellFormat} planned={rows.filter((x, i) => i !== edit && x.sub).map((x) => ({ t: x.sub.id, p: x.p }))} onClose={() => setEdit(-1)} onPick={set} />}
  </>;
}

const HIST = { created: 'أُسندت الحصة', 'reassigned-in': 'أُسندت بعد تغيير البديل', acknowledged: 'أكد المعلم', declined: 'اعتذر المعلم', reassigned: 'أُسندت لمعلم آخر', cancelled: 'أُلغي التكليف' };
export function AssignmentSheet({ id, row, onClose, onReassign }) {
  const fresh = dayAssignments.value.find((x) => x.id === id), [full, setFull] = useState(row), [wa, setWa] = useState(false);
  useEffect(() => { let on = true; api.select('assignments', `id=eq.${id}&select=*`).then(([a]) => on && a && setFull(a)).catch(() => {}); whatsappReady().then((v) => on && setWa(v)); return () => { on = false; }; }, [id, fresh?.ack, fresh?.reminders, fresh?.waStatus]);
  const a = { ...full, ...(fresh || {}), history: full.history }, live = a.status === 'active', tone = !live ? '' : { pending: 'wait', acknowledged: 'ok', declined: 'bad' }[a.ack];
  const out = board.value?.out.has(a.substituteTeacherId), gone = isPast(a.date, a.period);
  const cancel = async () => { const r = await ask({ title: 'إلغاء هذا التكليف؟', body: 'تعود الحصة بلا بديل، ويصل إشعار الإلغاء إلى المعلم.', input: 'السبب (اختياري)', max: 200, yes: 'إلغاء التكليف', danger: true }); if (r !== null && await cancelAssignment(a, r)) onClose(); };
  return <Sheet title={a.substituteName || 'التكليف'} sub={`بدلًا من ${a.absentName}`} onClose={onClose}>
    <div class="tags"><Tag tone={tone}>{live ? ACK[a.ack] : STATUS[a.status]}</Tag>{live && out && <Tag tone="bad" icon={TriangleAlert}>البديل مسجّل غائبًا</Tag>}{a.reminders > 0 && <Tag>{count(a.reminders, 'تذكير واحد', 'تذكيران', 'تذكيرات')}</Tag>}{a.waStatus && <Tag>{a.waStatus}</Tag>}</div>
    <dl class="facts"><div><dt>الصف</dt><dd>{a.classLabel}</dd></div><div><dt>الحصة</dt><dd>{ORD[a.period]}، {rangeAr(a.start, a.end)}</dd></div><div><dt>اليوم</dt><dd>{dateAr(a.date)}</dd></div>{a.declineReason && <div><dt>سبب الاعتذار</dt><dd>{a.declineReason}</dd></div>}{a.cancelReason && <div><dt>سبب الإلغاء</dt><dd>{a.cancelReason}</dd></div>}</dl>
    {live && <div class="row-acts">
      <Btn kind={a.ack === 'declined' || out ? 'primary' : 'soft'} icon={Repeat2} onClick={() => onReassign(a)}>تغيير البديل</Btn>
      {a.ack === 'pending' && a.substituteUid && !gone && <ActBtn icon={BellRing} onAct={() => remind([a])}>تذكير</ActBtn>}
      {wa && a.substituteTeacherId && a.ack === 'pending' && <ActBtn icon={MessageCircle} onAct={() => sendWhatsapp(a)}>واتساب</ActBtn>}
      <Btn kind="warn" icon={Ban} onClick={cancel}>إلغاء</Btn></div>}
    {Array.isArray(a.history) && a.history.length > 0 && <><h3>السجل</h3><ol class="rows">{a.history.map((h, i) => <li class="item" key={i}><span class="grow"><b>{HIST[h.action] || h.action}{h.via === 'whatsapp' ? ' عبر واتساب' : ''}</b><small>{[h.reason, h.staff].filter(Boolean).join(' · ')}</small></span><small class="muted">{stampAr(h.at)}</small></li>)}</ol></>}
  </Sheet>;
}
