-- حفظ أوقات الحصص كان يفشل كلما تغيّر شيء فعلًا: text[] || 'نص' تُقرأ مصفوفةً لا عنصرًا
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
  if before.periods is distinct from p->'periods' then changed := array_append(changed, 'periods'); end if;
  if before.assembly is distinct from nullif(p->'assembly', 'null') then changed := array_append(changed, 'assembly'); end if;
  if before.recess is distinct from nullif(p->'recess', 'null') then changed := array_append(changed, 'recess'); end if;
  if before."cellFormat" is distinct from fmt then changed := array_append(changed, 'cellFormat'); end if;
  if before."bellEffectiveDate" is distinct from eff then changed := array_append(changed, 'bellEffectiveDate'); end if;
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
