// The LIVE checklist for a reviewer (09 §2): the same facts and rules the owner sees, read in the reviewer's transaction.
import { AppError } from "@maple/contracts";
import { liveBlockers, type LiveBlocker, type LiveFacts } from "@maple/domain";
import type { PoolClient } from "pg";
import { readMerchantFacts, readStoreFacts } from "./facts.ts";
import { liveFactsOf } from "./status.ts";

export interface LiveCheck {
  readonly facts: LiveFacts;
  readonly blockers: LiveBlocker[];
  readonly reviewChecks: readonly string[];
  readonly geocodeRooftop: boolean;
}

export async function readLiveFacts(tx: PoolClient, storeId: string, merchantId: string, now: Date): Promise<LiveCheck> {
  const merchant = await readMerchantFacts(tx, merchantId);
  const store = await readStoreFacts(tx, storeId, now);
  if (!merchant || !store) throw new AppError("NOT_FOUND", "Store not found");
  const facts = liveFactsOf(merchant, store);
  return { facts, blockers: liveBlockers(facts), reviewChecks: store.reviewChecks, geocodeRooftop: store.geocodeRooftop };
}
