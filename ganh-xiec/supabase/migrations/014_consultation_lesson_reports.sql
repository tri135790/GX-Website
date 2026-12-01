create or replace function public.save_lesson_consultation_report(p_id uuid,p_action text,p_participants text default '',p_general text default '',p_theory text default '',p_practice text default '',p_gratitude text default '') returns void language plpgsql security definer set search_path='' as $$
declare l public.lessons; sid uuid;
begin
 perform pg_advisory_xact_lock(742032);
 select * into l from public.lessons where id=p_id for update;
 if l.id is null or not public.consultation_eligible(l) or l.status='cancelled' then raise exception 'Buổi tư vấn không hợp lệ.';end if;
 if not public.is_admin() and (public.current_employee() is null or l.employee_id<>public.current_employee()) then raise exception 'Chỉ nhân sự phụ trách được cập nhật báo cáo tư vấn.' using errcode='42501';end if;
 if p_action not in ('draft','submit') then raise exception 'Thao tác báo cáo không hợp lệ.';end if;
 if p_action='submit' and btrim(coalesce(p_general,''))='' then raise exception 'Nhập tình hình chung trước khi nộp báo cáo.';end if;
 sid=l.student_id;
 if sid is null or not exists(select 1 from public.students s where s.id=sid and s.active) then raise exception 'Hồ sơ học sinh không hợp lệ.';end if;
 insert into public.consultation_reports(student_id,lesson_id,participants,general,theory,practice,gratitude,updated_by)
 values(sid,p_id,coalesce(p_participants,''),coalesce(p_general,''),coalesce(p_theory,''),coalesce(p_practice,''),coalesce(p_gratitude,''),auth.uid())
 on conflict(lesson_id) do update set
  participants=excluded.participants,general=excluded.general,theory=excluded.theory,practice=excluded.practice,gratitude=excluded.gratitude,
  updated_by=auth.uid(),updated_at=now();
 update public.lessons set report_content=coalesce(p_general,''),report_status=case when p_action='submit' then 'submitted' else 'draft' end where id=p_id;
end$$;

revoke all on function public.save_lesson_consultation_report(uuid,text,text,text,text,text,text) from public,anon;
grant execute on function public.save_lesson_consultation_report(uuid,text,text,text,text,text,text) to authenticated;

create or replace function public.save_student_report(p_kind text,p_record jsonb) returns void language plpgsql security definer set search_path='' as $$
declare sid uuid; lid uuid; wk date; expected integer; current_version integer; k text; allowed text[];begin
 perform pg_advisory_xact_lock(742031);
 allowed=case p_kind when 'note' then array['student_id','week_start','version','content'] when 'consultation' then array['student_id','lesson_id','version','participants','general','theory','practice','gratitude'] end;
 if allowed is null or jsonb_typeof(p_record) is distinct from 'object' then raise exception 'Dữ liệu không hợp lệ.';end if;
 for k in select jsonb_object_keys(p_record) loop
 if not k=any(allowed) then raise exception 'Trường không hợp lệ: %',k;end if;
 if k not in ('version') and (jsonb_typeof(p_record->k)<>'string' or length(p_record->>k)>20000) then raise exception 'Nội dung không hợp lệ.';end if;
 end loop;
 sid=(p_record->>'student_id')::uuid;expected=(p_record->>'version')::integer;
 if not(public.is_admin() or public.employee_assigned(sid)) then raise exception 'Không có quyền cập nhật.' using errcode='42501';end if;
 if not exists(select 1 from public.students where id=sid and active) then raise exception 'Học sinh đã ngừng hoạt động.';end if;
 if expected is null or expected<0 then raise exception 'Thiếu phiên bản.';end if;
 if p_kind='note' then
 wk=(p_record->>'week_start')::date;
 select version into current_version from public.student_weekly_notes where student_id=sid and week_start=wk for update;
 else
 lid=(p_record->>'lesson_id')::uuid;
 if not exists(select 1 from public.lessons l where l.id=lid and l.student_id=sid and public.consultation_eligible(l) and l.status<>'cancelled') then raise exception 'Buổi tư vấn không hợp lệ.';end if;
 select version into current_version from public.consultation_reports where lesson_id=lid for update;
 end if;
 if coalesce(current_version,0)<>expected then raise exception 'Dữ liệu đã thay đổi. Tải lại để đối chiếu.' using errcode='40001';end if;
 if p_kind='note' then
 insert into public.student_weekly_notes(student_id,week_start,content,updated_by) values(sid,wk,p_record->>'content',auth.uid())
 on conflict(student_id,week_start) do update set content=excluded.content,updated_by=auth.uid(),updated_at=now();
 else
 insert into public.consultation_reports(student_id,lesson_id,participants,general,theory,practice,gratitude,updated_by)
 values(sid,lid,coalesce(p_record->>'participants',''),coalesce(p_record->>'general',''),coalesce(p_record->>'theory',''),coalesce(p_record->>'practice',''),coalesce(p_record->>'gratitude',''),auth.uid())
 on conflict(lesson_id) do update set participants=excluded.participants,general=excluded.general,theory=excluded.theory,practice=excluded.practice,gratitude=excluded.gratitude,updated_by=auth.uid(),updated_at=now();
 update public.lessons set report_content=coalesce(p_record->>'general',''),report_status='submitted' where id=lid;
 end if;
end$$;
