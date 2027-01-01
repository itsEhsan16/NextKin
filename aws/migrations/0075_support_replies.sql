-- 0075 · The support queue in the admin portal (audit A4). Additive: the code running before it
-- neither reads nor writes any of this.
-- - support_tickets gains a status, so staff can work through them. Every ticket sent so far is open.
-- - support_replies holds what staff wrote back. It names the ticket, never the person, and the app
--   role cannot read it, so a reply never appears in a data export (services/privacy.ts reads what the
--   app role may). Deleting an account deletes its tickets, and a ticket's replies go with it.

SET lock_timeout = '5s';
SET statement_timeout = '60s';

ALTER TABLE app.support_tickets
  ADD COLUMN status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  ADD COLUMN closed_at timestamptz;

CREATE TABLE app.support_replies (
  id         uuid PRIMARY KEY DEFAULT app.uuid_v7(),
  ticket_id  uuid NOT NULL REFERENCES app.support_tickets (id) ON DELETE CASCADE,
  staff_id   uuid NOT NULL,
  message    text NOT NULL CHECK (length(message) BETWEEN 1 AND 5000),
  -- When the email went out; null while it waits in the outbox.
  emailed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX support_replies_ticket_idx ON app.support_replies (ticket_id, created_at);
ALTER TABLE app.support_replies ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.support_replies FORCE ROW LEVEL SECURITY;
CREATE POLICY support_replies_system ON app.support_replies TO nextkin_maintenance USING (true) WITH CHECK (true);
CREATE POLICY support_replies_staff_read ON app.support_replies FOR SELECT TO nextkin_readonly
  USING (app.current_app_role() IN ('admin', 'support'));
GRANT SELECT, INSERT, UPDATE, DELETE ON app.support_replies TO nextkin_maintenance;
GRANT SELECT ON app.support_replies TO nextkin_readonly;
