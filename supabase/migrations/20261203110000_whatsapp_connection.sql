-- Each organisation's own WhatsApp Business account, connected in Settings ->
-- Integrations, so forms can be sent by WhatsApp as well as email.
--
-- Only the server (service role) reads or writes any of this. The access token
-- can send messages the organisation is billed for, so it is kept encrypted in
-- Vault, never in this table, and no signed-in user can read it back.

create table if not exists public.whatsapp_connections (
  org_id uuid primary key references public.organisations(id) on delete cascade,
  phone_number_id text not null check (phone_number_id ~ '^[0-9]{5,30}$'),
  waba_id text not null check (waba_id ~ '^[0-9]{5,30}$'),
  display_phone text,
  verified_name text,
  template_status text not null default 'PENDING',
  template_category text,
  secret_id uuid not null,
  connected_by uuid references auth.users(id) on delete set null,
  connected_at timestamptz not null default now(),
  checked_at timestamptz not null default now()
);

alter table public.whatsapp_connections enable row level security;
revoke all on public.whatsapp_connections from public, anon, authenticated;
grant select, insert, update, delete on public.whatsapp_connections to service_role;

-- Connecting again replaces the old details and the old token.
create or replace function public.save_whatsapp_connection(
  p_org uuid, p_phone_number_id text, p_waba_id text, p_token text,
  p_display_phone text, p_verified_name text,
  p_template_status text, p_template_category text, p_user uuid
)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare v_secret uuid;
begin
  select secret_id into v_secret from public.whatsapp_connections where org_id = p_org for update;
  if v_secret is null then
    v_secret := vault.create_secret(p_token, 'whatsapp:' || p_org::text, 'WhatsApp Business access token');
  else
    perform vault.update_secret(v_secret, p_token);
  end if;
  insert into public.whatsapp_connections as c
    (org_id, phone_number_id, waba_id, display_phone, verified_name, template_status, template_category, secret_id, connected_by)
  values (p_org, p_phone_number_id, p_waba_id, p_display_phone, p_verified_name, p_template_status, p_template_category, v_secret, p_user)
  on conflict (org_id) do update set
    phone_number_id = excluded.phone_number_id, waba_id = excluded.waba_id,
    display_phone = excluded.display_phone, verified_name = excluded.verified_name,
    template_status = excluded.template_status, template_category = excluded.template_category,
    connected_by = excluded.connected_by, connected_at = now(), checked_at = now();
end $$;

create or replace function public.whatsapp_connection_token(p_org uuid)
returns text
language sql
stable
security definer
set search_path to ''
as $$
  select s.decrypted_secret from public.whatsapp_connections c
  join vault.decrypted_secrets s on s.id = c.secret_id
  where c.org_id = p_org;
$$;

-- Disconnecting, or deleting the organisation, takes the token with it.
create or replace function public.drop_whatsapp_secret()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  delete from vault.secrets where id = old.secret_id;
  return old;
end $$;

drop trigger if exists trg_drop_whatsapp_secret on public.whatsapp_connections;
create trigger trg_drop_whatsapp_secret after delete on public.whatsapp_connections
  for each row execute function public.drop_whatsapp_secret();

revoke all on function public.save_whatsapp_connection(uuid, text, text, text, text, text, text, text, uuid) from public, anon, authenticated;
revoke all on function public.whatsapp_connection_token(uuid) from public, anon, authenticated;
revoke all on function public.drop_whatsapp_secret() from public, anon, authenticated;
grant execute on function public.save_whatsapp_connection(uuid, text, text, text, text, text, text, text, uuid) to service_role;
grant execute on function public.whatsapp_connection_token(uuid) to service_role;

notify pgrst, 'reload schema';
