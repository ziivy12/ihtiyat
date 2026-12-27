-- الأساس: بنية القاعدة كما كانت قبل النسخة 2 (الجداول والقيود والفهارس والصلاحيات والدوال).
-- مرجع وللاختبار المحلي فقط: القاعدة الحية فيها هذا كله مسبقًا، فلا يُشغَّل عليها.
set check_function_bodies = off;

create sequence public."auditLog_id_seq";

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('admin', 'teacher')),
  "teacherId" uuid, "employeeId" text, "displayName" text,
  active boolean not null default true,
  "createdAt" timestamptz not null default now(), "updatedAt" timestamptz, title text
);
create table public.teachers (
  id uuid primary key default gen_random_uuid(),
  name text not null, subject text not null default '',
  "employeeId" text unique, uid uuid unique references auth.users(id) on delete set null,
  active boolean not null default true, "inTimetable" boolean not null default true,
  schedule jsonb not null default '{}', "subTotal" integer not null default 0,
  "sourceId" text, "weeklyPeriods" integer not null default 0,
  "timetableDraftId" uuid, "timetableEffectiveDate" text,
  "createdAt" timestamptz not null default now(), "updatedAt" timestamptz, "accountUpdatedAt" timestamptz, phone text
);
create table public.settings (
  id text primary key, periods jsonb not null default '[]', assembly jsonb, recess jsonb,
  "cellFormat" text not null default 'section/grade', subjects jsonb not null default '[]',
  "vapidKey" text, "bellEffectiveDate" text, "activeDraftId" uuid, "activatedAt" timestamptz,
  "timetableEffectiveDate" text, "academicYear" text, "updatedAt" timestamptz
);
create table public.absences (
  id text primary key, date text not null, "teacherId" uuid not null references public.teachers(id),
  "teacherName" text, "createdBy" uuid, "createdAt" timestamptz not null default now(), note text,
  constraint absences_id_ck check (id = date || '_' || "teacherId"::text)
);
create table public.assignments (
  id uuid primary key default gen_random_uuid(), date text not null, day integer not null, period integer not null,
  start text, "end" text, "absentTeacherId" uuid not null references public.teachers(id), "absentName" text,
  "substituteTeacherId" uuid references public.teachers(id), "substituteName" text, "substitutePlainName" text, "substituteUid" uuid,
  "cellRaw" text, grade integer, section integer, "classLabel" text,
  status text not null default 'active' constraint assignments_status_check check (status in ('active', 'cancelled', 'reassigned')),
  ack text not null default 'pending' constraint assignments_ack_check check (ack in ('pending', 'acknowledged', 'declined')),
  "acknowledgedAt" timestamptz, "notifiedAt" timestamptz, reminders integer not null default 0, "lastReminderAt" timestamptz,
  replaces uuid, "cancelReason" text, "cancelledAt" timestamptz, "createdBy" uuid, "createdAt" timestamptz not null default now(),
  history jsonb not null default '[]', "waStatus" text, "declineReason" text, "declinedAt" timestamptz, "staffName" text,
  constraint assignments_substitute_present check ("substituteTeacherId" is not null or "staffName" is not null)
);
create table public.slots (id text primary key, "assignmentId" uuid);
create table public.covers (id text primary key, "assignmentId" uuid);
create table public.notifications (
  id uuid primary key default gen_random_uuid(), uid uuid not null, title text not null, body text not null,
  "assignmentId" uuid, kind text not null default 'info', read boolean not null default false,
  pushed boolean not null default false, "pushResult" text, "createdAt" timestamptz not null default now()
);
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(), uid uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique, subscription jsonb not null, ua text, "updatedAt" timestamptz not null default now()
);
create table public."timetableDrafts" (
  id uuid primary key default gen_random_uuid(), "fileName" text, source text, teachers jsonb not null default '[]',
  reviewed boolean not null default false, "reviewedAt" timestamptz, status text not null default 'draft', "effectiveDate" text,
  "createdAt" timestamptz not null default now(), "updatedAt" timestamptz, "activatedAt" timestamptz, "activatedBy" uuid, "supersededAt" timestamptz
);
create table public."auditLog" (
  id bigint primary key default nextval('public."auditLog_id_seq"'), "actorUid" uuid, action text not null,
  data jsonb not null default '{}', at timestamptz not null default now()
);
create table public.server_secrets (key text primary key, value text not null);
create table public.wa_pending (phone text primary key, "assignmentId" uuid not null, "createdAt" timestamptz not null default now());
create table public."absenceRequests" (
  id uuid primary key default gen_random_uuid(), "teacherId" uuid not null references public.teachers(id), "teacherName" text, uid uuid not null,
  "dateFrom" text not null, "dateTo" text not null, kind text not null default 'other' check (kind in ('sick', 'personal', 'official', 'other')),
  reason text, status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  "decidedBy" uuid, "decidedAt" timestamptz, "decisionNote" text, "absenceIds" jsonb not null default '[]', "createdAt" timestamptz not null default now()
);

create index assignments_date_idx on public.assignments (date);
create index assignments_sub_idx on public.assignments ("substituteUid", date desc);
create index notifications_uid_idx on public.notifications (uid, "createdAt" desc);
create index absences_date_idx on public.absences (date);
create index absence_requests_status_idx on public."absenceRequests" (status, "dateFrom");
create index absence_requests_uid_idx on public."absenceRequests" (uid, "createdAt" desc);

