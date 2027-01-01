-- 0069 · What searching every stored job needs (audit H11; toreview §324).
-- Search read the newest 200 jobs and filtered them in memory. The worker now writes, per job, its
-- words (title, company, categories, skills, place) and what the filters ask: level, workplace, pay
-- in dollars a year, and skills. `search_version` says which reading wrote them; a null or older
-- one is read again, so nothing is computed here and the columns are added at once.

SET lock_timeout = '5s';
SET statement_timeout = '60s';

ALTER TABLE app.board_jobs
  ADD COLUMN search           tsvector,
  ADD COLUMN search_version   integer,
  ADD COLUMN experience_level text CHECK (experience_level IN ('entry', 'mid', 'senior', 'lead')),
  ADD COLUMN workplace        text CHECK (workplace IN ('remote', 'hybrid', 'onsite')),
  ADD COLUMN pay_min_usd      bigint CHECK (pay_min_usd >= 0),
  ADD COLUMN pay_max_usd      bigint CHECK (pay_max_usd >= 0),
  ADD COLUMN skills           text[];
