-- 0041 · Photos in problem reports (07 UX-009, SEC-073, 10 §8). At most three per report, re-encoded before they get here,
-- encrypted with the personal-data key, kept 180 days. They live in the database until there is object storage (OPS-D05),
-- so residency, backups and deletion follow the rest. support_cases.photo_urls stays empty. Forward-only.
CREATE TABLE support_photos (
  id          uuid PRIMARY KEY,
  case_id     uuid NOT NULL REFERENCES support_cases(id),
  photo_enc   bytea NOT NULL CHECK (octet_length(photo_enc) <= 3145728),
  created_at  timestamptz NOT NULL
);
ALTER TABLE support_photos ALTER COLUMN photo_enc SET STORAGE EXTERNAL; -- ciphertext does not compress
CREATE INDEX support_photos_case ON support_photos (case_id, created_at);
CREATE INDEX support_photos_age ON support_photos (created_at);
ALTER TABLE support_photos ENABLE ROW LEVEL SECURITY;
CREATE POLICY system_all ON support_photos TO app_system USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON support_photos TO app_system;

-- The customer side can add to a report it can see (order_support_thread checks the person or the order link) for an hour
-- after making it, and can't read any photo back. The same upload again (same id) changes nothing.
CREATE FUNCTION support_photo_add(p_id uuid, p_order uuid, p_case uuid, p_photo_enc bytea, p_now timestamptz) RETURNS text
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
BEGIN
  PERFORM 1 FROM order_support_thread(p_order) t WHERE t.case_id = p_case AND t.status <> 'CLOSED' AND t.opened_at > p_now - interval '1 hour';
  IF NOT FOUND THEN RETURN 'GONE'; END IF;
  PERFORM 1 FROM support_cases WHERE id = p_case FOR UPDATE; -- two uploads at once count one after the other
  IF EXISTS (SELECT 1 FROM support_photos WHERE id = p_id AND case_id = p_case) THEN RETURN 'OK'; END IF;
  IF (SELECT count(*) FROM support_photos WHERE case_id = p_case) >= 3 THEN RETURN 'FULL'; END IF;
  INSERT INTO support_photos (id, case_id, photo_enc, created_at) VALUES (p_id, p_case, p_photo_enc, p_now);
  RETURN 'OK';
END $$;
REVOKE ALL ON FUNCTION support_photo_add(uuid, uuid, uuid, bytea, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION support_photo_add(uuid, uuid, uuid, bytea, timestamptz) TO app_rw;
