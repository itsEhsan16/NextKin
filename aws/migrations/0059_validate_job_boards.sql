-- 0059 · Validates the job-table checks 0058 widened for the `boards` provider.

SET lock_timeout = '5s';
SET statement_timeout = '60s';

ALTER TABLE app.jobs_cache VALIDATE CONSTRAINT jobs_cache_provider_check;
ALTER TABLE app.jobs_cache VALIDATE CONSTRAINT jobs_cache_country_check;
ALTER TABLE app.job_provider_configs VALIDATE CONSTRAINT job_provider_configs_provider_check;
