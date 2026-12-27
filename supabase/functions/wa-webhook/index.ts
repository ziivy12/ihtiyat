// استقبال ردود المعلمين على واتساب: زر "تأكيد الاحتياط" أو "اعتذار" ثم سبب الاعتذار.
// الإعداد في Meta: Webhook URL = .../functions/v1/wa-webhook ، Verify token = WHATSAPP_VERIFY_TOKEN ، الاشتراك في messages
// الأسرار: WHATSAPP_TOKEN ، WHATSAPP_PHONE_ID ، WHATSAPP_VERIFY_TOKEN ، WHATSAPP_APP_SECRET
import { createClient } from 'npm:@supabase/supabase-js@2';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false }
});
const WA_TOKEN = Deno.env.get('WHATSAPP_TOKEN') || '';
const PHONE_ID = Deno.env.get('WHATSAPP_PHONE_ID') || '';
const VERIFY = Deno.env.get('WHATSAPP_VERIFY_TOKEN') || '';
const SECRET = Deno.env.get('WHATSAPP_APP_SECRET') || '';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const normPhone = (p: string | null) => {
  let s = String(p || '').replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/\D/g, '');
  if (s.startsWith('00')) s = s.slice(2);
  if (/^[79]\d{7}$/.test(s)) s = '968' + s;
  return s;
};

async function validSignature(raw: string, header: string | null) {
  if (!SECRET || !header || !header.startsWith('sha256=')) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(raw)));
  const hex = Array.from(sig).map((b) => b.toString(16).padStart(2, '0')).join('');
  const got = header.slice(7);
  if (got.length !== hex.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ got.charCodeAt(i);
  return diff === 0;
}

async function reply(to: string, body: string) {
  if (!WA_TOKEN || !PHONE_ID) return;
  await fetch('https://graph.facebook.com/v21.0/' + PHONE_ID + '/messages', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + WA_TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body } })
  }).catch((e) => console.error('reply', e));
}

// يتحقق أن الرسالة من المعلم المكلّف نفسه، وأن التكليف ما زال قائمًا
async function loadOwned(id: string, from: string) {
  if (!UUID.test(id)) return { error: 'رابط غير صالح.' };
  const { data: a } = await db.from('assignments').select('*').eq('id', id).maybeSingle();
  if (!a) return { error: 'لم يُعثر على هذا التكليف.' };
  const { data: t } = await db.from('teachers').select('phone, active').eq('id', a.substituteTeacherId).maybeSingle();
  if (!t || t.active === false || normPhone(t.phone) !== normPhone(from)) return { error: 'هذا التكليف غير مرتبط برقمك.' };
  if (a.status !== 'active') return { error: 'هذا التكليف لم يعد قائمًا (أُلغي أو أُسند لمعلم آخر).' };
  return { a };
}

async function isTeacher(from: string) {
  const { data } = await db.from('teachers').select('phone').not('phone', 'is', null);
  return (data || []).some((t) => normPhone(t.phone) === normPhone(from));
}

async function acknowledge(id: string, from: string) {
  const r = await loadOwned(id, from);
  if (r.error) return reply(from, r.error);
  const a = r.a!;
  if (a.ack === 'acknowledged') return reply(from, 'سبق أن أكدت حصة الاحتياط هذه ✅');
  // المنطق نفسه الذي يستخدمه التطبيق: يضبط رصيد المعلم وسجل التكليف معًا
  const { error } = await db.rpc('zbm_ack_core', { p_id: id, p_extra: { by: a.substituteUid, via: 'whatsapp' } });
  if (error) return reply(from, 'تعذر تأكيد الحصة الآن. حاول مرة أخرى أو تواصل مع مسؤول الاحتياط.');
  await db.from('wa_pending').delete().eq('phone', normPhone(from));
  await reply(from, 'تم تأكيد حصة الاحتياط ✅ شكرًا لك.');
}

async function startDecline(id: string, from: string) {
  const r = await loadOwned(id, from);
  if (r.error) return reply(from, r.error);
  await db.from('wa_pending').upsert({ phone: normPhone(from), assignmentId: id, createdAt: new Date().toISOString() });
  await reply(from, 'اكتب سبب الاعتذار عن حصة الاحتياط في رسالة واحدة، وسيصل إلى مسؤول الاحتياط.');
}

async function finishDecline(from: string, text: string) {
  const { data: p } = await db.from('wa_pending').select('*').eq('phone', normPhone(from)).maybeSingle();
  if (!p) return false;
  if (Date.now() - new Date(p.createdAt).getTime() > 6 * 3600 * 1000) { await db.from('wa_pending').delete().eq('phone', p.phone); return false; }
  const reason = text.trim().slice(0, 300);
  if (reason.length < 3) { await reply(from, 'اكتب سبب الاعتذار بشكل أوضح.'); return true; }
  const r = await loadOwned(p.assignmentId, from);
  await db.from('wa_pending').delete().eq('phone', p.phone);
  if (r.error) { await reply(from, r.error); return true; }
  const a = r.a!;
  // يسجّل الاعتذار ويُشعر المسؤولين به فورًا
  const { error } = await db.rpc('zbm_decline_core', { p_id: a.id, p_reason: reason, p_extra: { by: a.substituteUid, via: 'whatsapp' } });
  if (error) { await reply(from, 'تعذر تسجيل اعتذارك الآن. تواصل مع مسؤول الاحتياط.'); return true; }
  await reply(from, 'تم إرسال اعتذارك إلى مسؤول الاحتياط. السبب: ' + reason);
  return true;
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (req.method === 'GET') {
    // تحقق Meta عند ربط الـ Webhook
    if (VERIFY && url.searchParams.get('hub.mode') === 'subscribe' && url.searchParams.get('hub.verify_token') === VERIFY) {
      return new Response(url.searchParams.get('hub.challenge') || '', { status: 200 });
    }
    return new Response('forbidden', { status: 403 });
  }
  if (req.method !== 'POST') return new Response('ok');
  const raw = await req.text();
  if (!(await validSignature(raw, req.headers.get('x-hub-signature-256')))) return new Response('bad signature', { status: 401 });
  try {
    const body = JSON.parse(raw);
    for (const entry of body.entry || []) {
      for (const change of entry.changes || []) {
        for (const m of (change.value && change.value.messages) || []) {
          const from = String(m.from || '');
          let payload = '';
          if (m.type === 'button' && m.button) payload = String(m.button.payload || '');
          else if (m.type === 'interactive' && m.interactive && m.interactive.button_reply) payload = String(m.interactive.button_reply.id || '');
          if (payload.startsWith('ack:')) await acknowledge(payload.slice(4), from);
          else if (payload.startsWith('decline:')) await startDecline(payload.slice(8), from);
          else if (m.type === 'text' && m.text && m.text.body) {
            const handled = await finishDecline(from, String(m.text.body));
            if (!handled && (await isTeacher(from))) await reply(from, 'لتأكيد حصة الاحتياط أو الاعتذار عنها استخدم الأزرار في رسالة التكليف، أو افتح تطبيق حصص الاحتياط.');
          }
        }
      }
    }
  } catch (e) {
    console.error(e);
  }
  return new Response('ok');
});
