-- Staff running a register can see who may collect a young person.
--
-- 20261209170000_staff_sensitive_lockdown hid every personal detail from staff
-- without the Personal details permission, including the three fields the
-- sign-out step needs: who is allowed to collect (collection_contacts and the
-- parent or carer's name, which the sign-out check compares against), the
-- reason a collection is restricted (collection_restriction_note) and whether
-- the young person may go home alone (travel_consent). A staff member taking
-- a register saw "Collection restriction" with no way to know who or why, and
-- every parent collecting was flagged as "not on the collection list".
--
-- These four are now visible (and editable) to anyone with Personal details
-- OR the Registers permission. Everything else stays as it was: medical needs
-- Medical Alerts; dates of birth, addresses, parent phone and email, emergency
-- contacts,
-- demographics, school and notes need Personal details.
--
-- The view keeps its columns in place and adds collection_hidden at the end,
-- so the app can tell a blank from "not shown".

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
      'parent_phone','school','notes','parent_email','gender','pronouns','ethnicity','first_language',
      'religion','address','postcode','free_school_meals','young_carer','looked_after']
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
  -- Whether collection is restricted stays visible: the person at the door
  -- must know to stop and ask. Who, and why, is a personal detail.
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
  not v.collection as collection_hidden
from private.children_records c
cross join (select public.child_field_visible('medical_alerts') as medical,
                   public.child_field_visible('personal_details') as details,
                   public.child_field_visible('personal_details')
                     or public.child_field_visible('registers') as collection
             offset 0) v;  -- offset 0: worked out once per query, not once per row

create or replace function public.children_view_write()
 returns trigger
 language plpgsql
 security invoker
 set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_med     boolean := public.child_field_visible('medical_alerts');
  v_det     boolean := public.child_field_visible('personal_details');
  v_col     boolean := v_det or public.child_field_visible('registers');
  v_hidden  text[]  := '{}';
  v_new     jsonb;
  v_old     jsonb;
  v_cols    text;
  v_set     text;
  v_row     private.children_records;
  v_out     jsonb;
  k         text;
begin
  if not v_med then v_hidden := v_hidden || public.children_masked_columns('medical_alerts'); end if;
  if not v_det then v_hidden := v_hidden || public.children_masked_columns('personal_details'); end if;
  if not v_col then v_hidden := v_hidden || public.children_masked_columns('collection'); end if;

  if tg_op = 'DELETE' then
    delete from private.children_records where id = old.id returning * into v_row;
    if v_row.id is null then return null; end if;
    return old;
  end if;

  v_new := to_jsonb(new) - 'medical_hidden' - 'details_hidden' - 'age_years' - 'collection_hidden';

  if tg_op = 'INSERT' then
    select string_agg(format('%I', key), ', ') into v_cols from jsonb_object_keys(v_new) key;
    execute format('insert into private.children_records (%s) select %s from jsonb_populate_record(null::private.children_records, $1) returning *',
                   v_cols, v_cols)
       using v_new into v_row;
  else
    v_old := to_jsonb(old) - 'medical_hidden' - 'details_hidden' - 'age_years' - 'collection_hidden';
    foreach k in array v_hidden loop
      if (v_new -> k) is distinct from (v_old -> k)
         and coalesce(v_new ->> k, '') not in ('', 'false', '[]', '{}') then
        raise exception 'You don''t have access to change % on a young person''s record. Ask an admin for access.',
          replace(k, '_', ' ') using errcode = '42501';
      end if;
      v_new := v_new - k;
    end loop;
    select string_agg(format('%I = r.%I', e.key, e.key), ', ') into v_set
      from jsonb_each(v_new) e
     where e.value is distinct from (v_old -> e.key);
    if v_set is null then
      select * into v_row from private.children_records where id = old.id;
    else
      execute format('update private.children_records c set %s from jsonb_populate_record(null::private.children_records, $1) r where c.id = $2 returning c.*',
                     v_set)
         using v_new, old.id into v_row;
    end if;
    if v_row.id is null then return null; end if;
  end if;

  -- Hand back the row as the caller may see it.
  v_out := to_jsonb(v_row);
  foreach k in array v_hidden loop
    v_out := jsonb_set(v_out, array[k], 'null'::jsonb);
  end loop;
  v_out := v_out || jsonb_build_object(
    'medical_hidden', not v_med,
    'details_hidden', not v_det,
    'collection_hidden', not v_col,
    'age_years', case when v_row.date_of_birth is not null
                      then extract(year from age(current_date, v_row.date_of_birth))::int end);
  new := jsonb_populate_record(new, v_out);
  return new;
end;
$function$;
