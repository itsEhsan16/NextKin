-- 0058 · Job boards: our own job store, fetched from public company boards (toreview §287, §288).
-- - job_board_companies: the companies whose public Greenhouse, Lever or Ashby board we fetch, and
--   each board's fetch state. The worker spreads them over a 12-hour cycle (jobs/boards/fetchRun.ts).
-- - job_categories: the job types we keep. A job is stored only when it matches an enabled category.
--   Rules are data, so a category is added without a deploy; `auto` ones come from users' desired
--   roles (jobs/boards/discover.ts).
-- - board_jobs: one row per posting, deduplicated by canonical apply URL, closed when it leaves its
--   board. Open rows are readable by the app role: the `boards` job provider serves them.
-- - board_fetch_runs: one row per hourly fetch run, for the admin page.
-- The provider and country checks on the job tables widen for `boards` (NOT VALID; 0059 validates).
-- The 50 companies tested in §287 and the three seed categories are inserted here, before row
-- security is switched on, so no environment needs a reseed. The `boards` provider row and the
-- `jobs.boards` setting are reference data (seed/reference.ts; `pnpm seed --reference-only`).

SET lock_timeout = '5s';
SET statement_timeout = '60s';

CREATE TABLE app.job_board_companies (
  id              uuid PRIMARY KEY DEFAULT app.uuid_v7(),
  source          text NOT NULL CHECK (source IN ('greenhouse', 'lever', 'ashby')),
  token           text NOT NULL CHECK (token ~ '^[A-Za-z0-9._-]{1,120}$'),
  name            text NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
  enabled         boolean NOT NULL DEFAULT true,
  origin          text NOT NULL CHECK (origin IN ('seed', 'staff', 'link')),
  next_fetch_at   timestamptz NOT NULL DEFAULT now(),
  last_fetched_at timestamptz,
  last_status     text CHECK (last_status IN ('ok', 'empty', 'failed', 'gone')),
  last_error      text CHECK (length(last_error) <= 500),
  last_job_count  integer CHECK (last_job_count >= 0),
  failures        integer NOT NULL DEFAULT 0 CHECK (failures >= 0),
  disabled_reason text CHECK (length(disabled_reason) <= 300),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source, token)
);
CREATE INDEX job_board_companies_due_idx ON app.job_board_companies (next_fetch_at) WHERE enabled;
CREATE TRIGGER job_board_companies_touch BEFORE UPDATE ON app.job_board_companies FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TABLE app.job_categories (
  id            uuid PRIMARY KEY DEFAULT app.uuid_v7(),
  slug          text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]{1,80}$'),
  label         text NOT NULL CHECK (length(label) BETWEEN 1 AND 120),
  rules         jsonb NOT NULL CHECK (jsonb_typeof(rules) = 'array' AND jsonb_array_length(rules) BETWEEN 1 AND 20),
  origin        text NOT NULL CHECK (origin IN ('seed', 'auto', 'staff')),
  enabled       boolean NOT NULL DEFAULT true,
  users_wanting integer NOT NULL DEFAULT 0 CHECK (users_wanting >= 0),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER job_categories_touch BEFORE UPDATE ON app.job_categories FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TABLE app.board_jobs (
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
  categories      text[] NOT NULL CHECK (cardinality(categories) BETWEEN 1 AND 20),
  posted_at       timestamptz,
  first_seen_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at    timestamptz NOT NULL DEFAULT now(),
  closed_at       timestamptz,
  UNIQUE (company_id, source_job_id)
);
CREATE INDEX board_jobs_company_idx ON app.board_jobs (company_id);
CREATE INDEX board_jobs_open_categories_idx ON app.board_jobs USING gin (categories) WHERE closed_at IS NULL;
CREATE INDEX board_jobs_title_trgm_idx ON app.board_jobs USING gin (lower(title) gin_trgm_ops);
SELECT app.apply_reference_rls('app.board_jobs', 'closed_at IS NULL');
CREATE POLICY board_jobs_system ON app.board_jobs TO nextkin_maintenance USING (true) WITH CHECK (true);
GRANT INSERT, UPDATE, DELETE ON app.board_jobs TO nextkin_maintenance;

