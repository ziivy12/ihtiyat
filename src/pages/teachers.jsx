import { useMemo, useState } from 'preact/hooks';
import { KeyRound, Save, UserCheck, UserPlus, UserX, Users, Copy, Dices } from 'lucide-preact';
import * as api from '../lib/api.js';
import { clock, profile, settings, syncedAt, teacherById, teachers, toast, boardLoad } from '../lib/store.js';
import { addAbsences, run } from '../lib/actions.js';
import { DAYS, PERIODS, cls, dateAr, isSchoolDay, matches, nLessons, nTeachers, parseCell, timeAr, western } from '../lib/util.js';
import { ActBtn, Btn, Empty, Field, Page, Password, SearchBox, Seg, Sheet, Tag, ask, copy } from '../ui/kit.jsx';
import { go } from '../ui/router.js';

const load = (t) => boardLoad.value[t.id]?.[1] || 0;
export function Teachers() {
  const [q, setQ] = useState(''), [f, setF] = useState('all'), [add, setAdd] = useState(false);
  const all = teachers.value, noAcc = all.filter((t) => !t.uid && t.active), off = all.filter((t) => !t.active || !t.inTimetable);
  const list = (f === 'acc' ? noAcc : f === 'off' ? off : all).filter((t) => matches(q, t.name, t.subject, t.employeeId, t.sourceId));
  return <Page title="المعلمون" sub={nTeachers(all.length)} actions={<><Btn icon={UserPlus} kind="primary" onClick={() => setAdd(true)}>إضافة معلم</Btn><a class="btn line" href="#/admin/accounts">حسابات دفعة واحدة</a></>}>
    <SearchBox value={q} onInput={setQ} placeholder="ابحث بالاسم أو المادة أو الرقم الوظيفي" />
    <Seg label="تصفية" value={f} onChange={setF} items={[['all', 'الكل'], ['acc', 'بلا حساب', noAcc.length], ['off', 'موقوف أو خارج الجدول', off.length]]} />
    <div class="rows">{list.map((t) => <a class="item" key={t.id} href={'#/admin/teachers/' + t.id}><span class="grow"><b>{t.name}</b><small>{[t.subject, nLessons(t.weeklyPeriods), load(t) ? `احتياط الشهر: ${load(t)}` : ''].filter(Boolean).join(' · ')}</small></span><span class="tags">{!t.active && <Tag tone="bad">موقوف</Tag>}{t.active && !t.inTimetable && <Tag>خارج الجدول</Tag>}{!t.uid && <Tag tone="wait">بلا حساب</Tag>}</span></a>)}{!list.length && <Empty icon={Users} title="لا نتائج" />}</div>
    {add && <AddTeacher onClose={() => setAdd(false)} />}
  </Page>;
}
function AddTeacher({ onClose }) {
  const [name, setName] = useState(''), [subject, setSubject] = useState('');
  const save = async () => { const r = await run(() => api.rpc('admin_add_teacher', { p_name: name, p_subject: subject }), 'أُضيف المعلم'); if (r) { onClose(); go('/admin/teachers/' + r.teacherId); } };
  return <Sheet title="إضافة معلم" onClose={onClose} footer={<ActBtn kind="primary" onAct={save} disabled={name.trim().length < 3}>إضافة</ActBtn>}>
    <Field label="الاسم"><input value={name} maxLength="120" onInput={(e) => setName(e.currentTarget.value)} /></Field><SubjectField value={subject} onInput={setSubject} />
    <p class="muted">بعد الإضافة تكتب جدوله وتنشئ حسابه من صفحته.</p></Sheet>;
}
const SubjectField = ({ value, onInput }) => <Field label="المادة"><input list="subjects" value={value} maxLength="60" onInput={(e) => onInput(e.currentTarget.value)} /><datalist id="subjects">{(settings.value.subjects || []).map((s) => <option key={s} value={s} />)}</datalist></Field>;

