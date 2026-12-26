// A restaurant with Square, on the mock till: the owner's yes, the worker's jobs, and a menu that can change.
import { MockPosAdapter, MockPosOAuth, SQUARE_SCOPES } from "@maple/adapters";
import { bindSquareLocation, credentialsRing, finishSquareLink, posTokenReader, setPosTaxes, startSquareLink, type MerchantActor, type PosLinkDeps, type PosViewDeps, type PosWorkDeps } from "@maple/core";
import type { TestClock } from "@maple/domain";
import { memoryLogger } from "@maple/observability";
import type { Pool } from "pg";

export const KEY = credentialsRing("66".repeat(32));
export const PII = new Uint8Array(32).fill(9);

export function owner(userId: string, merchantId: string, stores: readonly string[], role: "OWNER" | "MANAGER" = "OWNER"): MerchantActor {
  return { userId, merchantIds: [merchantId], roleFor: (id) => (stores.includes(id) ? role : null) };
}

export interface Till { readonly oauth: MockPosOAuth; readonly pos: MockPosAdapter; readonly link: PosLinkDeps & PosViewDeps; readonly work: PosWorkDeps; readonly log: ReturnType<typeof memoryLogger> }

export function till(system: Pool, clock: TestClock): Till {
  const oauth = new MockPosOAuth({ clock });
  const pos = new MockPosAdapter({ clock, provider: "SQUARE", liveTokens: oauth.live });
  const log = memoryLogger();
  return {
    oauth, pos, log, link: { pool: system, clock, providers: ["SQUARE"], adapter: pos, oauth, scopes: SQUARE_SCOPES, credentialsKey: KEY, piiKey: PII },
    work: { pool: system, clock, logger: log, credentialsKey: KEY, posToken: posTokenReader(system, KEY), posAdapter: (p) => (p === "SQUARE" ? pos : null), posOAuth: (p) => (p === "SQUARE" ? oauth : null) },
  };
}

export const stateOf = (url: string): string => new URL(url).searchParams.get("state") ?? "";

export async function authorize(t: Till, actor: MerchantActor, storeId: string, merchant?: string): Promise<void> {
  const now = t.link.clock.now();
  const state = stateOf((await startSquareLink(t.link, actor, storeId, { recentAuthAt: now, french: false })).authorize_url);
  await finishSquareLink(t.link, actor, { state, code: t.oauth.approve(state, merchant) });
}

export async function linkTill(t: Till, actor: MerchantActor, storeId: string, o: { merchant?: string; location?: string; taxes?: boolean } = {}): Promise<void> {
  await authorize(t, actor, storeId, o.merchant);
  await bindSquareLocation(t.link, actor, storeId, { locationId: o.location ?? "SYNTH_LOC_MAIN", recentAuthAt: t.link.clock.now() });
  if (o.taxes !== false) {
    await setPosTaxes(t.work, actor, storeId, { taxes: [{ tax_id: "SYNTH_TAX_HST_DRINK", category: "BEVERAGE" }, { tax_id: "SYNTH_TAX_HST_FOOD", category: "PREPARED_FOOD" }], untaxed: null }, t.work.clock.now());
  }
}
