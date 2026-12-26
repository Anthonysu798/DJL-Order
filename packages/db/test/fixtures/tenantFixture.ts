// Two complete tenants ("a" and "b") touching every tenant-scoped table, for RT-021 cross-tenant tests.
// Ids encode the tenant: a0000000-… / b0000000-…, so a leaked row is recognisable in any table.
export type Tenant = "a" | "b";

export const tid = (t: Tenant, n: number): string => `${t}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

export function tenantIds(t: Tenant) {
  return {
    customer: tid(t, 1), merchantUser: tid(t, 2), merchant: tid(t, 3), store: tid(t, 4), menuVersion: tid(t, 5),
    item: tid(t, 6), group: tid(t, 7), pos: tid(t, 8), cart: tid(t, 9), quote: tid(t, 10), checkout: tid(t, 11),
    order: tid(t, 12), payment: tid(t, 13), delivery: tid(t, 14), feePolicy: tid(t, 15), agentClient: tid(t, 16),
  };
}

/** Group order, credits, referral and rewards (0057, 0058). */
function growthSql(t: Tenant): string {
  const x = tenantIds(t);
  const n = (k: number): string => `'${tid(t, 100 + k)}'`;
  const terms = "(SELECT id FROM growth_terms ORDER BY effective_from LIMIT 1)";
  return `
INSERT INTO group_carts (cart_id, join_key_hash, organizer_name, closes_at, created_at) VALUES ('${x.cart}', sha256('join-${t}'), 'Alex ${t}', now() + interval '1 hour', now());
INSERT INTO group_members (id, cart_id, name, token_hash, joined_at) VALUES (${n(30)}, '${x.cart}', 'Mei ${t}', sha256('member-${t}'), now());
INSERT INTO credit_accounts (user_id) VALUES ('${x.customer}');
INSERT INTO credit_entries (user_id, kind, available_delta_cents, reserved_delta_cents, source, source_id, effect_key, created_at)
  VALUES ('${x.customer}', 'EARN', 500, 0, 'STAFF', ${n(31)}, 'earn-${t}', now());
INSERT INTO order_credits (checkout_id, user_id, store_id, reserved_cents, created_at, updated_at) VALUES ('${x.checkout}', '${x.customer}', '${x.store}', 500, now(), now());
INSERT INTO store_credit_accounts (store_id) VALUES ('${x.store}');
INSERT INTO store_credit_entries (store_id, kind, delta_cents, order_id, effect_key, created_at) VALUES ('${x.store}', 'OWED', 387, '${x.order}', 'owed-${t}', now());
INSERT INTO referral_codes (user_id, code, created_at) VALUES ('${x.customer}', '${t === "a" ? "AAAA2222" : "BBBB2222"}', now());
INSERT INTO referrals (id, inviter_id, friend_id, terms_id, joined_at) VALUES (${n(32)}, '${x.customer}', '${x.merchantUser}', ${terms}, now());
INSERT INTO growth_identities (kind, hash, user_id, first_at) VALUES ('PHONE', sha256('phone-${t}'), '${x.customer}', now());
INSERT INTO reward_stamps (order_id, user_id, store_id, terms_id, day, counts_at) VALUES ('${x.order}', '${x.customer}', '${x.store}', ${terms}, '2026-12-24', now());
INSERT INTO rewards (id, user_id, terms_id, amount_cents, status, created_at) VALUES (${n(33)}, '${x.customer}', ${terms}, 300, 'QUEUED', now());
`;
}

/** The restaurant's own accounts and payouts (0059). */
function connectionsSql(t: Tenant): string {
  const x = tenantIds(t);
  const n = (k: number): string => `'${tid(t, 100 + k)}'`;
  return `
INSERT INTO provider_credentials (id, store_id, provider, sealed, key_version, created_by, created_at) VALUES (${n(34)}, '${x.store}', 'UBER_DIRECT', '\\x0a', 1, '${x.merchantUser}', now());
INSERT INTO courier_accounts (id, store_id, provider, external_customer_id, setup, credentials_id, status, livemode, connected_by, connected_at)
  VALUES (${n(35)}, '${x.store}', 'UBER_DIRECT', 'cust-${t}', 'OWN_KEYS', ${n(34)}, 'ACTIVE', false, '${x.merchantUser}', now());
