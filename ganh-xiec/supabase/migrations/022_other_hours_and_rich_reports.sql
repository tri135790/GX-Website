-- Apply once after 021. Existing text, authors, submission times and stored hours are preserved.
begin;
select pg_advisory_xact_lock(742031);
create or replace function public.work_status(l public.lessons) returns text language sql stable set search_path='' as $$
 select case when l.work_kind='report' and l.status='scheduled' and not l.primary_pending and l.employee_id is not null and l.ends_at<=now() then 'completed' else l.status end
$$;
create or replace function public.work_minutes(l public.lessons) returns integer language sql stable set search_path='' as $$
 select case when l.primary_pending or l.employee_id is null or l.work_kind='leave' then 0
 when l.status='completed' then l.actual_minutes
 when l.work_kind='report' and l.status='scheduled' and l.ends_at<=now() then floor(extract(epoch from(l.ends_at-l.starts_at))/60)::integer else 0 end
$$;
-- The plain text is authoritative. Rich documents must reproduce it exactly.
create function public.validate_rich_document(d jsonb, plain text) returns void language plpgsql immutable set search_path='' as $$
declare p jsonb;r jsonb;k text;txt text:='';first_p boolean:=true;begin
 if jsonb_typeof(d) is distinct from 'object' or d->'version' is distinct from '1'::jsonb or jsonb_typeof(d->'paragraphs') is distinct from 'array' then raise exception 'Định dạng không hợp lệ.';end if;
 if (d-array['version','paragraphs'])<>'{}' or jsonb_array_length(d->'paragraphs')=0 or octet_length(d::text)>2000000 then raise exception 'Định dạng không hợp lệ.';end if;
 for p in select value from jsonb_array_elements(d->'paragraphs') loop
 if jsonb_typeof(p) is distinct from 'array' then raise exception 'Đoạn văn không hợp lệ.';end if;
 if not first_p then txt=txt||E'\n';end if;first_p=false;
 for r in select value from jsonb_array_elements(p) loop
 if jsonb_typeof(r) is distinct from 'object' or jsonb_typeof(r->'text') is distinct from 'string' then raise exception 'Nội dung định dạng không hợp lệ.';end if;
 for k in select jsonb_object_keys(r) loop
 if k not in ('text','bold','italic','underline','href') or (k in ('bold','italic','underline') and jsonb_typeof(r->k)<>'boolean') then raise exception 'Kiểu định dạng không hợp lệ.';end if;
 end loop;
 if r ? 'href' and (jsonb_typeof(r->'href')<>'string' or r->>'href' !~* '^(https?://[^[:space:]]+|mailto:[^[:space:]]+)$' or r->>'href' ~ '[[:cntrl:]]') then raise exception 'Liên kết không hợp lệ.';end if;
 txt=txt||(r->>'text');end loop;end loop;
 if txt is distinct from plain then raise exception 'Định dạng không khớp nội dung văn bản.';end if;
end$$;
-- A text-only update invalidates formatting of that field, while retaining other fields.
create function public.validate_rich_formats() returns trigger language plpgsql set search_path='' as $$
declare k text;allowed text[];row_data jsonb;old_data jsonb;begin
 row_data=to_jsonb(new);if tg_op='UPDATE' then old_data=to_jsonb(old);end if;
 allowed=case tg_table_name when 'lessons' then array['note','report_content'] when 'consultation_reports' then array['participants','general','theory','practice','gratitude'] else array['content'] end;
 if jsonb_typeof(new.formats) is distinct from 'object' then raise exception 'Định dạng không hợp lệ.';end if;
 for k in select jsonb_object_keys(new.formats) loop
 if not k=any(allowed) then raise exception 'Trường định dạng không hợp lệ.';end if;
 if tg_op='UPDATE' and row_data->k is distinct from old_data->k and new.formats->k is not distinct from old.formats->k then new.formats=new.formats-k;
 else if length(row_data->>k)>20000 then raise exception 'Nội dung quá dài.';end if;perform public.validate_rich_document(new.formats->k,row_data->>k);end if;
 end loop;
 return new;
end$$;


alter table public.lessons add column formats jsonb not null default '{}'::jsonb;
create trigger zz_rich_formats before insert or update on public.lessons for each row execute function public.validate_rich_formats();

alter table public.consultation_reports add column formats jsonb not null default '{}'::jsonb;
create trigger zz_rich_formats before insert or update on public.consultation_reports for each row execute function public.validate_rich_formats();

