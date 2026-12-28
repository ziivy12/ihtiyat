// التحديث المباشر: قناة واحدة لكل الجداول، وتُحمَّل بعد ظهور الصفحة. الصلاحيات تطبقها القاعدة على كل حدث.
import { RealtimeClient } from '@supabase/realtime-js';
import { API, KEY, accessToken } from './api.js';

export function startLive({ tables, onChange, onStatus }) {
  let stopped = false, was = false;
  const client = new RealtimeClient(API.replace(/^http/, 'ws') + '/realtime/v1', { params: { apikey: KEY }, accessToken: () => accessToken().catch(() => null) });
  const ch = client.channel('zbm-live');
  for (const table of tables) ch.on('postgres_changes', { event: '*', schema: 'public', table }, () => onChange(table));
  ch.subscribe((s) => {
    if (stopped) return;
    const ok = s === 'SUBSCRIBED';
    onStatus(ok);
    if (ok && was) onChange(null); // عاد الاتصال: قد تكون فاتتنا أحداث
    was ||= ok;
  });
  const wake = () => { if (!document.hidden && !client.isConnected()) client.connect(); };
  document.addEventListener('visibilitychange', wake);
  addEventListener('online', wake);
  return () => {
    stopped = true; onStatus(false);
    document.removeEventListener('visibilitychange', wake); removeEventListener('online', wake);
    client.removeAllChannels().catch(() => {}); client.disconnect();
  };
}
