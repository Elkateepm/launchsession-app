-- Branding Centre improvement: a persisted draft, and logo safe-padding.
--
-- Until now the Branding Centre draft lived only in the editor's memory:
-- close the tab and the unpublished brand was gone, which made "draft vs
-- published" a promise the product could not keep across sessions.
-- brand_draft holds the unpublished settings as JSON. It is deliberately
-- NOT added to organisations_safe: the whole app reads the org through
-- that view, and no live surface may ever render draft branding. Only the
-- Branding Centre reads it, straight from organisations.
--
-- logo_padding is the safe space (percent) kept around the logo inside
-- tight round/square wells -- the bottom-bar Launch disc and the sign-in
-- logo chip. Default 6 matches the shipped disc (logo at 88% of its
-- well), so no live organisation's logo moves when this lands. It IS
-- appended to organisations_safe because the bottom bar needs it.
alter table public.organisations
  add column if not exists brand_draft jsonb,
  add column if not exists logo_padding smallint not null default 6;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'organisations_logo_padding_chk') then
    alter table public.organisations add constraint organisations_logo_padding_chk
      check (logo_padding between 0 and 40);
  end if;
end $$;

-- Append logo_padding to organisations_safe, built from the view's own
-- current column order so CREATE OR REPLACE stays legal (it may append
-- columns, never reorder). Same pattern as
-- 20260902_organisations_safe_new_branding_columns.sql. The excluded
-- columns stay excluded.
do $$
declare cols text;
begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position)
    into cols
  from information_schema.columns
  where table_schema = 'public' and table_name = 'organisations_safe';

  if cols not like '%logo_padding%' then
    execute format(
      'create or replace view public.organisations_safe as
         select %s, logo_padding
         from public.organisations
         where status = any (array[%L, %L])',
      cols, 'active', 'trial');
  end if;
end $$;
