-- Canonical shared consultation and per-employee therapy reports. Apply before frontend.
begin;
select pg_advisory_xact_lock(742031);
alter table public.consultation_reports alter column student_id drop not null, alter column updated_by drop not null;
alter table public.consultation_reports drop constraint consultation_reports_general_check;
alter table public.consultation_reports add column status text not null default 'draft' check(status in ('draft','submitted')),
 add column submitted_at timestamptz, add column submitted_by uuid references public.profiles;
alter table public.consultation_reports add constraint consultation_content check(length(general)<=20000 and (status='draft' or length(btrim(general))>0));
alter table public.lessons add column report_summary text not null default '';
create table public.lesson_work_reports (
 id uuid primary key default gen_random_uuid(),lesson_id uuid not null references public.lessons on delete restrict,
 employee_id uuid not null references public.employees,role text not null check(role='therapy'),content text not null default '' check(length(content)<=20000),
 status text not null default 'draft' check(status in ('draft','submitted')),submitted_at timestamptz,submitted_by uuid references public.profiles,
 version integer not null default 1,updated_by uuid references public.profiles,updated_at timestamptz not null default now(),
 unique(lesson_id,employee_id,role),check(status='draft' or length(btrim(content))>0)
);
alter table public.lesson_work_reports enable row level security;
revoke all on public.lesson_work_reports from public,anon,authenticated;
grant select on public.lesson_work_reports to authenticated;
create policy staff_read on public.lesson_work_reports for select to authenticated using(public.is_admin() or public.current_employee() is not null);
create trigger audit after insert or update or delete on public.lesson_work_reports for each row execute function public.record_change();
create trigger version before update on public.lesson_work_reports for each row execute function public.bump_version();
-- Preserve every legacy source verbatim, including conflicting content and original attribution.
insert into public.legacy_support_archive(entity,record)
 select 'role_report_migration',to_jsonb(l)||jsonb_build_object('assigned_employee_id',l.employee_id,'assignment_basis','primary_employee') from public.lessons l
 where work_kind in ('consultation','therapy','consultation_therapy') and btrim(report_content)<>'';
update public.consultation_reports r set status=l.report_status,submitted_at=l.report_submitted_at,submitted_by=l.report_submitted_by from public.lessons l where l.id=r.lesson_id;
insert into public.consultation_reports(student_id,lesson_id,general,updated_by,status,submitted_at,submitted_by)
 select l.student_id,l.id,l.report_content,l.report_submitted_by,l.report_status,l.report_submitted_at,l.report_submitted_by from public.lessons l
 where btrim(l.report_content)<>'' and (l.work_kind='consultation' or l.work_kind='consultation_therapy' and l.participant_roles->>l.employee_id::text='consultation')
 on conflict(lesson_id) do nothing;
insert into public.lesson_work_reports(lesson_id,employee_id,role,content,status,submitted_at,submitted_by,updated_by)
 select id,employee_id,'therapy',report_content,report_status,report_submitted_at,report_submitted_by,report_submitted_by from public.lessons
 where btrim(report_content)<>'' and (work_kind='therapy' or work_kind='consultation_therapy' and participant_roles->>employee_id::text='therapy');
-- Verify every old non-empty source remains recoverable before retiring report_content.
do $$begin
 if exists(select 1 from public.lessons l where l.work_kind in ('consultation','therapy','consultation_therapy') and btrim(l.report_content)<>'' and not exists(
 select 1 from public.legacy_support_archive a where a.entity='role_report_migration' and a.record->>'id'=l.id::text and a.record->>'report_content'=l.report_content)) then
 raise exception 'Không thể xác minh bản lưu báo cáo cũ.';end if;
 if exists(select 1 from public.lessons l where btrim(l.report_content)<>'' and
 ((l.work_kind='consultation' or l.work_kind='consultation_therapy' and l.participant_roles->>l.employee_id::text='consultation') and not exists(select 1 from public.consultation_reports where lesson_id=l.id)
 or (l.work_kind='therapy' or l.work_kind='consultation_therapy' and l.participant_roles->>l.employee_id::text='therapy') and not exists(select 1 from public.lesson_work_reports where lesson_id=l.id and employee_id=l.employee_id and content=l.report_content))) then
 raise exception 'Chuyển đổi báo cáo chưa đầy đủ.';end if;
