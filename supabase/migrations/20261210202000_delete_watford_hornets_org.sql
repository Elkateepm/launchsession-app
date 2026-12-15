-- Delete the Watford Hornets organisation entirely (Moe's instruction, 10 Dec 2026).
-- All 163 org-scoped foreign keys cascade; org_legal_acceptances sets null (0 rows for this org).
delete from organisations
where id = '9f020597-0f96-482e-b908-e76997eccd09'
  and slug = 'watford-hornets';
