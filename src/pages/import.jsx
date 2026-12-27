// تحديث الجدول: ملف أو نص ← مراجعة وتصحيح ← مقارنة بالحالي ← تفعيل
import { useEffect, useMemo, useState } from 'preact/hooks';
import { Check, ClipboardPaste, Download, FileSpreadsheet, Trash2, TriangleAlert } from 'lucide-preact';
import * as api from '../lib/api.js';
import { settings, teachers, toast } from '../lib/store.js';
import { run } from '../lib/actions.js';
import { diff, parseTsv, sheetOf, toDraft, verify } from '../lib/timetable.js';
import { download, readXlsx, writeXlsx } from '../lib/xlsx.js';
import { count, nTeachers, stampAr, today, nLessons } from '../lib/util.js';
import { ActBtn, Btn, Empty, Field, Page, Sheet, Tag, ask } from '../ui/kit.jsx';
import { ScheduleEditor } from './teachers.jsx';
import { go } from '../ui/router.js';

const Q = 'timetableDrafts';
export function Import() {
  const [draft, setDraft] = useState(null), [list, setList] = useState([]), [text, setText] = useState(''), [err, setErr] = useState(''), [edit, setEdit] = useState(-1), [eff, setEff] = useState(today()), fmt = settings.value.cellFormat;
  const reload = () => api.select(Q, 'select=id,fileName,status,createdAt,updatedAt&order=createdAt.desc&limit=15').then(setList).catch(() => {});
  useEffect(() => { reload(); }, []);
  const v = useMemo(() => draft && verify(draft.rows, fmt), [draft, fmt]), df = useMemo(() => draft && diff(draft.rows, teachers.value), [draft, teachers.value]);
  const take = (rows, name, source) => {
    const r = toDraft(rows, fmt);
    if (!r?.length) return setErr('لم نجد جدولًا مفهومًا. يجب أن يحتوي على عمود لأسماء المعلمين وأعمدة الحصص من 1 إلى 8 لكل يوم. نزّل القالب واملأه إن لزم.');
    setErr(''); setText(''); setDraft({ rows: r, name, source });
  };
  const file = async (e) => {
    const f = e.currentTarget.files[0]; e.currentTarget.value = '';
    if (!f) return;
    if (f.size > 8e6) return setErr('الملف كبير جدًا.');
    try {
      if (/\.(csv|tsv|txt)$/i.test(f.name)) return take(parseTsv(await f.text()), f.name, 'text');
      const sheets = await readXlsx(await f.arrayBuffer()), best = sheets.map((s) => toDraft(s.rows, fmt)).map((r, i) => [r?.length || 0, i]).sort((a, b) => b[0] - a[0])[0];
      take(best ? sheets[best[1]].rows : [], f.name, 'xlsx');
    } catch { setErr('تعذرت قراءة الملف. افتحه في Excel واحفظه بصيغة xlsx، أو انسخ الجدول والصقه هنا.'); }
  };
  const open = async (id) => { const [r] = await api.select(Q, `id=eq.${id}&select=*`).catch(() => []); if (r) setDraft({ id: r.status === 'draft' ? r.id : undefined, rows: r.teachers, name: r.fileName, source: r.source }); };
  const store = async (reviewed) => {
    const row = { fileName: draft.name?.slice(0, 120), source: draft.source, teachers: draft.rows, reviewed, reviewedAt: reviewed ? new Date().toISOString() : null, effectiveDate: eff, updatedAt: new Date().toISOString() };
    if (draft.id) { await api.update(Q, `id=eq.${draft.id}`, row); return draft.id; }
    const [r] = await api.insert(Q, row); setDraft((x) => ({ ...x, id: r.id })); return r.id;
  };
  const activate = async () => {
    const parts = [df.changed.length && `يتغير جدول ${nTeachers(df.changed.length)}`, df.added.length && `يُضاف ${nTeachers(df.added.length)}`, df.removed.length && `يخرج من الجدول ${nTeachers(df.removed.length)}`].filter(Boolean);
    if (!await ask({ title: 'تفعيل الجدول الجديد؟', body: (parts.length ? parts.join('، ') + '. ' : 'لا فرق عن الجدول الحالي. ') + 'يبقى الجدول السابق محفوظًا في قائمة المسودات.', yes: 'تفعيل' })) return;
    const r = await run(async () => api.rpc('admin_activate_timetable', { p_draft: await store(true) }), (x) => `فُعّل الجدول: ${nTeachers(x.teachers)}`);
    if (r) go('/admin/timetable'); else reload();
  };
  if (!draft) return <Page title="تحديث الجدول المدرسي" back="#/admin/timetable" narrow>
    <section class="card"><p>اختر ملف Excel للجدول، أو انسخه من Excel والصقه هنا. لن يتغير شيء حتى تراجعه وتفعّله.</p>
      <div class="row-acts"><label class="btn primary"><FileSpreadsheet size={18} aria-hidden="true" /><span>اختيار ملف</span><input type="file" accept=".xlsx,.csv,.tsv,.txt" hidden onChange={file} /></label><Btn kind="line" icon={Download} onClick={() => download(writeXlsx([sheetOf(teachers.value.filter((t) => t.inTimetable))]), 'قالب الجدول المدرسي.xlsx')}>تنزيل القالب بالجدول الحالي</Btn></div>
      <Field label="أو الصق الجدول"><textarea rows="5" value={text} onInput={(e) => setText(e.currentTarget.value)} /></Field>
      {text.trim() && <Btn icon={ClipboardPaste} onClick={() => take(parseTsv(text), 'نص ملصق', 'text')}>قراءة النص</Btn>}
      {err && <p class="alert" role="alert">{err}</p>}</section>
    <h2>الجداول المحفوظة</h2><div class="rows">{list.map((x) => <div class="item" key={x.id}><button type="button" class="grow" style={{ textAlign: 'start' }} onClick={() => open(x.id)}><b>{x.fileName || 'بلا اسم'}</b><small>{stampAr(x.updatedAt || x.createdAt)}</small></button><Tag tone={x.status === 'active' ? 'ok' : ''}>{{ active: 'الحالي', draft: 'مسودة', superseded: 'سابق' }[x.status] || x.status}</Tag>{x.status === 'draft' && <Btn small kind="ghost" icon={Trash2} aria-label="حذف المسودة" onClick={async () => { if (await ask({ title: 'حذف هذه المسودة؟', yes: 'حذف', danger: true })) { await run(() => api.remove(Q, `id=eq.${x.id}`), 'حُذفت المسودة'); reload(); } }} />}</div>)}{!list.length && <Empty icon={FileSpreadsheet} title="لا جداول محفوظة" />}</div>
  </Page>;
  const at = new Map(); for (const x of v.errors) at.set(x.i, 'bad'); for (const x of v.warnings) if (!at.has(x.i)) at.set(x.i, 'wait');
  const upd = (i, r) => setDraft({ ...draft, rows: draft.rows.map((x, j) => (j === i ? r : x)) });
  return <Page title="مراجعة الجدول" sub={`${draft.name || ''} · ${nTeachers(draft.rows.length)}`} actions={<Btn kind="line" onClick={() => { setDraft(null); reload(); }}>جدول آخر</Btn>}>
    <div class="stats"><div><b>{draft.rows.length}</b><span>في الملف</span></div><div><b>{df.changed.length}</b><span>جدولهم متغير</span></div><div><b>{df.added.length}</b><span>جدد</span></div><div><b>{df.removed.length}</b><span>سيخرجون من الجدول</span></div></div>
    {df.removed.length > 0 && <p class="alert warn">غير موجودين في الملف: {df.removed.slice(0, 12).join('، ')}{df.removed.length > 12 ? ' وغيرهم' : ''}.</p>}
    {v.errors.length > 0 && <section class="card"><h2><TriangleAlert size={18} aria-hidden="true" /> {count(v.errors.length, 'ملاحظة واحدة', 'ملاحظتان', 'ملاحظات')} يجب تصحيحها قبل التفعيل</h2><ul>{v.errors.slice(0, 30).map((x, i) => <li key={i}><button type="button" onClick={() => setEdit(x.i)} style={{ textAlign: 'start', textDecoration: 'underline' }}>{x.text}</button></li>)}</ul></section>}
    {v.warnings.length > 0 && <details class="card"><summary>{count(v.warnings.length, 'تنبيه واحد لا يمنع التفعيل', 'تنبيهان لا يمنعان التفعيل', 'تنبيهات لا تمنع التفعيل')}</summary><ul>{v.warnings.slice(0, 40).map((x, i) => <li key={i} class="muted">{x.text}</li>)}</ul></details>}
    <section class="card"><Field label="يسري من تاريخ" hint="للتوثيق فقط، فالجدول يعمل فور تفعيله."><input type="date" value={eff} onInput={(e) => setEff(e.currentTarget.value)} /></Field><div class="row-acts"><ActBtn kind="primary" icon={Check} disabled={v.errors.length > 0} onAct={activate}>تفعيل الجدول</ActBtn><ActBtn kind="line" onAct={async () => { await run(() => store(false), 'حُفظت المسودة'); }}>حفظ كمسودة</ActBtn></div></section>
    <div class="rows">{draft.rows.map((r, i) => <button type="button" class="item" key={i} onClick={() => setEdit(i)}><span class="grow"><b>{r.name || 'بلا اسم'}</b><small>{[r.subject, nLessons(Object.values(r.schedule).filter(Boolean).length)].filter(Boolean).join(' · ')}</small></span>{at.has(i) && <Tag tone={at.get(i)}>{at.get(i) === 'bad' ? 'يحتاج إلى تصحيح' : 'تنبيه'}</Tag>}</button>)}</div>
    {edit >= 0 && draft.rows[edit] && <Sheet size="wide" title={draft.rows[edit].name || 'معلم بلا اسم'} onClose={() => setEdit(-1)} footer={<><Btn kind="primary" onClick={() => setEdit(-1)}>تم</Btn><Btn kind="warn" icon={Trash2} onClick={() => { const i = edit; setEdit(-1); setDraft({ ...draft, rows: draft.rows.filter((_, j) => j !== i) }); }}>حذف الصف</Btn></>}>
      {v.errors.filter((x) => x.i === edit).map((x, i) => <p class="alert" key={i}>{x.text}</p>)}
      <div class="grid2"><Field label="الاسم"><input value={draft.rows[edit].name} onInput={(e) => upd(edit, { ...draft.rows[edit], name: e.currentTarget.value })} /></Field><Field label="المادة"><input value={draft.rows[edit].subject || ''} onInput={(e) => upd(edit, { ...draft.rows[edit], subject: e.currentTarget.value })} /></Field></div>
      <ScheduleEditor value={draft.rows[edit].schedule} onChange={(schedule) => { const { expectedWeekly, ...r } = draft.rows[edit]; upd(edit, { ...r, schedule, flagged: [] }); }} />
    </Sheet>}
  </Page>;
}
