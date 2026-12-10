-- Apply once after 022. Keep old workspace callers compatible.
begin;
select pg_advisory_xact_lock(742031);
-- Calendar summaries omit long text; the old no-argument call remains compatible.
drop function public.employee_workspace();
create or replace function public.employee_workspace(p_include_details boolean default true) returns jsonb language plpgsql stable security definer set search_path='' as $$begin
 if public.current_employee() is null then raise exception 'Không có quyền nhân sự.' using errcode='42501';end if;
 return jsonb_build_object(
 'students',coalesce((select jsonb_agg(to_jsonb(r)) from public.students r),'[]'),
 'teachers',coalesce((select jsonb_agg(to_jsonb(r)) from public.teachers r),'[]'),
 'employees',coalesce((select jsonb_agg(to_jsonb(r)) from public.employees r),'[]'),
 'assignments',coalesce((select jsonb_agg(to_jsonb(r)) from public.assignments r),'[]'),
 'families',coalesce((select jsonb_agg(to_jsonb(r)) from public.families r),'[]'),
 'parents',coalesce((select jsonb_agg(to_jsonb(r)) from public.parents r where exists(select 1 from public.families f where f.parent_id=r.id)),'[]'),
 'goals',coalesce((select jsonb_agg(to_jsonb(r)) from public.goals r),'[]'),
 'weekly',case when not p_include_details then '[]'::jsonb else coalesce((select jsonb_agg(to_jsonb(r)) from public.weekly r),'[]') end,
 'teacher_goals',coalesce((select jsonb_agg(to_jsonb(r)) from public.teacher_goals r),'[]'),
 'teacher_weekly',case when not p_include_details then '[]'::jsonb else coalesce((select jsonb_agg(to_jsonb(r)) from public.teacher_weekly r),'[]') end,
 'work_locations',coalesce((select jsonb_agg(to_jsonb(r)) from public.work_locations r),'[]'),
 'lessons',coalesce((select jsonb_agg((case when p_include_details then to_jsonb(l) else to_jsonb(l)-array['note','content','formats','report_content','report_summary','reason','meeting_url'] end)||jsonb_build_object('status',public.work_status(l),'actual_minutes',public.work_minutes(l)) order by l.starts_at desc) from public.lessons l),'[]'),
 'authors',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name)) from public.profiles p where p.id in (select updated_by from public.weekly union select updated_by from public.teacher_weekly union select report_submitted_by from public.lessons)),'[]')
 );
end$$;
revoke all on function public.employee_workspace(boolean) from public,anon;
grant execute on function public.employee_workspace(boolean) to authenticated;
create function public.work_detail(p_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$begin
 if not (public.is_admin() or public.current_employee() is not null) then raise exception 'Không có quyền xem lịch.' using errcode='42501';end if;
 return (select to_jsonb(l) from public.lessons l where id=p_id);
end$$;
revoke all on function public.work_detail(uuid) from public,anon;
grant execute on function public.work_detail(uuid) to authenticated;

create or replace function public.report_schema_version() returns integer language sql immutable set search_path='' as $$select 23$$;
notify pgrst,'reload schema';
commit;