CREATE TABLE app.board_fetch_runs (
  id            uuid PRIMARY KEY DEFAULT app.uuid_v7(),
  started_at    timestamptz NOT NULL,
  finished_at   timestamptz NOT NULL,
  boards        integer NOT NULL CHECK (boards >= 0),
  failed_boards integer NOT NULL CHECK (failed_boards >= 0),
  jobs_seen     integer NOT NULL CHECK (jobs_seen >= 0),
  jobs_stored   integer NOT NULL CHECK (jobs_stored >= 0),
  jobs_closed   integer NOT NULL CHECK (jobs_closed >= 0)
);
CREATE INDEX board_fetch_runs_started_idx ON app.board_fetch_runs (started_at DESC);
SELECT app.apply_reference_rls('app.board_fetch_runs', 'false');
CREATE POLICY board_fetch_runs_system ON app.board_fetch_runs TO nextkin_maintenance USING (true) WITH CHECK (true);
GRANT INSERT, DELETE ON app.board_fetch_runs TO nextkin_maintenance;

-- squawk-ignore ban-drop-constraint
ALTER TABLE app.jobs_cache DROP CONSTRAINT jobs_cache_provider_check;
ALTER TABLE app.jobs_cache
  ADD CONSTRAINT jobs_cache_provider_check CHECK (provider IN ('adzuna', 'jsearch', 'fixture', 'boards')) NOT VALID;
-- squawk-ignore ban-drop-constraint
ALTER TABLE app.jobs_cache DROP CONSTRAINT jobs_cache_country_check;
ALTER TABLE app.jobs_cache
  ADD CONSTRAINT jobs_cache_country_check CHECK (provider IN ('fixture', 'boards') OR country IN ('US', 'DE', 'AU')) NOT VALID;
-- squawk-ignore ban-drop-constraint
ALTER TABLE app.job_provider_configs DROP CONSTRAINT job_provider_configs_provider_check;
ALTER TABLE app.job_provider_configs
  ADD CONSTRAINT job_provider_configs_provider_check CHECK (provider IN ('adzuna', 'jsearch', 'fixture', 'boards')) NOT VALID;

INSERT INTO app.job_board_companies (source, token, name, origin) VALUES
  ('greenhouse', 'stripe', 'Stripe', 'seed'),
  ('greenhouse', 'airbnb', 'Airbnb', 'seed'),
  ('greenhouse', 'discord', 'Discord', 'seed'),
  ('greenhouse', 'figma', 'Figma', 'seed'),
  ('greenhouse', 'databricks', 'Databricks', 'seed'),
  ('greenhouse', 'robinhood', 'Robinhood', 'seed'),
  ('greenhouse', 'coinbase', 'Coinbase', 'seed'),
  ('greenhouse', 'dropbox', 'Dropbox', 'seed'),
  ('greenhouse', 'gitlab', 'GitLab', 'seed'),
  ('greenhouse', 'cloudflare', 'Cloudflare', 'seed'),
  ('greenhouse', 'datadog', 'Datadog', 'seed'),
  ('greenhouse', 'twilio', 'Twilio', 'seed'),
  ('greenhouse', 'reddit', 'Reddit', 'seed'),
  ('greenhouse', 'pinterest', 'Pinterest', 'seed'),
  ('greenhouse', 'lyft', 'Lyft', 'seed'),
  ('greenhouse', 'instacart', 'Instacart', 'seed'),
  ('greenhouse', 'asana', 'Asana', 'seed'),
  ('greenhouse', 'elastic', 'Elastic', 'seed'),
  ('greenhouse', 'mongodb', 'MongoDB', 'seed'),
  ('greenhouse', 'okta', 'Okta', 'seed'),
  ('greenhouse', 'gusto', 'Gusto', 'seed'),
  ('greenhouse', 'brex', 'Brex', 'seed'),
  ('greenhouse', 'affirm', 'Affirm', 'seed'),
  ('greenhouse', 'samsara', 'Samsara', 'seed'),
  ('greenhouse', 'anthropic', 'Anthropic', 'seed'),
  ('greenhouse', 'airtable', 'Airtable', 'seed'),
  ('greenhouse', 'duolingo', 'Duolingo', 'seed'),
  ('greenhouse', 'toast', 'Toast', 'seed'),
  ('greenhouse', 'squarespace', 'Squarespace', 'seed'),
  ('greenhouse', 'roblox', 'Roblox', 'seed'),
  ('lever', 'palantir', 'Palantir', 'seed'),
  ('lever', 'zoox', 'Zoox', 'seed'),
  ('lever', 'outreach', 'Outreach', 'seed'),
  ('lever', 'binance', 'Binance', 'seed'),
  ('lever', 'cred', 'CRED', 'seed'),
  ('lever', 'meesho', 'Meesho', 'seed'),
  ('lever', 'jumpcloud', 'JumpCloud', 'seed'),
  ('ashby', 'ramp', 'Ramp', 'seed'),
  ('ashby', 'notion', 'Notion', 'seed'),
  ('ashby', 'linear', 'Linear', 'seed'),
  ('ashby', 'openai', 'OpenAI', 'seed'),
  ('ashby', 'supabase', 'Supabase', 'seed'),
  ('ashby', 'posthog', 'PostHog', 'seed'),
  ('ashby', 'replit', 'Replit', 'seed'),
  ('ashby', 'clickhouse', 'ClickHouse', 'seed'),
  ('ashby', 'sentry', 'Sentry', 'seed'),
  ('ashby', 'zapier', 'Zapier', 'seed'),
  ('ashby', 'lemonade', 'Lemonade', 'seed'),
  ('ashby', 'snowflake', 'Snowflake', 'seed'),
  ('ashby', 'vanta', 'Vanta', 'seed')