alter table public.lesson_work_reports add column formats jsonb not null default '{}'::jsonb;
create trigger zz_rich_formats before insert or update on public.lesson_work_reports for each row execute function public.validate_rich_formats();

alter table public.student_weekly_notes add column formats jsonb not null default '{}'::jsonb;
create trigger zz_rich_formats before insert or update on public.student_weekly_notes for each row execute function public.validate_rich_formats();

alter table public.teacher_weekly add column formats jsonb not null default '{}'::jsonb;
create trigger zz_rich_formats before insert or update on public.teacher_weekly for each row execute function public.validate_rich_formats();

create or replace function public.employee_create_work(p_records jsonb) returns void language plpgsql security definer set search_path='' as $$
declare eid uuid;r jsonb;k text;l public.lessons;batch_series uuid:=gen_random_uuid();begin
 perform pg_advisory_xact_lock(742031);eid=public.current_employee();
 if eid is null then raise exception 'Không có quyền nhân sự.' using errcode='42501';end if;
 if jsonb_typeof(p_records) is distinct from 'array' or jsonb_array_length(p_records) not between 1 and 370 then raise exception 'Danh sách giờ làm không hợp lệ.';end if;
 for r in select value from jsonb_array_elements(p_records) loop
  for k in select jsonb_object_keys(r) loop if k not in ('id','version','employee_id','student_id','starts_at','ends_at','mode','location','location_id','meeting_url','content','work_kind','work_group','all_day','auto_recorded','status','actual_minutes','reason','note','series_id','support_employee_ids','primary_pending','report_content','report_status','report_submitted_at','report_submitted_by','teacher_ids','bm','participant_roles','formats') then raise exception 'Trường không hợp lệ.' using errcode='42501';end if;end loop;
  l=jsonb_populate_record(null::public.lessons,r);
  if coalesce(l.formats,'{}'::jsonb)-'note'<>'{}'::jsonb then raise exception 'Chỉ được định dạng ghi chú.';end if;
  if l.employee_id is distinct from eid then raise exception 'Chỉ được tạo giờ làm cho chính mình.' using errcode='42501';end if;
  if l.work_kind is distinct from 'report' then raise exception 'Nhân sự chỉ được tự tạo giờ làm loại Khác.' using errcode='42501';end if;
  if l.version is distinct from 0 or coalesce(l.all_day,false) or coalesce(l.status,'scheduled')<>'scheduled' or coalesce(l.actual_minutes,0)<>0 or coalesce(l.reason,'')<>'' then raise exception 'Giờ làm mới phải ở trạng thái đã lên lịch, chưa tính giờ.' using errcode='42501';end if;
  if cardinality(coalesce(l.support_employee_ids,'{}'))>0 or coalesce(l.primary_pending,false) or coalesce(l.report_content,'')<>'' or coalesce(l.report_status,'draft')<>'draft' or l.report_submitted_at is not null or l.report_submitted_by is not null then raise exception 'Chỉ admin quản lý người tham gia và báo cáo được nộp qua thao tác riêng.' using errcode='42501';end if;
  insert into public.lessons(id,employee_id,student_id,starts_at,ends_at,mode,location,location_id,meeting_url,content,note,formats,work_kind,work_group,auto_recorded,status,actual_minutes,series_id,teacher_ids,bm,participant_roles)
  values(l.id,eid,l.student_id,l.starts_at,l.ends_at,coalesce(l.mode,'offline'),coalesce(nullif(l.location,''),'—'),l.location_id,coalesce(l.meeting_url,''),coalesce(l.content,''),coalesce(l.note,''),coalesce(l.formats,'{}'::jsonb),l.work_kind,null,false,'scheduled',0,case when jsonb_array_length(p_records)>1 then batch_series else null end,coalesce(l.teacher_ids,'{}'),coalesce(l.bm,false),coalesce(l.participant_roles,'{}'::jsonb));
 end loop;
end$$;