export function Teacher({ id }) {
  const t = teacherById.value.get(id), [acc, setAcc] = useState(false), fmt = settings.value.cellFormat;
  const [f, setF] = useState(() => t && { name: t.name, subject: t.subject, phone: t.phone || '', schedule: { ...t.schedule } });
  if (!t) return <Page title="المعلم" back="#/admin/teachers"><Empty icon={UserX} title="هذا المعلم غير موجود" /></Page>;
  const clean = (s) => JSON.stringify(Object.entries(s).filter(([, v]) => v).sort());
  const dirty = f.name !== t.name || f.subject !== t.subject || f.phone !== (t.phone || '') || clean(f.schedule) !== clean(t.schedule || {});
  const bad = Object.values(f.schedule).filter((v) => v && !parseCell(v, fmt).valid).length, n = Object.values(f.schedule).filter(Boolean).length;
  const save = () => run(() => api.rpc('admin_save_teacher', { p_id: id, p_name: f.name, p_subject: f.subject, p_phone: f.phone, p_schedule: Object.fromEntries(Object.entries(f.schedule).filter(([, v]) => v)) }), 'حُفظت البيانات');
  const toggle = async () => { if (t.active && !(await ask({ title: `إيقاف حساب ${t.name}؟`, body: 'لن يستطيع الدخول، ولن يظهر بين البدلاء. يمكنك تفعيله لاحقًا.', yes: 'إيقاف', danger: true }))) return; await run(() => api.fn('admin-users', { action: 'setActive', teacherId: id, active: !t.active }), t.active ? 'أُوقف الحساب' : 'فُعّل الحساب'); };
  const td = clock.value.date;
  return <Page title={t.name} sub={[t.subject, nLessons(t.weeklyPeriods), `احتياط الشهر: ${load(t)}`, `منذ بداية العام: ${t.subTotal}`].filter(Boolean).join(' · ')} back="#/admin/teachers">
    <section class="card"><header><h2>الحساب</h2>{t.uid ? <Tag tone={t.active ? 'ok' : 'bad'}>{t.active ? 'مفعّل' : 'موقوف'}</Tag> : <Tag tone="wait">بلا حساب</Tag>}</header>
      {t.employeeId && <p>الرقم الوظيفي: <bdi>{t.employeeId}</bdi></p>}
      <div class="row-acts"><Btn icon={KeyRound} onClick={() => setAcc(true)}>{t.uid ? 'تغيير الرقم أو الرمز' : 'إنشاء حساب'}</Btn>{isSchoolDay(td) && t.active && <ActBtn icon={UserX} kind="line" onAct={async () => { if (await ask({ title: `تسجيل غياب ${t.name} اليوم؟`, yes: 'تسجيل' })) await addAbsences(td, [id]); }}>غائب اليوم</ActBtn>}<ActBtn icon={t.active ? UserX : UserCheck} kind={t.active ? 'warn' : 'line'} onAct={toggle}>{t.active ? 'إيقاف الحساب' : 'تفعيل الحساب'}</ActBtn></div></section>
    <section class="card"><h2>البيانات والجدول</h2>
      <div class="grid2"><Field label="الاسم"><input value={f.name} maxLength="120" onInput={(e) => setF({ ...f, name: e.currentTarget.value })} /></Field><SubjectField value={f.subject} onInput={(v) => setF({ ...f, subject: v })} /><Field label="رقم الجوال (لواتساب)"><input inputMode="tel" dir="ltr" value={f.phone} maxLength="20" onInput={(e) => setF({ ...f, phone: e.currentTarget.value })} /></Field></div>
      <ScheduleEditor value={f.schedule} onChange={(schedule) => setF({ ...f, schedule })} />
      <p class={cls('muted', bad && 'err')}><small>{bad ? 'توجد خانات غير مفهومة. اكتب الصف مثل 1/6، أو اترك الخانة فارغة.' : `${nLessons(n)} في الأسبوع. اكتب الصف مثل 1/6، أو اترك الخانة فارغة.`}</small></p>
      <ActBtn kind="primary" icon={Save} disabled={!dirty || !!bad || f.name.trim().length < 3} onAct={save}>حفظ التعديلات</ActBtn></section>
    {acc && <AccountSheet t={t} onClose={() => setAcc(false)} />}
  </Page>;
}
export function ScheduleEditor({ value, onChange }) {
  const fmt = settings.value.cellFormat;
  return <div class="tt"><span class="h" />{PERIODS.map((p) => <span class="h" key={p}>{p}</span>)}{[0, 1, 2, 3, 4].map((d) => [<b key={'d' + d}>{DAYS[d]}</b>, ...PERIODS.map((p) => { const k = `${d}-${p}`, v = value[k] || ''; return <input key={k} value={v} placeholder=" " maxLength="7" dir="ltr" class={v && !parseCell(v, fmt).valid ? 'bad' : ''} aria-label={`${DAYS[d]}، الحصة ${p}`} aria-invalid={!!v && !parseCell(v, fmt).valid} onInput={(e) => onChange({ ...value, [k]: western(e.currentTarget.value).trim() })} />; })])}</div>;
}

