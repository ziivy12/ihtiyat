import { useEffect, useState } from 'preact/hooks';
import { effect } from '@preact/signals';
import { Bell, CalendarDays, ClipboardCheck, Ellipsis, Table2, Users, UserX, ChartColumn, Settings, WifiOff, RefreshCw, House, CalendarOff, CircleUserRound } from 'lucide-preact';
import { user, data, profile, isAdmin, isTeacher, refresh, online, syncing, syncedAt, syncError, unread, myPending, pendingRequests, board, live, setDay } from './lib/store.js';
import { route, go } from './ui/router.js';
import { Host, Skeleton, Empty, Btn } from './ui/kit.jsx';
import { checkPush, setBadge } from './lib/push.js';
import { stampAr, isDate } from './lib/util.js';
import { Mark } from './ui/mark.jsx';
import { Login } from './pages/login.jsx';
import { Today } from './pages/today.jsx';
import { My, MyAssignment } from './pages/my.jsx';
import { FirstPassword } from './pages/account.jsx';

// الصفحات الأقل استخدامًا تُحمّل عند فتحها فقط، فيبقى الفتح الأول سريعًا
const cache = {};
const lazy = (key, load, pick) => function Lazy(props) {
  const [C, set] = useState(() => cache[key]), [err, setErr] = useState(false);
  useEffect(() => {
    if (C) return;
    let on = true;
    load().then((m) => { cache[key] = pick(m); if (on) set(() => cache[key]); }).catch(() => on && setErr(true));
    return () => { on = false; };
  }, []);
  if (err) return <Empty icon={WifiOff} title="تعذر فتح الصفحة" action={<Btn onClick={() => location.reload()}>إعادة المحاولة</Btn>}>تحقق من الاتصال بالإنترنت.</Empty>;
  return C ? <C {...props} /> : <Skeleton />;
};
const Absences = lazy('abs', () => import('./pages/absences.jsx'), (m) => m.Absences);
const Follow = lazy('fol', () => import('./pages/follow.jsx'), (m) => m.Follow);
const Teachers = lazy('tch', () => import('./pages/teachers.jsx'), (m) => m.Teachers);
const Teacher = lazy('tch1', () => import('./pages/teachers.jsx'), (m) => m.Teacher);
const Accounts = lazy('acc', () => import('./pages/accounts.jsx'), (m) => m.Accounts);
const Timetable = lazy('tt', () => import('./pages/timetable.jsx'), (m) => m.Timetable);
const Import = lazy('imp', () => import('./pages/import.jsx'), (m) => m.Import);
const Reports = lazy('rep', () => import('./pages/reports.jsx'), (m) => m.Reports);
const SchoolSettings = lazy('set', () => import('./pages/settings.jsx'), (m) => m.SchoolSettings);
const Admins = lazy('adm', () => import('./pages/settings.jsx'), (m) => m.Admins);
const Log = lazy('log', () => import('./pages/settings.jsx'), (m) => m.Log);
const Backup = lazy('bak', () => import('./pages/settings.jsx'), (m) => m.Backup);
const More = lazy('more', () => import('./pages/more.jsx'), (m) => m.More);
const Account = lazy('me', () => import('./pages/more.jsx'), (m) => m.Account);
const Notifications = lazy('not', () => import('./pages/more.jsx'), (m) => m.Notifications);
const MyTable = lazy('myt', () => import('./pages/mine.jsx'), (m) => m.MyTable);
const MyAbsence = lazy('mya', () => import('./pages/mine.jsx'), (m) => m.MyAbsence);

function screen() {
  const { seg, q } = route.value, [a, b, c] = seg;
  if (a === 'notifications') return <Notifications />;
  if (a === 'account') return <Account />;
  if (a === 'more') return <More />;
  if (a === 'my' && isTeacher.value) {
    if (b === 'a' && c) return <MyAssignment id={c} />;
    if (b === 'table') return <MyTable />;
    if (b === 'absence') return <MyAbsence />;
    return <My />;
  }
  if (isAdmin.value) {
    if (a === 'admin') {
      if (b === 'absences') return <Absences />;
      if (b === 'follow') return <Follow />;
      if (b === 'teachers') return c ? <Teacher id={c} key={c} /> : <Teachers />;
      if (b === 'accounts') return <Accounts />;
      if (b === 'timetable') return c === 'import' ? <Import /> : <Timetable />;
      if (b === 'reports') return <Reports />;
      if (b === 'settings') return <SchoolSettings />;
      if (b === 'admins') return <Admins />;
      if (b === 'backup') return <Backup />;
      if (b === 'log') return <Log />;
      if (b === 'a' && c) return <Today open={c} />;
    }
    return <Today add={q.has('add')} />;
  }
  return isTeacher.value ? <My /> : <Empty icon={CircleUserRound} title="الحساب غير مرتبط بمعلم">تواصل مع مسؤول الاحتياط ليربط حسابك بسجلك في الجدول.</Empty>;
}

