-- The outbox is read every second and only ever grew (13 §6.3 "Queue"). Each index serves one question the worker keeps asking:
-- what became of this order's effect, whose lease ran out or gave up, which order nobody answered, which event waits.
CREATE INDEX outbox_aggregate ON outbox (aggregate_id, topic);
CREATE INDEX outbox_unsettled ON outbox (status, available_at) WHERE status IN ('IN_FLIGHT', 'UNKNOWN', 'DEAD');
CREATE INDEX outbox_old_news ON outbox (created_at) WHERE status = 'DONE';
CREATE INDEX orders_unanswered ON orders (accept_deadline_at) WHERE fulfillment_status = 'PLACED';
CREATE INDEX exceptions_outbox ON order_exceptions ((details ->> 'outbox_id')) WHERE details ? 'outbox_id';
CREATE INDEX inbound_webhooks_waiting ON inbound_webhooks (received_at) WHERE processed_at IS NULL;
CREATE INDEX inbound_webhooks_old ON inbound_webhooks (received_at) WHERE processed_at IS NOT NULL;
GRANT DELETE ON outbox, inbound_webhooks TO app_system;
