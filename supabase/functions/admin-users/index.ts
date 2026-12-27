// إدارة حسابات المعلمين: إنشاء الحساب، تغيير الرقم الوظيفي أو الرمز السري، الإيقاف والتفعيل.
// تعمل بصلاحية الخادم، ولا تُنفَّذ إلا لمسؤول الاحتياط.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const DOMAIN = 'staff.zbm.school';
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const fail = (message: string, status = 400) => json({ error: message }, status);
const toWestern = (s: string) => String(s ?? '').replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    const { data: who } = await admin.auth.getUser(token);
    const caller = who?.user;
    if (!caller) return fail('يلزم تسجيل الدخول.', 401);
    const { data: prof } = await admin.from('profiles').select('role, active').eq('id', caller.id).maybeSingle();
    if (!prof || prof.role !== 'admin' || !prof.active) return fail('ليست لديك صلاحية لهذا الإجراء.', 403);

    // رقم المسؤول الرئيسي محفوظ في جدول الأسرار. حسابه لا يعدّله ولا يوقفه إلا صاحبه.
    const { data: main } = await admin.from('server_secrets').select('value').eq('key', 'coordinator_id').maybeSingle();
    const COORDINATOR: string = main?.value || '';
    const MAIN_ONLY = 'حساب المسؤول الرئيسي لا يعدّله إلا صاحبه.';
    const isMain = (employeeId: string | null | undefined) => !!COORDINATOR && employeeId === COORDINATOR;
    // أثر الرمز الذي وضعه مسؤول لغيره، ليطلب التطبيق من صاحب الحساب تغييره عند أول دخول
    const markInitial = (id: string) => id === caller.id ? null : admin.rpc('zbm_mark_initial_password', { p_uid: id });

    const body = await req.json().catch(() => ({}));
    const audit = (action: string, data: unknown) => admin.from('auditLog').insert({ actorUid: caller.id, action, data });

    // حسابات المسؤولين الإضافيين (مسؤول احتياط بديل، المدير، مساعد المدير): صلاحيات كاملة
    if (body.action === 'setAdmin') {
      const employeeId = toWestern(body.employeeId).trim();
      const name = String(body.name || '').trim().slice(0, 80);
      const title = String(body.title || '').trim().slice(0, 60);
      const password: string | null = body.password ? String(body.password) : null;
      const existing: string | null = body.uid ? String(body.uid) : null;
      if (!/^\d{4,12}$/.test(employeeId)) return fail('الرقم الوظيفي يجب أن يكون أرقامًا فقط (4 إلى 12 رقمًا).');
      if (name.length < 3) return fail('اكتب الاسم كاملًا.');
      if (password !== null && (password.length < 8 || password.length > 128)) return fail('الرمز السري يجب ألا يقل عن 8 خانات.');
      // المسؤول المرتبط بسجل معلم (مسؤول ومعلم معًا) يستخدم رقمه نفسه
      const { data: dupT } = await admin.from('teachers').select('name, uid').eq('employeeId', employeeId).limit(1);
      if (dupT && dupT.length && (!existing || dupT[0].uid !== existing)) return fail('الرقم الوظيفي مستخدم لحساب المعلم ' + dupT[0].name + '.');
      let q = admin.from('profiles').select('id').eq('employeeId', employeeId);
      if (existing) q = q.neq('id', existing);
      const { data: dupP } = await q.limit(1);
      if (dupP && dupP.length) return fail('الرقم الوظيفي مستخدم لحساب آخر.');
      const email = employeeId + '@' + DOMAIN;
      let uid = existing;
      if (uid) {
        const { data: p } = await admin.from('profiles').select('role, employeeId').eq('id', uid).maybeSingle();
        if (!p || p.role !== 'admin') return fail('الحساب غير موجود.', 404);
        if (isMain(p.employeeId) && uid !== caller.id) return fail(MAIN_ONLY, 403);
        const upd: Record<string, unknown> = { email, email_confirm: true, user_metadata: { name } };
        if (password) upd.password = password;
        const { error } = await admin.auth.admin.updateUserById(uid, upd);
        if (error) return fail(/already|exists|registered/i.test(error.message) ? 'الرقم الوظيفي مرتبط بحساب آخر.' : 'تعذر تحديث الحساب.');
        const { error: pe } = await admin.from('profiles').update({ employeeId, displayName: name, title, updatedAt: new Date().toISOString() }).eq('id', uid);
        if (pe) return fail('تعذر حفظ بيانات المسؤول.');
        await admin.from('teachers').update({ employeeId }).eq('uid', uid);
        if (isMain(p.employeeId) && employeeId !== COORDINATOR) await admin.from('server_secrets').update({ value: employeeId }).eq('key', 'coordinator_id');
        if (password) await markInitial(uid);
      } else {
        if (!password) return fail('حدد رمزًا سريًا أوليًا.');
        const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name } });
        if (error || !data.user) return fail(/already|exists|registered/i.test(error?.message || '') ? 'الرقم الوظيفي مرتبط بحساب آخر.' : 'تعذر إنشاء الحساب.');
        uid = data.user.id;
        const { error: pe } = await admin.from('profiles').upsert({ id: uid, role: 'admin', employeeId, displayName: name, title, active: true, updatedAt: new Date().toISOString() });
        if (pe) { await admin.auth.admin.deleteUser(data.user.id); return fail('تعذر حفظ بيانات المسؤول.'); }
        await markInitial(data.user.id);
      }
      await audit('setAdmin', { uid, employeeId, title, passwordChanged: !!password, created: !existing });
      return json({ ok: true, uid });
    }

    // استيراد حسابات الموظفين دفعة واحدة: ينشئ الناقص فقط، ولا يغيّر رمز أي حساب موجود لنفس الرقم الوظيفي
    if (body.action === 'bulkImport') {
      const password = String(body.password || '');
      if (password.length < 8 || password.length > 128) return fail('الرمز السري الافتراضي يجب ألا يقل عن 8 خانات.');
      const items: Record<string, unknown>[] = Array.isArray(body.items) ? body.items.slice(0, 120) : [];
      if (!items.length) return fail('لا توجد بيانات للاستيراد.');
      const results: Record<string, unknown>[] = [];
      const seen = new Set<string>();
      for (const it of items) {
        const employeeId = toWestern(String(it.employeeId || '')).trim();
        const name = String(it.name || '').trim().slice(0, 100);
        const role = it.role === 'admin' ? 'admin' : 'teacher';
        const r: Record<string, unknown> = { employeeId, name, role };
        try {
          if (!/^\d{4,12}$/.test(employeeId)) throw new Error('رقم وظيفي غير صالح');
          if (isMain(employeeId)) throw new Error('رقم مسؤول الاحتياط');
          if (seen.has(employeeId)) throw new Error('مكرر في القائمة');
          seen.add(employeeId);
          if (name.length < 3) throw new Error('الاسم ناقص');
          const email = employeeId + '@' + DOMAIN;
          const { data: existingP } = await admin.from('profiles').select('id, role, "teacherId"').eq('employeeId', employeeId).maybeSingle();
          if (role === 'admin') {
            const title = String(it.title || '').trim().slice(0, 60);
            if (existingP) {
              if (existingP.role !== 'admin') throw new Error('الرقم مستخدم لحساب معلم');
              await admin.from('profiles').update({ displayName: name, title, updatedAt: new Date().toISOString() }).eq('id', existingP.id);
              r.status = 'exists';
            } else {
              const { data: dupT } = await admin.from('teachers').select('name').eq('employeeId', employeeId).limit(1);
              if (dupT && dupT.length) throw new Error('الرقم مستخدم للمعلم ' + dupT[0].name);
              const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name } });
              if (error || !data.user) throw new Error(/already|exists|registered/i.test(error?.message || '') ? 'يوجد حساب بهذا الرقم' : 'تعذر إنشاء الحساب');
              const { error: pe } = await admin.from('profiles').upsert({ id: data.user.id, role: 'admin', employeeId, displayName: name, title, active: true, updatedAt: new Date().toISOString() });
              if (pe) { await admin.auth.admin.deleteUser(data.user.id); throw new Error('تعذر حفظ الملف'); }
              await markInitial(data.user.id);
              r.status = 'created';
            }
            results.push(r);
            continue;
          }
          // معلم: الربط بسجله في الجدول المدرسي
          let t: Record<string, unknown> | null = null;
          if (it.sourceId) {
            const { data } = await admin.from('teachers').select('*').eq('sourceId', String(it.sourceId)).maybeSingle();
            t = data;
            if (!t) throw new Error('لم يُعثر على المعلم ' + it.sourceId + ' في الجدول');
          } else if (it.newTeacher) {
            const { data: found } = await admin.from('teachers').select('*').eq('employeeId', employeeId).maybeSingle();
            t = found;
            if (!t) {
              const { data, error } = await admin.from('teachers').insert({ name: String(it.shortName || name).slice(0, 120), subject: String(it.subject || '').slice(0, 60), schedule: {}, inTimetable: false, active: true, weeklyPeriods: 0 }).select('*').single();
              if (error || !data) throw new Error('تعذر إضافة المعلم');
              t = data;
            }
          } else throw new Error('بلا سجل في الجدول');
          if (existingP) {
            if (existingP.role !== 'teacher' || existingP.teacherId !== t.id) throw new Error('الرقم مرتبط بحساب آخر');
            await admin.from('profiles').update({ displayName: name, updatedAt: new Date().toISOString() }).eq('id', existingP.id);
            r.status = 'exists';
            results.push(r);
            continue;
          }
          const { data: dup } = await admin.from('teachers').select('id, name').eq('employeeId', employeeId).neq('id', t.id).limit(1);
          if (dup && dup.length) throw new Error('الرقم مستخدم للمعلم ' + dup[0].name);
          let uid = t.uid as string | null;
          if (uid) {
            // حساب مسؤول مرتبط بمعلم لا يُنقل ولا تُخفض صلاحيته من هنا
            const { data: lp } = await admin.from('profiles').select('role').eq('id', uid).maybeSingle();
            if (lp?.role === 'admin') throw new Error('حسابه حساب مسؤول، عدّله من صفحة المسؤولين');
            // حساب تجريبي سابق برقم آخر: يُنقل إلى الرقم الرسمي بالرمز الافتراضي
            const { error } = await admin.auth.admin.updateUserById(uid, { email, password, email_confirm: true, user_metadata: { name } });
            if (error) throw new Error(/already|exists|registered/i.test(error.message) ? 'يوجد حساب بهذا الرقم' : 'تعذر تحديث الحساب');
            r.status = 'updated';
          } else {
            const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name } });
            if (error || !data.user) throw new Error(/already|exists|registered/i.test(error?.message || '') ? 'يوجد حساب بهذا الرقم' : 'تعذر إنشاء الحساب');
            uid = data.user.id;
            r.status = 'created';
          }
          const { error: pe } = await admin.from('profiles').upsert({ id: uid, role: 'teacher', teacherId: t.id, employeeId, displayName: name, active: t.active !== false, updatedAt: new Date().toISOString() });
          if (pe) throw new Error('تعذر حفظ ملف المعلم');
          await admin.from('teachers').update({ employeeId, uid, accountUpdatedAt: new Date().toISOString() }).eq('id', t.id);
          await markInitial(uid);
        } catch (e) {
          r.status = 'error';
          r.error = (e as Error).message;
        }
        results.push(r);
      }
      const count = (s: string) => results.filter((x) => x.status === s).length;
      await audit('bulkImport', { created: count('created'), updated: count('updated'), exists: count('exists'), errors: count('error') });
      return json({ ok: true, created: count('created'), updated: count('updated'), exists: count('exists'), errors: results.filter((x) => x.status === 'error'), results });
    }

    if (body.action === 'deleteAdmin') {
      const uid = String(body.uid || '');
      if (uid === caller.id) return fail('لا يمكنك حذف حسابك.');
      const { data: p } = await admin.from('profiles').select('role, active, employeeId, displayName').eq('id', uid).maybeSingle();
      if (!p || p.role !== 'admin') return fail('الحساب غير موجود.', 404);
      if (isMain(p.employeeId)) return fail('لا يمكن حذف حساب مسؤول الاحتياط الرئيسي.');
      const { count } = await admin.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'admin').eq('active', true).neq('id', uid);
      if ((count || 0) < 1) return fail('يجب أن يبقى مسؤول واحد مفعّل على الأقل.');
      await admin.from('push_subscriptions').delete().eq('uid', uid);
      await admin.from('notifications').delete().eq('uid', uid);
      await admin.from('teachers').update({ uid: null, employeeId: null }).eq('uid', uid);
      await admin.from('profiles').delete().eq('id', uid);
      const { error } = await admin.auth.admin.deleteUser(uid);
      if (error) return fail('تعذر حذف الحساب.');
      await audit('deleteAdmin', { uid, employeeId: p.employeeId, name: p.displayName });
      return json({ ok: true });
    }

    if (body.action === 'setAdminActive') {
      const uid = String(body.uid || '');
      const active = !!body.active;
      if (uid === caller.id) return fail('لا يمكنك إيقاف حسابك.');
      const { data: p } = await admin.from('profiles').select('role, employeeId').eq('id', uid).maybeSingle();
      if (!p || p.role !== 'admin') return fail('الحساب غير موجود.', 404);
      if (isMain(p.employeeId)) return fail(MAIN_ONLY, 403);
      if (!active) {
        const { count } = await admin.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'admin').eq('active', true);
        if ((count || 0) <= 1) return fail('يجب أن يبقى مسؤول واحد مفعّل على الأقل.');
      }
      await admin.auth.admin.updateUserById(uid, { ban_duration: active ? 'none' : '876000h' });
      await admin.from('profiles').update({ active, updatedAt: new Date().toISOString() }).eq('id', uid);
      if (!active) await admin.from('push_subscriptions').delete().eq('uid', uid);
      await audit('setAdminActive', { uid, active });
      return json({ ok: true });
    }

    const { data: t } = await admin.from('teachers').select('*').eq('id', String(body.teacherId || '')).maybeSingle();
    if (!t) return fail('المعلم غير موجود.', 404);
    // المعلم قد يكون مسؤولًا أيضًا: حماية المسؤول الرئيسي تشمل الدخول إليه من صفحة المعلمين
    const { data: linked } = t.uid ? await admin.from('profiles').select('employeeId').eq('id', t.uid).maybeSingle() : { data: null };
    if (isMain(linked?.employeeId) && t.uid !== caller.id) return fail(MAIN_ONLY, 403);

    if (body.action === 'setAccount') {
      const employeeId = toWestern(body.employeeId).trim();
      const password: string | null = body.password ? String(body.password) : null;
      if (!/^\d{4,12}$/.test(employeeId)) return fail('الرقم الوظيفي يجب أن يكون أرقامًا فقط (4 إلى 12 رقمًا).');
      if (isMain(employeeId) && !isMain(linked?.employeeId)) return fail('هذا الرقم الوظيفي مخصص لحساب مسؤول الاحتياط.');
      const { data: adm } = await admin.from('profiles').select('id').eq('employeeId', employeeId).eq('role', 'admin').neq('id', t.uid || '00000000-0000-0000-0000-000000000000').limit(1);
      if (adm && adm.length) return fail('هذا الرقم الوظيفي مستخدم لحساب مسؤول.');
      if (password !== null && (password.length < 8 || password.length > 128)) return fail('الرمز السري يجب ألا يقل عن 8 خانات.');
      const { data: dup } = await admin.from('teachers').select('id, name').eq('employeeId', employeeId).neq('id', t.id).limit(1);
      if (dup && dup.length) return fail('الرقم الوظيفي مستخدم للمعلم ' + dup[0].name + '.');
      const email = employeeId + '@' + DOMAIN;
      let uid: string = t.uid;
      if (uid) {
        const upd: Record<string, unknown> = { email, email_confirm: true, user_metadata: { name: t.name } };
        if (password) upd.password = password;
        const { error } = await admin.auth.admin.updateUserById(uid, upd);
        if (error) return fail(/already|exists|registered/i.test(error.message) ? 'الرقم الوظيفي مرتبط بحساب آخر.' : 'تعذر تحديث الحساب.');
      } else {
        if (!password) return fail('حدد رمزًا سريًا أوليًا للمعلم.');
        const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name: t.name } });
        if (error || !data.user) return fail(/already|exists|registered/i.test(error?.message || '') ? 'الرقم الوظيفي مرتبط بحساب آخر.' : 'تعذر إنشاء الحساب.');
        uid = data.user.id;
      }
      const { data: oldP } = await admin.from('profiles').select('displayName, role').eq('id', uid).maybeSingle();
      const { error: pe } = await admin.from('profiles').upsert({
        id: uid, role: oldP?.role === 'admin' ? 'admin' : 'teacher', teacherId: t.id, employeeId, displayName: oldP?.displayName || t.name, active: t.active !== false, updatedAt: new Date().toISOString()
      });
      if (pe) return fail('تعذر حفظ ملف المعلم.');
      if (isMain(linked?.employeeId) && employeeId !== COORDINATOR) await admin.from('server_secrets').update({ value: employeeId }).eq('key', 'coordinator_id');
      if (password) await markInitial(uid);
      await admin.from('teachers').update({ employeeId, uid, accountUpdatedAt: new Date().toISOString() }).eq('id', t.id);
      await audit('setTeacherAccount', { teacherId: t.id, employeeId, passwordChanged: !!password });
      return json({ ok: true });
    }

    if (body.action === 'setActive') {
      const active = !!body.active;
      if (!active && t.uid === caller.id) return fail('لا يمكنك إيقاف حسابك.');
      if (t.uid) {
        await admin.auth.admin.updateUserById(t.uid, { ban_duration: active ? 'none' : '876000h' });
        await admin.from('profiles').update({ active, updatedAt: new Date().toISOString() }).eq('id', t.uid);
        if (!active) await admin.from('push_subscriptions').delete().eq('uid', t.uid);
      }
      await admin.from('teachers').update({ active }).eq('id', t.id);
      await audit('setTeacherActive', { teacherId: t.id, active });
      return json({ ok: true });
    }

    return fail('إجراء غير معروف.');
  } catch (e) {
    console.error(e);
    return fail('حدث خطأ في الخادم.', 500);
  }
});
