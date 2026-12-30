-- Run twice, five minutes apart in SQL Editor. Compare deltas only if both
-- reset timestamps are unchanged. Execution time includes waits, not just CPU.
select now() as sampled_at, d.stats_reset as db_reset, d.xact_commit, d.xact_rollback,
       s.stats_reset as statements_reset,
       (select count(*) from pg_stat_activity where datname=current_database()
         and state='active' and wait_event_type='Lock') as waiting,
       (select count(*) from pg_proc where pronamespace='public'::regnamespace
         and prosrc like '%40001%') as review_conflicts,
       q.queryid, q.operation, q.calls, q.total_exec_time, q.shared_blks_read
from pg_stat_database d cross join pg_stat_statements_info s
left join (
 select queryid, case when query like 'select set_config%' then 'setup'
   else substring(query from '"public"."([a-z0-9_]+)"') end as operation,
   calls,total_exec_time,shared_blks_read
 from pg_stat_statements where userid='authenticated'::regrole
) q on q.operation in ('setup','employee_workspace','employee_calendar_v4','student_profile','update_my_work')
where d.datname=current_database()
order by q.calls desc;
