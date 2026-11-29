-- Apply after 011, before the matching frontend. Read access only; write guards stay scoped.
begin;
select pg_advisory_xact_lock(742031);
alter table public.employees add column short_name text not null default '';

-- Never broaden employee_assigned/can_access_teacher: write RPCs rely on them.
do $$declare t text;begin
 foreach t in array array['employees','students','teachers','assignments','families',
 'lessons','lesson_participants','lesson_teachers','goals','weekly','teacher_goals','teacher_weekly',
 'student_weekly_notes','consultation_reports','student_assessments','family_reports','family_updates'] loop
 execute format('create policy employee_directory_read on public.%I for select to authenticated using(public.current_employee() is not null)',t);
 end loop;
end$$;
create policy employee_directory_read on public.parents for select to authenticated using(public.current_employee() is not null and exists(select 1 from public.families f where f.parent_id=parents.id));

create or replace function public.employee_workspace() returns jsonb language plpgsql stable security definer set search_path='' as $$begin
 if public.current_employee() is null then raise exception 'Không có quyền nhân sự.' using errcode='42501';end if;
 return jsonb_build_object(
 'students',coalesce((select jsonb_agg(to_jsonb(r)) from public.students r),'[]'),
 'teachers',coalesce((select jsonb_agg(to_jsonb(r)) from public.teachers r),'[]'),
 'employees',coalesce((select jsonb_agg(to_jsonb(r)) from public.employees r),'[]'),
 'assignments',coalesce((select jsonb_agg(to_jsonb(r)) from public.assignments r),'[]'),
 'families',coalesce((select jsonb_agg(to_jsonb(r)) from public.families r),'[]'),
 'parents',coalesce((select jsonb_agg(to_jsonb(r)) from public.parents r where exists(select 1 from public.families f where f.parent_id=r.id)),'[]'),
 'goals',coalesce((select jsonb_agg(to_jsonb(r)) from public.goals r),'[]'),
 'weekly',coalesce((select jsonb_agg(to_jsonb(r)) from public.weekly r),'[]'),
 'teacher_goals',coalesce((select jsonb_agg(to_jsonb(r)) from public.teacher_goals r),'[]'),
 'teacher_weekly',coalesce((select jsonb_agg(to_jsonb(r)) from public.teacher_weekly r),'[]'),
 'work_locations',coalesce((select jsonb_agg(to_jsonb(r)) from public.work_locations r),'[]'),
 'lessons',coalesce((select jsonb_agg(to_jsonb(l)||jsonb_build_object('status',public.work_status(l),'actual_minutes',public.work_minutes(l)) order by l.starts_at desc) from public.lessons l),'[]'),
 'authors',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name)) from public.profiles p where p.id in (select updated_by from public.weekly union select updated_by from public.teacher_weekly union select report_submitted_by from public.lessons)),'[]')
 );
end$$;

create or replace function public.family_weekly(p_student uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$declare staff boolean;begin
 staff=public.is_admin() or public.current_employee() is not null;
 if not staff and not public.parent_linked(p_student) then raise exception 'Không còn quyền xem học sinh.' using errcode='42501';end if;
 return jsonb_build_object(
 'reports',coalesce((select jsonb_agg(to_jsonb(r)) from public.family_reports r where r.student_id=p_student and (staff or r.published)),'[]'),
 'updates',coalesce((select jsonb_agg(to_jsonb(u)) from public.family_updates u where u.student_id=p_student),'[]'),
 'authors',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name)) from public.profiles p where exists(select 1 from public.family_updates u where u.student_id=p_student and u.author_id=p.id) or exists(select 1 from public.family_reports r where r.student_id=p_student and r.updated_by=p.id and (staff or r.published))),'[]'),
 'active',coalesce((select active from public.students where id=p_student),false)
 );
end$$;

create or replace function public.student_profile(p_student uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare staff boolean;can_write boolean;begin
 staff=public.is_admin() or public.current_employee() is not null;
 can_write=public.is_admin() or public.employee_assigned(p_student);
 if not staff and not public.parent_linked(p_student) then raise exception 'Không còn quyền xem học sinh.' using errcode='42501';end if;
 return jsonb_build_object(
 'student',(select to_jsonb(s) from public.students s where s.id=p_student),
 'can_edit',can_write and exists(select 1 from public.students where id=p_student and active),
 'assignments',coalesce((select jsonb_agg(to_jsonb(a)) from public.assignments a where student_id=p_student),'[]'),
 'families',coalesce((select jsonb_agg(to_jsonb(f)) from public.families f where student_id=p_student),'[]'),
 'parents',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'phone',p.phone,'email',p.email,'active',p.active,'version',p.version)) from public.parents p where exists(select 1 from public.families f where f.student_id=p_student and f.parent_id=p.id)),'[]'),
 'employees',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'name',e.name,'color',e.color)) from public.employees e where exists(select 1 from public.assignments a where a.student_id=p_student and a.employee_id=e.id) or exists(select 1 from public.lessons l where l.student_id=p_student and (l.employee_id=e.id or e.id=any(l.support_employee_ids)))),'[]'),
 'lessons',coalesce((select jsonb_agg((case when staff then to_jsonb(l) else to_jsonb(l)-array['report_content','report_submitted_at','report_submitted_by'] end)||jsonb_build_object('status',public.work_status(l),'actual_minutes',public.work_minutes(l)) order by l.starts_at desc) from public.lessons l where l.student_id=p_student),'[]'),
 'notes',coalesce((select jsonb_agg(to_jsonb(n) order by week_start desc) from public.student_weekly_notes n where student_id=p_student),'[]'),
 'reports',coalesce((select jsonb_agg(to_jsonb(r) order by updated_at desc) from public.consultation_reports r where student_id=p_student),'[]'),
 'assessments',coalesce((select jsonb_agg(to_jsonb(a) order by submitted_at desc,id) from public.student_assessments a where student_id=p_student),'[]'),
 'legacy',public.family_weekly(p_student),
 'authors',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name)) from public.profiles p where p.id in (select updated_by from public.student_weekly_notes where student_id=p_student union select updated_by from public.consultation_reports where student_id=p_student union select submitted_by from public.student_assessments where student_id=p_student)),'[]')
 );end$$;

notify pgrst,'reload schema';
commit;
