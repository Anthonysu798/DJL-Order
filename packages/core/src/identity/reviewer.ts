// ADM-012: a platform reviewer sees the review-only test stores and nothing else, on the web as in an assistant.
import { withActor } from "@maple/db";
import type { ClientBase, Pool } from "pg";

export async function reviewerIn(tx: ClientBase, userId: string, now: Date): Promise<boolean> {
  const { rows } = await tx.query<{ reviewer: boolean }>(
    "SELECT review_mode AND (review_mode_expires_at IS NULL OR review_mode_expires_at > $2) AS reviewer FROM users WHERE id = $1", [userId, now]);
  return rows[0]?.reviewer ?? false;
}

export async function isReviewer(deps: { readonly pool: Pool }, userId: string | null, now: Date): Promise<boolean> {
  return userId === null ? false : withActor(deps.pool, { kind: "customer", userId }, (tx) => reviewerIn(tx, userId, now));
}
