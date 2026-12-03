-- Per-participant completion and scoped staff cancellation.
begin;
select pg_advisory_xact_lock(742031);

create table public.lesson_completion_confirmations (
 id uuid primary key default gen_random_uuid(),
 lesson_id uuid not null references public.lessons on delete cascade,
 employee_id uuid not null references public.employees,
 confirmed_by uuid not null references public.profiles,
 confirmed_at timestamptz not null default now(),
 unique(lesson_id,employee_id)
);
alter table public.lesson_completion_confirmations enable row level security;
revoke all on public.lesson_completion_confirmations from public,anon,authenticated;
create trigger audit after insert or update or delete on public.lesson_completion_confirmations for each row execute function public.record_change();

create function public.clear_stale_work_confirmations() returns trigger language plpgsql security definer set search_path='' as $$begin
 if old.employee_id is distinct from new.employee_id
 or old.support_employee_ids is distinct from new.support_employee_ids
 or old.participant_roles is distinct from new.participant_roles
 or (old.status is distinct from new.status and new.status='scheduled') then
  delete from public.lesson_completion_confirmations where lesson_id=new.id;
 end if;
 return new;
end$$;
create trigger clear_stale_work_confirmations after update of employee_id,support_employee_ids,participant_roles,status on public.lessons for each row execute function public.clear_stale_work_confirmations();

create function public.work_completion_status(p_lesson uuid) returns uuid[] language plpgsql stable security definer set search_path='' as $$
declare l public.lessons;eid uuid;begin
 select * into l from public.lessons where id=p_lesson;
 if l.id is null then raise exception 'Lịch không tồn tại.';end if;
 eid=public.current_employee();
 if not public.is_admin() and (eid is null or not (eid=any(array_prepend(l.employee_id,l.support_employee_ids)))) then
  raise exception 'Không có quyền xem trạng thái xác nhận.' using errcode='42501';
 end if;
 return (select coalesce(array_agg(c.employee_id order by c.employee_id),'{}'::uuid[]) from public.lesson_completion_confirmations c where c.lesson_id=p_lesson);
end$$;
revoke all on function public.work_completion_status(uuid) from public,anon;
grant execute on function public.work_completion_status(uuid) to authenticated;

create or replace function public.update_my_work(p_id uuid,p_version integer,p_action text,p_content text default '') returns void language plpgsql security definer set search_path='' as $$
declare l public.lessons;eid uuid;begin
 perform pg_advisory_xact_lock(742031);
 select * into l from public.lessons where id=p_id for update;
 if l.id is null or l.version is distinct from p_version then raise exception 'Dữ liệu đã thay đổi. Tải lại trước khi cập nhật.' using errcode='40001';end if;
 eid=public.current_employee();
 if not public.is_admin() and l.work_kind='meeting' and cardinality(l.support_employee_ids)>0 then raise exception 'Chỉ admin được cập nhật Họp nhiều người.' using errcode='42501';end if;
 if not public.is_admin() and (eid is null or not (eid=any(array_prepend(l.employee_id,l.support_employee_ids))) or l.primary_pending) then raise exception 'Chỉ nhân sự tham gia được cập nhật.' using errcode='42501';end if;
 if p_action='complete' then
  if l.status<>'scheduled' or l.work_kind='leave' or l.primary_pending then raise exception 'Lịch không thể xác nhận hoàn thành.';end if;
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
  if l.work_kind in ('consultation','therapy','consultation_therapy') then raise exception 'Sử dụng báo cáo theo vai trò.';end if;
  if l.status='cancelled' or l.work_kind='leave' then raise exception 'Lịch này không cần báo cáo.';end if;
  update public.lessons set report_content=coalesce(p_content,''),report_status=case when p_action='submit' then 'submitted' else 'draft' end where id=p_id;
 else raise exception 'Thao tác không hợp lệ.';end if;
end$$;

notify pgrst,'reload schema';
commit;
