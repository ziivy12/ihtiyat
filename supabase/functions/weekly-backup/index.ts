// النسخ الاحتياطي الأسبوعي: يجمع بيانات النظام، يحفظها في مساحة تخزين خاصة (آخر 8 نسخ)،
// ويرسلها بالبريد (ملف Excel للقراءة + ملف JSON للاسترجاع) عبر Resend.
// التشغيل: جدولة pg_cron بترويسة x-backup-token (محفوظة في server_secrets)، أو مسؤول مسجّل الدخول.
// الأسرار: RESEND_API_KEY ، واختياريًا BACKUP_EMAIL (وإلا فالقيمة backup_email في جدول server_secrets) و BACKUP_FROM.
import { createClient } from 'npm:@supabase/supabase-js@2';
import * as XLSX from 'npm:xlsx@0.18.5';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-backup-token',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس'];
const ACK: Record<string, string> = { pending: 'بانتظار التأكيد', acknowledged: 'مؤكد', declined: 'اعتذر' };
const STATUS: Record<string, string> = { active: 'قائم', cancelled: 'ملغى', reassigned: 'أعيد إسناده' };
const KIND: Record<string, string> = { sick: 'إجازة مرضية', personal: 'ظرف خاص', official: 'مهمة رسمية', other: 'أخرى' };
const REQ: Record<string, string> = { pending: 'بانتظار القرار', approved: 'معتمد', rejected: 'مرفوض', cancelled: 'مسحوب' };
const KEEP = 8;

function muscatDate(d = new Date()) {
  return new Date(d.getTime() + 4 * 3600 * 1000).toISOString().slice(0, 10);
}
function scheduleText(s: Record<string, string> | null) {
  if (!s) return '';
  const parts: string[] = [];
  for (let d = 0; d < 5; d++) {
    const cells: string[] = [];
    for (let p = 1; p <= 8; p++) { const v = s[d + '-' + p]; if (v) cells.push('ح' + p + ': ' + v); }
    if (cells.length) parts.push(DAYS[d] + ' (' + cells.join('، ') + ')');
  }
  return parts.join(' | ');
}
async function all(db: ReturnType<typeof createClient>, table: string, order: string) {
  const out: Record<string, unknown>[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from(table).select('*').order(order, { ascending: true }).range(from, from + 999);
    if (error) throw new Error(table + ': ' + error.message);
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

async function collect(db: ReturnType<typeof createClient>) {
  const [teachers, assignments, absences, settings, profiles, auditLog, absenceRequests] = await Promise.all([
    all(db, 'teachers', 'createdAt'), all(db, 'assignments', 'createdAt'), all(db, 'absences', 'createdAt'),
    all(db, 'settings', 'id'), all(db, 'profiles', 'createdAt'), all(db, 'auditLog', 'id'),
    all(db, 'absenceRequests', 'createdAt')
  ]);
  const activeId = (settings[0] as { activeDraftId?: string } | undefined)?.activeDraftId;
  const drafts = activeId ? ((await db.from('timetableDrafts').select('*').eq('id', activeId)).data || []) : [];
  return { teachers, assignments, absences, settings, profiles, timetableDrafts: drafts, auditLog, absenceRequests };
}

function workbook(t: Awaited<ReturnType<typeof collect>>) {
  const wb = XLSX.utils.book_new();
  const add = (name: string, rows: Record<string, unknown>[]) => {
    const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ '': 'لا توجد بيانات' }]);
    ws['!views'] = [{ RTL: true }];
    XLSX.utils.book_append_sheet(wb, ws, name);
  };
  const tName = new Map(t.teachers.map((x: any) => [x.id, x.name]));
  add('المعلمون', t.teachers.map((x: any) => ({
    'الرقم': x.sourceId || '', 'الاسم': x.name, 'المادة': x.subject || '', 'الرقم الوظيفي': x.employeeId || '',
    'الحصص الأسبوعية': x.weeklyPeriods || 0, 'حصص الاحتياط': x.subTotal || 0,
    'لديه حساب': x.uid ? 'نعم' : 'لا', 'نشط': x.active === false ? 'لا' : 'نعم', 'في الجدول': x.inTimetable === false ? 'لا' : 'نعم',
    'الجدول': scheduleText(x.schedule)
  })));
  add('التكليفات', t.assignments.map((x: any) => ({
    'التاريخ': x.date, 'اليوم': DAYS[x.day] || '', 'الحصة': x.period, 'الصف': x.classLabel || '',
    'المعلم البديل': x.substituteName || tName.get(x.substituteTeacherId) || '', 'بدلًا من': x.absentName || tName.get(x.absentTeacherId) || '',
    'الحالة': STATUS[x.status] || x.status, 'التأكيد': ACK[x.ack] || x.ack, 'سبب الاعتذار': x.declineReason || '',
    'سبب الإلغاء': x.cancelReason || '', 'التذكيرات': x.reminders || 0, 'أنشئ في': x.createdAt
  })));
  add('الغياب', t.absences.map((x: any) => ({ 'التاريخ': x.date, 'المعلم': x.teacherName || tName.get(x.teacherId) || '', 'ملاحظة': x.note || '' })));
  add('طلبات الغياب', t.absenceRequests.map((x: any) => ({
    'المعلم': x.teacherName || tName.get(x.teacherId) || '', 'من': x.dateFrom, 'إلى': x.dateTo, 'النوع': KIND[x.kind] || x.kind,
    'السبب': x.reason || '', 'الحالة': REQ[x.status] || x.status, 'ملاحظة القرار': x.decisionNote || '', 'أُرسل في': x.createdAt
  })));
  add('المسؤولون', t.profiles.filter((x: any) => x.role === 'admin').map((x: any) => ({
    'الاسم': x.displayName || '', 'الصفة': x.title || '', 'الرقم الوظيفي': x.employeeId || '', 'نشط': x.active ? 'نعم' : 'لا'
  })));
  const s: any = t.settings[0] || {};
  add('الإعدادات', [
    { 'البند': 'صيغة خلية الجدول', 'القيمة': s.cellFormat || '' },
    { 'البند': 'المواد', 'القيمة': (s.subjects || []).join('، ') },
    { 'البند': 'أوقات الحصص', 'القيمة': (s.periods || []).map((p: any, i: number) => 'ح' + (i + 1) + ' ' + (p && p.start || '') + '-' + (p && p.end || '')).join(' | ') },
    { 'البند': 'تاريخ سريان الجدول', 'القيمة': s.timetableEffectiveDate || '' }
  ]);
  add('سجل العمليات', t.auditLog.slice(-2000).map((x: any) => ({ 'الوقت': x.at, 'العملية': x.action, 'التفاصيل': JSON.stringify(x.data || {}).slice(0, 500) })));
  return XLSX.write(wb, { type: 'base64', bookType: 'xlsx' }) as string;
}

