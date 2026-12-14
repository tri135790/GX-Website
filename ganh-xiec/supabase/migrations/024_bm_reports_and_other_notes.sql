-- Apply once after 023. Reuse the existing report rows, grants and save RPC.

begin;
select pg_advisory_xact_lock(742031);

create or replace function public.parent_workspace() returns jsonb language plpgsql stable security definer set search_path='' as $$begin
 if public.current_parent() is null then raise exception 'Không có quyền phụ huynh.' using errcode='42501';end if;
 return jsonb_build_object(
 'students',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'active',s.active)) from public.students s where public.parent_linked(s.id)),'[]'),
 'lessons',coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'student_id',l.student_id,'employee_id',l.employee_id,'starts_at',l.starts_at,'ends_at',l.ends_at,'mode',l.mode,'status',public.work_status(l),'actual_minutes',public.work_minutes(l),'location',l.location,'meeting_url',l.meeting_url,'work_kind',l.work_kind,'bm',l.bm,'support_employee_ids',l.support_employee_ids,'participant_roles',l.participant_roles)) from public.lessons l where public.parent_linked(l.student_id) and l.work_kind in ('legacy','therapy','consultation','consultation_therapy')),'[]'),
 'employees',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'name',e.name,'color',e.color,'active',e.active)) from public.employees e where exists(select 1 from public.lessons l where (l.employee_id=e.id or e.id=any(l.support_employee_ids)) and public.parent_linked(l.student_id))),'[]')
 );
end$$;

create or replace function public.can_edit_role_report(l public.lessons,p_employee uuid,p_role text) returns boolean language sql stable security definer set search_path='' as $$
 select l.status<>'cancelled' and not l.primary_pending and
 (l.student_id is null or exists(select 1 from public.students where id=l.student_id and active)) and
 not exists(select 1 from unnest(l.teacher_ids) t where not exists(select 1 from public.teachers where id=t and active)) and
 case when p_role='consultation' then public.consultation_eligible(l) and (public.is_admin() or
 case when l.work_kind='consultation_therapy' then public.current_employee()=any(array_prepend(l.employee_id,l.support_employee_ids)) and l.participant_roles->>public.current_employee()::text='consultation'
 else public.current_employee() is not null and (public.employee_assigned(l.student_id) or exists(select 1 from unnest(l.teacher_ids) t where public.can_access_teacher(t))) end)
 when p_role='therapy' then p_employee=any(array_prepend(l.employee_id,l.support_employee_ids)) and
 (l.work_kind='therapy' or l.work_kind='consultation_therapy' and l.participant_roles->>p_employee::text='therapy') and
 (public.is_admin() or p_employee=public.current_employee()
  or (l.work_kind='therapy' and l.bm and p_employee=l.employee_id and public.parent_linked(l.student_id)))
 else false end
$$;

