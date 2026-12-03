-- Consultation reports may be submitted with any one of their five fields.
begin;
select pg_advisory_xact_lock(742031);

alter table public.consultation_reports drop constraint consultation_content;
alter table public.consultation_reports add constraint consultation_content check(
 length(participants)<=20000 and length(general)<=20000 and length(theory)<=20000 and
 length(practice)<=20000 and length(gratitude)<=20000 and
 (status='draft' or btrim(participants)<>'' or btrim(general)<>'' or btrim(theory)<>'' or btrim(practice)<>'' or btrim(gratitude)<>'')
);

create or replace function public.save_role_report(p_lesson uuid,p_role text,p_employee uuid,p_version integer,p_action text,p_content jsonb) returns void language plpgsql security definer set search_path='' as $$
declare l public.lessons;v integer;k text;begin
 perform pg_advisory_xact_lock(742031);
 select * into l from public.lessons where id=p_lesson for update;
 if l.id is null or not coalesce(public.can_edit_role_report(l,p_employee,p_role),false) then raise exception 'Không có quyền cập nhật báo cáo này.' using errcode='42501';end if;
 if p_action is null or p_action not in ('draft','submit') or jsonb_typeof(p_content) is distinct from 'object' then raise exception 'Dữ liệu báo cáo không hợp lệ.';end if;
 for k in select jsonb_object_keys(p_content) loop
  if not(k=any(case when p_role='consultation' then array['participants','general','theory','practice','gratitude'] else array['content'] end)) or jsonb_typeof(p_content->k)<>'string' or length(p_content->>k)>20000 then raise exception 'Trường báo cáo không hợp lệ.';end if;
 end loop;
 if p_action='submit' and p_role='consultation' and not (
  btrim(coalesce(p_content->>'participants',''))<>'' or btrim(coalesce(p_content->>'general',''))<>'' or
  btrim(coalesce(p_content->>'theory',''))<>'' or btrim(coalesce(p_content->>'practice',''))<>'' or
  btrim(coalesce(p_content->>'gratitude',''))<>''
 ) then raise exception 'Điền ít nhất một trong năm trường trước khi nộp báo cáo.';
 elsif p_action='submit' and p_role='therapy' and btrim(coalesce(p_content->>'content',''))='' then
  raise exception 'Nhập nội dung trước khi nộp báo cáo.';
 end if;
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
  on conflict(lesson_id,employee_id,role) do update set content=excluded.content,status=excluded.status,submitted_at=excluded.submitted_at,submitted_by=excluded.submitted_by,updated_by=auth.uid(),updated_at=now();
 end if;
 update public.lessons set report_content='' where id=l.id;
end$$;

notify pgrst,'reload schema';
commit;
