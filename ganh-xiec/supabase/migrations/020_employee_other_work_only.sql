begin;
select pg_advisory_xact_lock(742031);
create or replace function public.employee_create_work(p_records jsonb) returns void language plpgsql security definer set search_path='' as $$
declare eid uuid;r jsonb;k text;l public.lessons;batch_series uuid:=gen_random_uuid();begin
 perform pg_advisory_xact_lock(742031);eid=public.current_employee();
 if eid is null then raise exception 'Không có quyền nhân sự.' using errcode='42501';end if;
 if jsonb_typeof(p_records) is distinct from 'array' or jsonb_array_length(p_records) not between 1 and 370 then raise exception 'Danh sách giờ làm không hợp lệ.';end if;
 for r in select value from jsonb_array_elements(p_records) loop
  for k in select jsonb_object_keys(r) loop if k not in ('id','version','employee_id','student_id','starts_at','ends_at','mode','location','location_id','meeting_url','content','work_kind','work_group','all_day','auto_recorded','status','actual_minutes','reason','note','series_id','support_employee_ids','primary_pending','report_content','report_status','report_submitted_at','report_submitted_by','teacher_ids','bm','participant_roles') then raise exception 'Trường không hợp lệ.' using errcode='42501';end if;end loop;
  l=jsonb_populate_record(null::public.lessons,r);
  if l.employee_id is distinct from eid then raise exception 'Chỉ được tạo giờ làm cho chính mình.' using errcode='42501';end if;
  if l.work_kind is distinct from 'report' then raise exception 'Nhân sự chỉ được tự tạo giờ làm loại Khác.' using errcode='42501';end if;
  if l.version is distinct from 0 or coalesce(l.all_day,false) or coalesce(l.status,'scheduled')<>'scheduled' or coalesce(l.actual_minutes,0)<>0 or coalesce(l.reason,'')<>'' then raise exception 'Giờ làm mới phải ở trạng thái đã lên lịch, chưa tính giờ.' using errcode='42501';end if;
  if cardinality(coalesce(l.support_employee_ids,'{}'))>0 or coalesce(l.primary_pending,false) or coalesce(l.report_content,'')<>'' or coalesce(l.report_status,'draft')<>'draft' or l.report_submitted_at is not null or l.report_submitted_by is not null then raise exception 'Chỉ admin quản lý người tham gia và báo cáo được nộp qua thao tác riêng.' using errcode='42501';end if;
  insert into public.lessons(id,employee_id,student_id,starts_at,ends_at,mode,location,location_id,meeting_url,content,note,work_kind,work_group,auto_recorded,status,actual_minutes,series_id,teacher_ids,bm,participant_roles)
  values(l.id,eid,l.student_id,l.starts_at,l.ends_at,coalesce(l.mode,'offline'),coalesce(nullif(l.location,''),'—'),l.location_id,coalesce(l.meeting_url,''),coalesce(l.content,''),coalesce(l.note,''),l.work_kind,null,false,'scheduled',0,case when jsonb_array_length(p_records)>1 then batch_series else null end,coalesce(l.teacher_ids,'{}'),coalesce(l.bm,false),coalesce(l.participant_roles,'{}'::jsonb));
 end loop;
end$$;

create or replace function public.report_schema_version() returns integer language sql immutable set search_path='' as $$select 20$$;
notify pgrst,'reload schema';
commit;
