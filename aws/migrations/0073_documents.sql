-- 0073 · Files a person brings (audit H10, M1; toreview §324): the Documents page's library, and a
-- file attached to an assistant message. The bytes go through app.uploads like a resume's: nothing is
-- read or handed back before its scan is clean. `content` is the file's own text, read once, so the
-- assistant can answer about it again later. Gone with the account; included in a data export.

SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- squawk-ignore ban-drop-constraint
ALTER TABLE app.uploads DROP CONSTRAINT uploads_purpose_check;
ALTER TABLE app.uploads ADD CONSTRAINT uploads_purpose_check CHECK (purpose IN ('resume', 'jd', 'avatar', 'document')) NOT VALID;

CREATE TABLE app.documents (
  id          uuid PRIMARY KEY DEFAULT app.uuid_v7(),
  user_id     uuid NOT NULL REFERENCES app.users (id) ON DELETE CASCADE,
  upload_id   uuid NOT NULL UNIQUE,
  title       text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  kind        text NOT NULL DEFAULT 'other' CHECK (kind IN ('certificate', 'cover_letter', 'id_proof', 'resume', 'other')),
  -- False for a file that only came with an assistant message: it never shows in the library.
  in_library  boolean NOT NULL DEFAULT true,
  read_status text NOT NULL DEFAULT 'waiting' CHECK (read_status IN ('waiting', 'ready', 'no_text', 'failed')),
  content     text CHECK (length(content) <= 40000),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (upload_id, user_id) REFERENCES app.uploads (id, user_id) ON DELETE CASCADE
);
CREATE INDEX documents_user_idx ON app.documents (user_id, created_at DESC);
CREATE TRIGGER documents_touch BEFORE UPDATE ON app.documents FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
SELECT app.apply_owner_rls('app.documents');
-- These can be ID proofs: no staff role reads them.
DROP POLICY staff_read ON app.documents;
REVOKE SELECT ON app.documents FROM nextkin_readonly;
