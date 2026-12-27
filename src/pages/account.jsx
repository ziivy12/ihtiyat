import { useState } from 'preact/hooks';
import { changePassword } from '../lib/api.js';
import { patchData, profile, isAdmin, signOut, toast } from '../lib/store.js';
import { Btn, Field, Password, Sheet } from '../ui/kit.jsx';

export function strength(p, emp) {
  if (p.length < 8) return 'لا يقل الرمز عن 8 خانات.';
  if (emp && p.includes(emp)) return 'لا تستخدم رقمك الوظيفي داخل الرمز.';
  if (/^(.)\1+$/.test(p) || '01234567890123456789'.includes(p) || '98765432109876543210'.includes(p) || /^(password|qwerty)/i.test(p)) return 'هذا الرمز سهل التخمين. اختر رمزًا أصعب.';
  return '';
}
export function PasswordForm({ needOld, onDone, submitLabel = 'حفظ الرمز الجديد' }) {
  const [old, setOld] = useState(''), [a, setA] = useState(''), [b, setB] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const emp = profile.value?.employeeId;
  const save = async (e) => {
    e.preventDefault();
    const bad = needOld && !old ? 'اكتب الرمز الحالي.' : strength(a, emp) || (a !== b ? 'الرمزان غير متطابقين.' : '');
    if (bad) return setErr(bad);
    setErr(''); setBusy(true);
    try { await changePassword(emp, needOld ? old : null, a); patchData(() => ({ initialPassword: false })); toast('تغيّر الرمز السري', 'good'); onDone?.(); }
    catch (x) { setErr(x.message); setBusy(false); }
  };
  return <form class="page" onSubmit={save} noValidate>
    <input type="text" name="username" autocomplete="username" value={emp} readOnly hidden />
    {needOld && <Field label="الرمز الحالي"><Password autocomplete="current-password" value={old} onInput={(e) => setOld(e.currentTarget.value)} /></Field>}
    <Field label="الرمز الجديد" hint="8 خانات على الأقل. الأفضل كلمات وأرقام لا يعرفها غيرك."><Password autocomplete="new-password" value={a} onInput={(e) => setA(e.currentTarget.value)} /></Field>
    <Field label="أعد كتابة الرمز الجديد"><Password autocomplete="new-password" value={b} onInput={(e) => setB(e.currentTarget.value)} /></Field>
    {err && <p class="alert" role="alert">{err}</p>}
    <Btn type="submit" kind="primary" wide busy={busy}>{submitLabel}</Btn>
  </form>;
}

// أول دخول برمز وضعه المسؤول. المسؤولون يغيّرونه حتمًا، والمعلم يستطيع التأجيل إلى المرة القادمة.
export function FirstPassword() {
  const key = 'zbm.later.' + profile.value.id;
  const [open, set] = useState(() => { try { return isAdmin.value || !sessionStorage.getItem(key); } catch { return true; } });
  if (!open) return null;
  const later = () => { if (isAdmin.value) return; try { sessionStorage.setItem(key, '1'); } catch { /* لا يؤثر */ } set(false); };
  return <Sheet title="اختر رمزًا سريًا خاصًا بك" sub="رمزك الحالي وضعه المسؤول وقد يعرفه غيرك." onClose={later}>
    <PasswordForm onDone={() => set(false)} />
    <Btn kind="ghost" wide onClick={isAdmin.value ? signOut : later}>{isAdmin.value ? 'تسجيل الخروج' : 'لاحقًا'}</Btn>
  </Sheet>;
}