create or replace function public.save_role_report(p_lesson uuid,p_role text,p_employee uuid,p_version integer,p_action text,p_content jsonb) returns void language plpgsql security definer set search_path='' as $$
declare l public.lessons;v integer;k text;begin
 perform pg_advisory_xact_lock(742031);
 select * into l from public.lessons where id=p_lesson for update;
 if l.id is null or not coalesce(public.can_edit_role_report(l,p_employee,p_role),false) then raise exception 'Không có quyền cập nhật báo cáo này.' using errcode='42501';end if;
 if p_action is null or p_action not in ('draft','submit') or jsonb_typeof(p_content) is distinct from 'object' then raise exception 'Dữ liệu báo cáo không hợp lệ.';end if;
 for k in select jsonb_object_keys(p_content) loop
  if k='formats' then continue;end if;
  if not(k=any(case when p_role='consultation' then array['participants','general','theory','practice','gratitude'] else array['content'] end)) or jsonb_typeof(p_content->k)<>'string' or length(p_content->>k)>20000 then raise exception 'Trường báo cáo không hợp lệ.';end if;
 end loop;
 if p_action='submit' and p_role='consultation' and not (
  btrim(coalesce(p_content->>'participants',''),E' \t\n\r')<>'' or btrim(coalesce(p_content->>'general',''),E' \t\n\r')<>'' or
  btrim(coalesce(p_content->>'theory',''),E' \t\n\r')<>'' or btrim(coalesce(p_content->>'practice',''),E' \t\n\r')<>'' or
  btrim(coalesce(p_content->>'gratitude',''),E' \t\n\r')<>''
 ) then raise exception 'Điền ít nhất một trong năm trường trước khi nộp báo cáo.';
 elsif p_action='submit' and p_role='therapy' and btrim(coalesce(p_content->>'content',''),E' \t\n\r')='' then
  raise exception 'Nhập nội dung trước khi nộp báo cáo.';
 end if;
 if p_role='consultation' then select version into v from public.consultation_reports where lesson_id=p_lesson for update;
 else select version into v from public.lesson_work_reports where lesson_id=p_lesson and employee_id=p_employee and role=p_role for update;end if;
 if p_version is null or p_version<0 or coalesce(v,0)<>p_version then raise exception 'Dữ liệu đã thay đổi. Tải lại để đối chiếu.' using errcode='40001';end if;
 if p_role='consultation' then
  insert into public.consultation_reports(student_id,lesson_id,participants,general,theory,practice,gratitude,formats,status,submitted_at,submitted_by,updated_by)
  values(l.student_id,l.id,coalesce(p_content->>'participants',''),coalesce(p_content->>'general',''),coalesce(p_content->>'theory',''),coalesce(p_content->>'practice',''),coalesce(p_content->>'gratitude',''),coalesce(p_content->'formats','{}'::jsonb),case when p_action='submit' then 'submitted' else 'draft' end,case when p_action='submit' then now() end,case when p_action='submit' then auth.uid() end,auth.uid())
  on conflict(lesson_id) do update set participants=excluded.participants,general=excluded.general,theory=excluded.theory,practice=excluded.practice,gratitude=excluded.gratitude,formats=coalesce(p_content->'formats',public.consultation_reports.formats),status=excluded.status,submitted_at=excluded.submitted_at,submitted_by=excluded.submitted_by,updated_by=auth.uid(),updated_at=now();
 else
  insert into public.lesson_work_reports(lesson_id,employee_id,role,content,formats,status,submitted_at,submitted_by,updated_by)
  values(l.id,p_employee,p_role,coalesce(p_content->>'content',''),coalesce(p_content->'formats','{}'::jsonb),case when p_action='submit' then 'submitted' else 'draft' end,case when p_action='submit' then now() end,case when p_action='submit' then auth.uid() end,auth.uid())
  on conflict(lesson_id,employee_id,role) do update set content=excluded.content,formats=coalesce(p_content->'formats',public.lesson_work_reports.formats),status=excluded.status,submitted_at=excluded.submitted_at,submitted_by=excluded.submitted_by,updated_by=auth.uid(),updated_at=now();
 end if;
 update public.lessons set report_content='' where id=l.id;
end$$;