export const makePassword = () => { const a = 'abcdefghjkmnpqrstuvwxyz', n = '23456789', r = crypto.getRandomValues(new Uint32Array(10)); return [...r].map((x, i) => (i < 5 ? a[x % a.length] : i === 5 ? '-' : n[x % n.length])).join(''); };
export const loginText = (name, emp, pass) => `الأستاذ ${name}\nحسابك في الاحتياط الإلكتروني:\n${location.origin + location.pathname}\nالرقم الوظيفي: ${emp}\nالرمز السري: ${pass}\nسيُطلب منك اختيار رمز جديد عند أول دخول.`;
function AccountSheet({ t, onClose }) {
  const [emp, setEmp] = useState(t.employeeId || ''), [pass, setPass] = useState(''), [err, setErr] = useState(''), [done, setDone] = useState(null);
  const save = async () => {
    const id = western(emp).replace(/\s/g, '');
    if (!/^\d{4,12}$/.test(id)) return setErr('الرقم الوظيفي أرقام فقط، من 4 إلى 12 رقمًا.');
    if (!t.uid && !pass) return setErr('حدد رمزًا سريًا أوليًا.');
    if (pass && pass.length < 8) return setErr('الرمز لا يقل عن 8 خانات.');
    if (t.uid && !pass && id === t.employeeId) return setErr('لم تغيّر شيئًا.');
    setErr('');
    try { await api.fn('admin-users', { action: 'setAccount', teacherId: t.id, employeeId: id, password: pass || undefined }); } catch (e) { return setErr(e.message); }
    await run(async () => 1, 'حُفظ الحساب');
    if (pass) setDone({ id, pass }); else onClose();
  };
  if (done) return <Sheet title="بيانات الدخول" sub={t.name} onClose={onClose} footer={<Btn kind="primary" icon={Copy} onClick={async () => toast(await copy(loginText(t.name, done.id, done.pass)) ? 'نُسخت البيانات' : 'تعذر النسخ', 'good')}>نسخ لإرسالها</Btn>}><p class="lead">أرسلها إلى المعلم الآن، فلن يظهر الرمز مرة أخرى.</p><dl class="facts card"><div><dt>الرقم الوظيفي</dt><dd><bdi>{done.id}</bdi></dd></div><div><dt>الرمز السري</dt><dd><bdi>{done.pass}</bdi></dd></div></dl></Sheet>;
  return <Sheet title={t.uid ? 'تغيير بيانات الدخول' : 'إنشاء حساب'} sub={t.name} onClose={onClose} footer={<ActBtn kind="primary" onAct={save}>حفظ</ActBtn>}>
    <Field label="الرقم الوظيفي"><input inputMode="numeric" dir="ltr" autocomplete="off" value={emp} onInput={(e) => setEmp(e.currentTarget.value)} /></Field>
    <Field label={t.uid ? 'رمز سري جديد (اختياري)' : 'الرمز السري الأولي'} hint="سيُطلب من المعلم تغييره عند أول دخول."><Password autocomplete="new-password" value={pass} onInput={(e) => setPass(e.currentTarget.value)} /></Field>
    <Btn icon={Dices} onClick={() => setPass(makePassword())}>توليد رمز</Btn>{pass && <p>الرمز: <bdi><b>{pass}</b></bdi></p>}
    {err && <p class="alert" role="alert">{err}</p>}</Sheet>;
}