function Shell() {
  const path = route.value.path, adm = isAdmin.value, day = route.value.q.get('day');
  useEffect(() => { if (adm && isDate(day)) { setDay(day); go('/admin', true); } }, [day]);
  const need = adm ? board.value?.need.length || 0 : 0;
  // key: المسار، ثم الاسم والأيقونة والعدد
  const tabs = adm ? [
    ['/admin', 'اليوم', CalendarDays, need], ['/admin/absences', 'الغياب', UserX, pendingRequests.value.length], ['/admin/follow', 'المتابعة', ClipboardCheck, 0],
    ...(isTeacher.value ? [['/my', 'حصصي', House, myPending.value.length]] : []),
    ['/admin/timetable', 'الجدول', Table2, 0, isTeacher.value ? 'desk' : ''], ['/admin/teachers', 'المعلمون', Users, 0, 'desk'], ['/admin/reports', 'التقارير', ChartColumn, 0, 'desk'], ['/admin/settings', 'إعدادات المدرسة', Settings, 0, 'desk'], ['/more', 'المزيد', Ellipsis, 0]
  ] : [['/my', 'حصصي', House, myPending.value.length], ['/my/table', 'جدولي', Table2, 0], ['/my/absence', 'غيابي', CalendarOff, 0], ['/account', 'حسابي', CircleUserRound, 0]];
  const home = adm ? '/admin' : '/my', at = path === '/' ? home : path;
  const best = tabs.map((t) => t[0]).filter((p) => at === p || (p !== '/admin' && p !== '/my' && at.startsWith(p + '/'))).sort((x, y) => y.length - x.length)[0] || (at.startsWith('/admin/a/') ? '/admin' : at.startsWith('/my') || !adm ? '/my' : '/more');
  return <div class="shell">
    <header class="top"><div class="top-row">
      <a class="logo" href={'#' + home}><Mark /><span><b>الاحتياط الإلكتروني</b><small>مدرسة زياد بن المهلب</small></span></a>
      {!live.value && <Btn kind="ghost" icon={RefreshCw} class={syncing.value ? 'spinning' : ''} aria-label="تحديث البيانات" onClick={() => refresh()} />}
      <a class="btn ghost only" href="#/notifications" aria-label={unread.value ? `الإشعارات، ${unread.value} غير مقروءة` : 'الإشعارات'}><Bell size={20} />{unread.value > 0 && <span class="dot">{unread.value > 99 ? '99+' : unread.value}</span>}</a>
    </div></header>
    <nav class="tabs" aria-label="الأقسام">{tabs.map(([p, t, I, n, c]) => <a key={p} href={'#' + p} class={c} aria-current={best === p ? 'page' : undefined}><I size={21} aria-hidden="true" /><span>{t}</span>{n > 0 && <span class="dot">{n}</span>}</a>)}</nav>
    <main id="main" tabIndex="-1">
      {(!online.value || syncError.value) && <div class="net" role="status"><WifiOff size={15} /> {online.value ? syncError.value : 'أنت غير متصل بالإنترنت.'} {syncedAt.value ? `آخر تحديث: ${stampAr(new Date(syncedAt.value).toISOString())}` : ''}</div>}
      {screen()}
    </main>
  </div>;
}

export function App() {
  const uid = user.value?.uid, adm = isAdmin.value, ready = !!data.value;
  useEffect(() => { if (uid) refresh(); }, [uid]);
  useEffect(() => {
    if (!uid || !ready) return;
    let stop = () => {}, off = false;
    const t = setTimeout(() => {
      checkPush();
      import('./lib/realtime.js').then((m) => { if (!off) stop = m.startLive({ admin: adm, onChange: refresh, onStatus: (s) => { live.value = s; } }); }).catch(() => {});
    }, 700);
    return () => { off = true; clearTimeout(t); stop(); };
  }, [uid, ready, adm]);
  if (!uid) return <><Login /><Host /></>;
  if (!ready) return <><div class="shell"><header class="top"><div class="top-row"><span class="logo"><Mark /><b>الاحتياط الإلكتروني</b></span></div></header><main>{syncError.value ? <Empty icon={WifiOff} title="تعذر تحميل البيانات" action={<Btn kind="primary" onClick={refresh} busy={syncing.value}>إعادة المحاولة</Btn>}>{syncError.value}</Empty> : <Skeleton rows={5} />}</main></div><Host /></>;
  return <><Shell />{data.value.initialPassword && <FirstPassword key={profile.value.id} />}<Host /></>;
}
effect(() => setBadge(user.value ? myPending.value.length + pendingRequests.value.length : 0));