end$$;
create or replace function public.validate_work_metadata() returns trigger language plpgsql security definer set search_path='' as $$declare clash public.lessons;who text;begin
 new.auto_recorded=false;
 if jsonb_typeof(new.participant_roles)<>'object' then raise exception 'Vai trò không hợp lệ.';end if;
 if new.work_kind='consultation_therapy' then
 if (select count(*) from jsonb_object_keys(new.participant_roles))<>cardinality(new.support_employee_ids)+1
 or exists(select 1 from unnest(array_prepend(new.employee_id,new.support_employee_ids)) x where coalesce(new.participant_roles->>x::text,'') not in ('consultation','therapy')) then raise exception 'Chọn đúng một vai trò cho mỗi nhân sự.';end if;
 elsif new.participant_roles<>'{}'::jsonb then raise exception 'Loại công việc này không có phân vai.';end if;


 if array_position(new.teacher_ids,null) is not null or cardinality(new.teacher_ids)<>(select count(distinct x) from unnest(new.teacher_ids) x) then raise exception 'Danh sách giáo viên không hợp lệ.';end if;
 if exists(select 1 from unnest(new.teacher_ids) x where not exists(select 1 from public.teachers t where t.id=x and t.active)) then raise exception 'Giáo viên không tồn tại hoặc đã xóa.';end if;
 if new.status<>'cancelled' then
 select * into clash from public.lessons l where l.id<>new.id and l.status<>'cancelled'
 and ((not new.primary_pending and not l.primary_pending and array_prepend(l.employee_id,l.support_employee_ids) && array_prepend(new.employee_id,new.support_employee_ids)) or (new.student_id is not null and l.student_id=new.student_id) or l.teacher_ids && new.teacher_ids)
 and tstzrange(l.starts_at,l.ends_at,'[)') && tstzrange(new.starts_at,new.ends_at,'[)') limit 1;
 if clash.id is not null then
 select name into who from public.employees where id=any(array_prepend(new.employee_id,new.support_employee_ids)) and id=any(array_prepend(clash.employee_id,clash.support_employee_ids)) order by id limit 1;
 raise exception 'Trùng lịch % vào % – %.',coalesce(who,'học sinh / giáo viên'),to_char(clash.starts_at at time zone 'Asia/Ho_Chi_Minh','DD/MM/YYYY HH24:MI'),to_char(clash.ends_at at time zone 'Asia/Ho_Chi_Minh','HH24:MI');
 end if;end if;
 if tg_op='INSERT' and new.primary_pending then raise exception 'Chọn nhân sự chính.';end if;
 if tg_op='UPDATE' and new.primary_pending and not old.primary_pending then raise exception 'Không được bỏ nhân sự chính.';end if;
 if array_position(new.support_employee_ids,null) is not null or new.employee_id=any(new.support_employee_ids) or cardinality(new.support_employee_ids)<>(select count(distinct x) from unnest(new.support_employee_ids) x) then raise exception 'Danh sách nhân sự phụ không hợp lệ.';end if;
 if exists(select 1 from unnest(new.support_employee_ids) x where not exists(select 1 from public.employees e where e.id=x)) then raise exception 'Nhân sự phụ không tồn tại.';end if;
 if tg_op='INSERT' or new.support_employee_ids is distinct from old.support_employee_ids then
 if exists(select 1 from public.employees e where e.id=any(new.support_employee_ids) and not e.active) then raise exception 'Nhân sự phụ đã ngừng hoạt động.';end if;
 end if;
 if new.work_kind not in ('consultation','therapy','consultation_therapy') then
 if new.report_status='submitted' then
 if trim(new.report_content)='' then raise exception 'Nhập nội dung trước khi nộp báo cáo.';end if;
 if tg_op='INSERT' or old.report_status<>'submitted' or old.report_content is distinct from new.report_content then new.report_submitted_at=now();new.report_submitted_by=auth.uid();
 else new.report_submitted_at=old.report_submitted_at;new.report_submitted_by=old.report_submitted_by;end if;
 else new.report_submitted_at=null;new.report_submitted_by=null;end if;
 end if;
 return new;
end$$;

create function public.can_edit_role_report(l public.lessons,p_employee uuid,p_role text) returns boolean language sql stable security definer set search_path='' as $$
 select l.status<>'cancelled' and not l.primary_pending and
 (l.student_id is null or exists(select 1 from public.students where id=l.student_id and active)) and
 not exists(select 1 from unnest(l.teacher_ids) t where not exists(select 1 from public.teachers where id=t and active)) and
 case when p_role='consultation' then public.consultation_eligible(l) and (public.is_admin() or
 case when l.work_kind='consultation_therapy' then public.current_employee()=any(array_prepend(l.employee_id,l.support_employee_ids)) and l.participant_roles->>public.current_employee()::text='consultation'
 else public.current_employee() is not null and (public.employee_assigned(l.student_id) or exists(select 1 from unnest(l.teacher_ids) t where public.can_access_teacher(t))) end)
 when p_role='therapy' then p_employee=any(array_prepend(l.employee_id,l.support_employee_ids)) and
 (l.work_kind='therapy' or l.work_kind='consultation_therapy' and l.participant_roles->>p_employee::text='therapy') and
 (public.is_admin() or p_employee=public.current_employee()) else false end
