-- 0064: AI output reports (Google Play's AI-generated content policy; toreview §306).
-- A report of something the AI wrote is filed as a support ticket with its own topic, 'ai_report',
-- carrying the reported text. Only the topic list changes; the table, its RLS and its grants stay.

SET lock_timeout = '5s';
SET statement_timeout = '60s';

ALTER TABLE app.support_tickets DROP CONSTRAINT support_tickets_topic_check;
ALTER TABLE app.support_tickets ADD CONSTRAINT support_tickets_topic_check
  CHECK (topic IN ('question', 'bug', 'billing', 'account', 'feedback', 'ai_report'));
