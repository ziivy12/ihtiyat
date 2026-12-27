import { useEffect, useState } from 'preact/hooks';
import { Bell, BellOff, BellRing, ChartColumn, DatabaseBackup, Download, KeyRound, LogOut, Moon, ScrollText, Settings, ShieldCheck, Table2, Users, UserRound, CheckCheck } from 'lucide-preact';
import * as api from '../lib/api.js';
import { isAdmin, isTeacher, markRead, notifications, profile, data, signOut, toast, unread, patchData } from '../lib/store.js';
import { checkPush, disablePush, enablePush, installed, pushState } from '../lib/push.js';
import { theme, applyTheme } from '../lib/theme.js';
import { agoAr, cls } from '../lib/util.js';
import { ActBtn, Btn, ChevronBack, Empty, Page, Seg, Sheet, Tag, ask } from '../ui/kit.jsx';
import { InstallGuide } from '../ui/install.jsx';
import { PasswordForm } from './account.jsx';
/* global __VERSION__ */

const Row = ({ href, onClick, icon: I, title, sub }) => { const T = href ? 'a' : 'button'; return <T class="item" href={href} type={href ? undefined : 'button'} onClick={onClick}><span class="ico"><I size={20} aria-hidden="true" /></span><span class="grow"><b>{title}</b>{sub && <small>{sub}</small>}</span><span class="go"><ChevronBack /></span></T>; };
export function More() {
  return <Page title="المزيد" narrow>
    <div class="rows"><Row href="#/admin/teachers" icon={Users} title="المعلمون والحسابات" /><Row href="#/admin/timetable" icon={Table2} title="الجدول المدرسي" sub="العرض، ومن المتاح، وتحديث الجدول" /><Row href="#/admin/reports" icon={ChartColumn} title="التقارير" sub="عدل التوزيع والغياب، وتنزيل Excel" /></div>
    <div class="rows"><Row href="#/admin/settings" icon={Settings} title="إعدادات المدرسة" sub="أوقات الحصص والمواد والتذكير" /><Row href="#/admin/admins" icon={ShieldCheck} title="المسؤولون" /><Row href="#/admin/backup" icon={DatabaseBackup} title="النسخ الاحتياطي" /><Row href="#/admin/log" icon={ScrollText} title="سجل العمليات" /></div>
    <div class="rows"><Row href="#/account" icon={UserRound} title="حسابي" sub="الإشعارات والمظهر والرمز السري" /></div>
  </Page>;
}

