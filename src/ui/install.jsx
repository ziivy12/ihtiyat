import { Share, SquarePlus, EllipsisVertical, Download } from 'lucide-preact';
import { Btn, Sheet } from './kit.jsx';
import { install, installPrompt, isIOS } from '../lib/push.js';
export function InstallGuide({ onClose }) {
  return <Sheet title="إضافة التطبيق إلى الشاشة الرئيسية" onClose={onClose}>
    {installPrompt.value ? <><p class="lead">يُثبَّت كتطبيق مستقل، ويفتح بسرعة ويعمل حتى مع ضعف الشبكة.</p><Btn kind="primary" icon={Download} wide onClick={() => { install(); onClose(); }}>تثبيت التطبيق</Btn></>
      : <ol class="rows">{(isIOS ? [[Share, 'اضغط زر المشاركة في متصفح Safari'], [SquarePlus, 'اختر «إضافة إلى الشاشة الرئيسية»'], [Download, 'افتح التطبيق من أيقونته الجديدة، ثم سجّل الدخول وفعّل الإشعارات']]
        : [[EllipsisVertical, 'افتح قائمة المتصفح (النقاط الثلاث)'], [SquarePlus, 'اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية»'], [Download, 'افتح التطبيق من أيقونته الجديدة']]).map(([I, t], i) => <li class="item" key={i}><span class="ico"><I size={20} aria-hidden="true" /></span><span class="grow"><b>{t}</b></span></li>)}</ol>}
  </Sheet>;
}
