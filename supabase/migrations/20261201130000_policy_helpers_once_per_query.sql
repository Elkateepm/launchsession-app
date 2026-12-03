-- Access rules evaluated once per query, not once per row. 30 Nov 2026.
--
-- On 30 Nov LaunchSession answered 504 for half an hour. Part of the cause
-- was the cost of each read: every RLS policy called the org helpers
-- (get_my_org_id(), is_org_admin(), module_can_view('x'), auth.uid() ...)
-- directly, and Postgres re-runs a SECURITY DEFINER function call in a
-- policy for every row it checks. Reading Livity's 1,721 attendance rows
-- took 1,141 ms; sessions 142 ms (plus 2.3 s of planning); children 204 ms.
--
-- Wrapped as a scalar subquery, ( SELECT get_my_org_id() ), Postgres runs
-- each call once per query (an InitPlan) and reuses the answer. The same
-- reads take about 2 ms. This is Supabase's own advice ("auth_rls_initplan").
--
-- The answer is identical: these helpers depend only on who is asking
-- (auth.uid(), the JWT, their profile), never on the row, and are STABLE,
-- so within one statement they always return the same value. Checked on the
-- live database before writing this, in read-only transactions: every
-- rewritten USING / WITH CHECK expression of all 689 affected policies was
-- compared row by row with the original ("(old) IS DISTINCT FROM (new)")
-- as a Livity admin, a super admin, a volunteer, another organisation's
-- admin and a signed-out visitor: 4,455 checks, 0 differences.
--
-- Only calls that take no row values are wrapped: the no-argument helpers,
-- module_can_view/edit('literal'), and auth.uid(). Calls with column
-- arguments (is_org_staff(org_id), can_manage_team(org_id),
-- hr_staff_in_my_remit(staff_id), safeguarding_doc_org(name) ...) are left
-- alone: they really do differ per row.
--
-- Re-runnable: a call already inside "( SELECT ..." is not matched again.
-- New policies should be written wrapped from the start (see AGENTS.md).

do $$
declare
  re constant text :=
    '(?<!SELECT )(?<![\w.])('
    || '(?:public\.)?(?:get_my_org_id|get_user_org_id|get_admin_org_id|is_org_admin|is_org_manager'
    || '|is_portal_user|can_edit_risk|member_access_ok|two_step_ok|module_can_view_people_record'
    || '|hr_can_view|hr_can_edit|hr_sensitive_can_view|hr_sensitive_can_edit|support_is_launchsession)\(\)'
    || '|(?:public\.)?module_can_(?:view|edit)\(''[a-z_]+''::text\)'
    || '|auth\.uid\(\))';
  p record;
  q2 text;
  w2 text;
  clauses text;
  n integer := 0;
begin
  for p in
    select schemaname, tablename, policyname, qual, with_check
      from pg_policies
     where schemaname in ('public', 'storage')
  loop
    q2 := regexp_replace(p.qual, re, '( SELECT \1)', 'g');
    w2 := regexp_replace(p.with_check, re, '( SELECT \1)', 'g');
    clauses := '';
    if q2 is distinct from p.qual then
      clauses := clauses || format(' USING (%s)', q2);
    end if;
    if w2 is distinct from p.with_check then
      clauses := clauses || format(' WITH CHECK (%s)', w2);
    end if;
    if clauses <> '' then
      execute format('alter policy %I on %I.%I', p.policyname, p.schemaname, p.tablename) || clauses;
      n := n + 1;
    end if;
  end loop;
  raise notice 'policies rewritten: %', n;
end
$$;
