-- 0071 · The scoring method in use since 2026-11-17 (engines `rubric-4`; audit M29; toreview §324).
-- Reports were stamped v2 because no v4 row existed. Added here, not yet current: the release that
-- stamps reports with it comes next, and the row that says "current" moves after that.
-- The id is stableId('rubric:v4'), the one src/seed/reference.ts writes.

SET lock_timeout = '5s';
SET statement_timeout = '60s';

ALTER TABLE app.rubric_versions NO FORCE ROW LEVEL SECURITY;

INSERT INTO app.rubric_versions (id, version, weights, bands, definitions, rationale, is_current) VALUES (
  '23d35565-e4fb-5ca3-8ba4-7c6c943cf5e1',
  'v4',
  '{"keywords": 7500, "timeline": 300, "sections": 1000, "formatting": 200, "achievements": 1000}'::jsonb,
  '{"strong": 8500, "good": 7000, "fair": 5500}'::jsonb,
  '{"engine": "rubric-4", "noTotalWithoutJd": "D-15", "yearsCappedAtTechAge": true, "printedOnly": true}'::jsonb,
  'Keywords 75 (hard keywords 45, soft skills 10, repeated terms 10, job title 10), measured results 10, sections 10, timeline 3, formatting 2. The score should say what an outside checker says.',
  false
) ON CONFLICT (version) DO NOTHING;

ALTER TABLE app.rubric_versions FORCE ROW LEVEL SECURITY;
