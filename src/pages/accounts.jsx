// إنشاء حسابات كثيرة دفعة واحدة من قائمة منسوخة أو ملف Excel
import { useMemo, useState } from 'preact/hooks';
import { FileUp, UsersRound } from 'lucide-preact';
import * as api from '../lib/api.js';
import { teachers, toast } from '../lib/store.js';
import { run } from '../lib/actions.js';
import { parseTsv } from '../lib/timetable.js';
import { readXlsx } from '../lib/xlsx.js';
import { normName, western, nTeachers } from '../lib/util.js';
import { ActBtn, Btn, Field, Page, Password, Tag } from '../ui/kit.jsx';
import { makePassword } from './teachers.jsx';

export function matchAccounts(rows, list) {
  const byName = new Map(), byId = new Map(list.filter((t) => t.sourceId).map((t) => [t.sourceId.toUpperCase(), t]));
  for (const t of list) { const n = normName(t.name); byName.set(n, byName.has(n) ? null : t); }
  const words = (s) => normName(s).split(' ');
  return rows.map((r) => {
    const cells = r.map((c) => western(c).trim()).filter(Boolean), emp = cells.find((c) => /^\d{4,12}$/.test(c)), sid = cells.find((c) => /^T\d+$/i.test(c)), name = cells.filter((c) => /[\u0600-\u06FF]{2,}/.test(c)).sort((a, b) => b.length - a.length)[0];
    if (!emp || !name) return null;
    let t = (sid && byId.get(sid.toUpperCase())) || byName.get(normName(name)) || null;
    if (!t) { // الاسم الكامل في القائمة والاسم المختصر في الجدول: الأول والأخير
      const w = words(name), c = list.filter((x) => { const y = words(x.name); return y.length > 1 && y[0] === w[0] && y.at(-1) === w.at(-1); });
      if (c.length === 1) t = c[0];
    }
    return { emp, name, t };
  }).filter(Boolean);
}
export function Accounts() {
  const [text, setText] = useState(''), [pass, setPass] = useState(''), [res, setRes] = useState(null);
  const rows = useMemo(() => matchAccounts(parseTsv(text), teachers.value), [text, teachers.value]);
  const ok = rows.filter((r) => r.t && !(r.t.uid && r.t.employeeId === r.emp)), dup = new Set(rows.map((r) => r.emp).filter((e, i, l) => l.indexOf(e) !== i));
  const file = async (e) => { const f = e.currentTarget.files[0]; e.currentTarget.value = ''; if (!f) return; try { const s = await readXlsx(await f.arrayBuffer()); setText(s.flatMap((x) => x.rows).map((r) => r.join('\t')).join('\n')); } catch { toast('تعذرت قراءة الملف. احفظه بصيغة xlsx ثم حاول مرة أخرى.', 'bad'); } };
  const go = async () => { const r = await run(() => api.fn('admin-users', { action: 'bulkImport', password: pass, items: ok.map((x) => ({ employeeId: x.emp, name: x.name, role: 'teacher', sourceId: x.t.sourceId || undefined })) }, 120000)); if (r) setRes(r); };
  return <Page title="حسابات دفعة واحدة" back="#/admin/teachers" narrow>
    <section class="card"><p>الصق قائمة فيها الرقم الوظيفي واسم المعلم، أو اختر ملف Excel. يُربط كل اسم بصاحبه في الجدول تلقائيًا، ولا يتغير رمز أي حساب موجود بالرقم نفسه.</p>
      <Field label="القائمة"><textarea rows="6" value={text} onInput={(e) => setText(e.currentTarget.value)} placeholder={'12345678\tالاسم الكامل'} /></Field>
      <label class="btn line"><FileUp size={18} aria-hidden="true" /><span>اختيار ملف Excel</span><input type="file" accept=".xlsx" hidden onChange={file} /></label></section>
    {rows.length > 0 && <><div class="rows">{rows.map((r, i) => <div class="item" key={i}><span class="grow"><b>{r.name}</b><small><bdi>{r.emp}</bdi>{r.t ? ` · في الجدول: ${r.t.name}` : ''}</small></span><Tag tone={dup.has(r.emp) || !r.t ? 'bad' : r.t.uid && r.t.employeeId === r.emp ? '' : 'ok'}>{dup.has(r.emp) ? 'رقم مكرر' : !r.t ? 'غير موجود في الجدول' : r.t.uid && r.t.employeeId === r.emp ? 'لديه حساب' : r.t.uid ? 'سيُنقل إلى هذا الرقم' : 'جديد'}</Tag></div>)}</div>
      <section class="card"><Field label="الرمز السري الأولي للجميع" hint="8 خانات على الأقل. يُطلب من كل معلم تغييره عند أول دخول."><Password value={pass} autocomplete="new-password" onInput={(e) => setPass(e.currentTarget.value)} /></Field><Btn small onClick={() => setPass(makePassword())}>توليد رمز</Btn>{pass && <p>الرمز: <bdi><b>{pass}</b></bdi></p>}
        <ActBtn kind="primary" icon={UsersRound} disabled={!ok.length || pass.length < 8 || dup.size > 0 || ok.some((x) => !x.t.sourceId)} onAct={go}>إنشاء حسابات {nTeachers(ok.length)}</ActBtn>{ok.some((x) => !x.t.sourceId) && <p class="alert warn">بعض المعلمين بلا رقم في الجدول، فأنشئ حساباتهم من صفحاتهم.</p>}</section></>}
    {res && <p class="alert info">أُنشئ {res.created}، ونُقل {res.updated}، وكان موجودًا {res.exists}{res.errors?.length ? `، وتعذر ${res.errors.length}: ${res.errors.map((e) => `${e.name} (${e.error})`).join('، ')}` : ''}.</p>}
  </Page>;
}
