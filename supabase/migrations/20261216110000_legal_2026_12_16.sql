-- Terms of Service and DPA version 2026-12-16: closed workspaces are archived
-- after 5 days and deleted 30 days after they closed, with a warning a week
-- before (Terms 5.3 and 10.3, DPA 11.2), in force from 15 January 2027.
--
-- Apply when the app build carrying src/lib/legalVersions.js 2026-12-16 goes
-- live: create_trial_signup refuses a version that is not current, so the two
-- must change together. Owners and admins of existing organisations are then
-- asked to accept the new versions in the app (Terms 14.2).

update public.legal_document_versions
   set is_current = false,
       url = case document
               when 'terms' then '/legal/archive/terms-2026-12-07.html'
               when 'dpa'   then '/legal/archive/data-processing-agreement-2026-12-07.html'
             end
 where document in ('terms', 'dpa') and version = '2026-12-07';

insert into public.legal_document_versions (document, version, published_on, url, requires_org_acceptance, is_current, summary) values
  ('terms', '2026-12-16', '2026-12-16', '/terms.html', true, true,
     'Read-only workspaces are archived after 5 days and deleted 30 days after they closed, with a warning email a week before (clauses 5.3 and 10.3), from 15 January 2027.'),
  ('dpa',   '2026-12-16', '2026-12-16', '/data-processing-agreement.html', true, true,
     'Customer Data is kept read-only for 30 days after the agreement or trial ends, with a warning a week before deletion (clause 11.2), from 15 January 2027.')
on conflict (document, version) do update set is_current = excluded.is_current, url = excluded.url, summary = excluded.summary;
