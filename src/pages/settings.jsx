import { useEffect, useState } from 'preact/hooks';
import { DatabaseBackup, Download, Plus, Save, ScrollText, Trash2, UserPlus, ShieldCheck, Dices, Copy, BellRing } from 'lucide-preact';
import * as api from '../lib/api.js';
import { profile, settings, teachers, toast } from '../lib/store.js';
import { run } from '../lib/actions.js';
import { download } from '../lib/xlsx.js';
import { ORD, classLabel, count, dateAr, nTeachers, stampAr, western } from '../lib/util.js';
import { ActBtn, Btn, Empty, Field, Page, Password, Sheet, Skeleton, Switch, Tag, ask, copy } from '../ui/kit.jsx';
import { loginText, makePassword } from './teachers.jsx';

const Range = ({ label, v, onChange }) => <div class="bell"><b>{label}</b><input type="time" aria-label={`${label}: البداية`} value={v?.start || ''} onInput={(e) => onChange({ start: e.currentTarget.value, end: v?.end || '' })} /><input type="time" aria-label={`${label}: النهاية`} value={v?.end || ''} onInput={(e) => onChange({ start: v?.start || '', end: e.currentTarget.value })} /></div>;
export function SchoolSettings() {
  const s = settings.value, init = () => ({ periods: Array.from({ length: 8 }, (_, i) => ({ start: s.periods?.[i]?.start || '', end: s.periods?.[i]?.end || '' })), assembly: s.assembly, recess: s.recess, cellFormat: s.cellFormat, subjects: s.subjects || [] });
  const [f, setF] = useState(init), [sub, setSub] = useState(''), dirty = JSON.stringify(f) !== JSON.stringify(init()), [m, setM] = useState(s.autoRemindMinutes || 30);
  const opt = (x) => (x?.start && x?.end ? x : null);
  const save = async () => { const r = await run(() => api.rpc('admin_save_school_settings', { p: { ...f, assembly: opt(f.assembly), recess: opt(f.recess), bellEffectiveDate: s.bellEffectiveDate } }), 'حُفظت الإعدادات'); if (r?.warnings?.length) toast(r.warnings.join(' '), 'warn'); };
  const auto = (on, x = m) => run(() => api.rpc('admin_set_auto_remind', { p_on: on, p_minutes: x }), on ? 'فُعّل التذكير التلقائي' : 'أُوقف التذكير التلقائي');
  const addSub = () => { const x = sub.trim(); if (x && !f.subjects.includes(x)) setF({ ...f, subjects: [...f.subjects, x] }); setSub(''); };
  return <Page title="إعدادات المدرسة" back="#/more" narrow>
    <h2>أوقات الدوام</h2><div class="rows"><Range label="الطابور" v={f.assembly} onChange={(assembly) => setF({ ...f, assembly })} />{f.periods.map((p, i) => <Range key={i} label={`الحصة ${ORD[i + 1]}`} v={p} onChange={(x) => setF({ ...f, periods: f.periods.map((y, j) => (j === i ? x : y)) })} />)}<Range label="الفسحة" v={f.recess} onChange={(recess) => setF({ ...f, recess })} /></div>
    <h2>كتابة الصفوف في الجدول</h2><section class="card"><Field label="الرقم 1/6 يعني"><select value={f.cellFormat} onChange={(e) => setF({ ...f, cellFormat: e.currentTarget.value })}><option value="section/grade">{classLabel('1/6', 'section/grade')} (الشعبة ثم الصف)</option><option value="grade/section">{classLabel('1/6', 'grade/section')} (الصف ثم الشعبة)</option></select></Field></section>
    <h2>المواد</h2><section class="card"><div class="chips">{f.subjects.map((x) => <button type="button" class="chip" key={x} aria-label={`حذف ${x}`} onClick={() => setF({ ...f, subjects: f.subjects.filter((y) => y !== x) })}>{x} ×</button>)}</div><form class="row-acts" onSubmit={(e) => { e.preventDefault(); addSub(); }}><input style={{ flex: '1', width: 'auto' }} value={sub} maxLength="60" placeholder="مادة جديدة" aria-label="مادة جديدة" onInput={(e) => setSub(e.currentTarget.value)} /><Btn type="submit" icon={Plus}>إضافة</Btn></form></section>
    {dirty && <div class="cta"><ActBtn kind="primary" icon={Save} onAct={save}>حفظ الإعدادات</ActBtn><Btn kind="line" onClick={() => setF(init())}>تراجع</Btn></div>}
    <h2>التذكير التلقائي</h2><div class="rows"><Switch on={!!s.autoRemind} onChange={(v) => auto(v)} label="تذكير من لم يؤكد" hint="يصل إشعار واحد إلى المعلم قبل بداية حصة الاحتياط إن لم يؤكدها." />{s.autoRemind && <div class="item"><b class="grow">قبل الحصة بـ</b><select style={{ width: '150px' }} value={m} onChange={(e) => { setM(+e.currentTarget.value); auto(true, +e.currentTarget.value); }}>{[15, 30, 45, 60].map((x) => <option key={x} value={x}>{x} دقيقة</option>)}</select></div>}</div>
    <h2>تجربة الإشعارات</h2><section class="card"><p class="muted">يصل إشعار تجريبي إلى كل معلم فعّل الإشعارات على جواله، لتعرف من لم يفعّلها بعد.</p><ActBtn icon={BellRing} onAct={async () => { if (await ask({ title: 'إرسال إشعار تجريبي إلى جميع المعلمين؟', yes: 'إرسال' })) await run(() => api.fn('send-push', { action: 'test' }), (r) => `وصل إلى ${nTeachers(r.reached)} من ${r.teachers}، والباقون لم يفعّلوا الإشعارات`); }}>إرسال التجربة</ActBtn></section>
  </Page>;
}