do $$ declare t text; begin
  foreach t in array array['profiles','teachers','settings','absences','assignments','slots','covers','notifications','push_subscriptions','timetableDrafts','auditLog','server_secrets','wa_pending','absenceRequests'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
grant usage on schema public to anon, authenticated, service_role;
grant usage, select on sequence public."auditLog_id_seq" to service_role;
grant select on public.profiles, public.teachers, public.settings, public.assignments, public.notifications, public."auditLog" to authenticated;
grant select, insert, delete on public.absences to authenticated;
grant select, insert, update, delete on public.push_subscriptions, public."timetableDrafts" to authenticated;
grant update (name, phone, schedule, subject, "updatedAt", "weeklyPeriods") on public.teachers to authenticated;
grant update (read) on public.notifications to authenticated;
grant select, references, trigger, truncate on public."absenceRequests" to anon, authenticated;

CREATE OR REPLACE FUNCTION public.acknowledge_assignment(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me public.profiles; a public.assignments;
begin
  select * into me from public.profiles where id = auth.uid() and active;
  if not found or me.role not in ('teacher', 'admin') or me."teacherId" is null then perform public.zbm_fail('ليست لديك صلاحية لهذا الإجراء.'); end if;
  select * into a from public.assignments where id = p_id for update;
  if not found then perform public.zbm_fail('التكليف غير موجود.'); end if;
  if a."substituteUid" is distinct from auth.uid() or a."substituteTeacherId" is distinct from me."teacherId" then
    perform public.zbm_fail('هذا التكليف ليس لك.');
  end if;
  if a.status <> 'active' then perform public.zbm_fail('هذا التكليف لم يعد قائمًا.'); end if;
  if a.ack = 'acknowledged' then return jsonb_build_object('ok', true, 'already', true); end if;
  if a.ack = 'declined' then
    update public.teachers set "subTotal" = "subTotal" + 1 where id = a."substituteTeacherId";
  end if;
  update public.assignments set ack = 'acknowledged', "acknowledgedAt" = now(), "declineReason" = null, "declinedAt" = null, history = history || public.zbm_hist('acknowledged') where id = p_id;
  return jsonb_build_object('ok', true, 'already', false);
end $function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'acknowledge_assignment' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to authenticated, service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.admin_activate_timetable(p_draft uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  dr public."timetableDrafts"; st public.settings; errs text[]; r jsonb; eff text; tid uuid; hit public.teachers;
  matched uuid[] := '{}'; created int := 0; updated int := 0; sched jsonb; k text; v text; nk text; draft_count int; prev uuid;
begin
  perform public.zbm_require_admin();
  select * into dr from public."timetableDrafts" where id = p_draft for update;
  if not found then perform public.zbm_fail('المسودة غير موجودة.'); end if;
  if not dr.reviewed then perform public.zbm_fail('يجب تأكيد مراجعة الجدول قبل تفعيله.'); end if;
  select * into st from public.settings where id = 'school';
  errs := public.zbm_verify_errors(dr.teachers, coalesce(st."cellFormat", 'section/grade'));
  if array_length(errs, 1) > 0 then perform public.zbm_fail('لا يمكن التفعيل: توجد ' || array_length(errs, 1) || ' ملاحظة يجب تصحيحها أولًا.'); end if;
  eff := case when dr."effectiveDate" ~ '^\d{4}-\d{2}-\d{2}$' then dr."effectiveDate" else to_char(now() at time zone 'Asia/Muscat', 'YYYY-MM-DD') end;

  for r in select x from jsonb_array_elements(dr.teachers) x loop
    sched := '{}';
    for k, v in select key, value #>> '{}' from jsonb_each(coalesce(r->'schedule', '{}')) loop
      if coalesce(v, '') <> '' then sched := sched || jsonb_build_object(k, regexp_replace(public.zbm_digits(v), '\s+', '', 'g')); end if;
    end loop;
    hit := null;
    if coalesce(r->>'sourceId', '') <> '' then
      select * into hit from public.teachers where "sourceId" = r->>'sourceId' and not (id = any(matched)) limit 1;
    end if;
    if hit.id is null then
      nk := public.zbm_norm_name(r->>'name');
      select count(*) into draft_count from jsonb_array_elements(dr.teachers) y where public.zbm_norm_name(y->>'name') = nk;
      if draft_count = 1 and (select count(*) from public.teachers where public.zbm_norm_name(name) = nk) = 1 then
        select * into hit from public.teachers where public.zbm_norm_name(name) = nk
          and not (id = any(matched)) and (coalesce(r->>'sourceId', '') = '' or "sourceId" is null) limit 1;
      end if;
    end if;
    if hit.id is not null then
      update public.teachers set name = left(btrim(r->>'name'), 120), schedule = sched, "inTimetable" = true,
        "weeklyPeriods" = (select count(*) from jsonb_object_keys(sched)), "timetableDraftId" = p_draft, "timetableEffectiveDate" = eff,
        "sourceId" = coalesce(nullif(r->>'sourceId', ''), "sourceId"),
        subject = coalesce(nullif(left(btrim(r->>'subject'), 60), ''), subject), "updatedAt" = now()
      where id = hit.id;
      matched := matched || hit.id; updated := updated + 1;
    else
      insert into public.teachers(name, subject, schedule, "inTimetable", "weeklyPeriods", "timetableDraftId", "timetableEffectiveDate", "sourceId")
      values (left(btrim(r->>'name'), 120), coalesce(left(btrim(r->>'subject'), 60), ''), sched, true,
        (select count(*) from jsonb_object_keys(sched)), p_draft, eff, nullif(r->>'sourceId', ''))
      returning id into tid;
      matched := matched || tid; created := created + 1;
    end if;
  end loop;
  update public.teachers set "inTimetable" = false, schedule = '{}', "weeklyPeriods" = 0, "updatedAt" = now()
    where not (id = any(matched)) and "inTimetable";
  prev := st."activeDraftId";
  update public."timetableDrafts" set status = 'active', "activatedAt" = now(), "activatedBy" = auth.uid(), "effectiveDate" = eff where id = p_draft;
  if prev is not null and prev <> p_draft then
    update public."timetableDrafts" set status = 'superseded', "supersededAt" = now() where id = prev;
  end if;
  update public.settings set "activeDraftId" = p_draft, "activatedAt" = now(), "timetableEffectiveDate" = eff where id = 'school';
  perform public.zbm_audit('activateTimetable', jsonb_build_object('draftId', p_draft, 'previous', prev, 'effectiveDate', eff,
    'teachers', jsonb_array_length(dr.teachers)));
  return jsonb_build_object('teachers', jsonb_array_length(dr.teachers), 'updated', updated, 'created', created);
end $function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'admin_activate_timetable' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to authenticated, service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.admin_add_teacher(p_name text, p_subject text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare n text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')); tid uuid;
begin
  perform public.zbm_require_admin();
  if length(n) < 3 then perform public.zbm_fail('اكتب اسم المعلم كاملًا.'); end if;
  if exists(select 1 from public.teachers where public.zbm_norm_name(name) = public.zbm_norm_name(n)) then
    perform public.zbm_fail('يوجد معلم بنفس الاسم.');
  end if;
  insert into public.teachers(name, subject, "inTimetable") values (left(n, 120), left(btrim(coalesce(p_subject, '')), 60), false) returning id into tid;
  perform public.zbm_audit('addTeacher', jsonb_build_object('teacherId', tid, 'name', n));
  return jsonb_build_object('teacherId', tid);
end $function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'admin_add_teacher' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to authenticated, service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.admin_assign_staff(p_date text, p_absent uuid, p_period integer, p_name text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare d int; absent public.teachers; raw text; st public.settings; fmt text; c record; pt jsonb; a public.assignments;
  nm text := left(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 80);
begin
  perform public.zbm_require_admin();
  if char_length(nm) < 3 then perform public.zbm_fail('اكتب اسم الإداري.'); end if;
  d := public.zbm_school_day(p_date);
  if d < 0 then perform public.zbm_fail('التاريخ غير صالح أو ليس يومًا دراسيًا (الأحد إلى الخميس).'); end if;
  if p_period is null or p_period < 1 or p_period > 8 then perform public.zbm_fail('رقم حصة غير صالح.'); end if;
  select * into absent from public.teachers where id = p_absent for update;
  if not found then perform public.zbm_fail('المعلم الغائب غير موجود.'); end if;
  raw := absent.schedule->>(d || '-' || p_period);
  if raw is null or raw = '' then perform public.zbm_fail('ليس لدى ' || absent.name || ' حصة في الحصة ' || public.zbm_period_name(p_period) || '.'); end if;
  begin
    insert into public.covers(id) values (p_date || '_' || p_period || '_' || p_absent);
  exception when unique_violation then
    perform public.zbm_fail('الحصة ' || public.zbm_period_name(p_period) || ' للمعلم ' || absent.name || ' موزعة مسبقًا.');
  end;
  insert into public.absences(id, date, "teacherId", "teacherName", "createdBy")
  values (p_date || '_' || p_absent, p_date, p_absent, absent.name, auth.uid()) on conflict (id) do nothing;
  select * into st from public.settings where id = 'school';
  fmt := coalesce(st."cellFormat", 'section/grade');
  select * into c from public.zbm_parse_cell(raw, fmt);
  pt := st.periods->(p_period - 1);
  insert into public.assignments(date, day, period, start, "end", "absentTeacherId", "absentName",
    "substituteTeacherId", "substituteName", "substitutePlainName", "substituteUid", "staffName", "cellRaw", grade, section, "classLabel",
    ack, "acknowledgedAt", "createdBy", history)
  values (p_date, d, p_period, pt->>'start', pt->>'end', p_absent, public.zbm_label(p_absent),
    null, nm || ' (إداري)', nm, null, nm, c.clean, case when c.valid then c.grade end, case when c.valid then c.section end,
    public.zbm_class_label(raw, fmt), 'acknowledged', now(), auth.uid(),
    public.zbm_hist('created', jsonb_build_object('staff', nm)))
  returning * into a;
  update public.covers set "assignmentId" = a.id where id = p_date || '_' || p_period || '_' || p_absent;
  perform public.zbm_audit('assignStaff', jsonb_build_object('id', a.id, 'date', p_date, 'period', p_period, 'staff', nm));
  return jsonb_build_object('ok', true, 'id', a.id);
end $function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'admin_assign_staff' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to authenticated, service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.admin_cancel_absence(p_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare ab public.absences; a public.assignments; nid uuid; nids jsonb := '[]'::jsonb; n int := 0; reason text;
begin
  perform public.zbm_require_admin();
  select * into ab from public.absences where id = p_id for update;
  if not found then perform public.zbm_fail('الغياب غير موجود.'); end if;
  reason := 'أُلغي غياب الأستاذ ' || coalesce(ab."teacherName", '');
  for a in select * from public.assignments
           where date = ab.date and "absentTeacherId" = ab."teacherId" and status = 'active' for update loop
    update public.assignments set status = 'cancelled', "cancelReason" = reason, "cancelledAt" = now(),
      history = history || public.zbm_hist('cancelled', jsonb_build_object('reason', reason, 'absenceCancelled', true)) where id = a.id;
    delete from public.slots where id = a.date || '_' || a.period || '_' || a."substituteTeacherId";
    delete from public.covers where id = a.date || '_' || a.period || '_' || a."absentTeacherId";
    update public.teachers set "subTotal" = greatest("subTotal" - 1, 0) where id = a."substituteTeacherId" and a.ack is distinct from 'declined';
    nid := public.zbm_notify(a."substituteUid", 'تم إلغاء حصة احتياط',
      'أُلغي غياب الأستاذ ' || coalesce(ab."teacherName", '') || '، فأُلغي تكليفك بحصة الاحتياط: ' || a."classLabel"
      || '، الحصة ' || public.zbm_period_name(a.period) || '، ' || public.zbm_date_ar(a.date) || '.', a.id, 'cancelled');
    if nid is not null then nids := nids || to_jsonb(nid); end if;
    n := n + 1;
  end loop;
  delete from public.absences where id = p_id;
  perform public.zbm_audit('cancelAbsence', jsonb_build_object('id', p_id, 'teacher', ab."teacherName", 'date', ab.date, 'cancelledAssignments', n));
  return jsonb_build_object('ok', true, 'cancelled', n, 'notificationIds', nids);
end $function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'admin_cancel_absence' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to authenticated, service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.admin_cancel_assignment(p_id uuid, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare a public.assignments; reason text := left(btrim(coalesce(p_reason, '')), 200); nid uuid;
begin
  perform public.zbm_require_admin();
  select * into a from public.assignments where id = p_id for update;
  if not found then perform public.zbm_fail('التكليف غير موجود.'); end if;
  if a.status <> 'active' then perform public.zbm_fail('التكليف ملغى مسبقًا.'); end if;
  update public.assignments set status = 'cancelled', "cancelReason" = nullif(reason, ''), "cancelledAt" = now(),
    history = history || public.zbm_hist('cancelled', jsonb_build_object('reason', reason)) where id = p_id;
  delete from public.slots where id = a.date || '_' || a.period || '_' || a."substituteTeacherId";
  delete from public.covers where id = a.date || '_' || a.period || '_' || a."absentTeacherId";
  update public.teachers set "subTotal" = greatest("subTotal" - 1, 0) where id = a."substituteTeacherId" and a.ack is distinct from 'declined';
  nid := public.zbm_notify(a."substituteUid", 'تم إلغاء حصة احتياط',
    'أُلغي تكليفك بحصة الاحتياط: ' || a."classLabel" || '، الحصة ' || public.zbm_period_name(a.period) || '، ' || public.zbm_date_ar(a.date) || '.'
    || case when reason <> '' then E'\nالسبب: ' || reason else '' end, a.id, 'cancelled');
  perform public.zbm_audit('cancelAssignment', jsonb_build_object('id', p_id, 'reason', reason));
  return jsonb_build_object('ok', true, 'notificationIds', case when nid is null then '[]'::jsonb else jsonb_build_array(nid) end);
end $function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'admin_cancel_assignment' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to authenticated, service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.admin_create_assignments(p_date text, p_absent uuid, p_items jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r jsonb;
begin
  perform public.zbm_require_admin();
  r := public.zbm_create_assignments(p_date, p_absent, p_items, null);
  perform public.zbm_audit('createAssignments', jsonb_build_object('date', p_date, 'absentTeacherId', p_absent, 'ids', r->'ids'));
  return r;
end $function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'admin_create_assignments' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to authenticated, service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.admin_decide_absence_request(p_id uuid, p_approve boolean, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare x public."absenceRequests"; days text[]; d text; ids jsonb := '[]'::jsonb; note text := left(btrim(coalesce(p_note, '')), 300); nid uuid;
begin
  perform public.zbm_require_admin();
  select * into x from public."absenceRequests" where id = p_id for update;
  if not found then perform public.zbm_fail('الطلب غير موجود.'); end if;
  if x.status <> 'pending' then perform public.zbm_fail(case x.status when 'cancelled' then 'سحب المعلم هذا الطلب.' else 'بُتّ في هذا الطلب مسبقًا.' end); end if;
  if p_approve then
    days := public.zbm_school_days(x."dateFrom", x."dateTo");
    foreach d in array days loop
      insert into public.absences(id, date, "teacherId", "teacherName", "createdBy", note)
        values (d || '_' || x."teacherId", d, x."teacherId", coalesce(public.zbm_label(x."teacherId"), x."teacherName"), auth.uid(),
                'بطلب من المعلم: ' || public.zbm_kind_ar(x.kind) || coalesce(' — ' || x.reason, ''))
        on conflict (id) do nothing;
      ids := ids || to_jsonb(d || '_' || x."teacherId");
    end loop;
    update public."absenceRequests" set status = 'approved', "decidedBy" = auth.uid(), "decidedAt" = now(), "decisionNote" = nullif(note, ''), "absenceIds" = ids where id = p_id;
    nid := public.zbm_notify(x.uid, 'اعتُمد طلب غيابك',
      'اعتمد مسؤول الاحتياط غيابك ' || public.zbm_range_text(x."dateFrom", x."dateTo") || '، وستُوزَّع حصصك على معلمي الاحتياط.' || coalesce(' ملاحظة: ' || nullif(note, ''), ''), null, 'absence_approved');
  else
    update public."absenceRequests" set status = 'rejected', "decidedBy" = auth.uid(), "decidedAt" = now(), "decisionNote" = nullif(note, '') where id = p_id;
    nid := public.zbm_notify(x.uid, 'لم يُعتمد طلب غيابك',
      'لم يعتمد مسؤول الاحتياط طلب غيابك ' || public.zbm_range_text(x."dateFrom", x."dateTo") || '.' || coalesce(' السبب: ' || nullif(note, ''), ' تواصل معه للتفاصيل.'), null, 'absence_rejected');
  end if;
  perform public.zbm_audit(case when p_approve then 'approveAbsenceRequest' else 'rejectAbsenceRequest' end,
    jsonb_build_object('id', p_id, 'teacher', x."teacherName", 'from', x."dateFrom", 'to', x."dateTo"));
  return jsonb_build_object('ok', true, 'approved', p_approve, 'days', coalesce(to_jsonb(days), '[]'::jsonb),
    'notificationIds', case when nid is null then '[]'::jsonb else jsonb_build_array(nid) end);
end $function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'admin_decide_absence_request' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to authenticated, service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.admin_reassign_assignment(p_id uuid, p_sub uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare old public.assignments; r jsonb; nid uuid;
begin
  perform public.zbm_require_admin();
  select * into old from public.assignments where id = p_id;
  if not found then perform public.zbm_fail('التكليف غير موجود.'); end if;
  if old.status <> 'active' then perform public.zbm_fail('لا يمكن إعادة إسناد تكليف ملغى.'); end if;
  if p_sub = old."substituteTeacherId" then perform public.zbm_fail('اختر معلمًا مختلفًا.'); end if;
  r := public.zbm_create_assignments(old.date, old."absentTeacherId", jsonb_build_array(jsonb_build_object('period', old.period, 'substituteTeacherId', p_sub)), p_id);
  nid := public.zbm_notify(old."substituteUid", 'تم تعديل حصة احتياط',
    'أُسندت حصة الاحتياط (' || old."classLabel" || '، الحصة ' || public.zbm_period_name(old.period) || '، ' || public.zbm_date_ar(old.date) || ') إلى معلم آخر. لم تعد مطلوبة منك.',
    old.id, 'cancelled');
  perform public.zbm_audit('reassignAssignment', jsonb_build_object('from', p_id, 'to', r->'ids'->0));
  return jsonb_build_object('id', r->'ids'->0, 'withoutAccount', r->'withoutAccount',
    'notificationIds', (r->'notificationIds') || case when nid is null then '[]'::jsonb else jsonb_build_array(nid) end);
end $function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'admin_reassign_assignment' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to authenticated, service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.admin_save_school_settings(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v record; before public.settings; changed text[] := '{}'; fmt text; eff text;
begin
  perform public.zbm_require_admin();
  select * into v from public.zbm_validate_bell(p);
  if array_length(v.errors, 1) > 0 then perform public.zbm_fail(array_to_string(v.errors, ' ')); end if;
  select * into before from public.settings where id = 'school';
  fmt := case when p->>'cellFormat' = 'grade/section' then 'grade/section' else 'section/grade' end;
  eff := case when p->>'bellEffectiveDate' ~ '^\d{4}-\d{2}-\d{2}$' then p->>'bellEffectiveDate' end;
  if before.periods is distinct from p->'periods' then changed := changed || 'periods'; end if;
  if before.assembly is distinct from nullif(p->'assembly', 'null') then changed := changed || 'assembly'; end if;
  if before.recess is distinct from nullif(p->'recess', 'null') then changed := changed || 'recess'; end if;
  if before."cellFormat" is distinct from fmt then changed := changed || 'cellFormat'; end if;
  if before."bellEffectiveDate" is distinct from eff then changed := changed || 'bellEffectiveDate'; end if;
  insert into public.settings (id) values ('school') on conflict (id) do nothing;
  update public.settings set
    periods = p->'periods', assembly = nullif(p->'assembly', 'null'), recess = nullif(p->'recess', 'null'),
    "cellFormat" = fmt, "bellEffectiveDate" = eff,
    subjects = coalesce((select jsonb_agg(left(btrim(x), 60)) from jsonb_array_elements_text(coalesce(p->'subjects', '[]')) x where btrim(x) <> ''), '[]'),
    "updatedAt" = now()
  where id = 'school';
  perform public.zbm_audit('saveSchoolSettings', jsonb_build_object('changed', to_jsonb(changed), 'before', jsonb_build_object(
    'periods', before.periods, 'assembly', before.assembly, 'recess', before.recess, 'cellFormat', before."cellFormat", 'bellEffectiveDate', before."bellEffectiveDate")));
  return jsonb_build_object('ok', true, 'warnings', to_jsonb(v.warnings), 'changed', to_jsonb(changed));
end $function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'admin_save_school_settings' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to authenticated, service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.admin_send_reminders(p_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare a public.assignments; sent int := 0; skipped int := 0; nids uuid[] := '{}';
begin
  perform public.zbm_require_admin();
  for a in select * from public.assignments where id = any((coalesce(p_ids, '{}'::uuid[]))[1:100]) loop
    if a.status <> 'active' or a.ack <> 'pending' or a."substituteUid" is null then skipped := skipped + 1; continue; end if;
    update public.assignments set reminders = reminders + 1, "lastReminderAt" = now() where id = a.id;
    nids := nids || public.zbm_notify(a."substituteUid", '🔔 تذكير بحصة احتياط',
      E'عزيزي المعلم،\nلديك حصة احتياط لم يتم تأكيد الاطلاع عليها.\nيرجى الدخول إلى التطبيق وتأكيد الاطلاع في أقرب وقت.', a.id, 'reminder');
    sent := sent + 1;
  end loop;
  skipped := skipped + greatest(coalesce(array_length(p_ids, 1), 0) - sent - skipped, 0);
  perform public.zbm_audit('sendReminders', jsonb_build_object('ids', to_jsonb(p_ids), 'sent', sent));
  return jsonb_build_object('sent', sent, 'skipped', skipped, 'notificationIds', to_jsonb(nids));
end $function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'admin_send_reminders' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to authenticated, service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.claim_coordinator()
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare em text;
begin
  if auth.uid() is null then return false; end if;
  select email into em from auth.users where id = auth.uid();
  if em is distinct from (select value || '@staff.zbm.school' from public.server_secrets where key = 'coordinator_id') then return false; end if;
  if exists(select 1 from public.profiles where role = 'admin') then
    return exists(select 1 from public.profiles where id = auth.uid() and role = 'admin');
  end if;
  insert into public.profiles(id, role, "employeeId", "displayName", active) values (auth.uid(), 'admin', split_part(em, '@', 1), 'مسؤول الاحتياط', true);
  perform public.zbm_audit('claimCoordinator', '{}'::jsonb);
  return true;
end $function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'claim_coordinator' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to authenticated, service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.decline_assignment(p_id uuid, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me public.profiles; a public.assignments; r text := btrim(coalesce(p_reason, ''));
begin
  select * into me from public.profiles where id = auth.uid() and active;
  if not found or me.role not in ('teacher', 'admin') or me."teacherId" is null then perform public.zbm_fail('ليست لديك صلاحية لهذا الإجراء.'); end if;
  if char_length(r) < 3 then perform public.zbm_fail('اكتب سبب عدم التأكيد.'); end if;
  if char_length(r) > 300 then r := left(r, 300); end if;
  select * into a from public.assignments where id = p_id for update;
  if not found then perform public.zbm_fail('التكليف غير موجود.'); end if;
  if a."substituteUid" is distinct from auth.uid() or a."substituteTeacherId" is distinct from me."teacherId" then
    perform public.zbm_fail('هذا التكليف ليس لك.');
  end if;
  if a.status <> 'active' then perform public.zbm_fail('هذا التكليف لم يعد قائمًا.'); end if;
  if a.ack is distinct from 'declined' then
    update public.teachers set "subTotal" = greatest("subTotal" - 1, 0) where id = a."substituteTeacherId";
  end if;
  update public.assignments set ack = 'declined', "declineReason" = r, "declinedAt" = now(), "acknowledgedAt" = null,
    history = history || public.zbm_hist('declined', jsonb_build_object('reason', r)) where id = p_id;
  return jsonb_build_object('ok', true);
end $function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'decline_assignment' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to authenticated, service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists(select 1 from public.profiles where id = auth.uid() and role = 'admin' and active)
$function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'is_admin' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to authenticated, service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.is_teacher()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists(select 1 from public.profiles where id = auth.uid() and role = 'teacher' and active)
$function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'is_teacher' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to authenticated, service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.my_teacher_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select "teacherId" from public.profiles where id = auth.uid() and role = 'teacher' and active
$function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'my_teacher_id' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to authenticated, service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.setup_status()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists(select 1 from public.profiles where role = 'admin')
$function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'setup_status' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to authenticated, anon, service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.teacher_cancel_absence_request(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare x public."absenceRequests";
begin
  select * into x from public."absenceRequests" where id = p_id for update;
  if not found or x.uid is distinct from auth.uid() then perform public.zbm_fail('الطلب غير موجود.'); end if;
  if x.status <> 'pending' then perform public.zbm_fail('بُتّ في هذا الطلب ولا يمكن سحبه. تواصل مع مسؤول الاحتياط.'); end if;
  update public."absenceRequests" set status = 'cancelled', "decidedAt" = now() where id = p_id;
  perform public.zbm_audit('cancelAbsenceRequest', jsonb_build_object('id', p_id, 'teacher', x."teacherName"));
  return jsonb_build_object('ok', true);
end $function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'teacher_cancel_absence_request' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to authenticated, service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.teacher_request_absence(p_from text, p_to text, p_kind text, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me public.profiles; t public.teachers; today text := to_char(now() at time zone 'Asia/Muscat', 'YYYY-MM-DD');
  r text := left(btrim(coalesce(p_reason, '')), 300); k text := coalesce(nullif(p_kind, ''), 'other');
  days text[]; n int; req uuid; adm record; nid uuid; nids jsonb := '[]'::jsonb; body text;
begin
  select * into me from public.profiles where id = auth.uid() and active;
  if not found or me."teacherId" is null then perform public.zbm_fail('ليست لديك صلاحية لهذا الإجراء.'); end if;
  select * into t from public.teachers where id = me."teacherId";
  if not found or t.active = false then perform public.zbm_fail('حسابك غير مرتبط بمعلم فعّال.'); end if;
  p_to := coalesce(nullif(p_to, ''), p_from);
  begin
    if p_from !~ '^\d{4}-\d{2}-\d{2}$' or p_to !~ '^\d{4}-\d{2}-\d{2}$' or to_char(p_from::date, 'YYYY-MM-DD') <> p_from or to_char(p_to::date, 'YYYY-MM-DD') <> p_to then raise exception 'bad'; end if;
  exception when others then perform public.zbm_fail('التاريخ غير صحيح.');
  end;
  if p_from < today then perform public.zbm_fail('لا يمكن طلب غياب لتاريخ مضى. للغياب الطارئ تواصل مع مسؤول الاحتياط.'); end if;
  if p_to < p_from then perform public.zbm_fail('تاريخ النهاية قبل تاريخ البداية.'); end if;
  if p_to::date - p_from::date > 13 then perform public.zbm_fail('أقصى مدة للطلب الواحد أسبوعان.'); end if;
  if k not in ('sick', 'personal', 'official', 'other') then perform public.zbm_fail('نوع الغياب غير صحيح.'); end if;
  days := public.zbm_school_days(p_from, p_to);
  if coalesce(array_length(days, 1), 0) = 0 then perform public.zbm_fail('الفترة المختارة لا تحتوي أيامًا دراسية.'); end if;
  if exists(select 1 from public."absenceRequests" x where x."teacherId" = t.id and x.status in ('pending', 'approved')
            and not (p_to < x."dateFrom" or p_from > x."dateTo")) then
    perform public.zbm_fail('لديك طلب غياب سابق يشمل هذه الأيام.');
  end if;
  if exists(select 1 from public.absences a where a."teacherId" = t.id and a.date = any(days)) then
    perform public.zbm_fail('غيابك مسجّل مسبقًا في أحد هذه الأيام.');
  end if;
  n := public.zbm_lessons_in(t.id, days);
  insert into public."absenceRequests"("teacherId", "teacherName", uid, "dateFrom", "dateTo", kind, reason)
    values (t.id, t.name, auth.uid(), p_from, p_to, k, nullif(r, '')) returning id into req;
  body := 'الأستاذ ' || t.name || ' يطلب تسجيل غيابه ' || public.zbm_range_text(p_from, p_to) || ' (' || public.zbm_kind_ar(k) || ')'
    || case when n > 0 then '، وله ' || n || ' حصة في الجدول' else '' end || '. افتح الطلب لاعتماده وتوزيع حصصه.';
  for adm in select id from public.profiles where role = 'admin' and active loop
    nid := public.zbm_notify(adm.id, 'طلب غياب جديد', body, null, 'absence_request');
    if nid is not null then nids := nids || to_jsonb(nid); end if;
  end loop;
  perform public.zbm_audit('requestAbsence', jsonb_build_object('id', req, 'teacher', t.name, 'from', p_from, 'to', p_to, 'kind', k, 'lessons', n));
  return jsonb_build_object('ok', true, 'id', req, 'days', to_jsonb(days), 'lessons', n, 'notificationIds', nids);
end $function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'teacher_request_absence' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to authenticated, service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.teacher_subjects(p_ids uuid[])
 RETURNS TABLE(id uuid, subject text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select t.id, t.subject from public.teachers t
  where (public.is_admin() or public.is_teacher()) and t.id = any(p_ids[1:100]);
$function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'teacher_subjects' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to authenticated, service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.zbm_assignment_text(a assignments, greet text)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select concat_ws(E'\n',
    'عزيزي المعلم ' || greet || '،',
    'تم تكليفك بحصة احتياط جديدة.',
    'الصف: ' || a."classLabel",
    'الحصة: ' || public.zbm_period_name(a.period),
    'التاريخ: ' || public.zbm_date_ar(a.date),
    'الوقت: ' || public.zbm_range_ar(a.start, a."end"),
    'يرجى تأكيد اطلاعك على حصة الاحتياط.')
$function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'zbm_assignment_text' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.zbm_audit(action text, data jsonb)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  insert into public."auditLog"("actorUid", action, data) values (auth.uid(), action, coalesce(data, '{}'::jsonb))
$function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'zbm_audit' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.zbm_class_label(raw text, fmt text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select case when c.valid then public.zbm_grade_name(c.grade) || ' / ' || c.section else coalesce(raw, '') end
  from public.zbm_parse_cell(raw, fmt) c
$function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'zbm_class_label' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.zbm_create_assignments(p_date text, p_absent uuid, p_items jsonb, p_replaces uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  d int; it jsonb; p int; sub uuid; key text; raw text; pt jsonb; fmt text; st public.settings;
  absent public.teachers; s public.teachers; old public.assignments; a public.assignments; c record;
  seen int[] := '{}'; ids uuid[] := '{}'; noacc text[] := '{}'; nids uuid[] := '{}'; nid uuid; lab_abs text;
begin
  d := public.zbm_school_day(p_date);
  if d < 0 then perform public.zbm_fail('التاريخ غير صالح أو ليس يومًا دراسيًا (الأحد إلى الخميس).'); end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 8 then
    perform public.zbm_fail('حدد الحصص المطلوب توزيعها.');
  end if;
  select * into st from public.settings where id = 'school';
  fmt := coalesce(st."cellFormat", 'section/grade');
  select * into absent from public.teachers where id = p_absent for update;
  if not found then perform public.zbm_fail('المعلم الغائب غير موجود.'); end if;

  if p_replaces is not null then
    select * into old from public.assignments where id = p_replaces for update;
    if not found or old.status <> 'active' then perform public.zbm_fail('التكليف الأصلي لم يعد قائمًا.'); end if;
    update public.assignments set status = 'reassigned', "cancelledAt" = now(), history = history || public.zbm_hist('reassigned') where id = p_replaces;
    delete from public.slots where id = old.date || '_' || old.period || '_' || old."substituteTeacherId";
    delete from public.covers where id = old.date || '_' || old.period || '_' || old."absentTeacherId";
    update public.teachers set "subTotal" = greatest("subTotal" - 1, 0) where id = old."substituteTeacherId" and old.ack is distinct from 'declined';
  end if;

  insert into public.absences(id, date, "teacherId", "teacherName", "createdBy")
  values (p_date || '_' || p_absent, p_date, p_absent, absent.name, auth.uid()) on conflict (id) do nothing;
  lab_abs := public.zbm_label(p_absent);

  for it in select v from jsonb_array_elements(p_items) v loop
    p := nullif(it->>'period', '')::int;
    if p is null or p < 1 or p > 8 then perform public.zbm_fail('رقم حصة غير صالح.'); end if;
    if p = any(seen) then perform public.zbm_fail('تكررت الحصة نفسها في الطلب.'); end if;
    seen := seen || p;
    begin sub := (it->>'substituteTeacherId')::uuid; exception when others then sub := null; end;
    if sub is null or sub = p_absent then perform public.zbm_fail('اختر معلمًا بديلًا صحيحًا.'); end if;
    key := d || '-' || p;
    raw := absent.schedule->>key;
    if raw is null or raw = '' then
      perform public.zbm_fail('ليس لدى ' || absent.name || ' حصة في الحصة ' || public.zbm_period_name(p) || ' يوم ' ||
        (array['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس'])[d + 1] || '.');
    end if;
    select * into s from public.teachers where id = sub for update;
    if not found then perform public.zbm_fail('المعلم البديل غير موجود.'); end if;
    if not s.active then perform public.zbm_fail('حساب ' || s.name || ' موقوف.'); end if;
    if not s."inTimetable" then perform public.zbm_fail(s.name || ' غير موجود في الجدول الحالي.'); end if;
    if coalesce(s.schedule->>key, '') <> '' then perform public.zbm_fail(s.name || ' لديه حصة في الحصة ' || public.zbm_period_name(p) || '.'); end if;
    if exists(select 1 from public.absences where id = p_date || '_' || sub) then perform public.zbm_fail(s.name || ' مسجّل غائبًا في هذا اليوم.'); end if;
    begin
      insert into public.slots(id) values (p_date || '_' || p || '_' || sub);
    exception when unique_violation then
      perform public.zbm_fail(s.name || ' مكلّف باحتياط آخر في الحصة ' || public.zbm_period_name(p) || '.');
    end;
    begin
      insert into public.covers(id) values (p_date || '_' || p || '_' || p_absent);
    exception when unique_violation then
      perform public.zbm_fail('الحصة ' || public.zbm_period_name(p) || ' للمعلم ' || absent.name || ' موزعة مسبقًا.');
    end;
    select * into c from public.zbm_parse_cell(raw, fmt);
    pt := st.periods->(p - 1);
    insert into public.assignments(date, day, period, start, "end", "absentTeacherId", "absentName",
      "substituteTeacherId", "substituteName", "substitutePlainName", "substituteUid", "cellRaw", grade, section, "classLabel",
      "notifiedAt", replaces, "createdBy", history)
    values (p_date, d, p, pt->>'start', pt->>'end', p_absent, lab_abs,
      sub, public.zbm_label(sub), s.name, s.uid, c.clean, case when c.valid then c.grade end, case when c.valid then c.section end,
      public.zbm_class_label(raw, fmt), now(), p_replaces, auth.uid(),
      public.zbm_hist(case when p_replaces is null then 'created' else 'reassigned-in' end))
    returning * into a;
    update public.slots set "assignmentId" = a.id where id = p_date || '_' || p || '_' || sub;
    update public.covers set "assignmentId" = a.id where id = p_date || '_' || p || '_' || p_absent;
    update public.teachers set "subTotal" = "subTotal" + 1 where id = sub;
    ids := ids || a.id;
    if s.uid is null then
      noacc := noacc || a."substituteName";
    else
      nid := public.zbm_notify(s.uid, '🔔 إشعار حصة احتياط جديدة', public.zbm_assignment_text(a, s.name), a.id, 'new');
      nids := nids || nid;
    end if;
  end loop;
  return jsonb_build_object('ids', to_jsonb(ids), 'withoutAccount', to_jsonb(noacc), 'notificationIds', to_jsonb(nids));
end $function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'zbm_create_assignments' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.zbm_date_ar(d text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select case when d ~ '^\d{4}-\d{2}-\d{2}$' then
    split_part(d, '-', 3)::int::text || ' ' ||
    (array['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'])[split_part(d, '-', 2)::int]
    || ' ' || split_part(d, '-', 1) else coalesce(d, '') end
$function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'zbm_date_ar' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.zbm_digits(t text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$ select translate(coalesce(t, ''), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789') $function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'zbm_digits' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.zbm_fail(msg text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$ begin raise exception using message = msg, errcode = 'P0001'; end $function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'zbm_fail' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.zbm_grade_name(g integer)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce((array['الأول','الثاني','الثالث','الرابع','الخامس','السادس','السابع','الثامن','التاسع','العاشر','الحادي عشر','الثاني عشر'])[g], g::text)
$function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'zbm_grade_name' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.zbm_hist(action text, extra jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select jsonb_build_array(jsonb_build_object('at', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'action', action, 'by', auth.uid()) || coalesce(extra, '{}'::jsonb))
$function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'zbm_hist' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.zbm_kind_ar(k text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select case k when 'sick' then 'إجازة مرضية' when 'personal' then 'ظرف خاص' when 'official' then 'مهمة رسمية' else 'أخرى' end
$function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'zbm_kind_ar' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.zbm_label(tid uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case when (select count(*) from public.teachers o where public.zbm_norm_name(o.name) = public.zbm_norm_name(t.name)) > 1
    then t.name || ' (' || coalesce(nullif(t.subject, ''), t."sourceId", t.id::text) || ')' else t.name end
  from public.teachers t where t.id = tid
$function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'zbm_label' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.zbm_lessons_in(tid uuid, days text[])
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select count(*)::int from public.teachers t, unnest(days) d, jsonb_each_text(t.schedule) s
  where t.id = tid and s.key like public.zbm_school_day(d)::text || '-%' and coalesce(btrim(s.value), '') <> ''
$function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'zbm_lessons_in' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.zbm_minutes(t text)
 RETURNS integer
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select case when t ~ '^\d{1,2}:\d{2}$' then split_part(t, ':', 1)::int * 60 + split_part(t, ':', 2)::int end
$function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'zbm_minutes' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.zbm_norm_name(n text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select btrim(regexp_replace(translate(regexp_replace(coalesce(n, ''), '[ًٌٍَُِّْـ]', '', 'g'), 'إأآٱىة', 'اااايه'), '\s+', ' ', 'g'))
$function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'zbm_norm_name' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.zbm_notify(p_uid uuid, p_title text, p_body text, p_assignment uuid, p_kind text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare nid uuid;
begin
  if p_uid is null then return null; end if;
  insert into public.notifications(uid, title, body, "assignmentId", kind) values (p_uid, p_title, p_body, p_assignment, p_kind) returning id into nid;
  return nid;
end $function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'zbm_notify' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.zbm_official_bell()
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select '{
    "assembly": {"start": "07:10", "end": "07:25"},
    "periods": [
      {"start": "07:25", "end": "08:05"}, {"start": "08:10", "end": "08:50"},
      {"start": "08:55", "end": "09:35"}, {"start": "09:40", "end": "10:20"},
      {"start": "10:45", "end": "11:25"}, {"start": "11:30", "end": "12:10"},
      {"start": "12:15", "end": "12:55"}, {"start": "13:00", "end": "13:40"}
    ],
    "recess": {"start": "10:20", "end": "10:45"}
  }'::jsonb
$function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'zbm_official_bell' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.zbm_parse_cell(raw text, fmt text, OUT valid boolean, OUT grade integer, OUT section integer, OUT clean text)
 RETURNS record
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare m text[];
begin
  clean := regexp_replace(regexp_replace(public.zbm_digits(raw), '\s+', '', 'g'), '[\\|\-]', '/', 'g');
  m := regexp_match(clean, '^(\d{1,2})/(\d{1,2})$');
  if m is null then valid := false; return; end if;
  valid := true;
  if fmt = 'grade/section' then grade := m[1]::int; section := m[2]::int;
  else grade := m[2]::int; section := m[1]::int; end if;
end $function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'zbm_parse_cell' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.zbm_period_name(p integer)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce((array['الأولى','الثانية','الثالثة','الرابعة','الخامسة','السادسة','السابعة','الثامنة','التاسعة','العاشرة'])[p], p::text)
$function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'zbm_period_name' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.zbm_profile()
 RETURNS profiles
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select * from public.profiles where id = auth.uid() and active
$function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'zbm_profile' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.zbm_range_ar(s text, e text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select case when s is null or e is null then 'لم يُحدَّد الوقت' else public.zbm_time_ar(s) || ' – ' || public.zbm_time_ar(e) end
$function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'zbm_range_ar' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.zbm_range_text(a text, b text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select case when a = b then public.zbm_date_ar(a) else 'من ' || public.zbm_date_ar(a) || ' إلى ' || public.zbm_date_ar(b) end
$function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'zbm_range_text' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.zbm_require_admin()
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is null then perform public.zbm_fail('يلزم تسجيل الدخول.'); end if;
  if not public.is_admin() then perform public.zbm_fail('ليست لديك صلاحية لهذا الإجراء.'); end if;
end $function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'zbm_require_admin' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.zbm_school_day(d text)
 RETURNS integer
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare dt date; w int;
begin
  if d is null or d !~ '^\d{4}-\d{2}-\d{2}$' then return -1; end if;
  begin dt := d::date; exception when others then return -1; end;
  if to_char(dt, 'YYYY-MM-DD') <> d then return -1; end if;
  w := extract(dow from dt)::int;
  return case when w <= 4 then w else -1 end;
end $function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'zbm_school_day' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.zbm_school_days(p_from text, p_to text)
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select coalesce(array_agg(d order by d), '{}') from (
    select to_char(g, 'YYYY-MM-DD') d from generate_series(p_from::date, p_to::date, interval '1 day') g
  ) x where public.zbm_school_day(d) >= 0
$function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'zbm_school_days' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.zbm_time_ar(t text)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare h int; m text;
begin
  if t is null or t !~ '^\d{1,2}:\d{2}$' then return ''; end if;
  h := split_part(t, ':', 1)::int; m := split_part(t, ':', 2);
  return (case when h % 12 = 0 then 12 else h % 12 end)::text || ':' || m || ' ' || case when h < 12 then 'ص' else 'م' end;
end $function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'zbm_time_ar' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.zbm_validate_bell(p jsonb, OUT errors text[], OUT warnings text[])
 RETURNS record
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare i int; s int; e int; prev int; lbl text; items jsonb := '[]'; x record; it jsonb; last_e int; last_l text;
begin
  errors := '{}'; warnings := '{}';
  if jsonb_typeof(p->'periods') <> 'array' or jsonb_array_length(p->'periods') <> 8 then
    errors := errors || 'يجب تحديد 8 حصص.'; return;
  end if;
  for i in 0..7 loop
    lbl := 'الحصة ' || public.zbm_period_name(i + 1);
    s := public.zbm_minutes(p->'periods'->i->>'start'); e := public.zbm_minutes(p->'periods'->i->>'end');
    if s is null or e is null then errors := errors || (lbl || ': الوقت غير مكتمل.'); continue; end if;
    if e <= s then errors := errors || (lbl || ': النهاية يجب أن تكون بعد البداية.'); continue; end if;
    if e - s <> 40 then warnings := warnings || (lbl || ': مدتها ' || (e - s) || ' دقيقة وليست 40.'); end if;
    if prev is not null and s <= prev then errors := errors || (lbl || ' يجب أن تبدأ بعد الحصة السابقة.'); end if;
    prev := s;
    items := items || jsonb_build_object('l', lbl, 's', s, 'e', e);
  end loop;
  for x in select * from (values ('assembly', 'الطابور', 15), ('recess', 'الفسحة', 25)) v(k, l, d) loop
    if p->x.k is null or jsonb_typeof(p->x.k) <> 'object' or coalesce(p->x.k->>'start', '') = '' then continue; end if;
    s := public.zbm_minutes(p->x.k->>'start'); e := public.zbm_minutes(p->x.k->>'end');
    if s is null or e is null or e <= s then errors := errors || (x.l || ': الوقت غير صحيح.'); continue; end if;
    if e - s <> x.d then warnings := warnings || (x.l || ': مدته ' || (e - s) || ' دقيقة وليست ' || x.d || '.'); end if;
    items := items || jsonb_build_object('l', x.l, 's', s, 'e', e);
  end loop;
  for it in select v from jsonb_array_elements(items) v order by (v->>'s')::int loop
    if last_e is not null and (it->>'s')::int < last_e then errors := errors || (last_l || ' تتداخل مع ' || (it->>'l') || '.'); end if;
    last_e := (it->>'e')::int; last_l := it->>'l';
  end loop;
end $function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'zbm_validate_bell' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to service_role', f); end loop; end $$;

CREATE OR REPLACE FUNCTION public.zbm_verify_errors(rows jsonb, fmt text)
 RETURNS text[]
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare r jsonb; i int := 0; errs text[] := '{}'; names jsonb := '{}'; nk text; other jsonb; k text; v text; cnt int; dd int; pp int; c record; lbl text;
begin
  for r in select x from jsonb_array_elements(coalesce(rows, '[]')) x loop
    i := i + 1;
    lbl := coalesce(nullif(btrim(r->>'name'), ''), 'صف رقم ' || i);
    if coalesce(btrim(r->>'name'), '') = '' then errs := errs || (lbl || ': اسم المعلم فارغ'); end if;
    nk := public.zbm_norm_name(r->>'name');
    if nk <> '' then
      other := names->nk;
      if other is not null then
        if coalesce(r->>'sourceId', '') = '' or coalesce(other->>'sourceId', '') = '' or r->>'sourceId' = other->>'sourceId' then
          errs := errs || (lbl || ': اسم مكرر');
        end if;
      else names := names || jsonb_build_object(nk, r); end if;
    end if;
    if jsonb_typeof(r->'flagged') = 'array' and jsonb_array_length(r->'flagged') > 0 then errs := errs || (lbl || ': خلايا تحتاج تحققًا'); end if;
    if coalesce((r->>'nameUncertain')::boolean, false) then errs := errs || (lbl || ': قراءة الاسم غير مؤكدة'); end if;
    cnt := 0;
    for k, v in select key, value #>> '{}' from jsonb_each(coalesce(r->'schedule', '{}')) loop
      if coalesce(v, '') = '' then continue; end if;
      if k !~ '^\d-\d$' then errs := errs || (lbl || ': خانة غير صالحة ' || k); continue; end if;
      dd := split_part(k, '-', 1)::int; pp := split_part(k, '-', 2)::int;
      if dd > 4 or pp < 1 or pp > 8 then errs := errs || (lbl || ': يوم أو حصة خارج النطاق'); continue; end if;
      select * into c from public.zbm_parse_cell(v, fmt);
      if not c.valid then errs := errs || (lbl || ': قيمة غير مفهومة ' || v); end if;
      cnt := cnt + 1;
    end loop;
    if r ? 'expectedWeekly' and (r->>'expectedWeekly')::int <> cnt then errs := errs || (lbl || ': عدد الحصص لا يطابق المصرّح'); end if;
  end loop;
  return errs;
end $function$;
do $$ declare f regprocedure; begin for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'zbm_verify_errors' loop execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to service_role', f); end loop; end $$;

create policy p_teachers_update on public.teachers for update to authenticated using (is_admin()) with check (is_admin() and length(name) > 2);
create policy p_teachers_read on public.teachers for select to authenticated using (is_admin() or id = my_teacher_id());
create policy p_assignments_read on public.assignments for select to authenticated using (is_admin() or ("substituteUid" = auth.uid() and is_teacher()));
create policy p_profiles_read on public.profiles for select to authenticated using (id = auth.uid() or is_admin());
create policy p_settings_read on public.settings for select to authenticated using (is_admin() or is_teacher());
create policy p_notifications_update on public.notifications for update to authenticated using (uid = auth.uid()) with check (uid = auth.uid() and read);
create policy p_notifications_read on public.notifications for select to authenticated using (uid = auth.uid());
create policy p_absences_all on public.absences for all to authenticated using (is_admin()) with check (is_admin());
create policy p_drafts_admin on public."timetableDrafts" for all to authenticated using (is_admin()) with check (is_admin());
create policy p_audit_read on public."auditLog" for select to authenticated using (is_admin());
create policy p_push_own on public.push_subscriptions for all to authenticated using (uid = auth.uid()) with check (uid = auth.uid() and (is_admin() or is_teacher()));
create policy p_absreq_read on public."absenceRequests" for select to authenticated using (uid = auth.uid() or is_admin());
