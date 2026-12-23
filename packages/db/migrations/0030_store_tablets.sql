-- 0030_store_tablets: hand-written. 08 §7a: a store tablet has its own sign-in (web_sessions.kind DEVICE); other rows
-- are screens that have the board open. Heartbeats decide who is receiving orders (MRC-013, MRC-017).
ALTER TABLE merchant_devices ADD COLUMN store_tablet boolean NOT NULL DEFAULT false;
ALTER TABLE merchant_devices ADD CONSTRAINT merchant_devices_label_check CHECK (char_length(label) <= 40);
CREATE INDEX merchant_devices_live ON merchant_devices(store_id, last_heartbeat_at) WHERE revoked_at IS NULL;
-- A device sign-in without its device, or the other way round, could never be taken away.
ALTER TABLE web_sessions ADD CONSTRAINT web_sessions_device_check CHECK ((kind = 'DEVICE') = (device_id IS NOT NULL));