$$;
create function public.role_report_summary() returns trigger language plpgsql security definer set search_path='' as $$
declare r public.consultation_reports;done boolean;summary text;begin
 if tg_op='UPDATE' and (old.work_kind is distinct from new.work_kind or old.student_id is distinct from new.student_id or old.teacher_ids is distinct from new.teacher_ids or old.employee_id is distinct from new.employee_id or old.support_employee_ids is distinct from new.support_employee_ids or old.participant_roles is distinct from new.participant_roles)
 and (exists(select 1 from public.consultation_reports where lesson_id=old.id) or exists(select 1 from public.lesson_work_reports where lesson_id=old.id)) then raise exception 'Buổi đã có báo cáo; không thể đổi hồ sơ, người tham gia hoặc vai trò.';end if;
 if new.work_kind not in ('consultation','therapy','consultation_therapy') then return new;end if;
 if btrim(coalesce(new.report_content,''))<>'' then raise exception 'Sử dụng biểu mẫu báo cáo theo vai trò.';end if;
 select * into r from public.consultation_reports where lesson_id=new.id;
 done=not public.consultation_eligible(new) or coalesce(r.status='submitted',false);
 if new.work_kind in ('therapy','consultation_therapy') then
 done=done and not exists(select 1 from unnest(array_prepend(new.employee_id,new.support_employee_ids)) e
 where (new.work_kind='therapy' or new.participant_roles->>e::text='therapy') and not exists(select 1 from public.lesson_work_reports w where w.lesson_id=new.id and w.employee_id=e and w.status='submitted'));
 end if;
 select string_agg(content,' · ' order by employee_id) into summary from public.lesson_work_reports where lesson_id=new.id;
 new.report_summary=left(concat_ws(' · ',nullif(r.general,''),nullif(summary,'')),240);
 new.report_status=case when done then 'submitted' else 'draft' end;
 new.report_submitted_at=case when done then greatest(r.submitted_at,(select max(submitted_at) from public.lesson_work_reports where lesson_id=new.id)) end;
 new.report_submitted_by=case when done then coalesce(r.submitted_by,(select submitted_by from public.lesson_work_reports where lesson_id=new.id order by submitted_at desc limit 1)) end;
 return new;end$$;
create trigger zz_role_report_summary before insert or update on public.lessons for each row execute function public.role_report_summary();
update public.lessons set report_content='' where work_kind in ('consultation','therapy','consultation_therapy');
create function public.save_role_report(p_lesson uuid,p_role text,p_employee uuid,p_version integer,p_action text,p_content jsonb) returns void language plpgsql security definer set search_path='' as $$
declare l public.lessons;v integer;k text;begin
 perform pg_advisory_xact_lock(742031);
 select * into l from public.lessons where id=p_lesson for update;
 if l.id is null or not coalesce(public.can_edit_role_report(l,p_employee,p_role),false) then raise exception 'Không có quyền cập nhật báo cáo này.' using errcode='42501';end if;
 if p_action is null or p_action not in ('draft','submit') or jsonb_typeof(p_content) is distinct from 'object' then raise exception 'Dữ liệu báo cáo không hợp lệ.';end if;
 for k in select jsonb_object_keys(p_content) loop
 if not(k=any(case when p_role='consultation' then array['participants','general','theory','practice','gratitude'] else array['content'] end)) or jsonb_typeof(p_content->k)<>'string' or length(p_content->>k)>20000 then raise exception 'Trường báo cáo không hợp lệ.';end if;end loop;
 if p_action='submit' and btrim(coalesce(p_content->>case when p_role='consultation' then 'general' else 'content' end,''))='' then raise exception 'Nhập nội dung trước khi nộp báo cáo.';end if;
 if p_role='consultation' then select version into v from public.consultation_reports where lesson_id=p_lesson for update;
 else select version into v from public.lesson_work_reports where lesson_id=p_lesson and employee_id=p_employee and role=p_role for update;end if;
 if p_version is null or p_version<0 or coalesce(v,0)<>p_version then raise exception 'Dữ liệu đã thay đổi. Tải lại để đối chiếu.' using errcode='40001';end if;
 if p_role='consultation' then
 insert into public.consultation_reports(student_id,lesson_id,participants,general,theory,practice,gratitude,status,submitted_at,submitted_by,updated_by)
 values(l.student_id,l.id,coalesce(p_content->>'participants',''),coalesce(p_content->>'general',''),coalesce(p_content->>'theory',''),coalesce(p_content->>'practice',''),coalesce(p_content->>'gratitude',''),case when p_action='submit' then 'submitted' else 'draft' end,case when p_action='submit' then now() end,case when p_action='submit' then auth.uid() end,auth.uid())
 on conflict(lesson_id) do update set participants=excluded.participants,general=excluded.general,theory=excluded.theory,practice=excluded.practice,gratitude=excluded.gratitude,status=excluded.status,submitted_at=excluded.submitted_at,submitted_by=excluded.submitted_by,updated_by=auth.uid(),updated_at=now();
 else
 insert into public.lesson_work_reports(lesson_id,employee_id,role,content,status,submitted_at,submitted_by,updated_by)
 values(l.id,p_employee,p_role,coalesce(p_content->>'content',''),case when p_action='submit' then 'submitted' else 'draft' end,case when p_action='submit' then now() end,case when p_action='submit' then auth.uid() end,auth.uid())
 on conflict(lesson_id,employee_id,role) do update set content=excluded.content,status=excluded.status,submitted_at=excluded.submitted_at,submitted_by=excluded.submitted_by,updated_by=auth.uid(),updated_at=now();end if;
 update public.lessons set report_content='' where id=l.id;
