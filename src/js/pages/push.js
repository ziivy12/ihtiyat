// تفعيل إشعارات الجوال على هذا الجهاز
import { h, clear, icon, toast, busy } from '../ui.js';

let redraw = () => {};
addEventListener('zbm-install', () => redraw());
/** زر الإضافة إلى الشاشة الرئيسية في أندرويد. يظهر فقط إن كان المتصفح يدعمه والتطبيق غير مضاف */
function installBox(box) {
  redraw = () => {
    if (!window.__install || standalone()) return clear(box);
    const btn = h('button', { class: 'btn ghost', type: 'button' }, icon('download'), 'إضافة إلى الشاشة الرئيسية');
    btn.addEventListener('click', async () => { const e = window.__install; window.__install = null; if (e) { await e.prompt(); await e.userChoice.catch(() => {}); } redraw(); });
    clear(box, h('div', { class: 'note', style: { marginBottom: '16px', display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between' } }, h('span', null, 'أضف التطبيق إلى شاشتك الرئيسية ليفتح أسرع.'), btn));
  };
  redraw();
  return box;
}

const ios = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

function enableButton(fb, store, cls, done) {
  fb.preparePush(store.settings.vapidKey).catch(() => {});
  const btn = h('button', { class: `btn ${cls}`, type: 'button' }, icon('bell'), 'تفعيل الإشعارات');
  btn.addEventListener('click', () => busy(btn, async () => {
    try { await fb.enablePush(store.user.uid, store.settings.vapidKey); toast('تم تفعيل الإشعارات على هذا الجهاز.', 'ok'); done(); } catch (e) {
      console.warn('push', e);
      toast(e.message === 'denied' ? 'لم يُمنح الإذن. يمكنك تفعيله من إعدادات الجهاز.'
        : e.message === 'sw-timeout' ? 'التطبيق ما زال يجهّز نفسه لأول مرة. انتظر نصف دقيقة ثم اضغط مرة ثانية.'
          : /timeout/.test(e.message) || e.offline ? 'الاتصال بطيء الآن. تأكد من الإنترنت ثم اضغط مرة ثانية.' : 'تعذر تفعيل الإشعارات على هذا الجهاز. حاول مجددًا.', 'err');
    }
  }));
  return btn;
}

/** تنبيه في صفحة المعلم حتى يفعّل الإشعارات، ويختفي بعدها */
export async function pushNotice(area, fb, store) {
  const gap = { marginBottom: '16px' }, box = h('div');
  clear(area, installBox(h('div')), box);
  if (ios() && !standalone()) {
    return clear(box, h('div', { class: 'note warn', style: gap },
      h('b', null, 'لتصلك الإشعارات على الآيفون: ثبّت التطبيق أولًا'),
      h('ol', { class: 'ios-steps' },
        h('li', null, 'اضغط زر المشاركة ', icon('share', 'icon'), ' في أسفل Safari.'),
        h('li', null, 'اختر "إضافة إلى الشاشة الرئيسية".'),
        h('li', null, 'افتح التطبيق من الأيقونة الجديدة وسجّل الدخول مرة واحدة، ثم فعّل الإشعارات.'))));
  }
  if (!fb.pushSupported()) return clear(box, h('div', { class: 'note', style: gap }, 'هذا المتصفح لا يدعم الإشعارات الفورية. ستظهر التكليفات هنا وفي مركز الإشعارات داخل التطبيق.'));
  if (Notification.permission === 'denied') return clear(box, h('div', { class: 'note err', style: gap }, 'الإشعارات محظورة لهذا التطبيق. فعّلها من إعدادات الجهاز ثم أعد فتح التطبيق.'));
  if (await fb.pushOn(store.user.uid)) return clear(box);
  if (!store.user) return;
  clear(box, h('div', { class: 'note', style: { ...gap, display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between' } },
    h('span', null, 'فعّل الإشعارات ليصلك تكليف الاحتياط فورًا حتى والتطبيق مغلق.'), enableButton(fb, store, 'amber', () => clear(box))));
}

/** زر في إعدادات المسؤول، لتصله طلبات الغياب والاعتذارات على جواله */
export function pushButton(fb, store) {
  const box = h('div', { style: { marginTop: '10px' } }), all = h('div', null, box, h('div', { style: { marginTop: '10px' } }, installBox(h('div'))));
  (async () => {
    if (!fb.pushSupported() || Notification.permission === 'denied' || (ios() && !standalone()) || await fb.pushOn(store.user.uid)) return;
    if (store.user) clear(box, h('p', { class: 'small muted', style: { marginBottom: '8px' } }, 'فعّل الإشعارات على جهازك لتصلك طلبات الغياب والاعتذارات فورًا.'), enableButton(fb, store, 'quiet', () => clear(box)));
  })();
  return all;
}