INSERT INTO provider_connect_states (state_hash, store_id, user_id, provider, expires_at) VALUES (sha256('state-${t}'), '${x.store}', '${x.merchantUser}', 'SQUARE', now() + interval '10 minutes');
INSERT INTO merchant_payouts (id, merchant_id, stripe_account_id, payout_ref, amount_cents, status, livemode, created_at, updated_at)
  VALUES (${n(36)}, '${x.merchant}', 'acct_${t}', 'po_${t}', 10000, 'paid', false, now(), now());
`;
}

/** People around the store: consent, requests, apps, push, drivers, devices, invites. */
function peopleSql(t: Tenant): string {
  const x = tenantIds(t);
  const n = (k: number): string => `'${tid(t, 100 + k)}'`;
  return `
INSERT INTO reviews (id, order_id, user_id, store_id, status) VALUES (${n(13)}, '${x.order}', '${x.customer}', '${x.store}', 'HIDDEN');
INSERT INTO consent_records (user_id, purpose, granted, method, text_version, locale)
  VALUES ('${x.customer}', 'MARKETING_EMAIL', false, 'ACCOUNT_SETTINGS', 'v1', 'en-CA');
INSERT INTO data_subject_requests (id, user_id, kind, due_at) VALUES (${n(14)}, '${x.customer}', 'ACCESS', now() + interval '30 days');
INSERT INTO agent_clients (id, oauth_client_id, host, display_name) VALUES ('${x.agentClient}', 'client-${t}', 'CLAUDE', 'Claude ${t}');
INSERT INTO user_agent_grants (id, user_id, agent_client_id, provider_grant_ref, scopes, connected_at)
  VALUES (${n(15)}, '${x.customer}', '${x.agentClient}', 'grant-${t}', '{}', now());
INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth_secret_enc) VALUES (${n(16)}, '${x.customer}', 'https://push.test/${t}', 'k', '\\x04');
INSERT INTO store_drivers (id, store_id, display_name, phone_e164_enc, phone_hash, invited_by)
  VALUES (${n(17)}, '${x.store}', 'Driver ${t}', '\\x05', '\\x06', '${x.merchantUser}');
INSERT INTO merchant_devices (id, store_id, user_id) VALUES (${n(18)}, '${x.store}', '${x.merchantUser}');
INSERT INTO order_exceptions (id, order_id, store_id, type, severity, sla_due_at)
  VALUES (${n(19)}, '${x.order}', '${x.store}', 'PAYMENT_UNKNOWN', 'P1', now() + interval '1 hour');
INSERT INTO idempotency_keys (actor_key, operation, key, request_hash, status, expires_at)
  VALUES ('user:${x.customer}', 'checkout', 'key-${t}-12345678', '\\x07', 'COMPLETED', now() + interval '1 day');
INSERT INTO merchant_invites (id, merchant_id, email_hash, email_masked, role, invited_by, expires_at)
  VALUES (${n(20)}, '${x.merchant}', '\\x08', 'i•••@tenant-${t}.test', 'STAFF', '${x.merchantUser}', now() + interval '72 hours');
INSERT INTO passkeys (id, user_id, scope, credential_id, public_key, label, created_at)
  VALUES (${n(21)}, '${x.customer}', 'SIGN_IN', 'credential-customer-${t}', '\\x09', 'Phone', now()),
         (${n(22)}, '${x.merchantUser}', 'SIGN_IN', 'credential-merchant-${t}', '\\x09', 'Laptop', now()),
         (${n(23)}, '${x.merchantUser}', 'STAFF', 'credential-staffkey-${t}', '\\x09', 'Console', now());
