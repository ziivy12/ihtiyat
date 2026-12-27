-- وظائف النسخة 2. كلها إضافات، والدوال المعدَّلة تحتفظ بتوقيعها وبحقول ردّها السابقة.

-- ─────────── الرمز السري الأولي ───────────
-- يُحفظ أثر الرمز الذي وضعه المسؤول، فإن بقي كما هو طلب التطبيق من صاحب الحساب تغييره.
create table public.account_security (
  uid uuid primary key references auth.users(id) on delete cascade,
  "initialHash" text not null, "markedAt" timestamptz not null default now()
);
alter table public.account_security enable row level security;
revoke all on public.account_security from anon, authenticated;
grant all on public.account_security to service_role;

create function public.zbm_mark_initial_password(p_uid uuid)
returns void language sql security definer set search_path to 'public' as $$
  insert into public.account_security(uid, "initialHash", "markedAt")
  select id, encrypted_password, now() from auth.users where id = p_uid and encrypted_password is not null
  on conflict (uid) do update set "initialHash" = excluded."initialHash", "markedAt" = now()
$$;
create function public.password_is_initial()
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists(select 1 from public.account_security s join auth.users u on u.id = s.uid
                where s.uid = auth.uid() and s."initialHash" = u.encrypted_password)
$$;
-- الحسابات التي لم تُستخدم قط ما زالت على الرمز الذي وضعه المسؤول
insert into public.account_security(uid, "initialHash")
  select id, encrypted_password from auth.users where last_sign_in_at is null and encrypted_password is not null
  on conflict (uid) do nothing;

-- ─────────── التأكيد والاعتذار: منطق واحد للتطبيق وواتساب ───────────
-- كان الاعتذار عبر واتساب لا يعدّل رصيد المعلم، وكان الاعتذار من أي طريق لا يصل إشعاره إلى المسؤول.
create function public.zbm_ack_core(p_id uuid, p_extra jsonb)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare a public.assignments;
begin
  select * into a from public.assignments where id = p_id for update;
  if not found then perform public.zbm_fail('التكليف غير موجود.'); end if;
  if a.status <> 'active' then perform public.zbm_fail('هذا التكليف لم يعد قائمًا.'); end if;
  if a.ack = 'acknowledged' then return jsonb_build_object('ok', true, 'already', true); end if;
  if a.ack = 'declined' then
    update public.teachers set "subTotal" = "subTotal" + 1 where id = a."substituteTeacherId";
  end if;
  update public.assignments set ack = 'acknowledged', "acknowledgedAt" = now(), "declineReason" = null, "declinedAt" = null,
    history = history || public.zbm_hist('acknowledged', p_extra) where id = p_id;
  return jsonb_build_object('ok', true, 'already', false);
end $$;

create function public.zbm_decline_core(p_id uuid, p_reason text, p_extra jsonb)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare a public.assignments; r text := left(btrim(coalesce(p_reason, '')), 300); adm record; nid uuid; nids jsonb := '[]'::jsonb; first_time boolean;
begin
  if char_length(r) < 3 then perform public.zbm_fail('اكتب سبب عدم التأكيد.'); end if;
  select * into a from public.assignments where id = p_id for update;
  if not found then perform public.zbm_fail('التكليف غير موجود.'); end if;
  if a.status <> 'active' then perform public.zbm_fail('هذا التكليف لم يعد قائمًا.'); end if;
  first_time := a.ack is distinct from 'declined';
  if first_time then
    update public.teachers set "subTotal" = greatest("subTotal" - 1, 0) where id = a."substituteTeacherId";
  end if;
  update public.assignments set ack = 'declined', "declineReason" = r, "declinedAt" = now(), "acknowledgedAt" = null,
    history = history || public.zbm_hist('declined', jsonb_build_object('reason', r) || coalesce(p_extra, '{}'::jsonb)) where id = p_id;
  if first_time then
    for adm in select id from public.profiles where role = 'admin' and active and id is distinct from a."substituteUid" loop
      nid := public.zbm_notify(adm.id, 'اعتذار عن حصة احتياط',
        'اعتذر الأستاذ ' || coalesce(a."substitutePlainName", a."substituteName", '') || ' عن حصة ' || coalesce(a."classLabel", '')
        || '، الحصة ' || public.zbm_period_name(a.period) || '، ' || public.zbm_date_ar(a.date) || '. السبب: ' || r || E'\nتحتاج الحصة إلى معلم بديل.', a.id, 'declined');
      if nid is not null then nids := nids || to_jsonb(nid); end if;
    end loop;
  end if;
  return jsonb_build_object('ok', true, 'notificationIds', nids);
