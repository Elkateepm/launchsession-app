-- Older pending records were created before the email went out. Leave their
-- delivery unknown. The existing account/token status still decides acceptance.
alter table public.user_profiles
  add column invite_email_status text check (invite_email_status in ('sent', 'failed')),
  add column invite_sent_at timestamptz;
alter table public.admin_invites
  add column invite_email_status text check (invite_email_status in ('sent', 'failed')),
  add column invite_sent_at timestamptz;

-- Registration links are shared. Keep just the last successful invitation per
-- address. A later registration using that address takes it off the waiting list.
create table public.registration_invites (
  org_id uuid not null references public.organisations(id) on delete cascade,
  email text not null,
  sent_at timestamptz not null default now(),
  primary key (org_id, email)
);
alter table public.registration_invites enable row level security;
revoke all on public.registration_invites from public, anon, authenticated;
grant select on public.registration_invites to authenticated;
grant select, insert, update on public.registration_invites to service_role;

create policy "View outstanding registration invitations"
on public.registration_invites for select to authenticated using (
  org_id = (select public.get_my_org_id())
  and (select public.member_access_ok())
  and not (select public.is_portal_user())
  and (select public.module_can_view('people'))
  and (select public.module_can_view('personal_details'))
  and not exists (
    select 1 from public.child_registration_requests r
    where r.org_id = registration_invites.org_id
      and lower(trim(r.parent_email)) = registration_invites.email
      and r.submitted_at >= registration_invites.sent_at
  )
);
