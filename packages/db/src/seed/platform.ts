// Platform-wide seed (specs/12 §2): users, staff roles, default fee, capabilities, agent clients.
import type { ClientBase } from "pg";
import { SEED, seedId } from "./seedIds.ts";

const USERS: Array<[id: string, email: string, name: string, reviewMode?: boolean]> = [
  [SEED.alice, "alice@test.maple", "Alice"], [SEED.bob, "bob@test.maple", "Bob"],
  [SEED.owner, "owner@chatime.test", "Owner"], [SEED.staff, "staff@chatime.test", "Staff"],
  [SEED.manager, "manager@chatime.test", "Manager"], [SEED.admin, "admin@test.maple", "Admin"],
  [SEED.ops, "ops@test.maple", "Ops"], [SEED.support, "support@test.maple", "Support"],
  [SEED.reviewer, "reviewer@test.maple", "Reviewer", true],
];

// specs/09 §3: no GLOBAL row ⇒ OFF. Dev turns every known switch on; production starts from all OFF.
const CAPABILITY_KEYS = [
  "orders.new", "payments.new_checkouts", "channel.chatgpt", "channel.claude", "channel.other_mcp",
  "mcp.write_tools", "mcp.guest_carts", "mcp.saved_method_pay", "saved_pay.claude", "saved_pay.chatgpt", "delivery.merchant_drivers",
  "delivery.uber_direct", "delivery.doordash_drive", "delivery.mock", "signup.merchants", "store.live",
  "notifications.voice_calls", "notify.web_push", "cart.group", "growth.earn", "growth.spend", "pos.square", "pos.deliverect", "ops.ai_assistant",
] as const;

export async function seedPlatform(c: ClientBase, staff = true): Promise<void> {
  for (const [id, email, name, reviewMode] of USERS) {
    await c.query(
      `INSERT INTO users (id, auth_subject, email, display_name, review_mode) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (id) DO NOTHING`,
      [id, `seed|${email}`, email, name, reviewMode ?? false],
    );
  }
  await c.query(
    `INSERT INTO addresses (id, user_id, label, line1_enc, city, province, postal_code, location, geocode_quality) VALUES
       ($1, $3, 'Home', '\\x00'::bytea, 'Toronto', 'ON', 'M5V 2T6', 'SRID=4326;POINT(-79.39 43.64)', 'ROOFTOP'),
       ($2, $3, 'Work', '\\x00'::bytea, 'Toronto', 'ON', 'M5H 2N2', 'SRID=4326;POINT(-79.38 43.65)', 'ROOFTOP')
     ON CONFLICT (id) DO NOTHING`,
    [seedId(10), seedId(11), SEED.alice],
  );
  for (const [user, role] of staff ? [[SEED.admin, "ADMIN"], [SEED.ops, "OPS"], [SEED.support, "SUPPORT"]] as const : []) {
    await c.query(
      "INSERT INTO platform_roles (user_id, role, mfa_enrolled_at) VALUES ($1, $2, now()) ON CONFLICT DO NOTHING",
      [user, role],
    );
  }
  await c.query(
    `INSERT INTO fee_policies (id, store_id, payer, amount_cents, effective_from, approved_by)
     VALUES ($1, NULL, 'CUSTOMER', 100, '2026-01-01T00:00:00Z', $2) ON CONFLICT (id) DO NOTHING`,
    [SEED.defaultFee, SEED.admin],
  );
  // Without staff this is a hosted system: people turn its switches on and open its places themselves (09 §3), never a script.
  for (const key of staff ? CAPABILITY_KEYS : []) {
    await c.query(
      `INSERT INTO capabilities (id, key, scope_kind, scope_value, enabled, reason, changed_by)
       VALUES (gen_random_uuid(), $1, 'GLOBAL', '*', true, 'dev seed', $2) ON CONFLICT DO NOTHING`,
      [key, SEED.admin],
    );
  }
  // Dev and tests sell in Ontario and Quebec; in production a person opens each province at /admin/areas (09 §3.4).
  if (staff) await c.query("UPDATE service_areas SET status = 'OPEN', reason = 'dev seed', changed_by = $1 WHERE province IN ('ON', 'QC') AND city_key = ''", [SEED.admin]);
  for (const [n, host, name] of [[20, "CHATGPT", "ChatGPT"], [21, "CLAUDE", "Claude"], [22, "OTHER_MCP", "Other MCP client"]] as const) {
    await c.query(
      `INSERT INTO agent_clients (id, oauth_client_id, host, display_name) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
      [seedId(n), `seed-${host.toLowerCase()}`, host, name],
    );
  }
}
