// شاشة المعلم: ما المطلوب منه الآن، ثم يومه كاملًا
import { useEffect, useState } from 'preact/hooks';
import { Check, X, BellRing, CalendarCheck2, Smartphone } from 'lucide-preact';
import * as api from '../lib/api.js';
import { clock, data, mine, myPending, profile, settings, toast } from '../lib/store.js';
import { acknowledge, decline } from '../lib/actions.js';
import { pushState, enablePush } from '../lib/push.js';
import { ACK, ORD, PERIODS, STATUS, classLabel, cls, count, dateAr, dow, isSchoolDay, mins, nLessons, rangeAr, relDay, schoolDayFrom, addDays, timeAr, firstTwo } from '../lib/util.js';
import { ActBtn, Btn, Empty, Page, Tag, ask } from '../ui/kit.jsx';
import { InstallGuide } from '../ui/install.jsx';

const REASONS = ['لدي حصة في الوقت نفسه', 'اجتماع أو مهمة رسمية', 'ظرف صحي', 'ظرف طارئ'];
export const doDecline = async (a) => {
  const r = await ask({ title: 'الاعتذار عن الحصة', body: 'يصل اعتذارك وسببه إلى مسؤول الاحتياط ليختار بديلًا آخر.', picks: REASONS, input: 'السبب', min: 3, need: 'اكتب سبب الاعتذار.', yes: 'إرسال الاعتذار', danger: true });
  if (r) await decline(a, r);
};

export function Duty({ a }) {
  const live = a.status === 'active', pending = live && a.ack === 'pending', over = a.date < clock.value.date || (a.date === clock.value.date && clock.value.min >= (mins(a.end) ?? 1e9));
  return <article class={cls('duty', pending && !over && 'pending')}>
    <div class="big"><span class="t">{relDay(a.date)}{relDay(a.date) !== dateAr(a.date) ? `، ${dateAr(a.date)}` : ''}</span><h2>الحصة {ORD[a.period]}، {a.classLabel}</h2><span class="t">{rangeAr(a.start, a.end)}</span></div>
    <dl class="facts"><div><dt>بدلًا من</dt><dd>{a.absentName}{a.absentSubject ? `، ${a.absentSubject}` : ''}</dd></div>
      <div><dt>الحالة</dt><dd><Tag tone={!live ? '' : { pending: 'wait', acknowledged: 'ok', declined: 'bad' }[a.ack]}>{live ? ACK[a.ack] : STATUS[a.status]}</Tag></dd></div>
      {a.declineReason && <div><dt>سبب اعتذارك</dt><dd>{a.declineReason}</dd></div>}{a.cancelReason && <div><dt>سبب الإلغاء</dt><dd>{a.cancelReason}</dd></div>}</dl>
    {live && !over && a.ack !== 'acknowledged' && <div class="acts"><ActBtn kind="primary" icon={Check} onAct={() => acknowledge(a)}>{a.ack === 'declined' ? 'أستطيع الحضور' : 'تأكيد الحصة'}</ActBtn>{a.ack === 'pending' && <Btn kind="line" icon={X} onClick={() => doDecline(a)}>اعتذار</Btn>}</div>}
    {live && !over && a.ack === 'acknowledged' && <div class="acts"><Btn kind="ghost" small onClick={() => doDecline(a)}>لم أعد أستطيع الحضور</Btn></div>}
  </article>;
}

export function PushBanner() {
  const s = pushState.value, [guide, setGuide] = useState(false);
  if (s !== 'off' && s !== 'install') return null;
  return <><div class="banner">{s === 'install' ? <Smartphone size={22} aria-hidden="true" /> : <BellRing size={22} aria-hidden="true" />}<div><b>فعّل الإشعارات</b>{s === 'install' ? 'أضف التطبيق إلى الشاشة الرئيسية أولًا، ثم افتحه منها وفعّل الإشعارات.' : 'لتصلك حصة الاحتياط على جوالك فور إسنادها.'}</div>
    {s === 'install' ? <Btn small kind="primary" onClick={() => setGuide(true)}>كيف؟</Btn> : <ActBtn small kind="primary" onAct={() => enablePush().then(() => toast('فُعّلت الإشعارات على هذا الجهاز', 'good')).catch((e) => toast(e.message, 'warn'))}>تفعيل</ActBtn>}</div>
    {guide && <InstallGuide onClose={() => setGuide(false)} />}</>;
}

