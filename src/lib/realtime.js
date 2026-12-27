// التحديث المباشر: أي تغيير في الجداول يعيد تحميل الشاشة. الصلاحيات تطبقها القاعدة على كل حدث.
import { RealtimeClient } from '@supabase/realtime-js';
import { API, KEY, accessToken } from './api.js';

export function startLive({ admin, onChange, onStatus }) {
  let timer, stopped = false;
  const client = new RealtimeClient(API.replace(/^http/, 'ws') + '/realtime/v1', { params: { apikey: KEY }, accessToken: () => accessToken().catch(() => null) });
  const fire = () => { clearTimeout(timer); timer = setTimeout(onChange, 350); };
  const ch = client.channel('zbm-live');
  for (const table of ['assignments', 'notifications', 'absenceRequests', 'settings', ...(admin ? ['absences', 'teachers'] : [])]) ch.on('postgres_changes', { event: '*', schema: 'public', table }, fire);
  let was = false;
  ch.subscribe((s) => {
    if (stopped) return;
    const ok = s === 'SUBSCRIBED';
    onStatus(ok);
    if (ok && was) fire(); // عاد الاتصال: قد تكون فاتتنا أحداث
    was ||= ok;
  });
  const wake = () => { if (!document.hidden && !client.isConnected()) client.connect(); };
  document.addEventListener('visibilitychange', wake);
  addEventListener('online', wake);
  return () => {
    stopped = true; clearTimeout(timer); onStatus(false);
    document.removeEventListener('visibilitychange', wake); removeEventListener('online', wake);
    client.removeAllChannels().catch(() => {}); client.disconnect();
  };
}
