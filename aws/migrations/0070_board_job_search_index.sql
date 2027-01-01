-- migrate:no-transaction
-- 0070 · The index behind job search (0069). Built concurrently, so it is this file's one statement;
-- the runner sets lock_timeout and statement_timeout on the session first.
-- squawk-ignore require-timeout-settings
CREATE INDEX CONCURRENTLY IF NOT EXISTS board_jobs_search_idx ON app.board_jobs USING gin (search) WHERE closed_at IS NULL;
