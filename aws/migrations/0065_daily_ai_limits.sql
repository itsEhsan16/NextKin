-- 0065 · Daily limits on AI readings and rewrites (audit H19; toreview §322).
-- Reading a job, reading a resume and rewriting a section each cost a model call and had no limit
-- per person. Three new meters, and their published caps on each plan. Expand only: every meter
-- 0006 allowed is still allowed, and a cap staff have already set is kept.

SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- 0006 named its check by default; it is found by what it checks, so a different name still goes.
DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'app.usage_counters'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%metric%'
  LOOP
    EXECUTE format('ALTER TABLE app.usage_counters DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE app.usage_counters
  ADD CONSTRAINT usage_counters_metric_check CHECK (
    metric IN (
      'generation', 'ats_check', 'cover_letter', 'zero_resume', 'interview_set', 'assistant_message',
      'jd_read', 'resume_read', 'section_rewrite'
    )
  );

-- Row security would hide every plan from the migration's own role, as 0063 found.
ALTER TABLE app.plans NO FORCE ROW LEVEL SECURITY;

UPDATE app.plans
SET quotas = CASE tier
  WHEN 'free' THEN '{"jd_read_daily": 20, "resume_read_daily": 10, "section_rewrite_daily": 30}'::jsonb
  ELSE '{"jd_read_daily": 100, "resume_read_daily": 30, "section_rewrite_daily": 150}'::jsonb
END || quotas;

ALTER TABLE app.plans FORCE ROW LEVEL SECURITY;
