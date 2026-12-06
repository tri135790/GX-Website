begin;
select pg_advisory_xact_lock(742031);
alter table public.lessons add column created_by uuid references public.profiles;

create function public.set_lesson_creator() returns trigger language plpgsql security definer set search_path='' as $$begin
 if tg_op='INSERT' then
  if new.created_by is not null then raise exception 'Người tạo lịch do hệ thống xác định.' using errcode='42501';end if;
  new.created_by=auth.uid();
 elsif new.created_by is distinct from old.created_by then
  raise exception 'Không được thay đổi người tạo lịch.' using errcode='42501';
 end if;
 return new;
end$$;
revoke all on function public.set_lesson_creator() from public,anon,authenticated;
create trigger lesson_creator before insert or update on public.lessons for each row execute function public.set_lesson_creator();

create function public.employee_delete_work(p_anchor uuid,p_scope text,p_snapshot jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare anchor public.lessons;eid uuid;actual jsonb;expected jsonb;begin
 perform pg_advisory_xact_lock(742031);
 eid=public.current_employee();
 if eid is null then raise exception 'Không có quyền nhân sự.' using errcode='42501';end if;
 if p_scope is null or p_scope not in ('one','future') or jsonb_typeof(p_snapshot) is distinct from 'array' then raise exception 'Phạm vi xóa không hợp lệ.';end if;
 select * into anchor from public.lessons where id=p_anchor for update;
 if anchor.id is null then raise exception 'Lịch đã thay đổi. Vui lòng tải lại.' using errcode='40001';end if;
 if anchor.created_by is distinct from auth.uid() or anchor.employee_id is distinct from eid then raise exception 'Chỉ được xóa lịch do chính bạn tạo và vẫn thuộc về bạn.' using errcode='42501';end if;
 if p_scope='future' and anchor.series_id is null then raise exception 'Lịch không thuộc chuỗi lặp.';end if;
 perform 1 from public.lessons l where (p_scope='one' and l.id=anchor.id) or
 (p_scope='future' and l.series_id=anchor.series_id and l.starts_at>=anchor.starts_at) order by l.id for update;
 select jsonb_agg(jsonb_build_object('id',l.id,'version',l.version,'deletable',coalesce(l.created_by=auth.uid() and l.employee_id=eid,false)) order by l.id)
 into actual from public.lessons l where (p_scope='one' and l.id=anchor.id) or
 (p_scope='future' and l.series_id=anchor.series_id and l.starts_at>=anchor.starts_at);
 select jsonb_agg(value order by (value->>'id')::uuid) into expected from jsonb_array_elements(p_snapshot);
 if actual is distinct from expected then raise exception 'Lịch hoặc phạm vi xóa đã thay đổi. Vui lòng tải lại trước khi xóa.' using errcode='40001';end if;
 delete from public.lesson_work_reports where lesson_id in(select (x->>'id')::uuid from jsonb_array_elements(actual) x where (x->>'deletable')::boolean);
 delete from public.consultation_reports where lesson_id in(select (x->>'id')::uuid from jsonb_array_elements(actual) x where (x->>'deletable')::boolean);
 delete from public.lessons where id in(select (x->>'id')::uuid from jsonb_array_elements(actual) x where (x->>'deletable')::boolean);
end$$;
revoke all on function public.employee_delete_work(uuid,text,jsonb) from public,anon;
grant execute on function public.employee_delete_work(uuid,text,jsonb) to authenticated;
create or replace function public.report_schema_version() returns integer language sql immutable set search_path='' as $$select 21$$;
notify pgrst,'reload schema';
commit;
