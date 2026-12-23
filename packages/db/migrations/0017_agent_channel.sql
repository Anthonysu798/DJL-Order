-- 0017 · Agent channel (specs/06 §4, §11). Hand-written, forward-only.
--
-- A linked MCP call carries an OAuth subject (`sub`), not a Maple user id. Before any user context exists the server
-- must map the subject to users.auth_subject, creating the user on first sight (06 §11 "sub → users.auth_subject").
-- Like auth_user_id_for_email (0013) this is a narrow definer function: it returns the id and review flag of an ACTIVE
-- user and nothing else. Locked or deleted accounts get no row, so the edge answers as if unlinked.

CREATE FUNCTION auth_user_for_subject(p_subject text, p_new_id uuid, p_now timestamptz)
  RETURNS TABLE (user_id uuid, review_mode boolean)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
BEGIN
  IF p_subject IS NULL OR char_length(p_subject) NOT BETWEEN 3 AND 200 THEN
    RAISE EXCEPTION 'invalid subject' USING ERRCODE = '22023';
  END IF;
  INSERT INTO users (id, auth_subject, created_at, updated_at) VALUES (p_new_id, p_subject, p_now, p_now)
    ON CONFLICT (auth_subject) DO NOTHING;
  RETURN QUERY SELECT u.id, u.review_mode FROM users u WHERE u.auth_subject = p_subject AND u.status = 'ACTIVE';
END $$;

REVOKE ALL ON FUNCTION auth_user_for_subject(text, uuid, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_user_for_subject(text, uuid, timestamptz) TO app_rw, app_system;

-- list_my_orders pages by (placed_at, id) for one user.
CREATE INDEX orders_user_page ON orders (user_id, placed_at DESC, id DESC);
