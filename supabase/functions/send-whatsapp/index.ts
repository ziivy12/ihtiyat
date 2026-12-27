// إرسال تكليفات الاحتياط عبر واتساب (WhatsApp Cloud API الرسمية من Meta) من رقم المدرسة.
// يُستخدم احتياطيًا لمن لم يصله إشعار الجوال، أو يدويًا من صفحة المتابعة.
// الإعداد (أسرار الدوال في Supabase): WHATSAPP_TOKEN و WHATSAPP_PHONE_ID
// واختياريًا: WHATSAPP_TEMPLATE_NEW (افتراضي zbm_substitute_new) و WHATSAPP_TEMPLATE_CANCEL (افتراضي zbm_substitute_cancel) و WHATSAPP_LANG (افتراضي ar) و WHATSAPP_BUTTONS (on/off)
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const ORD = ['الأولى', 'الثانية', 'الثالثة', 'الرابعة', 'الخامسة', 'السادسة', 'السابعة', 'الثامنة'];
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const timeAr = (hm: string | null) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(hm || '');
  if (!m) return '';
  const h = +m[1];
  return (h % 12 === 0 ? 12 : h % 12) + ':' + m[2] + ' ' + (h < 12 ? 'ص' : 'م');
};
const dateAr = (d: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || '');
  if (!m) return d || '';
  const wd = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay();
  return DAYS[wd] + ' ' + (+m[3]) + ' ' + MONTHS[+m[2] - 1] + ' ' + m[1];
};
// أرقام عُمان: 8 أرقام تبدأ بـ 7 أو 9 → يُضاف 968
const normPhone = (p: string | null) => {
  let s = String(p || '').replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/\D/g, '');
  if (s.startsWith('00')) s = s.slice(2);
  if (/^[79]\d{7}$/.test(s)) s = '968' + s;
  return /^\d{10,15}$/.test(s) ? s : null;
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    const { data: who } = await db.auth.getUser(token);
    if (!who?.user) return json({ error: 'يلزم تسجيل الدخول.' }, 401);
    const { data: prof } = await db.from('profiles').select('role, active').eq('id', who.user.id).maybeSingle();
    if (!prof || prof.role !== 'admin' || !prof.active) return json({ error: 'ليست لديك صلاحية.' }, 403);

    const WA_TOKEN = Deno.env.get('WHATSAPP_TOKEN');
    const PHONE_ID = Deno.env.get('WHATSAPP_PHONE_ID');
    const body = await req.json().catch(() => ({}));
    if (body.action === 'status') return json({ configured: !!(WA_TOKEN && PHONE_ID) });
    if (!WA_TOKEN || !PHONE_ID) return json({ configured: false, sent: 0 });

    const ids: string[] = Array.isArray(body.assignmentIds) ? body.assignmentIds.filter(Boolean).slice(0, 60) : [];
    const kind = body.kind === 'cancel' ? 'cancel' : 'new';
    const force = !!body.force;
    const tplNew = Deno.env.get('WHATSAPP_TEMPLATE_NEW') || 'zbm_substitute_new';
    const tplCancel = Deno.env.get('WHATSAPP_TEMPLATE_CANCEL') || 'zbm_substitute_cancel';
    const lang = Deno.env.get('WHATSAPP_LANG') || 'ar';
    // أزرار الرد السريع (تأكيد الاحتياط / اعتذار) في قالب التكليف؛ تُعطَّل بوضع WHATSAPP_BUTTONS=off
    const buttons = (Deno.env.get('WHATSAPP_BUTTONS') || 'on') !== 'off';

    let sent = 0, skipped = 0, noPhone = 0, failed = 0;
    const errors: string[] = [];
    for (const id of ids) {
      const { data: a } = await db.from('assignments').select('*').eq('id', id).maybeSingle();
      if (!a) continue;
      const { data: t } = await db.from('teachers').select('id, name, phone').eq('id', a.substituteTeacherId).maybeSingle();
      // احتياطي فقط: إن وصل إشعار الجوال لآخر إشعار عن هذا التكليف فلا حاجة لواتساب
      if (!force && a.substituteUid) {
        const { data: n } = await db.from('notifications').select('pushed').eq('assignmentId', id).eq('uid', a.substituteUid)
          .order('createdAt', { ascending: false }).limit(1).maybeSingle();
        if (n && n.pushed) { skipped++; continue; }
      }
      const to = normPhone(t?.phone ?? null);
      if (!to) {
        noPhone++;
        await db.from('assignments').update({ waStatus: 'لا يوجد رقم واتساب' }).eq('id', id);
        continue;
      }
      const params = kind === 'cancel'
        ? [t!.name, a.classLabel, 'الحصة ' + (ORD[a.period - 1] || a.period), dateAr(a.date)]
        : [t!.name, a.classLabel, 'الحصة ' + (ORD[a.period - 1] || a.period), dateAr(a.date),
          a.start ? timeAr(a.start) + ' – ' + timeAr(a.end) : 'حسب الجدول'];
      const res = await fetch('https://graph.facebook.com/v21.0/' + PHONE_ID + '/messages', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + WA_TOKEN, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messaging_product: 'whatsapp', to, type: 'template',
          template: {
            name: kind === 'cancel' ? tplCancel : tplNew, language: { code: lang },
            components: [{ type: 'body', parameters: params.map((p) => ({ type: 'text', text: String(p) })) }]
              .concat(kind === 'new' && buttons ? [
                { type: 'button', sub_type: 'quick_reply', index: '0', parameters: [{ type: 'payload', payload: 'ack:' + id }] },
                { type: 'button', sub_type: 'quick_reply', index: '1', parameters: [{ type: 'payload', payload: 'decline:' + id }] }
              ] as never[] : [])
          }
        })
      });
      const out = await res.json().catch(() => ({}));
      if (res.ok) {
        sent++;
        await db.from('assignments').update({ waStatus: 'أُرسل عبر واتساب' }).eq('id', id);
      } else {
        failed++;
        const msg = (out && out.error && (out.error.error_user_msg || out.error.message)) || ('HTTP ' + res.status);
        errors.push(String(msg).slice(0, 160));
        await db.from('assignments').update({ waStatus: 'تعذر الإرسال عبر واتساب' }).eq('id', id);
        console.error('whatsapp', res.status, JSON.stringify(out).slice(0, 400));
      }
    }
    await db.from('auditLog').insert({ actorUid: who.user.id, action: 'sendWhatsApp', data: { ids, kind, force, sent, skipped, noPhone, failed } });
    return json({ configured: true, sent, skipped, noPhone, failed, errors: errors.slice(0, 3) });
  } catch (e) {
    console.error(e);
    return json({ error: 'حدث خطأ في الخادم.' }, 500);
  }
});
