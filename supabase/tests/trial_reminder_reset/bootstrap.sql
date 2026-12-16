-- Just the slice the trigger touches, as live on 16 Dec 2026.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
end $$;
create table public.organisations (
  id uuid primary key default gen_random_uuid(),
  name text, status text default 'active', plan text default 'trial',
  trial_expires_at timestamptz, archived_at timestamptz, deletion_hold boolean default false
);
create table public.trial_reminders_sent (
  org_id uuid not null references public.organisations(id) on delete cascade,
  kind text not null check (kind in ('ending_soon', 'ended', 'archived', 'deletion_warning')),
  sent_at timestamptz not null default now(),
  primary key (org_id, kind)
);
-- live definition, ending_soon/ended/archived branches (deletion_warning
-- needs org_deletes_on, not under test here)
create function public.orgs_due_trial_reminder(p_kind text)
returns table (org_id uuid, name text, trial_expires_at timestamptz) language sql stable as $f$
  select o.id, o.name, o.trial_expires_at from public.organisations o
  where o.status = 'active' and (
    (p_kind = 'ending_soon' and o.trial_expires_at is not null and o.plan = 'trial'
      and o.trial_expires_at > now() and o.trial_expires_at <= now() + interval '3 days')
    or (p_kind = 'ended' and o.trial_expires_at is not null and o.plan in ('trial', 'expired')
      and o.trial_expires_at <= now() and o.trial_expires_at > now() - interval '2 days')
    or (p_kind = 'archived' and o.archived_at is not null))
  and not exists (select 1 from public.trial_reminders_sent r where r.org_id = o.id and r.kind = p_kind);
$f$;
create schema t;
create function t.ok(cond boolean, label text) returns text language plpgsql as $f$
begin if not coalesce(cond, false) then raise exception 'FAIL: %', label; end if; return 'ok - ' || label; end $f$;
create function t.has(o uuid, k text) returns boolean language sql as $f$
  select exists (select 1 from public.trial_reminders_sent where org_id = o and kind = k) $f$;
create function t.due(o uuid, k text) returns boolean language sql as $f$
  select exists (select 1 from public.orgs_due_trial_reminder(k) where org_id = o) $f$;
