-- تحصين القاعدة: صلاحيات أضيق، سياسات أسرع، فهارس ناقصة، وقيود على اشتراكات الإشعارات.
-- لا يغيّر أي بيانات ولا توقيع أي دالة، فتبقى الواجهة السابقة تعمل كما هي.

-- 1) كان للزائر غير المسجّل صلاحية قراءة وتفريغ جدول طلبات الغياب (يحميها RLS فقط). تُسحب كليًا.
revoke all on public."absenceRequests" from anon, authenticated;
grant select on public."absenceRequests" to authenticated;

-- أي جدول أو دالة تُضاف لاحقًا تبدأ مغلقة حتى تُفتح صراحة
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated;
alter default privileges revoke execute on functions from public;

-- 2) تثبيت search_path في الدوال الثلاث الباقية
alter function public.zbm_kind_ar(text) set search_path to 'public', 'pg_temp';
alter function public.zbm_range_text(text, text) set search_path to 'public', 'pg_temp';
alter function public.zbm_school_days(text, text) set search_path to 'public', 'pg_temp';

-- 3) تقييم الصلاحية مرة واحدة لكل استعلام بدل مرة لكل صف
alter policy p_teachers_update on public.teachers using ((select is_admin())) with check ((select is_admin()) and length(name) > 2);
alter policy p_teachers_read on public.teachers using ((select is_admin()) or id = (select my_teacher_id()));
alter policy p_assignments_read on public.assignments using ((select is_admin()) or ("substituteUid" = (select auth.uid()) and (select is_teacher())));
alter policy p_profiles_read on public.profiles using (id = (select auth.uid()) or (select is_admin()));
alter policy p_settings_read on public.settings using ((select is_admin()) or (select is_teacher()));
alter policy p_notifications_update on public.notifications using (uid = (select auth.uid())) with check (uid = (select auth.uid()) and read);
alter policy p_notifications_read on public.notifications using (uid = (select auth.uid()));
alter policy p_absences_all on public.absences using ((select is_admin())) with check ((select is_admin()));
alter policy p_drafts_admin on public."timetableDrafts" using ((select is_admin())) with check ((select is_admin()));
alter policy p_audit_read on public."auditLog" using ((select is_admin()));
alter policy p_push_own on public.push_subscriptions using (uid = (select auth.uid())) with check (uid = (select auth.uid()) and ((select is_admin()) or (select is_teacher())));
alter policy p_absreq_read on public."absenceRequests" using (uid = (select auth.uid()) or (select is_admin()));

-- 4) فهارس المفاتيح الأجنبية
create index if not exists absence_requests_teacher_idx on public."absenceRequests" ("teacherId");
create index if not exists absences_teacher_idx on public.absences ("teacherId");
create index if not exists assignments_absent_idx on public.assignments ("absentTeacherId");
create index if not exists assignments_substitute_idx on public.assignments ("substituteTeacherId");
create index if not exists push_subscriptions_uid_idx on public.push_subscriptions (uid);

-- 5) الخادم يرسل طلبًا إلى عنوان الاشتراك، فلا يُقبل إلا عنوان خدمة إشعارات معروفة
create or replace function public.zbm_push_host_ok(url text)
returns boolean language sql immutable set search_path to 'public', 'pg_temp' as $$
  select url ~ '^https://([a-z0-9-]+\.)*(push\.apple\.com|googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)/[^\s]+$' and length(url) < 1200
$$;
revoke all on function public.zbm_push_host_ok(text) from public, anon;
grant execute on function public.zbm_push_host_ok(text) to authenticated, service_role;
alter table public.push_subscriptions add constraint push_subscriptions_endpoint_ck
  check (public.zbm_push_host_ok(endpoint) and subscription->>'endpoint' = endpoint);

-- 6) رقم مسؤول الاحتياط الرئيسي يُقرأ من جدول الأسرار بدل كتابته في الكود
create or replace function public.claim_coordinator()
returns boolean language plpgsql security definer set search_path to 'public' as $$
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
end $$;
