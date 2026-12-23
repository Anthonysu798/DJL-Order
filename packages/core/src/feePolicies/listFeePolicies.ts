// The fee page (09 §6): terms in force or coming, and the latest proposals.
import type { FeePolicies } from "@maple/contracts";
import { allowRoles, type AdminActor, type AdminDeps } from "../admin/index.ts";
import { inSystemTx } from "../payments/index.ts";
import { affectedStores, needsNotice, type PolicyDbRow, type ProposalDbRow } from "./feeRows.ts";

export async function listFeePolicies(deps: AdminDeps, actor: AdminActor): Promise<FeePolicies> {
  allowRoles(actor, ["FINANCE", "ADMIN"]);
  const now = deps.clock.now();
  return inSystemTx(deps.pool, async (tx) => {
    const current = (await tx.query<PolicyDbRow & { store_id: string | null; store_name: string | null }>(
      `SELECT f.id, f.store_id, s.name AS store_name, f.payer, f.amount_cents, f.effective_from, f.effective_to FROM fee_policies f LEFT JOIN stores s ON s.id = f.store_id
        WHERE f.effective_to IS NULL OR (f.effective_to > $1 AND f.effective_to > f.effective_from) ORDER BY f.store_id NULLS FIRST, s.name, f.effective_from LIMIT 500`, [now])).rows;
    const proposals = (await tx.query<ProposalDbRow & { store_name: string | null }>(
      `SELECT p.*, s.name AS store_name FROM fee_policy_proposals p LEFT JOIN stores s ON s.id = p.store_id ORDER BY (p.status = 'PENDING') DESC, p.created_at DESC LIMIT 100`)).rows;
    const wire = <T extends { store_id: string | null; store_name: string | null; payer: ProposalDbRow["payer"]; amount_cents: string; effective_from: Date; effective_to: Date | null }>(r: T) => ({
      store_id: r.store_id, store_name: r.store_name, payer: r.payer, amount_cents: Number.parseInt(r.amount_cents, 10),
      effective_from: r.effective_from.toISOString(), effective_to: r.effective_to?.toISOString() ?? null,
    });
    const rows: FeePolicies["proposals"] = [];
    for (const p of proposals) {
      const open = p.status === "PENDING";
      rows.push({
        id: p.id, ...wire(p), reason: p.reason, status: p.status, created_at: p.created_at.toISOString(), by_me: p.proposed_by === actor.userId,
        needs_notice: open && await needsNotice(tx, p), notified_at: p.merchant_notified_at?.toISOString() ?? null, affected_stores: open ? (await affectedStores(tx, p)).length : 0,
      });
    }
    return { current: current.map((r) => ({ id: r.id, ...wire(r) })), proposals: rows, may_propose: true, may_decide: actor.role === "ADMIN" };
  });
}