export function Account() {
  const [pw, setPw] = useState(false), [guide, setGuide] = useState(false), p = profile.value, s = pushState.value;
  useEffect(() => { checkPush(); }, []);
  const TXT = { on: 'مفعّلة على هذا الجهاز', off: 'غير مفعّلة على هذا الجهاز', denied: 'محجوبة. اسمح بها من إعدادات المتصفح أو الجوال', unsupported: 'هذا المتصفح لا يدعم الإشعارات', install: 'أضف التطبيق إلى الشاشة الرئيسية أولًا', checking: 'جارٍ التحقق' };
  const wrap = (f, ok) => () => f().then(() => toast(ok, 'good')).catch((e) => toast(e.message, 'warn'));
  return <Page title="حسابي" back={isAdmin.value ? '#/more' : undefined} narrow>
    <section class="card"><div><h2>{p.displayName || data.value.me?.name}</h2><p class="muted">الرقم الوظيفي: <bdi>{p.employeeId}</bdi>{p.title ? ` · ${p.title}` : ''}</p></div></section>
    <div class="rows">
      <div class="item"><span class="ico">{s === 'on' ? <BellRing size={20} /> : <BellOff size={20} />}</span><span class="grow"><b>إشعارات الجوال</b><small>{TXT[s]}</small></span>{s === 'off' && <ActBtn small kind="primary" onAct={wrap(enablePush, 'فُعّلت الإشعارات على هذا الجهاز')}>تفعيل</ActBtn>}{s === 'on' && <span class="row-acts"><ActBtn small onAct={() => api.fn('send-push', { action: 'me' }).then((r) => toast(r.me ? 'أُرسل إشعار تجريبي إلى جهازك' : 'لم يصل الإشعار. أوقف الإشعارات ثم فعّلها من جديد.', r.me ? 'good' : 'warn')).catch((e) => toast(e.message, 'bad'))}>تجربة</ActBtn><ActBtn small kind="ghost" onAct={wrap(disablePush, 'أُوقفت الإشعارات على هذا الجهاز')}>إيقاف</ActBtn></span>}{s === 'install' && <Btn small kind="primary" onClick={() => setGuide(true)}>كيف؟</Btn>}</div>
      {!installed() && <Row icon={Download} title="إضافة إلى الشاشة الرئيسية" sub="يفتح كتطبيق مستقل وبسرعة" onClick={() => setGuide(true)} />}
      <Row icon={KeyRound} title="تغيير الرمز السري" onClick={() => setPw(true)} />
    </div>
    <section class="card"><h2><Moon size={18} aria-hidden="true" /> المظهر</h2><Seg label="المظهر" value={theme.value} onChange={applyTheme} items={[['auto', 'حسب الجهاز'], ['light', 'فاتح'], ['dark', 'داكن']]} /></section>
    <Btn kind="warn" icon={LogOut} wide onClick={async () => { if (await ask({ title: 'تسجيل الخروج؟', body: 'لن تصل الإشعارات إلى هذا الجهاز حتى تسجّل الدخول من جديد.', yes: 'تسجيل الخروج', danger: true })) await signOut(); }}>تسجيل الخروج</Btn>
    <p class="muted" style={{ textAlign: 'center' }}><small>الاحتياط الإلكتروني، الإصدار {__VERSION__}</small></p>
    {pw && <Sheet title="تغيير الرمز السري" onClose={() => setPw(false)}><PasswordForm needOld onDone={() => setPw(false)} /></Sheet>}
    {guide && <InstallGuide onClose={() => setGuide(false)} />}
  </Page>;
}

export function Notifications() {
  const list = notifications.value, [seen] = useState(() => new Set(list.filter((n) => !n.read).map((n) => n.id)));
  // تُعلَّم مقروءة بمجرد عرضها
  useEffect(() => { const ids = list.filter((n) => !n.read).map((n) => n.id); if (!ids.length) return; const t = setTimeout(() => markRead(ids), 900); return () => clearTimeout(t); }, [list]);
  const link = (n) => (n.kind === 'absence_request' ? '#/admin/absences?req=1' : n.kind === 'declined' && isAdmin.value ? '#/admin/a/' + n.assignmentId : n.kind.startsWith('absence_') ? '#/my/absence' : n.assignmentId ? (isTeacher.value ? '#/my/a/' : '#/admin/a/') + n.assignmentId : '#/');
  const all = async () => { patchData((d) => ({ unread: 0, notifications: d.notifications.map((n) => ({ ...n, read: true })) })); await api.update('notifications', `uid=eq.${profile.value.id}&read=is.false`, { read: true }).catch((e) => toast(e.message, 'bad')); };
  return <Page title="الإشعارات" back={isAdmin.value ? '#/admin' : '#/my'} actions={unread.value > 0 && <ActBtn small icon={CheckCheck} onAct={all}>تعليم الكل كمقروء</ActBtn>} narrow>
    {list.length ? <div class="rows">{list.map((n) => <a class="item" key={n.id} href={link(n)}><span class="ico"><Bell size={18} aria-hidden="true" /></span><span class="grow"><b>{n.title.replace(/^🔔\s*/, '')}</b><small style={{ whiteSpace: 'pre-line' }}>{n.body}</small><small>{agoAr(n.createdAt)}</small></span>{seen.has(n.id) && <Tag tone="mark">جديد</Tag>}</a>)}</div> : <div class="rows"><Empty icon={Bell} title="لا إشعارات" /></div>}
  </Page>;
}