INSERT INTO web_sessions (id, token_hash, user_id, kind, recent_auth_at, last_seen_at, expires_at, user_agent, created_ip)
  VALUES (${n(45)}, sha256('session-customer-${t}'), '${x.customer}', 'CUSTOMER', now(), now(), now() + interval '30 days', 'Browser of customer ${t}', '${t === "a" ? "203.0.113.10" : "203.0.113.20"}'),
         (${n(46)}, sha256('session-merchant-${t}'), '${x.merchantUser}', 'MERCHANT', now(), now(), now() + interval '12 hours', 'Browser of merchant ${t}', '${t === "a" ? "203.0.113.11" : "203.0.113.21"}');
INSERT INTO payment_customers (user_id, provider, livemode, provider_customer_id, created_at) VALUES ('${x.customer}', 'mock', false, 'cus_${t}', now());
INSERT INTO payment_methods_saved (id, user_id, provider, livemode, provider_customer_id, provider_method_id, brand, last4, exp_month, exp_year, created_at, checked_at)
  VALUES (${n(24)}, '${x.customer}', 'mock', false, 'cus_${t}', 'pm_${t}', 'visa', '4242', 12, 2030, now(), now());
INSERT INTO saved_payment_confirmations (id, code_hash, user_id, channel, cart_id, quote_id, saved_method_id, amount_cents, created_at, expires_at)
  VALUES (${n(25)}, sha256('code-${t}'), '${x.customer}', 'CLAUDE', '${x.cart}', '${x.quote}', ${n(24)}, 1808, now(), now() + interval '10 minutes');
INSERT INTO saved_payment_attempts (id, checkout_id, payment_attempt, user_id, saved_method_id, confirmation_id, amount_cents, created_at, updated_at)
  VALUES (${n(26)}, '${x.checkout}', 0, '${x.customer}', ${n(24)}, ${n(25)}, 1808, now(), now());
INSERT INTO store_permits (id, store_id, kind, number, issuer, expires_on, submitted_by, submitted_at)
  VALUES (${n(27)}, '${x.store}', 'FOOD_PREMISES', 'permit-${t}', 'Toronto Public Health', '2030-01-01', '${x.merchantUser}', now());
INSERT INTO safety_incidents (id, store_id, opened_kind, opened_by, note, orders_since, opened_at)
  VALUES (${n(28)}, '${x.store}', 'RESTAURANT', '${x.merchantUser}', 'Fridge failed overnight', now() - interval '1 day', now());
INSERT INTO safety_order_reviews (incident_id, order_id, outcome, reviewed_by, reviewed_at) VALUES (${n(28)}, '${x.order}', 'CONTACTED', '${x.merchantUser}', now());
${growthSql(t)}${connectionsSql(t)}`;
}

/** SQL that creates one tenant. Run as the table owner (bypasses RLS). */
export function tenantSql(t: Tenant): string {
  const x = tenantIds(t);
  const n = (k: number): string => `'${tid(t, 100 + k)}'`;
  const pt = "'SRID=4326;POINT(-79.39 43.64)'::geography";
  return `
INSERT INTO users (id, auth_subject) VALUES ('${x.customer}', 'cust-${t}'), ('${x.merchantUser}', 'merch-${t}');
INSERT INTO addresses (id, user_id, line1_enc, city, province, postal_code, location, geocode_quality)
  VALUES (${n(1)}, '${x.customer}', '\\x00', 'Toronto', 'ON', 'M5V 2T6', ${pt}, 'ROOFTOP');
INSERT INTO merchants (id, legal_name, operating_name, contact_email, contact_phone_e164)
  VALUES ('${x.merchant}', 'Tenant ${t} Ltd', 'Tenant ${t}', 'owner-${t}@test.maple', '+14165550100');
INSERT INTO merchant_members (merchant_id, user_id, role) VALUES ('${x.merchant}', '${x.merchantUser}', 'OWNER');
INSERT INTO stripe_accounts (merchant_id, account_id) VALUES ('${x.merchant}', 'acct_${t}');
INSERT INTO stores (id, merchant_id, slug, name, phone_e164, address_line1, city, province, postal_code, location)
  VALUES ('${x.store}', '${x.merchant}', 'store-${t}', 'Store ${t}', '+14165550101', '1 King St W', 'Toronto', 'ON', 'M5V 2T6', ${pt});