end $$;

create or replace function public.acknowledge_assignment(p_id uuid)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare me public.profiles; a public.assignments;
begin
  select * into me from public.profiles where id = auth.uid() and active;
  if not found or me."teacherId" is null then perform public.zbm_fail('ليست لديك صلاحية لهذا الإجراء.'); end if;
  select * into a from public.assignments where id = p_id;
  if not found then perform public.zbm_fail('التكليف غير موجود.'); end if;
  if a."substituteUid" is distinct from auth.uid() or a."substituteTeacherId" is distinct from me."teacherId" then
    perform public.zbm_fail('هذا التكليف ليس لك.');
  end if;
  return public.zbm_ack_core(p_id, '{}'::jsonb);
end $$;

create or replace function public.decline_assignment(p_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare me public.profiles; a public.assignments;
begin
  select * into me from public.profiles where id = auth.uid() and active;
  if not found or me."teacherId" is null then perform public.zbm_fail('ليست لديك صلاحية لهذا الإجراء.'); end if;
  select * into a from public.assignments where id = p_id;
  if not found then perform public.zbm_fail('التكليف غير موجود.'); end if;
  if a."substituteUid" is distinct from auth.uid() or a."substituteTeacherId" is distinct from me."teacherId" then
    perform public.zbm_fail('هذا التكليف ليس لك.');
  end if;
  return public.zbm_decline_core(p_id, p_reason, '{}'::jsonb);
end $$;

-- ─────────── الغياب ───────────
create function public.admin_add_absences(p_date text, p_teachers uuid[], p_note text default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare t public.teachers; tid uuid; added int := 0; existed int := 0; note text := nullif(left(btrim(coalesce(p_note, '')), 200), '');
begin
  perform public.zbm_require_admin();
  if public.zbm_school_day(p_date) < 0 then perform public.zbm_fail('التاريخ غير صالح أو ليس يومًا دراسيًا (الأحد إلى الخميس).'); end if;
  if coalesce(array_length(p_teachers, 1), 0) = 0 then perform public.zbm_fail('اختر معلمًا واحدًا على الأقل.'); end if;
  if array_length(p_teachers, 1) > 60 then perform public.zbm_fail('عدد المعلمين كبير جدًا.'); end if;
  foreach tid in array p_teachers loop
    select * into t from public.teachers where id = tid;
    if not found then perform public.zbm_fail('المعلم غير موجود.'); end if;
    insert into public.absences(id, date, "teacherId", "teacherName", "createdBy", note)
      values (p_date || '_' || tid, p_date, tid, public.zbm_label(tid), auth.uid(), note) on conflict (id) do nothing;
    if found then added := added + 1; else existed := existed + 1; end if;
  end loop;
  perform public.zbm_audit('addAbsences', jsonb_build_object('date', p_date, 'teachers', to_jsonb(p_teachers), 'added', added));
  return jsonb_build_object('ok', true, 'added', added, 'existed', existed);
end $$;

-- حد معقول لطلبات الغياب، لأن كل طلب يرسل إشعارًا إلى جميع المسؤولين
create function public.zbm_absreq_limit()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if (select count(*) from public."absenceRequests" where uid = new.uid and "createdAt" > now() - interval '1 day') >= 8 then
    perform public.zbm_fail('أرسلت طلبات كثيرة اليوم. تواصل مع مسؤول الاحتياط مباشرة.');
  end if;
  return new;
end $$;
create trigger absence_requests_limit before insert on public."absenceRequests" for each row execute function public.zbm_absreq_limit();

-- ─────────── بيانات المعلم ───────────
create function public.admin_save_teacher(p_id uuid, p_name text, p_subject text, p_phone text, p_schedule jsonb)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare t public.teachers; n text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')); ph text := regexp_replace(public.zbm_digits(p_phone), '[^0-9+]', '', 'g');
  sched jsonb := '{}'; k text; v text; fmt text; c record; dd int; pp int;
begin
  perform public.zbm_require_admin();
  select * into t from public.teachers where id = p_id for update;
  if not found then perform public.zbm_fail('المعلم غير موجود.'); end if;
  if char_length(n) < 3 then perform public.zbm_fail('اكتب اسم المعلم كاملًا.'); end if;
  if ph <> '' and ph !~ '^(\+|00)?[0-9]{8,15}$' then perform public.zbm_fail('رقم الجوال غير صحيح.'); end if;
  select "cellFormat" into fmt from public.settings where id = 'school';
  for k, v in select key, value #>> '{}' from jsonb_each(coalesce(p_schedule, t.schedule)) loop
    if coalesce(btrim(v), '') = '' then continue; end if;
    if k !~ '^[0-4]-[1-8]$' then perform public.zbm_fail('خانة غير صالحة في الجدول.'); end if;
    dd := split_part(k, '-', 1)::int; pp := split_part(k, '-', 2)::int;
    select * into c from public.zbm_parse_cell(v, coalesce(fmt, 'section/grade'));
    if not c.valid then perform public.zbm_fail('قيمة غير مفهومة في الجدول: ' || left(v, 20) || '. اكتبها مثل 1/6.'); end if;
    sched := sched || jsonb_build_object(k, c.clean);
  end loop;
  update public.teachers set name = left(n, 120), subject = left(btrim(coalesce(p_subject, '')), 60), phone = nullif(ph, ''), schedule = sched,
    "weeklyPeriods" = (select count(*) from jsonb_object_keys(sched)),
    "inTimetable" = "inTimetable" or sched <> '{}'::jsonb, "updatedAt" = now() where id = p_id;
  perform public.zbm_audit('saveTeacher', jsonb_build_object('teacherId', p_id, 'name', n, 'scheduleChanged', sched is distinct from t.schedule));
  return jsonb_build_object('ok', true);
end $$;

-- ─────────── الإشعارات ───────────
-- جهاز واحد قد يستخدمه أكثر من معلم: الاشتراك ينتقل إلى آخر من سجّل الدخول منه
create function public.save_push_subscription(p_sub jsonb, p_ua text)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare ep text := p_sub->>'endpoint';
begin
  if not (public.is_admin() or public.is_teacher()) then perform public.zbm_fail('ليست لديك صلاحية لهذا الإجراء.'); end if;
  if ep is null or not public.zbm_push_host_ok(ep) or coalesce(p_sub->'keys'->>'p256dh', '') = '' or coalesce(p_sub->'keys'->>'auth', '') = '' or length(p_sub::text) > 3000 then
    perform public.zbm_fail('تعذر تفعيل الإشعارات على هذا الجهاز.');
  end if;
  insert into public.push_subscriptions(uid, endpoint, subscription, ua, "updatedAt")
    values (auth.uid(), ep, jsonb_build_object('endpoint', ep, 'keys', jsonb_build_object('p256dh', p_sub->'keys'->>'p256dh', 'auth', p_sub->'keys'->>'auth')), left(p_ua, 200), now())
    on conflict (endpoint) do update set uid = excluded.uid, subscription = excluded.subscription, ua = excluded.ua, "updatedAt" = now();
  delete from public.push_subscriptions where id in (
    select id from public.push_subscriptions where uid = auth.uid() order by "updatedAt" desc offset 10);
  return jsonb_build_object('ok', true);
end $$;

-- كل إشعار جديد يُدفع إلى الجوال من الخادم فورًا، حتى لو أُغلق تطبيق المرسل بعد الحفظ مباشرة
create function public.zbm_push_new()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare ids jsonb; tok text; base text;
begin
  select value into tok from public.server_secrets where key = 'internal_token';
  select value into base from public.server_secrets where key = 'functions_url';
  select jsonb_agg(id) into ids from new_rows;
  if tok is null or base is null or ids is null then return null; end if;
  perform net.http_post(url := base || '/send-push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-internal-token', tok),
    body := jsonb_build_object('notificationIds', ids), timeout_milliseconds := 20000);
  return null;
exception when others then
  return null; -- تعذر الدفع لا يُفشل حفظ التكليف
end $$;
create trigger notifications_push after insert on public.notifications
  referencing new table as new_rows for each statement execute function public.zbm_push_new();

-- ─────────── التذكير التلقائي (متوقف حتى يفعّله المسؤول) ───────────
alter table public.settings add column "autoRemind" boolean not null default false,
  add column "autoRemindMinutes" integer not null default 30;
alter table public.assignments add column "autoRemindedAt" timestamptz;

create function public.admin_set_auto_remind(p_on boolean, p_minutes integer)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
begin
  perform public.zbm_require_admin();
  if p_minutes is null or p_minutes < 10 or p_minutes > 120 then perform public.zbm_fail('حدد مدة بين 10 دقائق وساعتين.'); end if;
  update public.settings set "autoRemind" = coalesce(p_on, false), "autoRemindMinutes" = p_minutes where id = 'school';
  perform public.zbm_audit('setAutoRemind', jsonb_build_object('on', p_on, 'minutes', p_minutes));
  return jsonb_build_object('ok', true);
end $$;

create function public.zbm_auto_remind()
returns integer language plpgsql security definer set search_path to 'public' as $$
declare st public.settings; a public.assignments; n int := 0; nowm timestamp := now() at time zone 'Asia/Muscat'; m int;
begin
  select * into st from public.settings where id = 'school';
  if not found or not st."autoRemind" then return 0; end if;
  m := extract(hour from nowm)::int * 60 + extract(minute from nowm)::int;
  for a in select * from public.assignments where date = to_char(nowm, 'YYYY-MM-DD') and status = 'active' and ack = 'pending'
      and "substituteUid" is not null and "autoRemindedAt" is null and "createdAt" < now() - interval '10 minutes'
      and public.zbm_minutes(start) - m between 1 and st."autoRemindMinutes" for update skip locked loop
    update public.assignments set "autoRemindedAt" = now(), reminders = reminders + 1, "lastReminderAt" = now() where id = a.id;
    perform public.zbm_notify(a."substituteUid", '🔔 تذكير بحصة احتياط',
      'تبدأ حصة الاحتياط الساعة ' || public.zbm_time_ar(a.start) || ' في صف ' || coalesce(a."classLabel", '') || '، ولم تؤكدها بعد.', a.id, 'reminder');
    n := n + 1;
  end loop;
  return n;
end $$;

-- ─────────── فتح سريع: كل ما تحتاجه الشاشة الأولى في طلب واحد ───────────
-- SECURITY INVOKER عمدًا: سياسات RLS هي التي تحدد ما يراه كل مستخدم
create function public.app_boot(p_date text)
returns jsonb language plpgsql stable set search_path to 'public' as $$
declare me public.profiles; adm boolean; d date; r jsonb;
begin
  select * into me from public.profiles where id = auth.uid() and active;
  if not found then return jsonb_build_object('profile', null); end if;
  adm := me.role = 'admin';
  d := case when p_date ~ '^\d{4}-\d{2}-\d{2}$' then p_date::date else (now() at time zone 'Asia/Muscat')::date end;
  r := jsonb_build_object(
    'profile', to_jsonb(me), 'now', now(), 'initialPassword', public.password_is_initial(),
    'settings', (select to_jsonb(s) from public.settings s where id = 'school'),
    'me', (select to_jsonb(t) from public.teachers t where t.id = me."teacherId"),
    'requests', (select coalesce(jsonb_agg(to_jsonb(q) order by q."createdAt" desc), '[]') from (
        select * from public."absenceRequests" where uid = auth.uid() or (adm and (status = 'pending' or "createdAt" > now() - interval '45 days'))
        order by "createdAt" desc limit 120) q),
    'notifications', (select coalesce(jsonb_agg(to_jsonb(n) order by n."createdAt" desc), '[]') from (
        select id, title, body, kind, read, "assignmentId", "createdAt" from public.notifications where uid = auth.uid() order by "createdAt" desc limit 40) n),
    'unread', (select count(*) from public.notifications where uid = auth.uid() and not read),
    'mine', (select coalesce(jsonb_agg(to_jsonb(a) || jsonb_build_object('absentSubject', s.subject) order by a.date, a.period), '[]')
        from (select * from public.assignments where "substituteUid" = auth.uid() and date >= to_char(d - 45, 'YYYY-MM-DD') order by date desc limit 200) a
        left join public.teacher_subjects(array(select distinct "absentTeacherId" from public.assignments where "substituteUid" = auth.uid() and date >= to_char(d - 45, 'YYYY-MM-DD') limit 100)) s on s.id = a."absentTeacherId"));
  if adm then
    r := r || jsonb_build_object(
      'teachers', (select coalesce(jsonb_agg(to_jsonb(t) - 'timetableDraftId' - 'createdAt' order by t.name), '[]') from public.teachers t),
      'absences', (select coalesce(jsonb_agg(to_jsonb(b)), '[]') from public.absences b where date between to_char(d - 7, 'YYYY-MM-DD') and to_char(d + 21, 'YYYY-MM-DD')),
      'assignments', (select coalesce(jsonb_agg(to_jsonb(a) - 'history' order by a.date, a.period), '[]') from public.assignments a
                      where date between to_char(d - 7, 'YYYY-MM-DD') and to_char(d + 21, 'YYYY-MM-DD') and status = 'active'),
      'load', (select coalesce(jsonb_object_agg(id, jsonb_build_array(w, m)), '{}') from (
                select "substituteTeacherId" id,
                  count(*) filter (where date between to_char(d - extract(dow from d)::int, 'YYYY-MM-DD') and to_char(d - extract(dow from d)::int + 6, 'YYYY-MM-DD')) w,
                  count(*) filter (where left(date, 7) = to_char(d, 'YYYY-MM')) m
                from public.assignments where status = 'active' and ack <> 'declined' and "substituteTeacherId" is not null
                  and date between to_char(date_trunc('month', d::timestamp) - interval '7 days', 'YYYY-MM-DD') and to_char(date_trunc('month', d::timestamp) + interval '1 month 7 days', 'YYYY-MM-DD')
                group by 1) z));
  end if;
  return r;
end $$;

-- ─────────── صلاحيات التنفيذ ───────────
do $$ declare f text; begin
  foreach f in array array['zbm_mark_initial_password(uuid)', 'zbm_ack_core(uuid, jsonb)', 'zbm_decline_core(uuid, text, jsonb)', 'zbm_absreq_limit()', 'zbm_push_new()', 'zbm_auto_remind()'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
    execute 'grant execute on function public.' || f || ' to service_role';
  end loop;
  foreach f in array array['password_is_initial()', 'admin_add_absences(text, uuid[], text)', 'admin_save_teacher(uuid, text, text, text, jsonb)', 'save_push_subscription(jsonb, text)', 'admin_set_auto_remind(boolean, integer)', 'app_boot(text)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated, service_role';
  end loop;
end $$;

select cron.schedule('zbm-auto-remind', '*/5 2-10 * * 0-4', 'select public.zbm_auto_remind()');
