-- Apply after 024. Preserve existing RPC signatures and grants.
begin;
select pg_advisory_xact_lock(742031);

create or replace function public.delete_work(p_anchor uuid,p_scope text,p_snapshot jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare anchor public.lessons; actual jsonb; expected jsonb;begin
 if not public.is_admin() then raise exception 'Chỉ admin được xóa lịch.' using errcode='42501';end if;
 perform pg_advisory_xact_lock(742031);
 if p_scope is null or p_scope not in ('one','future') or jsonb_typeof(p_snapshot) is distinct from 'array' then raise exception 'Phạm vi xóa không hợp lệ.';end if;
 select * into anchor from public.lessons where id=p_anchor for update;
 if anchor.id is null then raise exception 'Dữ liệu đã thay đổi. Vui lòng tải lại.' using errcode='40001';end if;
 if p_scope='future' and anchor.series_id is null then raise exception 'Lịch không thuộc chuỗi lặp.';end if;
 perform 1 from public.lessons l where (p_scope='one' and l.id=anchor.id) or
 (p_scope='future' and l.series_id=anchor.series_id and (anchor.work_kind in ('meeting','consultation_therapy') or l.employee_id=anchor.employee_id) and l.starts_at>=anchor.starts_at) order by l.id for update;
 if p_scope='future' and (public.work_status(anchor)='completed' or anchor.actual_minutes>0) then
  raise exception 'Chỉ được xóa từng lịch đã hoàn thành.';
 end if;
 select jsonb_agg(jsonb_build_object('id',l.id,'version',l.version,'deletable',
  p_scope='one' or (public.work_status(l)<>'completed' and public.work_minutes(l)=0 and l.actual_minutes=0))
  || case when p_scope='one' and (public.work_status(l)='completed' or l.actual_minutes>0)
     then jsonb_build_object('minutes',public.work_minutes(l)) else '{}'::jsonb end order by l.id)
 into actual from public.lessons l where (p_scope='one' and l.id=anchor.id) or
 (p_scope='future' and l.series_id=anchor.series_id and (anchor.work_kind in ('meeting','consultation_therapy') or l.employee_id=anchor.employee_id) and l.starts_at>=anchor.starts_at);
 select jsonb_agg(value order by (value->>'id')::uuid) into expected from jsonb_array_elements(p_snapshot);
 if actual is distinct from expected then raise exception 'Lịch hoặc giờ đã tính đã thay đổi. Vui lòng tải lại trước khi xóa.' using errcode='40001';end if;
 if not exists(select 1 from jsonb_array_elements(actual) x where (x->>'deletable')::boolean) then raise exception 'Không có lịch đủ điều kiện xóa.';end if;
 if p_scope='one' then
  delete from public.lesson_work_reports where lesson_id=p_anchor;
  delete from public.consultation_reports where lesson_id=p_anchor;
 end if;
 delete from public.lessons where id in (select (x->>'id')::uuid from jsonb_array_elements(actual) x where (x->>'deletable')::boolean);
end$$;

create or replace function public.role_report_summary() returns trigger language plpgsql security definer set search_path='' as $$
declare r public.consultation_reports;done boolean;summary text; departing uuid[]; arriving uuid[];begin
 if tg_op='UPDATE' and new.status='completed' and public.work_status(old)='completed'
 and new.ends_at-new.starts_at <> old.ends_at-old.starts_at and public.is_admin() then
  new.actual_minutes=round(extract(epoch from(new.ends_at-new.starts_at))/60)::integer;
 end if;
 if tg_op='UPDATE' and (old.work_kind is distinct from new.work_kind or old.student_id is distinct from new.student_id or old.teacher_ids is distinct from new.teacher_ids or old.employee_id is distinct from new.employee_id or old.support_employee_ids is distinct from new.support_employee_ids or old.participant_roles is distinct from new.participant_roles)
 and (exists(select 1 from public.consultation_reports where lesson_id=old.id) or exists(select 1 from public.lesson_work_reports where lesson_id=old.id)) then
  if not coalesce(public.is_admin(),false) or old.status<>'completed' or new.status<>'completed'
   or old.work_kind is distinct from new.work_kind or old.student_id is distinct from new.student_id
   or old.teacher_ids is distinct from new.teacher_ids then
   raise exception 'Buổi đã có báo cáo, không thể đổi hồ sơ hoặc loại buổi.';
  end if;
  -- Keep each therapy report attached to its slot. Never guess between multiple replacements.
  if old.work_kind='therapy' then
   update public.lesson_work_reports set employee_id=new.employee_id
    where lesson_id=old.id and employee_id=old.employee_id and old.employee_id<>new.employee_id;
  elsif old.work_kind='consultation_therapy' then
   select array_agg(key::uuid) into departing from jsonb_each_text(old.participant_roles)
    where value='therapy' and new.participant_roles->>key is distinct from 'therapy';
   select array_agg(key::uuid) into arriving from jsonb_each_text(new.participant_roles)
    where value='therapy' and old.participant_roles->>key is distinct from 'therapy';
   if exists(select 1 from public.lesson_work_reports where lesson_id=old.id and employee_id=any(departing)) then
    if cardinality(departing)<>1 or cardinality(arriving) is distinct from 1 then
     raise exception 'Hãy thay từng nhân sự trị liệu để giữ đúng báo cáo.';
    end if;
    update public.lesson_work_reports set employee_id=arriving[1]
     where lesson_id=old.id and employee_id=departing[1];
   end if;
  end if;
 end if;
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

create or replace function public.save_bundle(changes jsonb,removed jsonb default '[]'::jsonb) returns void language plpgsql security definer set search_path='' as $$
declare item jsonb;r jsonb;t text;k text;cols text;vals text;sets text;n integer;expected integer;oldrow jsonb;begin
 if not public.is_admin() then raise exception 'Không có quyền quản trị.' using errcode='42501';end if;
 -- Serialize related changes, preventing last-admin and cross-table write skew.
 perform pg_advisory_xact_lock(742031);
 -- Reject stale series edits even when an Other session finished without a version change.
 if (select count(*) from jsonb_array_elements(changes) c where c->>'table'='lessons')>1
 and exists(select 1 from jsonb_array_elements(changes) c
   join public.lessons l on l.id=(c->'record'->>'id')::uuid
   where c->>'table'='lessons' and (public.work_status(l)='completed' or l.actual_minutes>0)) then
  raise exception 'Chỉ được sửa từng lịch đã hoàn thành. Vui lòng tải lại.';
 end if;
 for item in select value from jsonb_array_elements(removed) loop
 t=item->>'table';r=item->'record';
 if t not in ('assignments','families') then raise exception 'Không hỗ trợ xóa hồ sơ; hãy ngừng hoạt động hoặc hủy buổi.';end if;
 execute format('delete from public.%I where id=$1 and version=$2',t) using (r->>'id')::uuid,(r->>'version')::integer;get diagnostics n=row_count;if n<>1 then raise exception 'Dữ liệu đã thay đổi. Vui lòng tải lại.';end if;
 end loop;
 for item in select value from jsonb_array_elements(changes) loop
 t=item->>'table';r=item->'record';
 if t not in ('employees','students','parents','assignments','families','lessons','goals','weekly','profiles','teachers','teacher_goals','teacher_weekly') then raise exception 'Loại dữ liệu không hợp lệ.';end if;
 expected=coalesce((r->>'version')::integer,0);
 execute format('select to_jsonb(x) from public.%I x where id=$1 for update',t) into oldrow using (r->>'id')::uuid;
 if t in ('students','teachers') and oldrow->>'deleted_at' is not null then raise exception 'Hồ sơ đã xóa không thể sửa.';end if;
 if oldrow is null and t='profiles' then raise exception 'Tài khoản chỉ được tạo qua xác thực lời mời.';end if;
 if t='profiles' and (r->>'email' is distinct from oldrow->>'email') then raise exception 'Không được đổi email xác thực.';end if;
 if t in ('weekly','teacher_weekly') then r=r||jsonb_build_object('updated_at',now(),'updated_by',auth.uid());end if;
 cols='';vals='';sets='';
 for k in select jsonb_object_keys(r) loop
 if k='version' then continue;end if;
 if not exists(select 1 from information_schema.columns where table_schema='public' and table_name=t and column_name=k) then raise exception 'Trường không hợp lệ.';end if;
 cols=cols||case when cols='' then '' else ',' end||format('%I',k);
 vals=vals||case when vals='' then '' else ',' end||format('(jsonb_populate_record(null::public.%I,$1)).%I',t,k);
 if k<>'id' then sets=sets||case when sets='' then '' else ',' end||format('%I=(jsonb_populate_record(null::public.%I,$1)).%I',k,t,k);end if;
 end loop;
 if oldrow is null then
 if expected<>0 then raise exception 'Không tìm thấy bản ghi. Vui lòng tải lại.';end if;
 execute format('insert into public.%I (%s) select %s',t,cols,vals) using r;
 else
 if (oldrow->>'version')::integer<>expected then raise exception 'Dữ liệu đã thay đổi. Vui lòng tải lại trước khi lưu.';end if;
 execute format('update public.%I set %s where id=$2',t,sets) using r,(r->>'id')::uuid;
 end if;
 end loop;
 if not exists(select 1 from public.profiles where active and role='admin') then raise exception 'Phải giữ ít nhất một admin đang hoạt động.';end if;
end$$;

create or replace function public.report_schema_version() returns integer language sql immutable set search_path='' as $$select 25$$;
commit;
