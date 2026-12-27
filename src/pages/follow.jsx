import { useEffect, useState } from 'preact/hooks';
import { BellRing, ClipboardCheck, ClipboardList } from 'lucide-preact';
import * as api from '../lib/api.js';
import { clock, data, syncedAt, toast } from '../lib/store.js';
import { remind } from '../lib/actions.js';
import { ACK, ORD, STATUS, addDays, dateAr, matches, relDay } from '../lib/util.js';
import { ActBtn, Empty, Page, SearchBox, Seg, Skeleton, Tag } from '../ui/kit.jsx';
import { AssignmentSheet } from './today.jsx';
import { setDay } from '../lib/store.js';
import { go } from '../ui/router.js';

export function Follow() {
  const t = clock.value.date, [tab, setTab] = useState('up'), [q, setQ] = useState(''), [hist, setHist] = useState(null), [open, setOpen] = useState(null);
  const up = (data.value.assignments || []).filter((a) => a.date >= t);
  useEffect(() => { if (tab !== 'all') return; let on = true; api.select('assignments', `select=id,date,period,classLabel,start,end,absentName,substituteName,substitutePlainName,substituteTeacherId,substituteUid,absentTeacherId,cellRaw,status,ack,reminders,declineReason,cancelReason&date=gte.${addDays(t, -60)}&order=date.desc,period.asc&limit=600`).then((r) => on && setHist(r)).catch((e) => { toast(e.message, 'bad'); if (on) setHist((h) => h || []); }); return () => { on = false; }; }, [tab, syncedAt.value]);
  const wait = up.filter((a) => a.ack === 'pending'), dec = up.filter((a) => a.ack === 'declined');
  const src = tab === 'all' ? hist : tab === 'wait' ? wait : tab === 'dec' ? dec : up, list = src?.filter((a) => matches(q, a.substituteName, a.absentName, a.classLabel)), days = list && [...new Set(list.map((a) => a.date))];
  const can = wait.filter((a) => a.substituteUid);
  return <Page title="المتابعة" sub="كل التكليفات وحالة تأكيدها" actions={can.length > 0 && <ActBtn icon={BellRing} onAct={() => remind(can)}>تذكير الجميع ({can.length})</ActBtn>}>
    <Seg label="تصفية" value={tab} onChange={setTab} items={[['up', 'القادمة'], ['wait', 'لم تُؤكد', wait.length], ['dec', 'اعتذارات', dec.length], ['all', 'الكل']]} />
    <SearchBox value={q} onInput={setQ} placeholder="ابحث باسم معلم أو صف" />
    {!list ? <Skeleton /> : !list.length ? <div class="rows"><Empty icon={ClipboardList} title={q ? 'لا نتائج' : tab === 'wait' ? 'لا أحد ينتظر التأكيد' : tab === 'dec' ? 'لا اعتذارات' : 'لا تكليفات'} /></div>
      : days.map((d) => <section key={d} class="page" style={{ gap: '10px' }}><p class="group-t" style={{ margin: 0 }}>{relDay(d)}{relDay(d) !== dateAr(d) && ` · ${dateAr(d)}`}</p><div class="rows">{list.filter((a) => a.date === d).map((a) => <button type="button" class="item" key={a.id} onClick={() => setOpen(a)}><span class="grow"><b>{a.substituteName}</b><small>الحصة {ORD[a.period]} · {a.classLabel} · بدلًا من {a.absentName}</small></span><Tag tone={a.status !== 'active' ? '' : { pending: 'wait', acknowledged: 'ok', declined: 'bad' }[a.ack]}>{a.status !== 'active' ? STATUS[a.status] : ACK[a.ack]}</Tag></button>)}</div></section>)}
    {open && <AssignmentSheet id={open.id} row={open} onClose={() => setOpen(null)} onReassign={(a) => { setOpen(null); setDay(a.date); go('/admin/a/' + a.id); }} />}
  </Page>;
}
