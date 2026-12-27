import { useState } from 'preact/hooks';
import { signIn, notice, online } from '../lib/store.js';
import { western } from '../lib/util.js';
import { Btn, Field, Password } from '../ui/kit.jsx';
import { Mark } from '../ui/mark.jsx';

const PAPER = '1/5 3/7 2/6 4/8 6/5 1/7 5/6 2/8 4/5 2/7 7/5 1/8 3/6 5/8 6/7 2/5 6/6 5/7 1/6 3/5 4/7 6/8 4/6 5/5 3/8 1/5 2/6 6/7 5/8 7/5 4/6 1/7 2/8 5/6 3/7 1/6 4/5 6/8 2/5 3/6'.split(' ');
export function Login() {
  const [emp, setEmp] = useState(''), [pass, setPass] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    const id = western(emp).replace(/\s/g, '');
    if (!/^\d{4,12}$/.test(id)) return setErr('اكتب الرقم الوظيفي أرقامًا فقط.');
    if (!pass) return setErr('اكتب الرمز السري.');
    setErr(''); setBusy(true);
    try { await signIn(id, pass); } catch (x) { setErr(x.message); setBusy(false); }
  };
  return <main class="login">
    <section class="hero"><div class="paper" aria-hidden="true">{PAPER.map((c, i) => <i key={i} class={[10, 13, 20].includes(i) ? 'm' : ''}>{c}</i>)}</div>
      <Mark size={56} /><h1>الاحتياط الإلكتروني</h1><p>مدرسة زياد بن المهلب للتعليم الأساسي (5-8)</p></section>
    <form onSubmit={submit} noValidate>
      {notice.value && !err && <p class="alert info" role="status">{notice.value}</p>}
      {!online.value && !err && <p class="alert warn" role="status">أنت غير متصل بالإنترنت، والدخول يحتاج إلى اتصال.</p>}
      <Field label="الرقم الوظيفي"><input name="username" inputMode="numeric" autocomplete="username" dir="ltr" class="ltr" maxLength="14" value={emp} onInput={(e) => setEmp(e.currentTarget.value)} /></Field>
      <Field label="الرمز السري"><Password name="password" autocomplete="current-password" maxLength="128" value={pass} onInput={(e) => setPass(e.currentTarget.value)} /></Field>
      {err && <p class="alert" role="alert">{err}</p>}
      <Btn type="submit" kind="primary" wide busy={busy}>تسجيل الدخول</Btn>
      <p class="foot">نسيت الرمز السري؟ يعيد مسؤول الاحتياط ضبطه لك.</p>
    </form>
  </main>;
}