function DayRail({ date }) {
  const me = data.value.me, st = settings.value, per = st.periods || [], d = dow(date), now = clock.value, isToday = date === now.date;
  const subs = new Map(mine.value.filter((a) => a.date === date && a.status === 'active' && a.ack !== 'declined').map((a) => [a.period, a]));
  const items = PERIODS.map((p) => ({ p, s: per[p - 1]?.start, e: per[p - 1]?.end, cell: me?.schedule?.[`${d}-${p}`], sub: subs.get(p) }));
  if (st.recess?.start) items.push({ brk: 'الفسحة', s: st.recess.start, e: st.recess.end });
  items.sort((a, b) => (mins(a.s) ?? 0) - (mins(b.s) ?? 0) || (a.p || 0) - (b.p || 0));
  return <ol class="rail rows">{items.map((x) => {
    const on = isToday && mins(x.s) !== null && now.min >= mins(x.s) && now.min < mins(x.e), past = isToday && mins(x.e) !== null && now.min >= mins(x.e);
    if (x.brk) return <li key="brk" class={cls('brk', on && 'now', past && 'past')}><span class="tm">{timeAr(x.s, false)}</span><span>{x.brk}</span><span /></li>;
    return <li key={x.p} class={cls(x.sub && 'sub', on && 'now', past && 'past')}><span class="tm">ح{x.p}<br />{timeAr(x.s, false)}</span>
      <span>{x.sub ? <><b>{x.sub.classLabel}</b><br /><small>احتياط بدلًا من {x.sub.absentName}</small></> : x.cell ? <b>{classLabel(x.cell, st.cellFormat)}</b> : <span class="muted">فراغ</span>}</span>
      {x.sub ? <a href={'#/my/a/' + x.sub.id}><Tag tone={x.sub.ack === 'acknowledged' ? 'ok' : 'mark'}>{x.sub.ack === 'acknowledged' ? 'احتياط' : 'أكّد الآن'}</Tag></a> : <span />}</li>;
  })}</ol>;
}

export function My() {
  const t = clock.value.date, p = myPending.value, me = data.value.me, date = schoolDayFrom(t);
  const next = mine.value.filter((a) => a.status === 'active' && a.ack === 'acknowledged' && (a.date > t || (a.date === t && clock.value.min < (mins(a.end) ?? 1e9)))).slice(0, 5);
  const past = mine.value.filter((a) => a.date < t || a.status !== 'active' || a.ack === 'declined').sort((a, b) => b.date.localeCompare(a.date) || b.period - a.period).slice(0, 20);
  return <div class="page narrow">
    <header class="headline"><p class="muted">{dateAr(t, { year: true })}</p><h1>{p.length ? <><span class="hl">{count(p.length, 'حصة احتياط', 'حصتا احتياط', 'حصص احتياط')}</span> {p.length === 1 ? 'تنتظر تأكيدك' : p.length === 2 ? 'تنتظران تأكيدك' : 'تنتظر تأكيدك'}</> : `أهلًا ${firstTwo(me?.name || profile.value.displayName)}`}</h1>
      {!p.length && <p class="muted">{next.length ? `لديك ${next.length === 1 ? 'حصة احتياط مؤكدة' : count(next.length, 'حصة احتياط مؤكدة', 'حصتا احتياط مؤكدتان', 'حصص احتياط مؤكدة')}.` : 'لا حصص احتياط مطلوبة منك الآن.'}</p>}</header>
    <PushBanner />
    {p.map((a) => <Duty a={a} key={a.id} />)}
    {next.map((a) => <Duty a={a} key={a.id} />)}
    <h2>{date === t ? 'يومك' : `يوم ${dateAr(date)}`} <small class="muted">{nLessons(PERIODS.filter((x) => me?.schedule?.[`${dow(date)}-${x}`]).length)}</small></h2>
    <DayRail date={date} />
    {past.length > 0 && <><h2>السابقة</h2><div class="rows">{past.map((a) => <a class="item" key={a.id} href={'#/my/a/' + a.id}><span class="grow"><b>{a.classLabel}، الحصة {ORD[a.period]}</b><small>{dateAr(a.date)} · بدلًا من {a.absentName}</small></span><Tag tone={a.status !== 'active' ? '' : a.ack === 'declined' ? 'bad' : a.ack === 'acknowledged' ? 'ok' : 'wait'}>{a.status !== 'active' ? STATUS[a.status] : a.ack === 'pending' ? 'لم تُؤكد' : ACK[a.ack]}</Tag></a>)}</div></>}
  </div>;
}

export function MyAssignment({ id }) {
  const have = mine.value.find((a) => a.id === id), [row, setRow] = useState(null), [miss, setMiss] = useState(false);
  useEffect(() => { if (have) return; let on = true; api.select('assignments', `id=eq.${encodeURIComponent(id)}&select=*`).then(([a]) => on && (a && a.substituteUid === profile.value.id ? setRow(a) : setMiss(true))).catch(() => on && setMiss(true)); return () => { on = false; }; }, [id, !!have]);
  const a = have || row;
  return <Page title="حصة احتياط" back="#/my" narrow>{a ? <Duty a={a} /> : miss && <Empty icon={CalendarCheck2} title="هذه الحصة لم تعد مطلوبة منك" action={<a class="btn soft" href="#/my">حصصي</a>}>ربما أُلغيت أو أُسندت إلى معلم آخر.</Empty>}</Page>;
}