create or replace function public.save_student_report(p_kind text,p_record jsonb) returns void language plpgsql security definer set search_path='' as $$
declare sid uuid;wk date;expected integer;current_version integer;k text;begin
 if p_kind='consultation' then
 if not exists(select 1 from public.lessons where id=(p_record->>'lesson_id')::uuid and student_id=(p_record->>'student_id')::uuid) then raise exception 'Hồ sơ không khớp buổi.';end if;
 perform public.save_role_report((p_record->>'lesson_id')::uuid,'consultation',null,(p_record->>'version')::integer,'submit',p_record-array['student_id','lesson_id','version']);return;end if;
 perform pg_advisory_xact_lock(742031);
 if p_kind is distinct from 'note' or jsonb_typeof(p_record) is distinct from 'object' then raise exception 'Dữ liệu không hợp lệ.';end if;
 for k in select jsonb_object_keys(p_record) loop
 if k='formats' then continue;end if;
 if k not in ('student_id','week_start','version','content') or (k<>'version' and (jsonb_typeof(p_record->k)<>'string' or length(p_record->>k)>20000)) then raise exception 'Trường không hợp lệ.';end if;end loop;
 sid=(p_record->>'student_id')::uuid;wk=(p_record->>'week_start')::date;expected=(p_record->>'version')::integer;
 if not(public.is_admin() or public.employee_assigned(sid)) then raise exception 'Không có quyền cập nhật.' using errcode='42501';end if;
 if not exists(select 1 from public.students where id=sid and active) then raise exception 'Học sinh đã ngừng hoạt động.';end if;
 if expected is null or expected<0 then raise exception 'Thiếu phiên bản.';end if;
 select version into current_version from public.student_weekly_notes where student_id=sid and week_start=wk for update;
 if coalesce(current_version,0)<>expected then raise exception 'Dữ liệu đã thay đổi. Tải lại để đối chiếu.' using errcode='40001';end if;
 insert into public.student_weekly_notes(student_id,week_start,content,formats,updated_by) values(sid,wk,p_record->>'content',coalesce(p_record->'formats','{}'::jsonb),auth.uid())
 on conflict(student_id,week_start) do update set content=excluded.content,formats=coalesce(p_record->'formats',public.student_weekly_notes.formats),updated_by=auth.uid(),updated_at=now();
end$$;

drop function public.save_teacher_weekly_note(uuid,date,integer,text);

create or replace function public.save_teacher_weekly_note(p_teacher uuid,p_week date,p_version integer,p_content text,p_formats jsonb default null) returns void
language plpgsql security definer set search_path='' as $$
declare v integer;begin
 perform pg_advisory_xact_lock(742031);
 if not coalesce(public.can_access_teacher(p_teacher),false) then raise exception 'Không có quyền cập nhật lưu ý giáo viên.' using errcode='42501';end if;
 if p_week is null or extract(isodow from p_week)<>1 or p_content is null or length(p_content)>20000 then raise exception 'Lưu ý tuần không hợp lệ.';end if;
 select version into v from public.teacher_weekly where teacher_id=p_teacher and week_start=p_week for update;
 if p_version is null or p_version<0 or coalesce(v,0)<>p_version then raise exception 'Lưu ý đã thay đổi. Tải lại để đối chiếu.' using errcode='40001';end if;
 insert into public.teacher_weekly(teacher_id,week_start,content,formats,updated_by) values(p_teacher,p_week,p_content,coalesce(p_formats,'{}'::jsonb),auth.uid())
 on conflict(teacher_id,week_start) do update set content=excluded.content,formats=coalesce(p_formats,public.teacher_weekly.formats),updated_by=auth.uid(),updated_at=now();
end$$;

