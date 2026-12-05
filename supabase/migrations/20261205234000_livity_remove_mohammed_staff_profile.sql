-- Remove Mohammed Elkateep's staff profile from Livity Youth Edinburgh
-- (mohammed@solidaritysports.org, role staff). His admin profile
-- (mohammed.elkateep@outlook.com) is untouched. Verified beforehand:
-- no session_staff or project_staff rows reference this profile.
DELETE FROM user_profiles
WHERE id = 'ef8a6a8c-9236-4989-87c4-d9fd886926a2'
  AND role = 'staff'
  AND org_id = (SELECT id FROM organisations WHERE slug = 'livity-youth-edinburgh');