ON CONFLICT (source, token) DO NOTHING;

-- The seed categories reproduce the §287 test's sorting (evals/boards/classify.ts). A rule matches
-- when every title group has a phrase in the title, no `titleNone` phrase is there, the description's
-- opening has a `descriptionLeadAny` phrase (when given) and each skill group has a skill in it.
INSERT INTO app.job_categories (slug, label, rules, origin) VALUES
  ('full-stack', 'Full stack', '[
     {"titleGroups": [["full stack", "fullstack"], ["engineer", "engineering", "developer", "programmer", "swe", "sde"]],
      "titleNone": ["manager", "director", "recruiter", "recruiting", "sales", "designer", "head of", "vp", "vice president", "account executive", "marketing", "product owner", "scrum master", "evangelist", "advocate", "chip", "silicon", "asic", "rtl", "fpga", "hardware"]}
   ]', 'seed'),
  ('java-full-stack', 'Java full stack', '[
     {"titleGroups": [["full stack", "fullstack"], ["java", "spring", "j2ee"]],
      "titleNone": ["manager", "director", "recruiter", "recruiting", "sales", "designer", "head of", "vp", "vice president", "account executive", "marketing"]},
     {"titleGroups": [["full stack", "fullstack"], ["engineer", "engineering", "developer", "programmer", "swe", "sde"]],
      "titleNone": ["manager", "director", "recruiter", "recruiting", "sales", "designer", "head of", "vp", "vice president", "account executive", "marketing"],
      "skillGroups": [["java", "spring-boot", "spring", "j2ee", "hibernate"], ["react", "angular", "vue", "nextjs", "svelte"]]}
   ]', 'seed'),
  ('frontend', 'Frontend', '[
     {"titleGroups": [["front end", "frontend", "ui engineer", "ui developer", "web engineer", "web developer", "react", "angular", "vue"], ["engineer", "engineering", "developer", "programmer", "swe", "sde"]],
      "titleNone": ["manager", "director", "recruiter", "recruiting", "sales", "designer", "head of", "vp", "vice president", "account executive", "marketing", "product owner", "scrum master", "evangelist", "advocate", "chip", "silicon", "asic", "rtl", "fpga", "hardware"]},
     {"titleGroups": [["software engineer", "software developer"]],
      "titleNone": ["manager", "director", "backend", "back end", "infrastructure", "data", "machine learning", "ml", "security", "mobile", "ios", "android", "embedded", "firmware"],
      "descriptionLeadAny": ["front end", "frontend"],
      "skillGroups": [["react", "angular", "vue", "nextjs", "svelte"]]}
   ]', 'seed')
ON CONFLICT (slug) DO NOTHING;

-- Row security goes on after the seed rows: under FORCE it binds the owner role too.
SELECT app.apply_reference_rls('app.job_board_companies', 'enabled');
CREATE POLICY job_board_companies_system ON app.job_board_companies TO nextkin_maintenance USING (true) WITH CHECK (true);
GRANT INSERT, UPDATE ON app.job_board_companies TO nextkin_maintenance;
SELECT app.apply_reference_rls('app.job_categories', 'enabled');
CREATE POLICY job_categories_system ON app.job_categories TO nextkin_maintenance USING (true) WITH CHECK (true);
GRANT INSERT, UPDATE ON app.job_categories TO nextkin_maintenance;
