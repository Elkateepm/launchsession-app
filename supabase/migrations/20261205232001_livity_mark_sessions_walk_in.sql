-- Mark all of Livity Youth Edinburgh's sessions as walk-in sessions.
-- Already applied to the live database; kept here so other environments
-- get the same result.
UPDATE sessions
SET allow_walk_ins = true
WHERE org_id = (SELECT id FROM organisations WHERE slug = 'livity-youth-edinburgh')
  AND NOT coalesce(allow_walk_ins, false);
