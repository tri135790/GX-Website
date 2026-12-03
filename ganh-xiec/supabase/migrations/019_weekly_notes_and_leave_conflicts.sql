-- Apply after 018. No production data is rewritten.
begin;
select pg_advisory_xact_lock(742031);
create function public.leave_work_exception(a public.lessons,b public.lessons) returns boolean
language sql immutable set search_path='' as $$
 select (a.work_kind='leave' and a.all_day and b.work_kind<>'leave' and (b.mode='online' or b.work_kind='meeting'))
 or (b.work_kind='leave' and b.all_day and a.work_kind<>'leave' and (a.mode='online' or a.work_kind='meeting'))
$$;
-- Keep the index protecting real work; the locked trigger checks leave against
-- offline work and all participant/subject conflicts in either insertion order.
alter table public.lessons drop constraint lessons_primary_time_excl;
alter table public.lessons add constraint lessons_primary_time_excl exclude using gist
(employee_id with =,tstzrange(starts_at,ends_at,'[)') with &&)
where(status<>'cancelled' and not primary_pending and not(work_kind='leave' and all_day));
create or replace function public.validate_work_metadata() returns trigger language plpgsql security definer set search_path='' as $$declare clash public.lessons;who text;begin
 perform pg_advisory_xact_lock(742031);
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
 and ((not new.primary_pending and not l.primary_pending and array_prepend(l.employee_id,l.support_employee_ids) && array_prepend(new.employee_id,new.support_employee_ids) and not public.leave_work_exception(l,new)) or (new.student_id is not null and l.student_id=new.student_id) or l.teacher_ids && new.teacher_ids)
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


alter table public.teacher_weekly add column content text not null default '' check(length(content)<=20000);

create function public.save_teacher_weekly_note(p_teacher uuid,p_week date,p_version integer,p_content text) returns void
language plpgsql security definer set search_path='' as $$
declare v integer;begin
 perform pg_advisory_xact_lock(742031);
 if not coalesce(public.can_access_teacher(p_teacher),false) then raise exception 'Không có quyền cập nhật lưu ý giáo viên.' using errcode='42501';end if;
 if p_week is null or extract(isodow from p_week)<>1 or p_content is null or length(p_content)>20000 then raise exception 'Lưu ý tuần không hợp lệ.';end if;
 select version into v from public.teacher_weekly where teacher_id=p_teacher and week_start=p_week for update;
 if p_version is null or p_version<0 or coalesce(v,0)<>p_version then raise exception 'Lưu ý đã thay đổi. Tải lại để đối chiếu.' using errcode='40001';end if;
 insert into public.teacher_weekly(teacher_id,week_start,content,updated_by) values(p_teacher,p_week,p_content,auth.uid())
 on conflict(teacher_id,week_start) do update set content=excluded.content,updated_by=auth.uid(),updated_at=now();
end$$;