INSERT INTO store_hours (store_id, weekday, opens_at, closes_at) VALUES ('${x.store}', 1, '09:00', '21:00');
INSERT INTO store_hours_overrides (id, store_id, date, closed) VALUES (${n(2)}, '${x.store}', '2026-12-25', true);
INSERT INTO delivery_zones (id, store_id, kind, mode, radius_m) VALUES (${n(3)}, '${x.store}', 'RADIUS', 'PLATFORM_COURIER_API', 3000);
INSERT INTO fee_policies (id, store_id, payer, amount_cents, effective_from, approved_by)
  VALUES ('${x.feePolicy}', '${x.store}', 'CUSTOMER', 100, now(), '${x.merchantUser}');
INSERT INTO pos_connections (id, store_id, provider, external_merchant_id, external_location_id, credentials_secret_ref, scopes, capabilities, status)
  VALUES ('${x.pos}', '${x.store}', 'MOCK', 'em-${t}', 'el-${t}', 'secret-ref-${t}', '{}', '{}', 'ACTIVE');
INSERT INTO external_mappings (pos_connection_id, entity, stable_key, external_id) VALUES ('${x.pos}', 'ITEM', 'item-1', 'ext-${t}');
INSERT INTO menu_versions (id, store_id, version_no, source, status, content_hash) VALUES ('${x.menuVersion}', '${x.store}', 1, 'MANUAL', 'DRAFT', '\\x01'); -- filled as a draft, published below (0012 guards)
UPDATE stores SET active_menu_version_id = '${x.menuVersion}', version = version + 1 WHERE id = '${x.store}';
INSERT INTO menu_categories (id, menu_version_id, name, sort) VALUES (${n(4)}, '${x.menuVersion}', 'Mains', 1);
INSERT INTO menu_items (id, menu_version_id, category_id, stable_key, name, price_cents, tax_category, sort)
  VALUES ('${x.item}', '${x.menuVersion}', ${n(4)}, 'item-1', 'Noodles ${t}', 1500, 'PREPARED_FOOD', 1);
INSERT INTO modifier_groups (id, menu_version_id, stable_key, name, max_select) VALUES ('${x.group}', '${x.menuVersion}', 'size', 'Size', 1);
INSERT INTO modifier_options (id, group_id, stable_key, name, sort) VALUES (${n(5)}, '${x.group}', 'large', 'Large', 1);
INSERT INTO item_modifier_groups (item_id, group_id, sort) VALUES ('${x.item}', '${x.group}', 1);
UPDATE menu_versions SET status = 'PUBLISHED', published_at = now() WHERE id = '${x.menuVersion}';
INSERT INTO item_availability (store_id, stable_key, kind) VALUES ('${x.store}', 'item-1', 'ITEM');
INSERT INTO carts (id, store_id, user_id, channel, menu_version_id, expires_at)
  VALUES ('${x.cart}', '${x.store}', '${x.customer}', 'WEB', '${x.menuVersion}', now() + interval '2 hours');
INSERT INTO cart_items (id, cart_id, menu_item_id, stable_key, quantity, sort) VALUES (${n(6)}, '${x.cart}', '${x.item}', 'item-1', 1, 1);
INSERT INTO delivery_quotes (id, cart_id, provider, fee_cents, fee_low_cents, customer_fee_cents, expires_at, precision)
  VALUES (${n(7)}, '${x.cart}', 'MOCK', 699, 499, 699, now() + interval '10 minutes', 'ESTIMATE'); -- 0021: ESTIMATE carries its range
INSERT INTO quotes (id, cart_id, cart_revision, store_id, menu_version_id, fulfillment_type, fee_policy_id, tax_rules_version,
  lines, subtotal_cents, service_fee_cents, tax_cents, tax_breakdown, total_cents, expires_at, hash, body)
  VALUES ('${x.quote}', '${x.cart}', 0, '${x.store}', '${x.menuVersion}', 'PICKUP', '${x.feePolicy}', 'CA-2026.12.1',
  '[]', 1500, 100, 208, '[]', 1808, now() + interval '15 minutes', '\\x02', '{}');
