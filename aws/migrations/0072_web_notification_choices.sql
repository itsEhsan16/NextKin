-- 0072 · Carries what people turned off on the old web notification board into the settings the
-- sender reads (audit H9; toreview §324). Only ever turns something off, and only for someone who
-- never saved the shared settings: those are newer and said directly what the phone should get.
-- - the push channel off: every category and the weekly digest;
-- - job matches or application updates off for push: that category.
-- The board's other topics have no category, or were off by default, so they say nothing.

SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- Row security would hide every profile from the migration's own role, as 0063 found.
ALTER TABLE app.profiles NO FORCE ROW LEVEL SECURITY;

WITH old AS (
  SELECT user_id,
    coalesce(preferences #>> '{notifications,settings,channels,push}', 'true') = 'false' AS all_off,
    coalesce(preferences #>> '{notifications,settings,topics,jobMatches,push}', 'true') = 'false' AS matches_off,
    coalesce(preferences #>> '{notifications,settings,topics,applicationUpdates,push}', 'true') = 'false' AS applications_off
  FROM app.profiles
  WHERE preferences #> '{notifications,settings}' IS NOT NULL
    AND preferences #> '{notifications,prefs}' IS NULL
)
UPDATE app.profiles p
SET preferences = jsonb_set(p.preferences, '{notifications,prefs}', jsonb_build_object(
  'categories', jsonb_build_object(
    'matches', NOT (o.all_off OR o.matches_off),
    'closing', NOT o.all_off,
    'applications', NOT (o.all_off OR o.applications_off),
    'ai', NOT o.all_off,
    'billing', false),
  'quietHours', true,
  'weeklyDigest', NOT o.all_off))
FROM old o
WHERE o.user_id = p.user_id AND (o.all_off OR o.matches_off OR o.applications_off);

ALTER TABLE app.profiles FORCE ROW LEVEL SECURITY;
