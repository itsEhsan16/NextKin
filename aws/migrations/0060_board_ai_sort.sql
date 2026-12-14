-- Job boards: the AI sort of jobs whose title names no kind of work (toreview §289).
-- - board_job_candidates: board jobs no title rule matched but whose title is a generic software
--   engineering one ("Software Engineer II"). Held aside, never shown, until the fast tier reads
--   each one once; a job it files goes into board_jobs. One row per canonical apply URL.
-- - board_sort_runs: one row per batch or direct run, with the tokens it used, for the admin page.

CREATE TABLE app.board_job_candidates (
  id              uuid PRIMARY KEY DEFAULT app.uuid_v7(),
  company_id      uuid NOT NULL REFERENCES app.job_board_companies (id) ON DELETE CASCADE,
  source_job_id   text NOT NULL CHECK (length(source_job_id) BETWEEN 1 AND 200),
  apply_url       text NOT NULL CHECK (length(apply_url) BETWEEN 1 AND 2000),
  apply_url_hash  text NOT NULL UNIQUE CHECK (apply_url_hash ~ '^[0-9a-f]{64}$'),
  title           text NOT NULL CHECK (length(title) BETWEEN 1 AND 300),
  department      text CHECK (length(department) <= 200),
  location        text NOT NULL DEFAULT '' CHECK (length(location) <= 200),
  country         text CHECK (country ~ '^[A-Z]{2}$'),
  remote          boolean,
  employment_type text NOT NULL DEFAULT 'full_time' CHECK (employment_type IN ('full_time', 'part_time', 'contract', 'internship', 'freelance')),
  description     text NOT NULL CHECK (length(description) <= 20000),
  posted_at       timestamptz,
  first_seen_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at    timestamptz NOT NULL DEFAULT now(),
  -- pending: waiting; submitted: in an open batch; sorted: filed into categories; none: fits no
  -- category; failed: the model gave no answer. Only pending is ever sent.
  status          text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'submitted', 'sorted', 'none', 'failed')),
  batch_id        text CHECK (length(batch_id) <= 200),
  categories      text[] NOT NULL DEFAULT '{}' CHECK (cardinality(categories) <= 20),
  decided_at      timestamptz,
  prompt_version  integer,
  UNIQUE (company_id, source_job_id)
);
CREATE INDEX board_job_candidates_company_idx ON app.board_job_candidates (company_id);
CREATE INDEX board_job_candidates_pending_idx ON app.board_job_candidates (first_seen_at) WHERE status = 'pending';
CREATE INDEX board_job_candidates_batch_idx ON app.board_job_candidates (batch_id) WHERE status = 'submitted';
SELECT app.apply_reference_rls('app.board_job_candidates', 'false');
CREATE POLICY board_job_candidates_system ON app.board_job_candidates TO nextkin_maintenance USING (true) WITH CHECK (true);
GRANT INSERT, UPDATE, DELETE ON app.board_job_candidates TO nextkin_maintenance;

CREATE TABLE app.board_sort_runs (
  id                 uuid PRIMARY KEY DEFAULT app.uuid_v7(),
  mode               text NOT NULL CHECK (mode IN ('batch', 'direct')),
  batch_id           text CHECK (length(batch_id) <= 200),
  submitted_at       timestamptz NOT NULL DEFAULT now(),
  ended_at           timestamptz,
  jobs               integer NOT NULL DEFAULT 0 CHECK (jobs >= 0),
  sorted             integer NOT NULL DEFAULT 0 CHECK (sorted >= 0),
  none               integer NOT NULL DEFAULT 0 CHECK (none >= 0),
  failed             integer NOT NULL DEFAULT 0 CHECK (failed >= 0),
  input_tokens       bigint NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  output_tokens      bigint NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  cache_read_tokens  bigint NOT NULL DEFAULT 0 CHECK (cache_read_tokens >= 0),
  cache_write_tokens bigint NOT NULL DEFAULT 0 CHECK (cache_write_tokens >= 0)
);
CREATE INDEX board_sort_runs_submitted_idx ON app.board_sort_runs (submitted_at DESC);
CREATE INDEX board_sort_runs_open_idx ON app.board_sort_runs (submitted_at) WHERE ended_at IS NULL;
SELECT app.apply_reference_rls('app.board_sort_runs', 'false');
CREATE POLICY board_sort_runs_system ON app.board_sort_runs TO nextkin_maintenance USING (true) WITH CHECK (true);
GRANT INSERT, UPDATE, DELETE ON app.board_sort_runs TO nextkin_maintenance;