export function Admins() {
  const [list, setList] = useState(null), [edit, setEdit] = useState(null), me = profile.value.id;
  const load = () => api.select('profiles', 'role=eq.admin&select=id,employeeId,displayName,title,active,teacherId&order=createdAt').then(setList).catch((e) => { toast(e.message, 'bad'); setList([]); });
  useEffect(() => { load(); }, []);
  const act = async (body, ok) => { if (await run(() => api.fn('admin-users', body), ok)) load(); };
  return <Page title="المسؤولون" sub="لكل مسؤول صلاحيات كاملة على الاحتياط والحسابات." back="#/more" actions={<Btn kind="primary" icon={UserPlus} onClick={() => setEdit({})}>إضافة مسؤول</Btn>} narrow>
    {!list ? <Skeleton /> : <div class="rows">{list.map((a) => <div class="item" key={a.id}><button type="button" class="grow" style={{ textAlign: 'start' }} onClick={() => setEdit(a)}><b>{a.displayName}{a.id === me ? ' (أنت)' : ''}</b><small>{[a.title, a.teacherId && 'معلم أيضًا'].filter(Boolean).join(' · ') || 'مسؤول الاحتياط'}</small></button>{!a.active && <Tag tone="bad">موقوف</Tag>}{a.id !== me && <><Btn small kind="line" onClick={async () => { if (!a.active || await ask({ title: `إيقاف ${a.displayName}؟`, yes: 'إيقاف', danger: true })) act({ action: 'setAdminActive', uid: a.id, active: !a.active }, a.active ? 'أُوقف الحساب' : 'فُعّل الحساب'); }}>{a.active ? 'إيقاف' : 'تفعيل'}</Btn><Btn small kind="ghost" icon={Trash2} aria-label={`حذف ${a.displayName}`} onClick={async () => { if (await ask({ title: `حذف حساب ${a.displayName}؟`, body: 'يُحذف الحساب نهائيًا ولا يمكن التراجع.', yes: 'حذف نهائي', danger: true })) act({ action: 'deleteAdmin', uid: a.id }, 'حُذف الحساب'); }} /></>}</div>)}</div>}
    {edit && <AdminSheet a={edit} onClose={(ok) => { setEdit(null); if (ok === true) load(); }} />}
  </Page>;
}
function AdminSheet({ a, onClose }) {
  const [f, setF] = useState({ name: a.displayName || '', title: a.title || '', emp: a.employeeId || '', pass: '' }), [err, setErr] = useState(''), [done, setDone] = useState(null), set = (k) => (e) => setF({ ...f, [k]: e.currentTarget.value });
  const save = async () => { const id = western(f.emp).replace(/\s/g, ''); if (!a.id && f.pass.length < 8) return setErr('حدد رمزًا أوليًا لا يقل عن 8 خانات.'); try { await api.fn('admin-users', { action: 'setAdmin', uid: a.id, employeeId: id, name: f.name, title: f.title, password: f.pass || undefined }); } catch (e) { return setErr(e.message); } toast('حُفظ الحساب', 'good'); if (f.pass && a.id !== profile.value.id) setDone(id); else onClose(true); };
  if (done) return <Sheet title="بيانات الدخول" sub={f.name} onClose={() => onClose(true)} footer={<Btn kind="primary" icon={Copy} onClick={async () => toast(await copy(loginText(f.name, done, f.pass)) ? 'نُسخت البيانات' : 'تعذر النسخ', 'good')}>نسخ لإرسالها</Btn>}><p>الرقم الوظيفي: <bdi>{done}</bdi></p><p>الرمز السري: <bdi>{f.pass}</bdi></p></Sheet>;
  return <Sheet title={a.id ? 'تعديل المسؤول' : 'إضافة مسؤول'} onClose={() => onClose()} footer={<ActBtn kind="primary" onAct={save}>حفظ</ActBtn>}>
    <Field label="الاسم"><input value={f.name} maxLength="80" onInput={set('name')} /></Field><Field label="الصفة" hint="مثل مدير المدرسة أو مسؤول احتياط بديل"><input value={f.title} maxLength="60" onInput={set('title')} /></Field><Field label="الرقم الوظيفي"><input inputMode="numeric" dir="ltr" autocomplete="off" value={f.emp} onInput={set('emp')} /></Field>
    <Field label={a.id ? 'رمز سري جديد (اختياري)' : 'الرمز السري الأولي'}><Password autocomplete="new-password" value={f.pass} onInput={set('pass')} /></Field><Btn icon={Dices} onClick={() => setF({ ...f, pass: makePassword() })}>توليد رمز</Btn>{f.pass && <p>الرمز: <bdi><b>{f.pass}</b></bdi></p>}{err && <p class="alert" role="alert">{err}</p>}</Sheet>;
}

