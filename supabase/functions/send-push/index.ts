// إرسال إشعارات الجوال (Web Push) للإشعارات التي أنشأتها دوال قاعدة البيانات.
// يستدعيها مُشغِّل الجدول notifications برمز داخلي فور الحفظ، ويستدعيها التطبيق أيضًا ليعرف نتيجة الوصول.
// كل إشعار يُحجز مرة واحدة قبل الإرسال، فلا يصل مكررًا مهما تعددت الاستدعاءات.
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// ما يحق لمعلم أن يطلب دفعه: إشعارات أنشأها إجراؤه للتو إلى المسؤولين
const TEACHER_KINDS = ['absence_request', 'declined'];

type Note = { id: string; uid: string; title: string; body: string; kind: string; assignmentId: string | null; pushResult: string | null };
const linkOf = (n: Note) =>
  n.kind === 'absence_request' ? '/#/admin/absences?req=1'
    : n.kind === 'declined' && n.assignmentId ? '/#/admin/a/' + n.assignmentId
    : n.kind.startsWith('absence_') ? '/#/my/absence'
    : n.assignmentId ? '/#/my/a/' + n.assignmentId : '/#/my';

function same(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'not allowed' }, 405);
  try {
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const { data: rows } = await db.from('server_secrets').select('key, value').in('key', ['vapid_public', 'vapid_private', 'internal_token']);
    const secret = (k: string) => rows?.find((r) => r.key === k)?.value as string | undefined;

    const given = req.headers.get('x-internal-token') || '';
    let caller: string | null = null, isAdmin = false;
    const internal = !!given;
    if (internal) {
      const tok = secret('internal_token') || '';
      if (tok.length < 32 || !same(tok, given)) return json({ error: 'forbidden' }, 403);
    } else {
      const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
      const { data: who } = await db.auth.getUser(token);
      if (!who?.user) return json({ error: 'يلزم تسجيل الدخول.' }, 401);
      const { data: prof } = await db.from('profiles').select('role, active').eq('id', who.user.id).maybeSingle();
      if (!prof || !prof.active) return json({ error: 'ليست لديك صلاحية.' }, 403);
      caller = who.user.id; isAdmin = prof.role === 'admin';
    }

    let pub = secret('vapid_public'), priv = secret('vapid_private');
    if (!pub || !priv) {
      const k = webpush.generateVAPIDKeys();
      await db.from('server_secrets').upsert([{ key: 'vapid_public', value: k.publicKey }, { key: 'vapid_private', value: k.privateKey }]);
      pub = k.publicKey; priv = k.privateKey;
    }
    const body = await req.json().catch(() => ({}));
    if (body.action === 'init') {
      await db.from('settings').update({ vapidKey: pub }).eq('id', 'school').is('vapidKey', null);
      return json({ publicKey: pub });
    }
    webpush.setVapidDetails('mailto:admin@staff.zbm.school', pub, priv);

    const deliver = async (s: { id: string; subscription: webpush.PushSubscription }, payload: string, ttl: number) => {
      try {
        await webpush.sendNotification(s.subscription, payload, { TTL: ttl, urgency: 'high', timeout: 8000 });
        return true;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await db.from('push_subscriptions').delete().eq('id', s.id);
        else console.error('push error', code);
        return false;
      }
    };

    // تجربة الإشعارات: على أجهزة المرسل فقط (me)، أو لكل المعلمين (test)
    if (body.action === 'test' || body.action === 'me') {
      if (body.action === 'test' && !isAdmin) return json({ error: 'ليست لديك صلاحية.' }, 403);
      let ids: string[] = [];
      if (body.action === 'test') {
        const { data: teachers } = await db.from('profiles').select('id').eq('role', 'teacher').eq('active', true);
        ids = (teachers || []).map((t) => t.id);
      }
      const { data: subs } = await db.from('push_subscriptions').select('*').in('uid', caller ? ids.concat([caller]) : ids);
      const payload = JSON.stringify({
        title: 'تجربة الإشعارات 🔔',
        body: 'هذا إشعار تجريبي من نظام الاحتياط الإلكتروني للتأكد من وصول الإشعارات. لا يتطلب أي إجراء.',
        tag: 'zbm-test', link: '/#/my'
      });
      const okUids = new Set<string>();
      let devicesSent = 0, devicesFailed = 0;
      await Promise.all((subs || []).map(async (s) => {
        if (await deliver(s, payload, 3600)) { devicesSent++; okUids.add(s.uid); } else devicesFailed++;
      }));
      const reached = ids.filter((u) => okUids.has(u)).length;
      if (body.action === 'test') await db.from('auditLog').insert({ actorUid: caller, action: 'testPush', data: { teachers: ids.length, reached, devicesSent, devicesFailed } });
      return json({ teachers: ids.length, reached, noDevice: ids.length - reached, devicesSent, devicesFailed, me: !!caller && okUids.has(caller) });
    }
    if (body.action) return json({ error: 'إجراء غير معروف.' }, 400);

    const ids: string[] = Array.isArray(body.notificationIds) ? body.notificationIds.filter((x: unknown) => typeof x === 'string' && UUID.test(x)).slice(0, 100) : [];
    if (!ids.length) return json({ sent: 0, failed: 0, noDevice: 0 });

    // حجز ذرّي: من يحجز الإشعار أولًا هو من يرسله
    let claim = db.from('notifications').update({ pushResult: 'sending' }).in('id', ids).eq('pushed', false).is('pushResult', null);
    if (!internal && !isAdmin) claim = claim.in('kind', TEACHER_KINDS).gte('createdAt', new Date(Date.now() - 10 * 60 * 1000).toISOString());
    const { data: notes } = await claim.select('*');
    const uids = [...new Set((notes || []).map((n) => n.uid))];
    const { data: subs } = uids.length ? await db.from('push_subscriptions').select('*').in('uid', uids) : { data: [] };
    await Promise.all((notes || []).map(async (n: Note) => {
      const mine = (subs || []).filter((s) => s.uid === n.uid);
      const payload = JSON.stringify({ title: n.title, body: n.body, tag: n.assignmentId || n.id, link: linkOf(n) });
      const ok = (await Promise.all(mine.map((s) => deliver(s, payload, 86400)))).filter(Boolean).length;
      await db.from('notifications').update({ pushed: ok > 0, pushResult: ok ? 'sent:' + ok : mine.length ? 'failed' : 'no-device' }).eq('id', n.id);
    }));
    if (internal) return json({ handled: (notes || []).length });

    // النتيجة النهائية لكل الإشعارات المطلوبة، ولو أرسلها الاستدعاء الداخلي قبلنا
    let sent = 0, failed = 0, noDevice = 0;
    for (let i = 0; i < 16; i++) {
      const { data: now } = await db.from('notifications').select('id, pushResult').in('id', ids);
      const list = now || [];
      sent = list.filter((n) => String(n.pushResult || '').startsWith('sent')).length;
      noDevice = list.filter((n) => n.pushResult === 'no-device').length;
      failed = list.filter((n) => n.pushResult === 'failed').length;
      if (sent + noDevice + failed >= list.length || !isAdmin) break;
      await new Promise((r) => setTimeout(r, 500));
    }
    return json({ sent, failed, noDevice });
  } catch (e) {
    console.error(e);
    return json({ error: 'حدث خطأ في الخادم.' }, 500);
  }
});
