-- Application conflicts cannot succeed by replaying the same transaction.
-- Preserve existing signatures, grants, checks and genuine serialization errors.
DO $gx$
DECLARE f record;
BEGIN
  PERFORM set_config('lock_timeout','2s',true);
  FOR f IN SELECT oid FROM pg_proc WHERE pronamespace='public'::regnamespace
    AND proname IN ('save_consultation_bundle','save_teacher_weekly_note','update_my_work','employee_save','save_work_location','save_family_weekly','delete_work','save_teacher_progress','delete_client_profile','save_student_report','save_role_report','employee_delete_work')
    AND prokind='f' AND prosrc LIKE '%40001%'
  LOOP
    EXECUTE replace(pg_get_functiondef(f.oid),$a$errcode='40001'$a$,$b$errcode='PT409'$b$);
  END LOOP;
END $gx$;