create or replace function public.lesson_reports(p_lesson uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;l public.lessons;wk date;notes jsonb;begin
 select * into l from public.lessons where id=p_lesson;
 if public.current_parent() is not null then
  if l.id is null or l.work_kind<>'therapy' or not l.bm or not public.parent_linked(l.student_id) then
   raise exception 'Không có quyền xem báo cáo này.' using errcode='42501';
  end if;
  return jsonb_build_object(
   'consultation',null,
   'can_edit_consultation',false,
   'therapy',jsonb_build_array(jsonb_build_object(
    'employee_id',l.employee_id,
    'can_edit',coalesce(public.can_edit_role_report(l,l.employee_id,'therapy'),false),
    'report',(select to_jsonb(w) from public.lesson_work_reports w
              where w.lesson_id=l.id and w.employee_id=l.employee_id and w.role='therapy')
   ))
  );
 end if;
 result=public.lesson_reports_before_weekly(p_lesson);
 wk=date_trunc('week',l.starts_at at time zone 'Asia/Ho_Chi_Minh')::date;
 select coalesce(jsonb_agg(item order by item->>'kind',item->>'id'),'[]') into notes from (
 select jsonb_build_object('kind','student','id',s.id,'name',s.name,'week_start',wk,'version',coalesce(n.version,0),'content',coalesce(n.content,''),'formats',coalesce(n.formats,'{}'::jsonb),'can_edit',public.is_admin() or public.employee_assigned(s.id)) item
 from public.students s left join public.student_weekly_notes n on n.student_id=s.id and n.week_start=wk where s.id=l.student_id
 union all
 select jsonb_build_object('kind','teacher','id',t.id,'name',t.name,'week_start',wk,'version',coalesce(w.version,0),'content',coalesce(w.content,''),'formats',coalesce(w.formats,'{}'::jsonb),'can_edit',public.can_access_teacher(t.id))
 from public.teachers t left join public.teacher_weekly w on w.teacher_id=t.id and w.week_start=wk where t.id=any(l.teacher_ids)
 ) items;
 return result||jsonb_build_object('lesson_version',l.version,'weekly_notes',notes);
end$$;

create or replace function public.employee_save(p_table text,p_record jsonb) returns void language plpgsql security definer set search_path='' as $$
declare eid uuid;sid uuid;rid uuid;expected integer;oldrow jsonb;allowed text[];k text;g jsonb;begin
 -- Same lock as admin: permission changes cannot race employee writes.
 perform pg_advisory_xact_lock(742031);
 eid=public.current_employee();
 if eid is null then raise exception 'Không có quyền nhân sự.' using errcode='42501';end if;
 allowed=case p_table
 when 'students' then array['id','version','notes']
 when 'goals' then array['id','version','student_id','title','status']
 when 'weekly' then array['id','version','student_id','week_start','progress','challenges','next_steps','goal_snapshot']
 when 'lessons' then array['id','version','content','note','formats'] else null end;
 if allowed is null or jsonb_typeof(p_record) is distinct from 'object' then raise exception 'Loại cập nhật không hợp lệ.' using errcode='42501';end if;
 for k in select jsonb_object_keys(p_record) loop
 if not k=any(allowed) then raise exception 'Không được sửa trường %.',k using errcode='42501';end if;end loop;
 rid=(p_record->>'id')::uuid;expected=(p_record->>'version')::integer;
 if rid is null or expected is null or expected<0 then raise exception 'Thiếu ID hoặc phiên bản.';end if;
 execute format('select to_jsonb(x) from public.%I x where id=$1 for update',p_table) into oldrow using rid;
 -- Other work may have no student. Only its immutable creator can edit the note.
 if p_table='lessons' and oldrow->>'work_kind'='report' then
  if (oldrow->>'created_by')::uuid is distinct from auth.uid() or oldrow->>'status'='cancelled' then
   raise exception 'Chỉ được sửa ghi chú của lịch Khác do bạn tạo và chưa bị hủy.' using errcode='42501';
  end if;
  if p_record-array['id','version','note','formats']<>'{}'::jsonb then
   raise exception 'Chỉ được sửa ghi chú.' using errcode='42501';
  end if;
  if (oldrow->>'version')::integer<>expected then
   raise exception 'Dữ liệu đã thay đổi. Tải bản mới để đối chiếu.' using errcode='40001';
  end if;
  if jsonb_typeof(p_record->'note') is distinct from 'string' or length(p_record->>'note')>20000 then
   raise exception 'Ghi chú không hợp lệ.';
  end if;
  if p_record ? 'formats' and (jsonb_typeof(p_record->'formats') is distinct from 'object' or (p_record->'formats')-'note'<>'{}'::jsonb) then
   raise exception 'Chỉ được định dạng ghi chú.';
  end if;
  update public.lessons
  set note=p_record->>'note',
      formats=case when p_record ? 'formats' then (formats-'note')||(p_record->'formats') else formats end
  where id=rid;
  return;
 end if;
 sid=case when p_table='students' then rid else coalesce((oldrow->>'student_id')::uuid,(p_record->>'student_id')::uuid) end;
 if not public.employee_assigned(sid) or not exists(select 1 from public.students where id=sid and active) then raise exception 'Học sinh không còn được phân công hoặc đã ngừng hoạt động.' using errcode='42501';end if;
 if oldrow is not null and p_record ? 'student_id' and (p_record->>'student_id')::uuid is distinct from sid then raise exception 'Không được chuyển học sinh.' using errcode='42501';end if;
 if oldrow is not null and (oldrow->>'version')::integer<>expected or oldrow is null and expected<>0 then raise exception 'Dữ liệu đã thay đổi. Tải bản mới để đối chiếu.' using errcode='40001';end if;
 if p_table in ('students','lessons') and oldrow is null then raise exception 'Không được tạo hồ sơ hoặc lịch.' using errcode='42501';end if;
 if p_table='students' then
 update public.students set notes=coalesce(p_record->>'notes',notes) where id=rid;
 elsif p_table='lessons' then
 if coalesce(p_record->'formats','{}'::jsonb)-'note'<>'{}'::jsonb then raise exception 'Chỉ được định dạng ghi chú.';end if;
 if (oldrow->>'employee_id')::uuid<>eid then raise exception 'Chỉ được ghi buổi mình dạy.' using errcode='42501';end if;
 update public.lessons set content=coalesce(p_record->>'content',content),note=coalesce(p_record->>'note',note),formats=case when p_record ? 'formats' then (formats-'note')||(p_record->'formats') else formats end where id=rid;
 elsif p_table='goals' then
 if oldrow is null then insert into public.goals(id,student_id,title,status) values(rid,sid,p_record->>'title',coalesce(p_record->>'status','new'));
 else update public.goals set title=coalesce(p_record->>'title',title),status=coalesce(p_record->>'status',status) where id=rid;end if;
 elsif p_table='weekly' then
 if oldrow is not null and p_record ? 'week_start' and p_record->>'week_start' is distinct from oldrow->>'week_start' then raise exception 'Không được đổi tuần của bản ghi.';end if;
 if p_record ? 'goal_snapshot' then
 if jsonb_typeof(p_record->'goal_snapshot')<>'array' then raise exception 'Mục tiêu tuần không hợp lệ.';end if;
 for g in select value from jsonb_array_elements(p_record->'goal_snapshot') loop
 if jsonb_typeof(g)<>'object' or not (g ?& array['id','title','status']) or exists(select 1 from jsonb_object_keys(g) x where x not in ('id','title','status')) or length(trim(coalesce(g->>'title','')))=0 or coalesce(g->>'status','') not in ('new','working','achieved','paused') then raise exception 'Mục tiêu tuần không hợp lệ.';end if;
 end loop;end if;
 if oldrow is null then
 if exists(select 1 from public.weekly where student_id=sid and week_start=(p_record->>'week_start')::date) then raise exception 'Tuần này đã có cập nhật. Tải bản mới để đối chiếu.' using errcode='40001';end if;
 insert into public.weekly(id,student_id,week_start,progress,challenges,next_steps,goal_snapshot,updated_by,updated_at) values(rid,sid,(p_record->>'week_start')::date,coalesce(p_record->>'progress',''),coalesce(p_record->>'challenges',''),coalesce(p_record->>'next_steps',''),coalesce(p_record->'goal_snapshot','[]'),auth.uid(),now());
 else update public.weekly set progress=coalesce(p_record->>'progress',progress),challenges=coalesce(p_record->>'challenges',challenges),next_steps=coalesce(p_record->>'next_steps',next_steps),goal_snapshot=coalesce(p_record->'goal_snapshot',goal_snapshot),updated_by=auth.uid(),updated_at=now() where id=rid;end if;
 end if;
end$$;

create or replace function public.report_schema_version() returns integer language sql immutable set search_path='' as $$select 24$$;
notify pgrst,'reload schema';
commit;
