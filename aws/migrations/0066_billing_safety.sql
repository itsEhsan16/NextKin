-- 0066 · What safe billing needs (toreview §323; audit H1–H5, M9–M11, M22):
-- - a `billing` queue, so a payment event never waits behind a nightly job;
-- - when each subscription's state was last read from the gateway, so older news never overwrites newer;
-- - the checkout an account has open, so a second tab gets the same page and deletion can close it;
-- - why a subscription was given back (sold outside our countries, or a second one);
-- - a pause that starts at the end of the paid period;
-- - the gateway's invoice (its PDF is fetched fresh), what was refunded, and whether the invoice went out;
-- - events parked until the one they depend on arrives;
-- - payment records that outlive a deleted account, without the person.
-- The widened check is added NOT VALID here and validated in 0067. The index is 0068.

SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- squawk-ignore ban-drop-constraint
ALTER TABLE app.outbox DROP CONSTRAINT outbox_queue_check;
ALTER TABLE app.outbox ADD CONSTRAINT outbox_queue_check CHECK (queue IN ('generation-priority', 'generation-standard', 'maintenance', 'billing')) NOT VALID;

ALTER TABLE app.subscriptions
  ADD COLUMN gateway_updated_at timestamptz,
  ADD COLUMN pause_starts_at timestamptz,
  ADD COLUMN refused text CHECK (refused IN ('country', 'duplicate'));

ALTER TABLE app.payments
  ADD COLUMN gateway_invoice_id text,
  ADD COLUMN refunded_minor bigint NOT NULL DEFAULT 0 CHECK (refunded_minor >= 0),
  ADD COLUMN invoice_emailed_at timestamptz;

-- The hosted checkout that is still open. `open_checkout_key` is what it was made for (plan, price,
-- currency): the same key hands the same page back, another one closes it first.
ALTER TABLE app.billing_accounts
  ADD COLUMN open_checkout_id text,
  ADD COLUMN open_checkout_url text,
  ADD COLUMN open_checkout_key text,
  ADD COLUMN open_checkout_expires_at timestamptz;

ALTER TABLE app.webhook_events
  ADD COLUMN customer_ref text,
  ADD COLUMN parked_at timestamptz;

-- Accounting records kept after an account is purged: what was charged and refunded, never by whom.
-- There is no user id, account id, email or name here, and only the maintenance role can read it.
CREATE TABLE app.billing_ledger (
  id                 uuid PRIMARY KEY DEFAULT app.uuid_v7(),
  gateway            text NOT NULL,
  gateway_payment_id text NOT NULL UNIQUE,
  gateway_invoice_id text,
  invoice_number     text,
  plan_id            text,
  billing_country    char(2),
  amount_minor       bigint NOT NULL CHECK (amount_minor >= 0),
  tax_minor          bigint NOT NULL DEFAULT 0 CHECK (tax_minor >= 0),
  refunded_minor     bigint NOT NULL DEFAULT 0 CHECK (refunded_minor >= 0),
  currency           char(3) NOT NULL CHECK (currency IN ('USD', 'EUR', 'AUD')),
  status             text NOT NULL,
  occurred_at        timestamptz NOT NULL,
  recorded_at        timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE app.billing_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.billing_ledger FORCE ROW LEVEL SECURITY;
CREATE POLICY ledger_keep ON app.billing_ledger TO nextkin_maintenance USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ON app.billing_ledger TO nextkin_maintenance;
