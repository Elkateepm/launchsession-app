-- delete_user() could only be run by a platform administrator signed in as
-- themselves. The two app routes that remove a login call it with the server
-- key, where auth.uid() is null, so both were always refused with
-- "FORBIDDEN: platform administrator access required":
--   * api/invite-volunteer.js  cancel_volunteer_invite (Volunteers → Cancel invite)
--   * api/admin-delete-user.js (HR → remove a person)
-- Each route checks the caller's organisation and role itself before calling
-- this, so a call made with the service role is trusted. Calls from a
-- browser (anon or authenticated) still need a platform administrator.
-- Body otherwise unchanged.
create or replace function public.delete_user(user_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    perform assert_platform_admin();
    if not exists (select 1 from super_admins where id = auth.uid()) then
      raise exception 'Not authorised to delete users';
    end if;
  end if;

  -- Detach audit/attribution references so business records (cases, risk
  -- assessments, documents, audit logs) are preserved but no longer point
  -- at a user that's about to be removed.
  update session_reflections        set created_by = null            where created_by = user_id;
  update cases                      set assigned_to_user_id = null   where assigned_to_user_id = user_id;
  update cases                      set risk_ack_by = null           where risk_ack_by = user_id;
  update case_tasks                 set owner_id = null              where owner_id = user_id;
  update case_tasks                 set created_by = null            where created_by = user_id;
  update case_documents             set uploaded_by = null           where uploaded_by = user_id;
  update case_events                set created_by = null            where created_by = user_id;
  update case_audit_log             set actor_id = null              where actor_id = user_id;
  update risk_assessments           set assigned_reviewer_id = null  where assigned_reviewer_id = user_id;
  update risk_assessments           set created_by = null            where created_by = user_id;
  update risk_assessments           set manager_approved_by = null   where manager_approved_by = user_id;
  update risk_assessments           set dsl_approved_by = null       where dsl_approved_by = user_id;
  update risk_assessment_documents  set uploaded_by = null           where uploaded_by = user_id;
  update risk_assessment_audit      set actor_id = null              where actor_id = user_id;
  update org_documents              set uploaded_by = null           where uploaded_by = user_id;

  delete from user_profiles where id = user_id;
  delete from auth.users where id = user_id;
end;
$function$;
