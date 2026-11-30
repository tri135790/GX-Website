-- Allow staff to administer assessments on behalf of a family without
-- attributing the result to an arbitrary parent account.
begin;
select pg_advisory_xact_lock(742031);

alter table public.student_assessments alter column parent_id drop not null;

create or replace function public.submit_student_assessment(
 p_id uuid,p_student uuid,p_kind text,p_form_version integer,p_answers jsonb
) returns public.student_assessments
language plpgsql security definer set search_path='' as $$
declare
 result public.student_assessments;
 counts integer[];
 scores integer[]:=array[0,0,0,0];
 i integer;
 j integer;
 pos integer:=0;
 choice integer;
 value integer;
 submitter_parent uuid;
begin
 perform pg_advisory_xact_lock(742031);

 if not (
  public.is_admin()
  or (public.current_parent() is not null and public.parent_linked(p_student))
  or (
   public.current_employee() is not null
   and exists(
    select 1 from public.assignments a
    where a.student_id=p_student
      and a.employee_id=public.current_employee()
      and a.responsibility='primary'
   )
  )
 ) then
  raise exception 'Không có quyền nộp bài.' using errcode='42501';
 end if;

 if not exists(select 1 from public.students where id=p_student and active) then
  raise exception 'Học sinh đã ngừng hoạt động.' using errcode='42501';
 end if;

 select * into result from public.student_assessments where id=p_id;
 if found then
  if result.submitted_by=auth.uid()
    and result.student_id=p_student
    and result.kind=p_kind
    and result.form_version=p_form_version
    and result.answers=p_answers then
   return result;
  end if;
  raise exception 'Mã lần nộp đã được sử dụng.';
 end if;

 if p_id is null
   or p_kind is null
   or p_kind not in ('atec','stress')
   or p_form_version is distinct from 1
   or jsonb_typeof(p_answers) is distinct from 'array' then
  raise exception 'Bài đánh giá không hợp lệ.';
 end if;

 counts=case when p_kind='atec' then array[14,20,18,25] else array[7,16,4,3] end;
 if jsonb_array_length(p_answers)<>(case when p_kind='atec' then 77 else 30 end) then
  raise exception 'Cần trả lời đủ số câu.';
 end if;

 for i in 1..4 loop
  for j in 1..counts[i] loop
   if jsonb_typeof(p_answers->pos)<>'number' or (p_answers->>pos)!~'^[0-9]+$' then
    raise exception 'Lựa chọn không hợp lệ.';
   end if;
   choice=(p_answers->>pos)::integer;
   if choice<0 or choice>(case when p_kind='stress' then 4 when i=4 then 3 else 2 end) then
    raise exception 'Lựa chọn không hợp lệ.';
   end if;
   value=case when p_kind='stress' then choice+1 when i in (1,3) then 2-choice else choice end;
   scores[i]=scores[i]+value;
   pos=pos+1;
  end loop;
 end loop;

 submitter_parent=public.current_parent();
 insert into public.student_assessments(
  id,student_id,kind,form_version,parent_id,submitted_by,answers,section_scores,total_score
 )
 values(
  p_id,p_student,p_kind,1,submitter_parent,auth.uid(),p_answers,scores,
  scores[1]+scores[2]+scores[3]+scores[4]
 ) returning * into result;
 return result;
end
$$;

revoke all on function public.submit_student_assessment(uuid,uuid,text,integer,jsonb) from public,anon;
grant execute on function public.submit_student_assessment(uuid,uuid,text,integer,jsonb) to authenticated;

notify pgrst,'reload schema';
commit;
