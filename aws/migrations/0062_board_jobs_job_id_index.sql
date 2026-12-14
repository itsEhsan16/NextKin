-- migrate:no-transaction
-- 0062 · Opens a board job by the id the apps carry (app.job_id_of), so a job shown in someone's
-- matches opens even when nobody searched for it and it isn't in jobs_cache (toreview §290).
-- Built concurrently, so it is this file's one statement; the runner sets lock_timeout and
-- statement_timeout on the session before a no-transaction file (db/migrate.ts).
-- squawk-ignore require-timeout-settings
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS board_jobs_job_id_idx ON app.board_jobs (app.job_id_of(apply_url_hash));
