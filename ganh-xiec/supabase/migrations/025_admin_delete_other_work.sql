begin;
select pg_advisory_xact_lock(742031);

create or replace function public.delete_work(p_anchor uuid,p_scope text,p_snapshot jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare anchor public.lessons;actual jsonb;expected jsonb;begin
 if not public.is_admin() then raise exception 'Chỉ admin được xóa lịch.' using errcode='42501';end if;
 perform pg_advisory_xact_lock(742031);
 if p_scope is null or p_scope not in ('one','future') or jsonb_typeof(p_snapshot) is distinct from 'array' then raise exception 'Phạm vi xóa không hợp lệ.';end if;
 select * into anchor from public.lessons where id=p_anchor for update;
 if anchor.id is null then raise exception 'Dữ liệu đã thay đổi. Vui lòng tải lại.' using errcode='40001';end if;
 if anchor.work_kind='report' and anchor.employee_id is null then raise exception 'Lịch Khác chưa được gán cho nhân sự.';end if;
 if p_scope='future' and anchor.series_id is null then raise exception 'Lịch không thuộc chuỗi lặp.';end if;
 perform 1 from public.lessons l where
  (p_scope='one' and l.id=anchor.id) or
  (p_scope='future' and l.series_id=anchor.series_id and l.starts_at>=anchor.starts_at and
   case when anchor.work_kind='report' then l.work_kind='report' and l.employee_id=anchor.employee_id
        else anchor.work_kind in ('meeting','consultation_therapy') or l.employee_id=anchor.employee_id end)
  order by l.id for update;
 select jsonb_agg(jsonb_build_object('id',l.id,'version',l.version,'deletable',
  case when anchor.work_kind='report' then l.work_kind='report' and l.employee_id=anchor.employee_id
       else public.work_status(l)<>'completed' and public.work_minutes(l)=0 and l.actual_minutes=0 end) order by l.id)
 into actual from public.lessons l where
  (p_scope='one' and l.id=anchor.id) or
  (p_scope='future' and l.series_id=anchor.series_id and l.starts_at>=anchor.starts_at and
   case when anchor.work_kind='report' then l.work_kind='report' and l.employee_id=anchor.employee_id
        else anchor.work_kind in ('meeting','consultation_therapy') or l.employee_id=anchor.employee_id end);
 select jsonb_agg(value order by (value->>'id')::uuid) into expected from jsonb_array_elements(p_snapshot);
 if actual is distinct from expected then raise exception 'Lịch hoặc giờ đã tính đã thay đổi. Vui lòng tải lại trước khi xóa.' using errcode='40001';end if;
 if not exists(select 1 from jsonb_array_elements(actual) x where (x->>'deletable')::boolean) then raise exception 'Không có lịch đủ điều kiện xóa.';end if;
 delete from public.lessons where id in(select (x->>'id')::uuid from jsonb_array_elements(actual) x where (x->>'deletable')::boolean);
end$$;

create or replace function public.report_schema_version() returns integer language sql immutable set search_path='' as $$select 25$$;
notify pgrst,'reload schema';
commit;
