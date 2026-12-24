// What the POS use cases need (specs/02 §10). Core knows the ports only; the worker and the api wire the providers.
import type { DeliverectEvent, DeliverectHook, PosAdapter, PosOAuth, PosProvider } from "@maple/adapters";
import type { Clock } from "@maple/domain";
import type { Logger } from "@maple/observability";
import type { Pool, PoolClient } from "pg";
import { openCredentials } from "../credentials/index.ts";

export interface PosDeps {
  /** app_system pool: tokens and connections are not readable by the restaurant's own role. */
  readonly pool: Pool;
  readonly clock: Clock;
  readonly logger: Logger;
  /** The adapter for a provider, or null when that provider is not configured in this environment. */
  readonly posAdapter: (provider: PosProvider) => PosAdapter | null;
  /** Opens a connection's access token; null = the keys are gone (revoked); throws when we can't open them. Never logged. */
  readonly posToken: (secretRef: string, provider: PosProvider, storeId: string) => Promise<string | null>;
}

/** The worker's own upkeep: menus, tokens, ended permissions. */
export interface PosWorkDeps extends PosDeps {
  readonly credentialsKey: Uint8Array | null;
  readonly posOAuth: (provider: PosProvider) => PosOAuth | null;
}

/** Connecting, from the dashboard. Runs on the app_system pool, so every query names the actor's own store. */
export interface PosLinkDeps {
  readonly pool: Pool;
  readonly clock: Clock;
  readonly adapter: PosAdapter;
  readonly oauth: PosOAuth;
  /** What was asked for on the provider's page, kept with the link. */
  readonly scopes: readonly string[];
  readonly credentialsKey: Uint8Array;
  readonly piiKey: Uint8Array;
}

/** What Deliverect sends, checked and typed by its adapter; named here so that an edge needs no adapter package. */
export type TillMessage = DeliverectEvent;
export type TillMessageKind = DeliverectHook;

export interface PosSecret { readonly accessToken: string; readonly refreshToken: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export async function openPosSecret(tx: Pick<PoolClient, "query">, key: Uint8Array, ref: string, storeId: string, provider: PosProvider): Promise<PosSecret | null> {
  if (provider !== "SQUARE" || !UUID.test(ref)) return null;
  const s = await openCredentials(tx, key, ref, { storeId, provider });
  return s?.["access_token"] && s["refresh_token"] ? { accessToken: s["access_token"], refreshToken: s["refresh_token"] } : null;
}

export const posTokenReader = (pool: Pool, key: Uint8Array | null): PosDeps["posToken"] => async (ref, provider, storeId) => {
  if (provider === "MOCK") return "mock";
  if (provider === "DELIVERECT") return ref.startsWith("deliverect:") ? "" : null; // the adapter signs in with our own keys
  if (!key) throw new Error("CREDENTIALS_KEY_HEX is not set"); // our own mistake must never read as "the restaurant ended it"
  return (await openPosSecret(pool, key, ref, storeId, provider))?.accessToken ?? null;
};

/** Structural check for PosAdapterError (core imports adapters as types only, docs/CODEBASE.md §3). */
export function posError(e: unknown): { readonly kind: string; readonly outcomeUnknown: boolean; readonly retryable: boolean; readonly codes: readonly string[] } | null {
  if (typeof e !== "object" || e === null || (e as { name?: unknown }).name !== "PosAdapterError") return null;
  const x = e as { kind?: unknown; outcomeUnknown?: unknown; retryable?: unknown; providerCodes?: unknown };
  if (typeof x.kind !== "string") return null;
  return { kind: x.kind, outcomeUnknown: x.outcomeUnknown === true, retryable: x.retryable === true, codes: Array.isArray(x.providerCodes) ? x.providerCodes.filter((c) => typeof c === "string") : [] };
}