function b64(s: string) {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
function fromB64(s: string) {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function store(db: ReturnType<typeof createClient>, date: string, jsonText: string, xlsxB64: string) {
  await db.storage.createBucket('backups', { public: false }).catch(() => {});
  const up1 = await db.storage.from('backups').upload('zbm-backup-' + date + '.json', new Blob([jsonText], { type: 'application/json' }), { upsert: true });
  const up2 = await db.storage.from('backups').upload('zbm-backup-' + date + '.xlsx', new Blob([fromB64(xlsxB64)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), { upsert: true });
  const { data: list } = await db.storage.from('backups').list('', { limit: 1000, sortBy: { column: 'name', order: 'desc' } });
  const dates = [...new Set((list || []).map((f) => (f.name.match(/\d{4}-\d{2}-\d{2}/) || [''])[0]).filter(Boolean))].sort().reverse();
  const old = (list || []).filter((f) => { const d = (f.name.match(/\d{4}-\d{2}-\d{2}/) || [''])[0]; return d && dates.indexOf(d) >= KEEP; }).map((f) => f.name);
  if (old.length) await db.storage.from('backups').remove(old);
  return { stored: !up1.error && !up2.error, error: (up1.error || up2.error)?.message || null };
}

async function email(db: ReturnType<typeof createClient>, date: string, counts: Record<string, number>, jsonText: string, xlsxB64: string) {
  const key = Deno.env.get('RESEND_API_KEY');
  if (!key) return { sent: false, error: 'RESEND_API_KEY غير مضاف' };
  // بريد الاستلام محفوظ في جدول الأسرار، لا في الكود
  const { data: box } = await db.from('server_secrets').select('value').eq('key', 'backup_email').maybeSingle();
  const to = Deno.env.get('BACKUP_EMAIL') || (box as { value?: string } | null)?.value;
  if (!to) return { sent: false, error: 'لم يُحدَّد بريد النسخ الاحتياطي' };
  const from = Deno.env.get('BACKUP_FROM') || 'ZBM Backup <onboarding@resend.dev>';
  const rows = [['المعلمون', counts.teachers], ['التكليفات', counts.assignments], ['أيام الغياب', counts.absences], ['المسؤولون', counts.admins]]
    .map(([k, v]) => '<tr><td style="padding:6px 12px;border:1px solid #ddd">' + k + '</td><td style="padding:6px 12px;border:1px solid #ddd;text-align:center"><b>' + v + '</b></td></tr>').join('');
  const html = '<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;color:#13201E;line-height:1.7">' +
    '<h2 style="color:#0F3D3A;margin:0 0 8px">النسخة الاحتياطية الأسبوعية — نظام حصص الاحتياط</h2>' +
    '<p>مدرسة زياد بن المهلب — تاريخ النسخة: <b>' + date + '</b></p>' +
    '<table style="border-collapse:collapse;margin:10px 0">' + rows + '</table>' +
    '<p>المرفقات:<br>• <b>ملف Excel</b> لقراءة البيانات ومراجعتها.<br>• <b>ملف JSON</b> لاسترجاع النظام عند الحاجة، احتفظ به ولا تعدّله.</p>' +
    '<p style="color:#64736F;font-size:13px">تحفظ أيضًا آخر 8 نسخ في مساحة تخزين خاصة داخل Supabase. هذه الرسالة آلية.</p></div>';
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from, to: [to], subject: 'نسخة احتياطية — حصص الاحتياط — ' + date, html,
      attachments: [
        { filename: 'zbm-backup-' + date + '.xlsx', content: xlsxB64 },
        { filename: 'zbm-backup-' + date + '.json', content: b64(jsonText) }
      ]
    })
  });
  const out = await res.json().catch(() => ({}));
  return res.ok ? { sent: true, to } : { sent: false, error: String((out && (out.message || out.error)) || ('HTTP ' + res.status)).slice(0, 200) };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'not allowed' }, 405);
  try {
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || 'backup');

    // التحقق: مهمة مجدولة بالرمز السري، أو مسؤول نشط
    let actor: string | null = null;
    const cronToken = req.headers.get('x-backup-token') || '';
    let viaCron = false;
    if (cronToken) {
      const { data } = await db.from('server_secrets').select('value').eq('key', 'backup_token').maybeSingle();
      viaCron = !!(data && data.value && data.value.length >= 32 && data.value === cronToken);
      if (!viaCron) return json({ error: 'forbidden' }, 403);
    } else {
      const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
      const { data: who } = await db.auth.getUser(token);
      if (!who?.user) return json({ error: 'يلزم تسجيل الدخول.' }, 401);
      const { data: prof } = await db.from('profiles').select('role, active').eq('id', who.user.id).maybeSingle();
      if (!prof || prof.role !== 'admin' || !prof.active) return json({ error: 'ليست لديك صلاحية.' }, 403);
      actor = who.user.id;
    }

    if (action === 'ping') {
      // إبقاء المشروع نشطًا (المشاريع المجانية تتوقف بعد أسبوع بلا استخدام)
      const { count } = await db.from('teachers').select('id', { count: 'exact', head: true });
      return json({ ok: true, teachers: count });
    }
    if (action === 'status') return json({ email: !!Deno.env.get('RESEND_API_KEY') });

    const date = muscatDate();
    const tables = await collect(db);
    const counts = {
      teachers: tables.teachers.length, assignments: tables.assignments.length, absences: tables.absences.length,
      admins: tables.profiles.filter((x: any) => x.role === 'admin').length
    };
    const snapshot = { app: 'zbm-substitute', version: 1, createdAt: new Date().toISOString(), date, counts, tables };
    const jsonText = JSON.stringify(snapshot);

    if (action === 'download') {
      await db.from('auditLog').insert({ actorUid: actor, action: 'backupDownload', data: counts });
      return json({ ok: true, date, snapshot });
    }

    const xlsxB64 = workbook(tables);
    const saved = await store(db, date, jsonText, xlsxB64);
    const mail = await email(db, date, counts, jsonText, xlsxB64);
    await db.from('auditLog').insert({ actorUid: actor, action: 'backup', data: { ...counts, viaCron, stored: saved.stored, emailed: mail.sent, error: saved.error || (mail as any).error || null } });
    return json({ ok: saved.stored || mail.sent, date, counts, stored: saved.stored, storeError: saved.error, emailed: mail.sent, emailError: (mail as any).error || null, to: (mail as any).to || null });
  } catch (e) {
    console.error(e);
    return json({ error: 'حدث خطأ في الخادم: ' + String((e as Error).message || e).slice(0, 160) }, 500);
  }
});
