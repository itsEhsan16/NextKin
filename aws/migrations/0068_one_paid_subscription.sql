-- migrate:no-transaction
-- 0068 · One live paid subscription per account (audit H2). Staff grants have no gateway id and are
-- left out. Built concurrently, so it is this file's one statement; the runner sets lock_timeout and
-- statement_timeout on the session before a no-transaction file.
-- squawk-ignore require-timeout-settings
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS subscriptions_one_paid_idx ON app.subscriptions (billing_account_id) WHERE gateway_subscription_id IS NOT NULL AND status IN ('trialing', 'active', 'past_due', 'paused');
