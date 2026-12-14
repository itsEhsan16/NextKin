-- Per-user job matching over board jobs (toreview §290).
-- - board_jobs gains what the match score reads of a job, read once by the matching run
--   (match_requirements, at match_requirements_version), and added_at: when the row came into the
--   table, the watermark incremental matching reads from. first_seen_at can't be that watermark: a
--   job the AI sort files keeps the day it was first seen on its board.
-- - user_job_matches: each active user's best stored matches among open board jobs in their
--   categories, scored by jobmatch-1. Derived data: the user reads their own rows and never writes
--   them; the maintenance role does. Gone with the account, and with the job.
-- - user_match_state: per user, what their matches were computed from and when they're next due.

SET lock_timeout = '5s';
SET statement_timeout = '60s';

ALTER TABLE app.board_jobs
  ADD COLUMN match_requirements jsonb,
  ADD COLUMN match_requirements_version integer,
  ADD COLUMN added_at timestamptz NOT NULL DEFAULT now();
CREATE INDEX board_jobs_added_idx ON app.board_jobs (added_at) WHERE closed_at IS NULL;
CREATE INDEX board_jobs_unread_idx ON app.board_jobs (added_at) WHERE closed_at IS NULL AND match_requirements IS NULL;

CREATE TABLE app.user_job_matches (
  user_id         uuid NOT NULL REFERENCES app.users (id) ON DELETE CASCADE,
  board_job_id    uuid NOT NULL REFERENCES app.board_jobs (id) ON DELETE CASCADE,
  -- The score even where the card withholds it, for ordering; -1 when no skill could be read.
  sort_key        real NOT NULL CHECK (sort_key BETWEEN -1 AND 1),
  score           real CHECK (score BETWEEN 0 AND 1),
  band            text CHECK (band IN ('strong', 'good', 'fair', 'weak')),
  required_met    integer NOT NULL DEFAULT 0 CHECK (required_met >= 0),
  required_total  integer NOT NULL DEFAULT 0 CHECK (required_total >= 0),
  computed_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, board_job_id)
);
CREATE INDEX user_job_matches_rank_idx ON app.user_job_matches (user_id, sort_key DESC);
CREATE INDEX user_job_matches_job_idx ON app.user_job_matches (board_job_id);
SELECT app.apply_owner_rls('app.user_job_matches');
REVOKE INSERT, UPDATE, DELETE ON app.user_job_matches FROM nextkin_app;
GRANT INSERT ON app.user_job_matches TO nextkin_maintenance;

CREATE TABLE app.user_match_state (
  user_id         uuid PRIMARY KEY REFERENCES app.users (id) ON DELETE CASCADE,
  -- A hash of the profile evidence, years, categories and matcher version the rows came from.
  fingerprint     text NOT NULL CHECK (length(fingerprint) <= 128),
  categories      text[] NOT NULL DEFAULT '{}' CHECK (cardinality(categories) <= 50),
  -- The newest board_jobs.added_at already scored.
  watermark       timestamptz,
  matched_at      timestamptz NOT NULL DEFAULT now(),
  -- The last full rescore; one runs at least daily, catching reopened jobs and missed edges.
  full_at         timestamptz NOT NULL DEFAULT now(),
  due_at          timestamptz NOT NULL DEFAULT now(),
  jobs_scored     integer NOT NULL DEFAULT 0 CHECK (jobs_scored >= 0)
);
CREATE INDEX user_match_state_due_idx ON app.user_match_state (due_at);
SELECT app.apply_owner_rls('app.user_match_state');
REVOKE INSERT, UPDATE, DELETE ON app.user_match_state FROM nextkin_app;
GRANT INSERT ON app.user_match_state TO nextkin_maintenance;
