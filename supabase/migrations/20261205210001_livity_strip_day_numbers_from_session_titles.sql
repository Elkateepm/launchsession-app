-- One-off clean-up for Livity Youth Edinburgh only: strip the stored
-- " — Day N" suffix from existing session titles (trip / residential /
-- holiday sessions keep theirs). Already applied to the live database;
-- kept here so other environments get the same result.
UPDATE sessions
SET title = regexp_replace(title, ' — Day [0-9]+$', '')
WHERE org_id = (SELECT id FROM organisations WHERE slug = 'livity-youth-edinburgh')
  AND title ~ ' — Day [0-9]+$'
  AND session_type NOT IN ('trip', 'residential', 'holiday');
