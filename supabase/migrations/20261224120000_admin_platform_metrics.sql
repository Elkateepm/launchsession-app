-- Command Centre 2.0: read-only platform metrics for the Developer pages
-- (Database health, Background jobs, Security Centre).
--
-- One function, super admins only, returning counts and sizes. It never
-- returns a row of organisation data: no names, no children, no messages,
-- no cron command text (commands can carry keys). Nothing is written.

create or replace function public.admin_platform_metrics()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  out jsonb;
begin
  if not exists (select 1 from public.super_admins sa where sa.id = auth.uid()) then
    raise exception 'FORBIDDEN: super admin access required' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'checked_at', now(),
    'database', jsonb_build_object(
      'bytes', pg_catalog.pg_database_size(pg_catalog.current_database()),
      'connections', (select count(*) from pg_catalog.pg_stat_activity),
      'max_connections', (select setting::int from pg_catalog.pg_settings where name = 'max_connections'),
      'largest_tables', (
        select coalesce(jsonb_agg(t order by (t->>'bytes')::bigint desc), '[]'::jsonb) from (
          select jsonb_build_object(
            'table', c.relname,
            'bytes', pg_catalog.pg_total_relation_size(c.oid),
            'rows_estimate', greatest(c.reltuples, 0)::bigint) t
          from pg_catalog.pg_class c
          join pg_catalog.pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'public' and c.relkind = 'r'
          order by pg_catalog.pg_total_relation_size(c.oid) desc
          limit 10) x)
    ),
    'storage', jsonb_build_object(
      'bytes', (select coalesce(sum((o.metadata->>'size')::bigint), 0) from storage.objects o),
      'objects', (select count(*) from storage.objects)
    ),
    'auth', jsonb_build_object(
      'logins', (select count(*) from auth.users),
      'signed_in_24h', (select count(*) from auth.users u where u.last_sign_in_at > now() - interval '24 hours'),
      'signed_in_7d', (select count(*) from auth.users u where u.last_sign_in_at > now() - interval '7 days'),
      'signed_in_30d', (select count(*) from auth.users u where u.last_sign_in_at > now() - interval '30 days'),
      'never_signed_in', (select count(*) from auth.users u where u.last_sign_in_at is null),
      'banned', (select count(*) from auth.users u where u.banned_until > now()),
      'audit_events_7d', (select count(*) from auth.audit_log_entries a where a.created_at > now() - interval '7 days')
    ),
    'admins', jsonb_build_object(
      'super_admins', (select count(*) from public.super_admins),
      'with_mfa', (select count(distinct f.user_id) from auth.mfa_factors f
                   join public.super_admins s on s.id = f.user_id where f.status = 'verified')
    ),
    'profiles', jsonb_build_object(
      'suspended', (select count(*) from public.user_profiles p where p.status = 'suspended'),
      'awaiting_approval', (select count(*) from public.user_profiles p where p.approval_status = 'pending')
    ),
    'jobs', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'name', j.jobname,
        'schedule', j.schedule,
        'active', j.active,
        'runs_24h', (select count(*) from cron.job_run_details d where d.jobid = j.jobid and d.start_time > now() - interval '24 hours'),
        'failed_24h', (select count(*) from cron.job_run_details d where d.jobid = j.jobid and d.start_time > now() - interval '24 hours' and d.status = 'failed'),
        'last_status', (select d.status from cron.job_run_details d where d.jobid = j.jobid order by d.start_time desc limit 1),
        'last_start', (select d.start_time from cron.job_run_details d where d.jobid = j.jobid order by d.start_time desc limit 1),
        'last_end', (select d.end_time from cron.job_run_details d where d.jobid = j.jobid order by d.start_time desc limit 1)
      ) order by j.jobname), '[]'::jsonb)
      from cron.job j
    ),
    'migrations', jsonb_build_object(
      'count', (select count(*) from supabase_migrations.schema_migrations),
      'latest', (select coalesce(jsonb_agg(jsonb_build_object('version', m.version, 'name', m.name) order by m.version desc), '[]'::jsonb)
                 from (select version, name from supabase_migrations.schema_migrations order by version desc limit 8) m)
    )
  ) into out;

  return out;
end $$;

revoke all on function public.admin_platform_metrics() from public, anon;
grant execute on function public.admin_platform_metrics() to authenticated;

comment on function public.admin_platform_metrics() is
  'Command Centre: counts and sizes for Database health, Background jobs and Security. Super admins only. Read-only, no organisation records.';