create or replace function public.teacher_weekly_note(p_teacher uuid,p_week date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare w public.teacher_weekly;begin
 if not(public.is_admin() or public.current_employee() is not null) then raise exception 'Không có quyền xem hồ sơ nội bộ.' using errcode='42501';end if;
 if not exists(select 1 from public.teachers where id=p_teacher and active) then raise exception 'Hồ sơ giáo viên không còn hoạt động.';end if;
 select * into w from public.teacher_weekly where teacher_id=p_teacher and week_start=p_week;
 return jsonb_build_object('content',coalesce(w.content,''),'formats',coalesce(w.formats,'{}'::jsonb),'version',coalesce(w.version,0),'can_edit',public.can_access_teacher(p_teacher));
end$$;

create or replace function public.lesson_reports(p_lesson uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;l public.lessons;wk date;notes jsonb;begin
 result=public.lesson_reports_before_weekly(p_lesson);
 select * into l from public.lessons where id=p_lesson;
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

create or replace function public.save_consultation_bundle(p_lesson uuid,p_lesson_version integer,p_version integer,p_action text,p_content jsonb,p_notes jsonb) returns void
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
 if k not in ('kind','id','version','content','formats') then raise exception 'Trường lưu ý không hợp lệ.';end if;end loop;
 if jsonb_typeof(n->'content') is distinct from 'string' or length(n->>'content')>20000 then raise exception 'Nội dung lưu ý không hợp lệ.';end if;
 if n->>'kind'='student' and (n->>'id')::uuid=l.student_id then
 perform public.save_student_report('note',jsonb_build_object('student_id',l.student_id,'week_start',wk,'version',n->'version','content',n->>'content','formats',coalesce(n->'formats','{}'::jsonb)));
 elsif n->>'kind'='teacher' and (n->>'id')::uuid=any(l.teacher_ids) then
 perform public.save_teacher_weekly_note((n->>'id')::uuid,wk,(n->>'version')::integer,n->>'content',coalesce(n->'formats','{}'::jsonb));
 else raise exception 'Hồ sơ không thuộc buổi tư vấn.' using errcode='42501';end if;
 end loop;
 perform public.save_role_report(p_lesson,'consultation',null,p_version,p_action,p_content);
end$$;

drop function public.update_my_work(uuid,integer,text,text);

create or replace function public.update_my_work(p_id uuid,p_version integer,p_action text,p_content text default '',p_formats jsonb default null) returns void language plpgsql security definer set search_path='' as $$
declare l public.lessons;eid uuid;begin
 perform pg_advisory_xact_lock(742031);
 select * into l from public.lessons where id=p_id for update;
 if l.id is null or l.version is distinct from p_version then raise exception 'Dữ liệu đã thay đổi. Tải lại trước khi cập nhật.' using errcode='40001';end if;
 eid=public.current_employee();
 if not public.is_admin() and l.work_kind='meeting' and cardinality(l.support_employee_ids)>0 then raise exception 'Chỉ admin được cập nhật Họp nhiều người.' using errcode='42501';end if;
 if not public.is_admin() and (eid is null or not (eid=any(array_prepend(l.employee_id,l.support_employee_ids))) or l.primary_pending) then raise exception 'Chỉ nhân sự tham gia được cập nhật.' using errcode='42501';end if;
 if p_action='complete' then
  if l.status<>'scheduled' or l.work_kind in ('leave','report') or l.primary_pending then raise exception 'Lịch không thể xác nhận hoàn thành.';end if;
  if not public.is_admin() and l.work_kind='consultation_therapy' and cardinality(l.support_employee_ids)>0 then
   insert into public.lesson_completion_confirmations(lesson_id,employee_id,confirmed_by)
   values(p_id,eid,auth.uid()) on conflict(lesson_id,employee_id) do nothing;
   if not exists(
    select 1 from unnest(array_prepend(l.employee_id,l.support_employee_ids)) participant(employee_id)
    where not exists(select 1 from public.lesson_completion_confirmations c where c.lesson_id=p_id and c.employee_id=participant.employee_id)
   ) then
    update public.lessons set status='completed',actual_minutes=extract(epoch from(ends_at-starts_at))::integer/60 where id=p_id;
   end if;
  else
   update public.lessons set status='completed',actual_minutes=extract(epoch from(ends_at-starts_at))::integer/60 where id=p_id;
  end if;
 elsif p_action='cancel' then
   if l.status<>'scheduled' or l.work_kind='leave' or l.primary_pending then raise exception 'Lịch không thể hủy.';end if;
  if not public.is_admin() and (l.work_kind not in ('consultation','therapy','consultation_therapy') or cardinality(l.support_employee_ids)>0) then
   raise exception 'Chỉ được hủy lịch Tư vấn hoặc Trị liệu có một nhân sự tham gia.' using errcode='42501';
  end if;
  if p_content is null or length(btrim(p_content))=0 or length(btrim(p_content))>2000 then raise exception 'Nhập lý do hủy (tối đa 2000 ký tự).';end if;
  update public.lessons set status='cancelled',actual_minutes=0,reason=btrim(p_content) where id=p_id;
 elsif p_action in ('draft','submit') then
  if p_formats-'report_content'<>'{}'::jsonb then raise exception 'Trường định dạng không hợp lệ.';end if;
  if l.work_kind in ('consultation','therapy','consultation_therapy') then raise exception 'Sử dụng báo cáo theo vai trò.';end if;
  if l.status='cancelled' or l.work_kind in ('leave','report') then raise exception 'Lịch này không cần báo cáo.';end if;
  update public.lessons set report_content=coalesce(p_content,''),formats=case when p_formats is null then formats else (formats-'report_content')||p_formats end,report_status=case when p_action='submit' then 'submitted' else 'draft' end where id=p_id;
 else raise exception 'Thao tác không hợp lệ.';end if;
end$$;

create or replace function public.delete_work(p_anchor uuid,p_scope text,p_snapshot jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare anchor public.lessons; actual jsonb; expected jsonb; checked_at timestamptz;begin
 if not public.is_admin() then raise exception 'Chỉ admin được xóa lịch.' using errcode='42501';end if;
 perform pg_advisory_xact_lock(742031);
 if p_scope is null or p_scope not in ('one','future') or jsonb_typeof(p_snapshot) is distinct from 'array' then raise exception 'Phạm vi xóa không hợp lệ.';end if;
 select * into anchor from public.lessons where id=p_anchor for update;
 if anchor.id is null then raise exception 'Dữ liệu đã thay đổi. Vui lòng tải lại.' using errcode='40001';end if;
 if p_scope='future' and anchor.series_id is null then raise exception 'Lịch không thuộc chuỗi lặp.';end if;
 perform 1 from public.lessons l where (p_scope='one' and l.id=anchor.id) or
 (p_scope='future' and l.series_id=anchor.series_id and (anchor.work_kind in ('meeting','consultation_therapy') or l.employee_id=anchor.employee_id) and l.starts_at>=anchor.starts_at) order by l.id for update;
 checked_at=clock_timestamp();
 select jsonb_agg(jsonb_build_object('id',l.id,'version',l.version,'deletable',
  public.work_status(l)<>'completed' and public.work_minutes(l)=0 and l.actual_minutes=0) order by l.id)
 into actual from public.lessons l where (p_scope='one' and l.id=anchor.id) or
 (p_scope='future' and l.series_id=anchor.series_id and (anchor.work_kind in ('meeting','consultation_therapy') or l.employee_id=anchor.employee_id) and l.starts_at>=anchor.starts_at);
 select jsonb_agg(value order by (value->>'id')::uuid) into expected from jsonb_array_elements(p_snapshot);
 if actual is distinct from expected then raise exception 'Lịch hoặc giờ đã tính đã thay đổi. Vui lòng tải lại trước khi xóa.' using errcode='40001';end if;
 if not exists(select 1 from jsonb_array_elements(actual) x where (x->>'deletable')::boolean) then raise exception 'Không có lịch đủ điều kiện xóa.';end if;
 delete from public.lessons where id in (select (x->>'id')::uuid from jsonb_array_elements(actual) x where (x->>'deletable')::boolean);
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
 'lessons',coalesce((select jsonb_agg((case when staff then to_jsonb(l) else to_jsonb(l)-array['report_content','report_summary','report_submitted_at','report_submitted_by','formats']||jsonb_build_object('formats',l.formats-'report_content') end)||jsonb_build_object('status',public.work_status(l),'actual_minutes',public.work_minutes(l)) order by l.starts_at desc) from public.lessons l where l.student_id=p_student),'[]'),
 'work_reports',case when staff then coalesce((select jsonb_agg(to_jsonb(w)) from public.lesson_work_reports w join public.lessons l on l.id=w.lesson_id where l.student_id=p_student),'[]') else '[]'::jsonb end,
 'notes',coalesce((select jsonb_agg(to_jsonb(n) order by week_start desc) from public.student_weekly_notes n where student_id=p_student),'[]'),
 'reports',coalesce((select jsonb_agg(to_jsonb(r) order by updated_at desc) from public.consultation_reports r where student_id=p_student),'[]'),
 'assessments',coalesce((select jsonb_agg(to_jsonb(a) order by submitted_at desc,id) from public.student_assessments a where student_id=p_student),'[]'),
 'legacy',public.family_weekly(p_student),
 'authors',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name)) from public.profiles p where p.id in (select updated_by from public.student_weekly_notes where student_id=p_student union select updated_by from public.consultation_reports where student_id=p_student union select submitted_by from public.student_assessments where student_id=p_student)),'[]')
 );end$$;

revoke all on function public.validate_rich_document(jsonb,text),public.validate_rich_formats(),public.save_teacher_weekly_note(uuid,date,integer,text,jsonb),public.update_my_work(uuid,integer,text,text,jsonb) from public,anon;
grant execute on function public.save_teacher_weekly_note(uuid,date,integer,text,jsonb),public.update_my_work(uuid,integer,text,text,jsonb) to authenticated;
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

create or replace function public.report_schema_version() returns integer language sql immutable set search_path='' as $$select 22$$;
notify pgrst,'reload schema';
commit;
