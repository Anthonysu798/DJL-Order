-- 0018 · Order board (specs/08 §4, 04 §6). Hand-written, forward-only.
--
-- Accept with changes removes items at acceptance. order_items is an append-only snapshot (0010), so removals are
-- their own append-only rows; the order's money columns are updated to the repriced amounts and the capture uses the
-- new total. A board answer to a customer's cancel request (EC-163) is an order_events row; nothing here stores PII.

CREATE TABLE order_item_removals (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id      uuid NOT NULL REFERENCES orders(id),
  order_item_id uuid NOT NULL REFERENCES order_items(id),
  quantity      smallint NOT NULL CHECK (quantity BETWEEN 1 AND 99),
  removed_by    uuid REFERENCES users(id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (order_item_id)                                   -- one change set per order (accept happens once)
);
CREATE INDEX order_item_removals_order ON order_item_removals (order_id);

ALTER TABLE order_item_removals ENABLE ROW LEVEL SECURITY;
CREATE POLICY via_order ON order_item_removals TO app_rw USING (app_order_visible(order_id)) WITH CHECK (app_order_visible(order_id));
GRANT SELECT, INSERT ON order_item_removals TO app_rw;
GRANT SELECT, INSERT, UPDATE, DELETE ON order_item_removals TO app_system;
REVOKE UPDATE, DELETE ON order_item_removals FROM app_rw;
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON order_item_removals FOR EACH ROW EXECUTE FUNCTION forbid_change();

-- Board reads: live orders of one store by status, and today's history.
CREATE INDEX orders_store_board ON orders (store_id, fulfillment_status, placed_at DESC);
-- SSE tail: new timeline rows for one store's orders after a known event id.
CREATE INDEX order_events_order_id ON order_events (order_id, id);