const LOG = { createAssignments: 'توزيع حصص', cancelAssignment: 'إلغاء تكليف', reassignAssignment: 'تغيير بديل', assignStaff: 'إسناد إلى إداري', cancelAbsence: 'إلغاء غياب', addAbsences: 'تسجيل غياب', sendReminders: 'إرسال تذكير', sendWhatsApp: 'إرسال واتساب', saveSchoolSettings: 'تعديل إعدادات المدرسة', setAutoRemind: 'تعديل التذكير التلقائي', activateTimetable: 'تفعيل جدول جديد', addTeacher: 'إضافة معلم', saveTeacher: 'تعديل بيانات معلم', setTeacherAccount: 'تعديل حساب معلم', setTeacherActive: 'إيقاف أو تفعيل معلم', setAdmin: 'تعديل مسؤول', deleteAdmin: 'حذف مسؤول', setAdminActive: 'إيقاف أو تفعيل مسؤول', bulkImport: 'إنشاء حسابات دفعة واحدة', backup: 'نسخة احتياطية', backupDownload: 'تنزيل نسخة احتياطية', testPush: 'تجربة الإشعارات', requestAbsence: 'طلب غياب', cancelAbsenceRequest: 'سحب طلب غياب', approveAbsenceRequest: 'اعتماد طلب غياب', rejectAbsenceRequest: 'رفض طلب غياب', claimCoordinator: 'إعداد المسؤول الأول' };
export function Log() {
  const [rows, setRows] = useState([]), [end, setEnd] = useState(false), [names, setNames] = useState(new Map()), [ready, setReady] = useState(false);
  const more = async () => { try { const r = await api.select('auditLog', `select=*&order=id.desc&limit=50${rows.length ? `&id=lt.${rows.at(-1).id}` : ''}`); setRows([...rows, ...r]); if (r.length < 50) setEnd(true); } catch (e) { toast(e.message, 'bad'); } setReady(true); };
  useEffect(() => { more(); api.select('profiles', 'select=id,displayName').then((p) => setNames(new Map(p.map((x) => [x.id, x.displayName])))).catch(() => {}); }, []);
  const byId = new Map(teachers.value.map((t) => [t.id, t.name])), note = ({ action: a, data: d }) => [d.teacher || d.name || byId.get(d.teacherId) || byId.get(d.absentTeacherId), d.staff, d.date && dateAr(d.date), d.from && d.to && /Request/.test(a) ? (d.from === d.to ? dateAr(d.from) : `${dateAr(d.from)} إلى ${dateAr(d.to)}`) : '', a === 'addAbsences' && Array.isArray(d.teachers) ? d.teachers.slice(0, 4).map((x) => byId.get(x)).filter(Boolean).join('، ') + (d.teachers.length > 4 ? ' وغيرهم' : '') : '', Array.isArray(d.ids) && a === 'createAssignments' ? count(d.ids.length, 'حصة واحدة', 'حصتان', 'حصص') : '', d.reason, a === 'backup' ? (d.stored ? 'حُفظت' : 'تعذر الحفظ') + (d.emailed ? ' وأُرسلت بالبريد' : '') : ''].filter(Boolean).join(' · ');
  return <Page title="سجل العمليات" back="#/more" narrow>{!ready ? <Skeleton /> : <div class="rows">{rows.map((r) => <div class="item" key={r.id}><span class="grow"><b>{LOG[r.action] || r.action}</b><small>{[names.get(r.actorUid) || (r.actorUid ? 'حساب محذوف' : 'النظام'), note(r)].filter(Boolean).join(' · ')}</small></span><small class="muted">{stampAr(r.at)}</small></div>)}{!rows.length && <Empty icon={ScrollText} title="السجل فارغ" />}</div>}{ready && !end && <ActBtn kind="line" onAct={more}>عرض الأقدم</ActBtn>}</Page>;
}