end$$;
create function public.lesson_reports(p_lesson uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare l public.lessons;begin
 select * into l from public.lessons where id=p_lesson;
 if l.id is null or not(public.is_admin() or public.current_employee() is not null) then raise exception 'Không có quyền xem báo cáo nội bộ.' using errcode='42501';end if;
 return jsonb_build_object('consultation',(select to_jsonb(r) from public.consultation_reports r where lesson_id=l.id),
 'can_edit_consultation',coalesce(public.can_edit_role_report(l,null,'consultation'),false),
 'therapy',coalesce((select jsonb_agg(jsonb_build_object('employee_id',e,'can_edit',coalesce(public.can_edit_role_report(l,e,'therapy'),false),'report',(select to_jsonb(w) from public.lesson_work_reports w where lesson_id=l.id and employee_id=e and role='therapy')) order by e)
 from unnest(array_prepend(l.employee_id,l.support_employee_ids)) e where l.work_kind='therapy' or l.work_kind='consultation_therapy' and l.participant_roles->>e::text='therapy'),'[]'));
end$$;
revoke all on function public.can_edit_role_report(public.lessons,uuid,text),public.role_report_summary(),public.save_role_report(uuid,text,uuid,integer,text,jsonb),public.lesson_reports(uuid) from public,anon;
grant execute on function public.save_role_report(uuid,text,uuid,integer,text,jsonb),public.lesson_reports(uuid) to authenticated;
drop function if exists public.save_lesson_consultation_report(uuid,text,text,text,text,text,text);
create or replace function public.save_student_report(p_kind text,p_record jsonb) returns void language plpgsql security definer set search_path='' as $$
declare sid uuid;wk date;expected integer;current_version integer;k text;begin
 if p_kind='consultation' then
 if not exists(select 1 from public.lessons where id=(p_record->>'lesson_id')::uuid and student_id=(p_record->>'student_id')::uuid) then raise exception 'Hồ sơ không khớp buổi.';end if;
 perform public.save_role_report((p_record->>'lesson_id')::uuid,'consultation',null,(p_record->>'version')::integer,'submit',p_record-array['student_id','lesson_id','version']);return;end if;
 perform pg_advisory_xact_lock(742031);
 if p_kind is distinct from 'note' or jsonb_typeof(p_record) is distinct from 'object' then raise exception 'Dữ liệu không hợp lệ.';end if;
 for k in select jsonb_object_keys(p_record) loop
 if k not in ('student_id','week_start','version','content') or (k<>'version' and (jsonb_typeof(p_record->k)<>'string' or length(p_record->>k)>20000)) then raise exception 'Trường không hợp lệ.';end if;end loop;
 sid=(p_record->>'student_id')::uuid;wk=(p_record->>'week_start')::date;expected=(p_record->>'version')::integer;
 if not(public.is_admin() or public.employee_assigned(sid)) then raise exception 'Không có quyền cập nhật.' using errcode='42501';end if;
 if not exists(select 1 from public.students where id=sid and active) then raise exception 'Học sinh đã ngừng hoạt động.';end if;
 if expected is null or expected<0 then raise exception 'Thiếu phiên bản.';end if;
 select version into current_version from public.student_weekly_notes where student_id=sid and week_start=wk for update;
 if coalesce(current_version,0)<>expected then raise exception 'Dữ liệu đã thay đổi. Tải lại để đối chiếu.' using errcode='40001';end if;
 insert into public.student_weekly_notes(student_id,week_start,content,updated_by) values(sid,wk,p_record->>'content',auth.uid())
 on conflict(student_id,week_start) do update set content=excluded.content,updated_by=auth.uid(),updated_at=now();
end$$;

create or replace function public.update_my_work(p_id uuid,p_version integer,p_action text,p_content text default '') returns void language plpgsql security definer set search_path='' as $$
declare l public.lessons;begin
 perform pg_advisory_xact_lock(742031);
 select * into l from public.lessons where id=p_id for update;
 if l.id is null or l.version is distinct from p_version then raise exception 'Dữ liệu đã thay đổi. Tải lại trước khi cập nhật.' using errcode='40001';end if;
 if not public.is_admin() and l.work_kind in ('meeting','consultation_therapy') and cardinality(l.support_employee_ids)>0 then raise exception 'Chỉ admin được cập nhật Họp nhiều người.' using errcode='42501';end if;
 if not public.is_admin() and (public.current_employee() is null or l.employee_id<>public.current_employee() or l.primary_pending) then raise exception 'Chỉ nhân sự chính được cập nhật.' using errcode='42501';end if;
 if p_action='complete' then
 if l.status<>'scheduled' or l.work_kind='leave' or l.primary_pending then raise exception 'Lịch không thể xác nhận hoàn thành.';end if;
 update public.lessons set status='completed',actual_minutes=extract(epoch from(ends_at-starts_at))::integer/60 where id=p_id;
 elsif p_action in ('draft','submit') then
 if l.work_kind in ('consultation','therapy','consultation_therapy') then raise exception 'Sử dụng báo cáo theo vai trò.';end if;
 if l.status='cancelled' or l.work_kind='leave' then raise exception 'Lịch này không cần báo cáo.';end if;
 update public.lessons set report_content=coalesce(p_content,''),report_status=case when p_action='submit' then 'submitted' else 'draft' end where id=p_id;
 else raise exception 'Thao tác không hợp lệ.';end if;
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
 'employees',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'name',e.name,'color',e.color,'short_name',e.short_name)) from public.employees e where exists(select 1 from public.assignments a where a.student_id=p_student and a.employee_id=e.id) or exists(select 1 from public.lessons l where l.student_id=p_student and (l.employee_id=e.id or e.id=any(l.support_employee_ids)))),'[]'),
 'lessons',coalesce((select jsonb_agg((case when staff then to_jsonb(l) else to_jsonb(l)-array['report_content','report_summary','report_submitted_at','report_submitted_by'] end)||jsonb_build_object('status',public.work_status(l),'actual_minutes',public.work_minutes(l)) order by l.starts_at desc) from public.lessons l where l.student_id=p_student),'[]'),
 'work_reports',case when staff then coalesce((select jsonb_agg(to_jsonb(w)) from public.lesson_work_reports w join public.lessons l on l.id=w.lesson_id where l.student_id=p_student),'[]') else '[]'::jsonb end,
 'notes',coalesce((select jsonb_agg(to_jsonb(n) order by week_start desc) from public.student_weekly_notes n where student_id=p_student),'[]'),
 'reports',coalesce((select jsonb_agg(to_jsonb(r) order by updated_at desc) from public.consultation_reports r where student_id=p_student),'[]'),
 'assessments',coalesce((select jsonb_agg(to_jsonb(a) order by submitted_at desc,id) from public.student_assessments a where student_id=p_student),'[]'),
 'legacy',public.family_weekly(p_student),
 'authors',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name)) from public.profiles p where p.id in (select updated_by from public.student_weekly_notes where student_id=p_student union select updated_by from public.consultation_reports where student_id=p_student union select submitted_by from public.student_assessments where student_id=p_student)),'[]')
 );end$$;
create function public.report_schema_version() returns integer language sql immutable set search_path='' as $$select 15$$;
revoke all on function public.report_schema_version() from public;
grant execute on function public.report_schema_version() to anon,authenticated;
notify pgrst,'reload schema';
commit;