INSERT INTO checkouts (id, cart_id, user_id, quote_id, link_token_hash, expires_at)
  VALUES ('${x.checkout}', '${x.cart}', '${x.customer}', '${x.quote}', '\\x03', now() + interval '30 minutes');
INSERT INTO orders (id, short_code, store_id, merchant_id, user_id, checkout_id, quote_id, cart_id, channel, fulfillment_type,
  subtotal_cents, service_fee_cents, delivery_fee_cents, tax_cents, tip_cents, discount_cents, total_cents, accept_deadline_at, customer_name_for_pickup)
  VALUES ('${x.order}', '${t.toUpperCase()}7P2QX', '${x.store}', '${x.merchant}', '${x.customer}', '${x.checkout}', '${x.quote}', '${x.cart}', 'WEB', 'PICKUP',
  1500, 100, 0, 208, 0, 0, 1808, now() + interval '3 minutes', 'Alex ${t.toUpperCase()}.');
INSERT INTO order_items (id, order_id, menu_item_id, stable_key, name, quantity, unit_price_cents, options, line_subtotal_cents, line_tax_cents)
  VALUES (${n(8)}, '${x.order}', '${x.item}', 'item-1', 'Noodles', 1, 1500, '[]', 1500, 195);
INSERT INTO order_events (order_id, type, dimension, actor_kind) VALUES ('${x.order}', 'PLACED', 'FULFILLMENT', 'system');
INSERT INTO payments (id, order_id, stripe_account_id, payment_intent_id, status, amount_authorized_cents, application_fee_cents, capture_before)
  VALUES ('${x.payment}', '${x.order}', 'acct_${t}', 'pi_${t}', 'AUTHORIZED', 1808, 113, now() + interval '7 days');
INSERT INTO refunds (id, payment_id, order_id, amount_cents, allocation, reason, requested_by_kind, status, effect_key)
  VALUES (${n(9)}, '${x.payment}', '${x.order}', 100, '{}', 'GOODWILL', 'support', 'REQUESTED', 'refund-${t}');
INSERT INTO disputes (id, payment_id, order_id, stripe_dispute_id, amount_cents, status)
  VALUES (${n(10)}, '${x.payment}', '${x.order}', 'dp_${t}', 1808, 'needs_response');
INSERT INTO deliveries (id, order_id, provider, status) VALUES ('${x.delivery}', '${x.order}', 'MOCK', 'REQUESTED');
INSERT INTO delivery_events (delivery_id, occurred_at) VALUES ('${x.delivery}', now());
INSERT INTO notifications (id, order_id, recipient_kind, recipient_id, channel, template, locale, status, effect_key)
  VALUES (${n(11)}, '${x.order}', 'customer', '${x.customer}', 'EMAIL', 'order_placed', 'en-CA', 'QUEUED', 'notif-${t}');
INSERT INTO support_cases (id, order_id, user_id, store_id, category, channel) VALUES (${n(12)}, '${x.order}', '${x.customer}', '${x.store}', 'OTHER', 'WEB');
INSERT INTO support_messages (id, case_id, order_id, thread, author, author_id, body) VALUES (${n(21)}, ${n(12)}, '${x.order}', 'INTERNAL', 'STAFF', '${x.merchantUser}', 'note ${t}');
INSERT INTO fee_policy_proposals (id, store_id, payer, amount_cents, effective_from, reason, proposed_by)
  VALUES (${n(22)}, '${x.store}', 'CUSTOMER', 150, now() + interval '30 days', 'pilot terms ${t}', '${x.merchantUser}');
INSERT INTO staff_notices (id, kind, roles, target_id, event_key, created_at) VALUES (${n(47)}, 'STORE_SUBMITTED', '{OPS,ADMIN}', '${x.store}', 'store-submitted-${t}', date_trunc('milliseconds', now()));
INSERT INTO staff_notice_reads (notice_id, user_id, read_at) VALUES (${n(47)}, '${x.merchantUser}', now());
${peopleSql(t)}`;
}