export function Backup() {
  const [last, setLast] = useState(undefined), load = () => api.select('auditLog', 'action=eq.backup&order=id.desc&limit=6&select=id,at,data').then(setLast).catch(() => setLast([]));
  useEffect(() => { load(); }, []);
  const get = () => run(async () => { const r = await api.fn('weekly-backup', { action: 'download' }, 90000); download(new Blob([JSON.stringify(r.snapshot)], { type: 'application/json' }), `نسخة الاحتياط ${r.date}.json`); }, 'نُزّلت النسخة، احفظها في مكان آمن');
  const now = async () => { if (await ask({ title: 'إنشاء نسخة الآن؟', body: 'تُحفظ في مساحة خاصة وتُرسل إلى بريد النسخ الاحتياطي.', yes: 'إنشاء' })) { await run(() => api.fn('weekly-backup', { action: 'backup' }, 120000), (r) => (r.stored ? 'حُفظت النسخة' : 'تعذر حفظ النسخة') + (r.emailed ? ' وأُرسلت بالبريد' : '')); load(); } };
  return <Page title="النسخ الاحتياطي" sub="تُنشأ نسخة تلقائيًا كل خميس الساعة 2 ظهرًا، وتُحفظ آخر 8 نسخ." back="#/more" narrow>
    <section class="card"><div class="row-acts"><ActBtn kind="primary" icon={DatabaseBackup} onAct={now}>إنشاء نسخة الآن</ActBtn><ActBtn icon={Download} onAct={get}>تنزيل نسخة على جهازي</ActBtn></div><p class="muted"><small>تحتوي النسخة على بيانات المعلمين، فلا ترسلها إلى أحد.</small></p></section>
    <h2>آخر النسخ</h2>{last === undefined ? <Skeleton rows={2} /> : <div class="rows">{last.map((b) => <div class="item" key={b.id}><span class="grow"><b>{stampAr(b.at)}</b><small>{nTeachers(b.data.teachers || 0)} · {count(b.data.assignments || 0, 'تكليف واحد', 'تكليفان', 'تكليفات')}</small></span><Tag tone={b.data.stored ? 'ok' : 'bad'}>{b.data.stored ? 'محفوظة' : 'لم تُحفظ'}</Tag></div>)}{!last.length && <Empty icon={DatabaseBackup} title="لا نسخ بعد" />}</div>}
  </Page>;
}
