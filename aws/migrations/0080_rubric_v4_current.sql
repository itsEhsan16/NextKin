-- 0080 · The scoring method in use is the one that says "current" (audit M29; toreview §324).
-- Row v4 came in 0071; the release that files reports under it is running by the time this runs.

SET lock_timeout = '5s';
SET statement_timeout = '60s';

ALTER TABLE app.rubric_versions NO FORCE ROW LEVEL SECURITY;

-- One row at most is current (rubric_versions_one_current), so the old one steps down first.
UPDATE app.rubric_versions SET is_current = false WHERE is_current AND version <> 'v4';
UPDATE app.rubric_versions SET is_current = true WHERE version = 'v4' AND NOT is_current;

ALTER TABLE app.rubric_versions FORCE ROW LEVEL SECURITY;
