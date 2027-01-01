-- 0074 · Validates 0073's widened upload purposes.

SET lock_timeout = '5s';
SET statement_timeout = '60s';

ALTER TABLE app.uploads VALIDATE CONSTRAINT uploads_purpose_check;
