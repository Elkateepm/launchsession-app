-- Direct-to-young-person birthday messages (10 Dec 2026).
--
-- A birthday wish may now go to the parent or carer, or — for a young
-- person turning 13 or older with their own contact details on file —
-- directly to the young person. Each recipient and channel is claimed
-- independently: emailing the parent does not block a WhatsApp to the
-- young person, and neither channel can be claimed twice for the same
-- recipient and birthday.
--
-- The young person's own mobile and email are personal details, masked
-- exactly like the parent's: the columns live on private.children_records,
-- the public.children view blanks them without the Personal details
-- permission, and children_masked_columns() carries them so the write
-- trigger refuses edits from callers who cannot see them.
--
-- Writes to birthday_emails stay service-role only through
-- api/send-form-email.js, which resolves contacts from the record and
-- enforces the turning-13-or-older gate for direct wishes. Existing
-- birthday rows are parent wishes by definition (the default).

alter table private.children_records
  add column if not exists young_person_phone text,
  add column if not exists young_person_email text;

alter table public.birthday_emails
  add column if not exists recipient text not null default 'parent';

alter table public.birthday_emails
  drop constraint if exists birthday_emails_recipient_check;

alter table public.birthday_emails
  add constraint birthday_emails_recipient_check
    check (recipient in ('parent', 'young_person'));

-- Replace whichever once-per-birthday unique key is present (per year, or
-- per year+channel from the both-channels change) with the final
-- per-recipient, per-channel key.
do $$
declare r record;
begin
  for r in
    select conname from pg_constraint
     where conrelid = 'public.birthday_emails'::regclass and contype = 'u'
  loop
    execute format('alter table public.birthday_emails drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.birthday_emails
  add constraint birthday_emails_once_per_recipient_channel
    unique (child_id, birthday_year, channel, recipient);

create index if not exists birthday_emails_org_year_recipient_channel
  on public.birthday_emails (org_id, birthday_year, recipient, channel);

create or replace function public.children_masked_columns(p_key text)
 returns text[]
 language sql
 immutable
 set search_path to 'pg_catalog'
as $function$
  select case p_key
    when 'medical_alerts' then array['allergies','medical_notes','sen','has_epipen','has_asthma',
      'has_diabetes','takes_medication','medication_details','has_behaviour_plan','has_medication',
      'behaviour_plan_notes','disability']
    when 'personal_details' then array['date_of_birth','emergency_contact_name','emergency_contact_phone',
      'parent_phone','school','notes','parent_email','young_person_phone','young_person_email','gender','pronouns',
      'ethnicity','first_language','religion','address','postcode','free_school_meals','young_carer','looked_after']
    when 'collection' then array['parent_name','travel_consent','collection_contacts','collection_restriction_note']
    else array[]::text[]
  end;
$function$;

create or replace view public.children with (security_invoker = true) as
select
  c.id, c.org_id, c.first_name, c.last_name,
  case when v.details then c.date_of_birth end as date_of_birth,
  c.group_name,
  case when v.medical then c.allergies end as allergies,
  case when v.medical then c.medical_notes end as medical_notes,
  case when v.medical then c.sen end as sen,
  case when v.details then c.emergency_contact_name end as emergency_contact_name,
  case when v.details then c.emergency_contact_phone end as emergency_contact_phone,
  c.photo_url, c.active, c.created_at,
  case when v.medical then c.has_epipen end as has_epipen,
  case when v.medical then c.has_asthma end as has_asthma,
  case when v.medical then c.has_diabetes end as has_diabetes,
  case when v.medical then c.takes_medication end as takes_medication,
  case when v.medical then c.medication_details end as medication_details,
  case when v.medical then c.has_behaviour_plan end as has_behaviour_plan,
  case when v.medical then c.has_medication end as has_medication,
  case when v.medical then c.behaviour_plan_notes end as behaviour_plan_notes,
  case when v.collection then c.parent_name end as parent_name,
  case when v.details then c.parent_phone end as parent_phone,
  case when v.collection then c.travel_consent end as travel_consent,
  case when v.details then c.school end as school,
  case when v.details then c.notes end as notes,
  c.is_walk_in, c.profile_incomplete,
  case when v.collection then c.collection_contacts end as collection_contacts,
  c.collection_restricted,
  case when v.collection then c.collection_restriction_note end as collection_restriction_note,
  case when v.details then c.parent_email end as parent_email,
  c.sms_opt_out,
  case when v.details then c.gender end as gender,
  case when v.details then c.pronouns end as pronouns,
  case when v.details then c.ethnicity end as ethnicity,
  case when v.details then c.first_language end as first_language,
  case when v.details then c.religion end as religion,
  case when v.details then c.address end as address,
  case when v.details then c.postcode end as postcode,
  c.year_group,
  case when v.medical then c.disability end as disability,
  case when v.details then c.free_school_meals end as free_school_meals,
  case when v.details then c.young_carer end as young_carer,
  case when v.details then c.looked_after end as looked_after,
  c.family_id,
  not v.medical as medical_hidden,
  not v.details as details_hidden,
  case when c.date_of_birth is not null
       then extract(year from age(current_date, c.date_of_birth))::int end as age_years,
  not v.collection as collection_hidden,
  case when v.details then c.young_person_phone end as young_person_phone,
  case when v.details then c.young_person_email end as young_person_email
from private.children_records c
cross join (select public.child_field_visible('medical_alerts') as medical,
                   public.child_field_visible('personal_details') as details,
                   public.child_field_visible('personal_details')
                     or public.child_field_visible('registers') as collection
             offset 0) v;  -- offset 0: worked out once per query, not once per row
