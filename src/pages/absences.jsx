import { useState } from 'preact/hooks';
import { CalendarCheck2, Check, Inbox, UserPlus, X, Trash2 } from 'lucide-preact';
import { clock, data, pendingRequests, requests, setDay, teacherById } from '../lib/store.js';
import { cancelAbsence, decide } from '../lib/actions.js';
import { lessonsOn } from '../lib/assign.js';
import { KINDS, REQ_STATUS, addDays, agoAr, count, dateAr, dow, isSchoolDay, nLessons } from '../lib/util.js';
import { ActBtn, Btn, Empty, Page, Tag, ask } from '../ui/kit.jsx';
import { go } from '../ui/router.js';

const span = (r) => (r.dateFrom === r.dateTo ? dateAr(r.dateFrom) : `${dateAr(r.dateFrom)} إلى ${dateAr(r.dateTo)}`);
const need = (r) => { const t = teacherById.value.get(r.teacherId); let n = 0; if (t) for (let d = r.dateFrom, i = 0; d <= r.dateTo && i < 20; d = addDays(d, 1), i++) if (isSchoolDay(d)) n += lessonsOn(t, dow(d)).length; return n; };
export function Absences() {
  const t = clock.value.date, pend = pendingRequests.value, old = requests.value.filter((r) => !pend.includes(r) && r.status !== 'cancelled').slice(0, 25);
  const up = (data.value.absences || []).filter((a) => a.date >= t).sort((a, b) => a.date.localeCompare(b.date) || (a.teacherName || '').localeCompare(b.teacherName || '', 'ar')), days = [...new Set(up.map((a) => a.date))];
  const open = (d) => { setDay(d); go('/admin'); };
  const yes = async (r) => { if (await decide(r, true) && r.dateFrom === t) open(t); };
  const no = async (r) => { const note = await ask({ title: 'عدم اعتماد الطلب؟', body: `يصل قرارك إلى الأستاذ ${r.teacherName}.`, input: 'السبب (اختياري)', yes: 'عدم الاعتماد', danger: true }); if (note !== null) await decide(r, false, note); };
  return <Page title="الغياب" actions={<a class="btn primary" href="#/admin?add=1"><UserPlus size={18} aria-hidden="true" /><span>تسجيل غياب</span></a>}>
    <h2>طلبات تنتظر قرارك</h2>
    {pend.length ? pend.map((r) => <article class="card" key={r.id}><header><div><h3>{r.teacherName}</h3><p class="muted">{span(r)}</p></div><Tag tone="wait">{KINDS[r.kind]}</Tag></header>{r.reason && <p>{r.reason}</p>}<p class="muted"><small>{need(r) ? `${nLessons(need(r))} ${need(r) === 2 ? 'تحتاجان' : 'تحتاج'} إلى بديل` : 'لا حصص له في هذه المدة'} · أُرسل {agoAr(r.createdAt)}</small></p>
      <div class="row-acts"><ActBtn kind="primary" icon={Check} onAct={() => yes(r)}>اعتماد</ActBtn><Btn kind="line" icon={X} onClick={() => no(r)}>عدم الاعتماد</Btn></div></article>) : <div class="rows"><Empty icon={Inbox} title="لا طلبات جديدة" /></div>}
    <h2>الغياب المسجّل القادم</h2>
    {days.length ? days.map((d) => <section class="rows" key={d}><button type="button" class="item" onClick={() => open(d)}><span class="grow"><b>{dateAr(d)}</b></span><span class="btn small soft">فتح اليوم</span></button>{up.filter((a) => a.date === d).map((a) => { const tt = teacherById.value.get(a.teacherId); return <div class="item" key={a.id}><span class="grow"><b>{a.teacherName}</b><small>{[tt && nLessons(lessonsOn(tt, dow(d)).length), a.note].filter(Boolean).join(' · ')}</small></span><Btn small kind="ghost" icon={Trash2} aria-label={`إلغاء غياب ${a.teacherName}`} onClick={async () => { if (await ask({ title: `إلغاء غياب ${a.teacherName}؟`, body: 'تُلغى معه تكليفات البدلاء في هذا اليوم إن وُجدت.', yes: 'إلغاء الغياب', danger: true })) await cancelAbsence(a.id); }} /></div>; })}</section>) : <div class="rows"><Empty icon={CalendarCheck2} title="لا غياب مسجّل قادم" /></div>}
    {old.length > 0 && <><h2>طلبات سابقة</h2><div class="rows">{old.map((r) => <div class="item" key={r.id}><span class="grow"><b>{r.teacherName}</b><small>{[span(r), KINDS[r.kind], r.decisionNote].filter(Boolean).join(' · ')}</small></span><Tag tone={{ approved: 'ok', rejected: 'bad' }[r.status]}>{r.status === 'pending' ? 'انتهى موعده' : REQ_STATUS[r.status]}</Tag></div>)}</div></>}
  </Page>;
}