create function public.teacher_weekly_note(p_teacher uuid,p_week date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare w public.teacher_weekly;begin
 if not(public.is_admin() or public.current_employee() is not null) then raise exception 'Không có quyền xem hồ sơ nội bộ.' using errcode='42501';end if;
 if not exists(select 1 from public.teachers where id=p_teacher and active) then raise exception 'Hồ sơ giáo viên không còn hoạt động.';end if;
 select * into w from public.teacher_weekly where teacher_id=p_teacher and week_start=p_week;
 return jsonb_build_object('content',coalesce(w.content,''),'version',coalesce(w.version,0),'can_edit',public.can_access_teacher(p_teacher));
end$$;
revoke all on function public.teacher_weekly_note(uuid,date) from public,anon;
grant execute on function public.teacher_weekly_note(uuid,date) to authenticated;

-- Extend the existing read response without changing its callers or permissions.
alter function public.lesson_reports(uuid) rename to lesson_reports_before_weekly;
revoke all on function public.lesson_reports_before_weekly(uuid) from public,anon,authenticated;
create function public.lesson_reports(p_lesson uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;l public.lessons;wk date;notes jsonb;begin
 result=public.lesson_reports_before_weekly(p_lesson);
 select * into l from public.lessons where id=p_lesson;
 wk=date_trunc('week',l.starts_at at time zone 'Asia/Ho_Chi_Minh')::date;
 select coalesce(jsonb_agg(item order by item->>'kind',item->>'id'),'[]') into notes from (
 select jsonb_build_object('kind','student','id',s.id,'name',s.name,'week_start',wk,'version',coalesce(n.version,0),'content',coalesce(n.content,''),'can_edit',public.is_admin() or public.employee_assigned(s.id)) item
 from public.students s left join public.student_weekly_notes n on n.student_id=s.id and n.week_start=wk where s.id=l.student_id
 union all
 select jsonb_build_object('kind','teacher','id',t.id,'name',t.name,'week_start',wk,'version',coalesce(w.version,0),'content',coalesce(w.content,''),'can_edit',public.can_access_teacher(t.id))
 from public.teachers t left join public.teacher_weekly w on w.teacher_id=t.id and w.week_start=wk where t.id=any(l.teacher_ids)
 ) items;
 return result||jsonb_build_object('lesson_version',l.version,'weekly_notes',notes);
end$$;

create function public.save_consultation_bundle(p_lesson uuid,p_lesson_version integer,p_version integer,p_action text,p_content jsonb,p_notes jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare l public.lessons;wk date;n jsonb;k text;begin
 perform pg_advisory_xact_lock(742031);
 select * into l from public.lessons where id=p_lesson for update;
 if l.id is null or not coalesce(public.can_edit_role_report(l,null,'consultation'),false) then raise exception 'Không có quyền cập nhật báo cáo này.' using errcode='42501';end if;
 if l.version is distinct from p_lesson_version then raise exception 'Lịch đã thay đổi. Tải lại để đối chiếu.' using errcode='40001';end if;
 if jsonb_typeof(p_notes) is distinct from 'array' or jsonb_array_length(p_notes)>cardinality(l.teacher_ids)+1 then raise exception 'Danh sách lưu ý không hợp lệ.';end if;
 if exists(select 1 from jsonb_array_elements(p_notes) x group by x->>'kind',x->>'id' having count(*)>1) then raise exception 'Hồ sơ lưu ý bị lặp.';end if;
 wk=date_trunc('week',l.starts_at at time zone 'Asia/Ho_Chi_Minh')::date;
 for n in select value from jsonb_array_elements(p_notes) loop
 if jsonb_typeof(n) is distinct from 'object' then raise exception 'Lưu ý không hợp lệ.';end if;
 for k in select jsonb_object_keys(n) loop
 if k not in ('kind','id','version','content') then raise exception 'Trường lưu ý không hợp lệ.';end if;end loop;
 if jsonb_typeof(n->'content') is distinct from 'string' or length(n->>'content')>20000 then raise exception 'Nội dung lưu ý không hợp lệ.';end if;
 if n->>'kind'='student' and (n->>'id')::uuid=l.student_id then
 perform public.save_student_report('note',jsonb_build_object('student_id',l.student_id,'week_start',wk,'version',n->'version','content',n->>'content'));
 elsif n->>'kind'='teacher' and (n->>'id')::uuid=any(l.teacher_ids) then
 perform public.save_teacher_weekly_note((n->>'id')::uuid,wk,(n->>'version')::integer,n->>'content');
 else raise exception 'Hồ sơ không thuộc buổi tư vấn.' using errcode='42501';end if;
 end loop;
 perform public.save_role_report(p_lesson,'consultation',null,p_version,p_action,p_content);
end$$;
revoke all on function public.leave_work_exception(public.lessons,public.lessons),public.save_teacher_weekly_note(uuid,date,integer,text),public.lesson_reports(uuid),public.save_consultation_bundle(uuid,integer,integer,text,jsonb,jsonb) from public,anon;
grant execute on function public.save_teacher_weekly_note(uuid,date,integer,text),public.lesson_reports(uuid),public.save_consultation_bundle(uuid,integer,integer,text,jsonb,jsonb) to authenticated;
create or replace function public.report_schema_version() returns integer language sql immutable set search_path='' as $$select 19$$;
notify pgrst,'reload schema';
commit;
