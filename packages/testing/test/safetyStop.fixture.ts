// Shared by the food-safety stop tests: our staff, and the steps that end a stop (09 §2).
import { actOnException, actOnStop, listAffected, reviewAffected, type AdminActor, type AdminDeps } from "@maple/core";
import type { TestDb } from "../src/index.ts";
import { seedIds, type Harness } from "./paymentsFlow.fixture.ts";

export const NOTE = "Two people got sick after the mango drink.";
export const REASON = "Inspector came by and passed the kitchen.";

export function staffOf(h: () => Harness) {
  const as = (role: AdminActor["role"], id: string) => (): AdminActor => ({ userId: id, role, requestId: "req_test", ip: null, recentAuthAt: h().clock.now() });
  return {
    admin: as("ADMIN", "00000000-0000-7000-8000-000000000005"), ops: as("OPS", "00000000-0000-7000-8000-000000000006"), support: as("SUPPORT", "00000000-0000-7000-8000-000000000007"),
  };
}

export function liftSteps(world: () => { readonly db: TestDb; readonly h: Harness; readonly deps: AdminDeps }) {
  const { admin, ops } = staffOf(() => world().h);
  return {
    /** Staff looked at a held order: its food is safe, so it carries on after the lift. */
    letGoOn: async (orderId: string): Promise<void> => {
      const { rows } = await world().db.owner.query("SELECT id, version FROM order_exceptions WHERE order_id = $1 AND type = 'SAFETY_STOP' AND status <> 'RESOLVED'", [orderId]);
      await actOnException(world().deps, ops(), rows[0].id, { action: "resolve", expected_version: rows[0].version, code: "MERCHANT_CONTACTED", note: "Made from sealed ingredients" });
    },
    /** Two people, one after the other. */
    lift: async (id: string) => {
      await actOnStop(world().deps, ops(), id, { action: "clear", note: REASON });
      return actOnStop(world().deps, admin(), id, { action: "close", reason: REASON });
    },
    lookedAt: async (id: string): Promise<void> => {
      for (const x of (await listAffected(world().deps, ops(), id, null)).orders) await reviewAffected(world().deps, ops(), id, x.id, { outcome: "NOT_AFFECTED" });
    },
    /** Everything on the go-live checklist is green, so only the stops decide. */
    allGreen: async (): Promise<void> => {
      const { owner } = world().db;
      await owner.query("UPDATE stores SET review_checks = jsonb_build_object('ADDRESS', '{}'::jsonb, 'PHOTOS', '{}'::jsonb, 'ZONES', '{}'::jsonb, 'PRICES', jsonb_build_object('menu', active_menu_version_id)), phone_verified_at = now(), practice_order_at = now(), pickup_instructions = 'Front counter', version = version + 1 WHERE id = $1", [seedIds.bobaLab]);
      await owner.query("UPDATE merchants SET agreement_version = '2026-12-01', agreement_accepted_at = now(), agreement_accepted_by = '00000000-0000-7000-8000-000000000003', version = version + 1");
    },
  };
}
