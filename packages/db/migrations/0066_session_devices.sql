-- 0066_session_devices: hand-written. 09 §1, SEC-013: a person sees where they are signed in and can end any of it.
-- A session remembers the browser and the address it was opened from. Both are personal data, so they live only as long
-- as the session can be shown to its owner: ending it (sign-out, "end this session", a reset, erase_person, which all
-- set revoked_at) forgets them in the same statement. Store tablets (kind DEVICE) leave both empty.
-- Row-level security is unchanged (0013): a request reads and changes only its own session or its own user's.
-- Forward-only.

ALTER TABLE web_sessions
  ADD COLUMN user_agent text CHECK (char_length(user_agent) <= 300),  -- cleaned and cut by core (identity/sessionDevice.ts)
  ADD COLUMN created_ip inet;                                         -- the same trusted source as audit_log.actor_ip

CREATE FUNCTION web_sessions_forget_device() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp
  AS $$
BEGIN
  NEW.user_agent := NULL;
  NEW.created_ip := NULL;
  RETURN NEW;
END;
$$;

CREATE TRIGGER web_sessions_forget_device BEFORE UPDATE ON web_sessions FOR EACH ROW
  WHEN (NEW.revoked_at IS NOT NULL AND (NEW.user_agent IS NOT NULL OR NEW.created_ip IS NOT NULL))
  EXECUTE FUNCTION web_sessions_forget_device();
