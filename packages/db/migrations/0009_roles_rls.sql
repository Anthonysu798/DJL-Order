-- 0009_roles_rls: hand-written. Implements specs/01 §3.1 (row-level security) and specs/14 RT-021.
-- Model: fail closed. No actor context = no rows. A child row is visible only if its parent row is visible
-- (policies query the parent, and that query is itself filtered by the parent's policy).

-- ── Roles: NOLOGIN groups. Login users are created per environment and granted one of these. ──
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rw') THEN CREATE ROLE app_rw NOLOGIN; END IF;            -- api, mcp
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_system') THEN CREATE ROLE app_system NOLOGIN; END IF;    -- worker, admin services
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_catalog_ro') THEN CREATE ROLE app_catalog_ro NOLOGIN; END IF; -- public catalog reads
END $$;

-- ── Actor context, set per transaction by packages/db withActor() via set_config(..., true). ──
CREATE FUNCTION app_user_id() RETURNS uuid LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;
CREATE FUNCTION app_merchant_ids() RETURNS uuid[] LANGUAGE sql STABLE
  AS $$ SELECT coalesce(string_to_array(nullif(current_setting('app.merchant_ids', true), ''), ',')::uuid[], '{}') $$;
CREATE FUNCTION app_guest_cart_ids() RETURNS uuid[] LANGUAGE sql STABLE
  AS $$ SELECT coalesce(string_to_array(nullif(current_setting('app.guest_cart_ids', true), ''), ',')::uuid[], '{}') $$;
CREATE FUNCTION app_actor_key() RETURNS text LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.actor_key', true), '') $$;

-- Ownership and public-catalog helpers (SECURITY INVOKER: they see only what the caller may see).
CREATE FUNCTION app_owns_store(p_store uuid) RETURNS boolean LANGUAGE sql STABLE
  AS $$ SELECT EXISTS (SELECT 1 FROM stores s WHERE s.id = p_store AND s.merchant_id = ANY (app_merchant_ids())) $$;
CREATE FUNCTION app_store_public(p_store uuid) RETURNS boolean LANGUAGE sql STABLE
  AS $$ SELECT EXISTS (SELECT 1 FROM stores s WHERE s.id = p_store AND s.status IN ('LIVE', 'PAUSED')) $$;
CREATE FUNCTION app_owns_menu_version(p_mv uuid) RETURNS boolean LANGUAGE sql STABLE
  AS $$ SELECT EXISTS (SELECT 1 FROM menu_versions m WHERE m.id = p_mv AND app_owns_store(m.store_id)) $$;
CREATE FUNCTION app_menu_version_public(p_mv uuid) RETURNS boolean LANGUAGE sql STABLE
  AS $$ SELECT EXISTS (SELECT 1 FROM stores s WHERE s.active_menu_version_id = p_mv AND s.status IN ('LIVE', 'PAUSED')) $$;
CREATE FUNCTION app_cart_visible(p_cart uuid) RETURNS boolean LANGUAGE sql STABLE
  AS $$ SELECT EXISTS (SELECT 1 FROM carts c WHERE c.id = p_cart) $$;
CREATE FUNCTION app_order_visible(p_order uuid) RETURNS boolean LANGUAGE sql STABLE
  AS $$ SELECT EXISTS (SELECT 1 FROM orders o WHERE o.id = p_order) $$;

-- ── Enable RLS on every table we own (PostGIS's spatial_ref_sys excluded). A DB test fails if a new table skips this. ──
DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename NOT IN ('spatial_ref_sys', 'schema_migrations') LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    -- Workers and audited admin services see everything (specs/01 §3.1); their credentials never reach api/mcp.
    EXECUTE format('CREATE POLICY system_all ON %I TO app_system USING (true) WITH CHECK (true)', t);
  END LOOP;
END $$;

-- ── Customer-owned ──
CREATE POLICY own ON users TO app_rw USING (id = app_user_id()) WITH CHECK (id = app_user_id());
CREATE POLICY own ON addresses TO app_rw USING (user_id = app_user_id()) WITH CHECK (user_id = app_user_id());
CREATE POLICY own ON consent_records TO app_rw USING (user_id = app_user_id()) WITH CHECK (user_id = app_user_id());
CREATE POLICY own ON data_subject_requests TO app_rw USING (user_id = app_user_id()) WITH CHECK (user_id = app_user_id());
CREATE POLICY own ON user_agent_grants TO app_rw USING (user_id = app_user_id()) WITH CHECK (user_id = app_user_id());
CREATE POLICY own ON push_subscriptions TO app_rw USING (user_id = app_user_id()) WITH CHECK (user_id = app_user_id());

-- ── Merchant-owned ──
CREATE POLICY own ON merchants TO app_rw USING (id = ANY (app_merchant_ids())) WITH CHECK (id = ANY (app_merchant_ids()));
CREATE POLICY own ON merchant_members TO app_rw USING (merchant_id = ANY (app_merchant_ids())) WITH CHECK (merchant_id = ANY (app_merchant_ids()));
CREATE POLICY my_memberships ON merchant_members FOR SELECT TO app_rw USING (user_id = app_user_id()); -- resolve merchant_ids at sign-in
CREATE POLICY own ON stripe_accounts TO app_rw USING (merchant_id = ANY (app_merchant_ids())) WITH CHECK (merchant_id = ANY (app_merchant_ids()));
CREATE POLICY own ON stores TO app_rw USING (merchant_id = ANY (app_merchant_ids())) WITH CHECK (merchant_id = ANY (app_merchant_ids()));
CREATE POLICY public_read ON stores FOR SELECT TO app_rw USING (status IN ('LIVE', 'PAUSED'));

-- Store children: owner writes; the public may read children of LIVE/PAUSED stores.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['store_hours', 'store_hours_overrides', 'delivery_zones', 'item_availability'] LOOP
    EXECUTE format('CREATE POLICY own ON %I TO app_rw USING (app_owns_store(store_id)) WITH CHECK (app_owns_store(store_id))', t);
    EXECUTE format('CREATE POLICY public_read ON %I FOR SELECT TO app_rw USING (app_store_public(store_id))', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['pos_connections', 'store_drivers', 'merchant_devices'] LOOP
    EXECUTE format('CREATE POLICY own ON %I TO app_rw USING (app_owns_store(store_id)) WITH CHECK (app_owns_store(store_id))', t);
  END LOOP;
END $$;
-- Fee policies change only through admin approval (app_system); app_rw reads the global default and visible stores'.
CREATE POLICY read ON fee_policies FOR SELECT TO app_rw
  USING (store_id IS NULL OR app_owns_store(store_id) OR app_store_public(store_id));
CREATE POLICY own ON external_mappings TO app_rw
  USING (EXISTS (SELECT 1 FROM pos_connections p WHERE p.id = pos_connection_id))
  WITH CHECK (EXISTS (SELECT 1 FROM pos_connections p WHERE p.id = pos_connection_id));
CREATE POLICY own_read ON order_exceptions FOR SELECT TO app_rw USING (app_owns_store(store_id));

-- ── Catalog: owner writes drafts; everyone reads the active menu of LIVE/PAUSED stores ──
CREATE POLICY own ON menu_versions TO app_rw USING (app_owns_store(store_id)) WITH CHECK (app_owns_store(store_id));
CREATE POLICY public_read ON menu_versions FOR SELECT TO app_rw USING (app_menu_version_public(id));
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['menu_categories', 'menu_items', 'modifier_groups'] LOOP
    EXECUTE format('CREATE POLICY own ON %I TO app_rw USING (app_owns_menu_version(menu_version_id)) WITH CHECK (app_owns_menu_version(menu_version_id))', t);
    EXECUTE format('CREATE POLICY public_read ON %I FOR SELECT TO app_rw USING (app_menu_version_public(menu_version_id))', t);
  END LOOP;
END $$;
CREATE POLICY via_group ON modifier_options FOR SELECT TO app_rw USING (EXISTS (SELECT 1 FROM modifier_groups g WHERE g.id = group_id));
CREATE POLICY own ON modifier_options TO app_rw
  USING (EXISTS (SELECT 1 FROM modifier_groups g WHERE g.id = group_id AND app_owns_menu_version(g.menu_version_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM modifier_groups g WHERE g.id = group_id AND app_owns_menu_version(g.menu_version_id)));
CREATE POLICY via_item ON item_modifier_groups FOR SELECT TO app_rw USING (EXISTS (SELECT 1 FROM menu_items i WHERE i.id = item_id));
CREATE POLICY own ON item_modifier_groups TO app_rw
  USING (EXISTS (SELECT 1 FROM menu_items i WHERE i.id = item_id AND app_owns_menu_version(i.menu_version_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM menu_items i WHERE i.id = item_id AND app_owns_menu_version(i.menu_version_id)));

-- ── Carts, quotes, checkouts: the signed-in customer or the holder of the guest cart token ──
CREATE POLICY own ON carts TO app_rw
  USING (user_id = app_user_id() OR id = ANY (app_guest_cart_ids()))
  WITH CHECK (user_id = app_user_id() OR id = ANY (app_guest_cart_ids()));
CREATE POLICY via_cart ON cart_items TO app_rw USING (app_cart_visible(cart_id)) WITH CHECK (app_cart_visible(cart_id));
CREATE POLICY via_cart ON delivery_quotes TO app_rw USING (app_cart_visible(cart_id)) WITH CHECK (app_cart_visible(cart_id));
CREATE POLICY via_cart ON quotes TO app_rw USING (app_cart_visible(cart_id)) WITH CHECK (app_cart_visible(cart_id));
CREATE POLICY merchant_read ON quotes FOR SELECT TO app_rw USING (app_owns_store(store_id));
CREATE POLICY own ON checkouts TO app_rw
  USING (user_id = app_user_id() OR app_cart_visible(cart_id))
  WITH CHECK (user_id = app_user_id() OR app_cart_visible(cart_id));

-- ── Orders and their children: customer, guest cart holder or the merchant ──
CREATE POLICY party ON orders TO app_rw
  USING (user_id = app_user_id() OR merchant_id = ANY (app_merchant_ids()) OR cart_id = ANY (app_guest_cart_ids()))
  WITH CHECK (user_id = app_user_id() OR merchant_id = ANY (app_merchant_ids()) OR cart_id = ANY (app_guest_cart_ids()));
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['order_items', 'order_events', 'payments', 'refunds', 'disputes', 'deliveries', 'notifications'] LOOP
    EXECUTE format('CREATE POLICY via_order ON %I TO app_rw USING (app_order_visible(order_id)) WITH CHECK (app_order_visible(order_id))', t);
  END LOOP;
END $$;
CREATE POLICY via_delivery ON delivery_events TO app_rw
  USING (EXISTS (SELECT 1 FROM deliveries d WHERE d.id = delivery_id))
  WITH CHECK (EXISTS (SELECT 1 FROM deliveries d WHERE d.id = delivery_id));
CREATE POLICY party ON support_cases TO app_rw
  USING (user_id = app_user_id() OR app_owns_store(store_id))
  WITH CHECK (user_id = app_user_id() OR app_owns_store(store_id));
CREATE POLICY own ON reviews TO app_rw USING (user_id = app_user_id()) WITH CHECK (user_id = app_user_id());
CREATE POLICY read ON reviews FOR SELECT TO app_rw USING (app_owns_store(store_id) OR (status = 'PUBLISHED' AND app_store_public(store_id)));

-- ── Platform plumbing: write-only or read-only for app_rw ──
CREATE POLICY own ON idempotency_keys TO app_rw USING (actor_key = app_actor_key()) WITH CHECK (actor_key = app_actor_key());
CREATE POLICY insert_only ON audit_log FOR INSERT TO app_rw WITH CHECK (true);
CREATE POLICY insert_only ON outbox FOR INSERT TO app_rw WITH CHECK (true);
CREATE POLICY insert_only ON inbound_webhooks FOR INSERT TO app_rw WITH CHECK (true);
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['capabilities', 'agent_clients', 'srm_certified_pos', 'delivery_price_bands'] LOOP
    EXECUTE format('CREATE POLICY read ON %I FOR SELECT TO app_rw USING (true)', t);
  END LOOP;
END $$;
-- No app_rw policy at all (zero rows): platform_roles, approval_requests, ai_ops_runs, security_incidents,
-- reconciliation_items, ledger_journals, ledger_lines. Only app_system reaches them.

-- ── Grants (RLS decides rows; grants decide verbs) ──
GRANT USAGE ON SCHEMA public TO app_rw, app_system, app_catalog_ro;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_rw, app_system;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO app_rw, app_system;
-- Append-only and platform-only tables: app_rw cannot even attempt UPDATE/DELETE (defence in depth with 0010 triggers).
REVOKE UPDATE, DELETE ON quotes, order_items, order_events, audit_log, ledger_journals, ledger_lines, consent_records,
  outbox, inbound_webhooks, payments, refunds FROM app_rw;
GRANT UPDATE ON payments, refunds TO app_rw; -- column guard trigger in 0010 limits which columns may change
REVOKE ALL ON platform_roles, approval_requests, ai_ops_runs, security_incidents, reconciliation_items,
  ledger_journals, ledger_lines, schema_migrations FROM app_rw;
REVOKE ALL ON schema_migrations FROM app_system;
