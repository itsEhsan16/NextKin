-- 0067 · Validates 0066's widened queue check.

SET lock_timeout = '5s';
SET statement_timeout = '60s';

ALTER TABLE app.outbox VALIDATE CONSTRAINT outbox_queue_check;
