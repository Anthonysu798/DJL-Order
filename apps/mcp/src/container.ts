// Composition root: the only file in apps/mcp that wires infrastructure (docs/CODEBASE.md §3).
import { createPaymentsAdapter, forTier, googleGeocoder, MockDeliveryAdapter, mockGeocoder } from "@maple/adapters";
import { destinationHash, normalizeEmail, remoteKeys } from "@maple/auth";
import { countedPayments, createHealthReporter, hitSharedLimit, mapsLookupAllowed, resolveLinkedUser, systemClock, type HealthReporter, type SharedLimit } from "@maple/core";
import { createPool, databaseReady, safeLogins } from "@maple/db";
import { TERMS_VERSION } from "@maple/i18n/server";
import { noAccounts, optionalBearer } from "./auth/index.ts";
import { loadConfig, type McpConfig } from "./config.ts";
import { friendsCanJoin } from "./friendsPage.ts";
import type { AppDeps } from "./http/index.ts";
import { loadPaymentsEnv } from "./paymentsConfig.ts";
import { loadWidgets } from "./widgets/index.ts";
import { reportUnlistedApps } from "./unlistedApps.ts";

export function createContainer(env: Record<string, string | undefined>): AppDeps & { config: McpConfig; fleet: HealthReporter; close: () => Promise<void> } {
  const config = loadConfig(env);
  const { oauth } = config;
  const keys = oauth ? remoteKeys(oauth.jwksUrl) : null;
  const bearer = (resource: URL) => (oauth && keys ? optionalBearer(resource, { issuer: oauth.issuer, resource: resource.href, keys }) : noAccounts);
  const pool = createPool(config.databaseUrl);
  const pay = loadPaymentsEnv(env, config);
  const clock = systemClock;
  const pepper = config.authPepper;
  // The mock knows a dozen areas: local/ci only (config.ts refuses to start without a key elsewhere). Fixed log line, no place.
  const area = config.mapsApiKey ? googleGeocoder({
    apiKey: config.mapsApiKey, allow: (use) => mapsLookupAllowed(pool, use),
    onFailure: (reason) => console.error(`maps.lookup_failed: ${reason}`),
  }) : mockGeocoder();
  // 05 §3 (M7): the mock courier exists only with dev shortcuts; elsewhere delivery is refused (fail closed). MCP never
  // geocodes street addresses (AGENTS §5): only postal codes here, the street address is entered on the checkout page.
  const fulfillment = {
    courier: config.devShortcuts ? new MockDeliveryAdapter({ clock: () => clock.now() }) : null,
    geocodeAddress: null,
    resolvePostal: async (postalCode: string) => area.resolve({ postalCode }),
  };
  const services = {
    commerce: {
      pool, clock, payments: countedPayments(createPaymentsAdapter(forTier(pay.adapter, { mapleEnv: config.mapleEnv, termsVersion: TERMS_VERSION })), pool), tokenPepper: pepper, piiKey: pay.piiKey,
      webOrigin: pay.webOrigin, termsVersion: TERMS_VERSION, env: pay.env, normalizeEmail, emailHash: (n: string) => destinationHash(n, pepper), fulfillment,
    },
    search: { pool, clock, geocoder: area },
    resolveUser: (subject: string) => resolveLinkedUser({ pool, clock }, subject),
    // 06 §10 limits shared by every instance (Postgres windows, 0019); a counter failure refuses briefly (fail closed).
    savedPayClients: config.savedPayClients,
    onUnlistedApp: reportUnlistedApps((line) => console.error(line)),
    limiter: {
      hit: (limit: SharedLimit, subject: string) =>
        // Fixed line only: driver errors can echo connection details, never the key (subjects are hashes/ids anyway).
        hitSharedLimit({ pool, onError: () => console.error("ratelimit.unavailable: refusing for 5s") }, limit, subject),
    },
    friendsCanJoin: friendsCanJoin(config.apiOrigin),
    widgets: loadWidgets(),
  };
  const migrated = databaseReady(pool);
  // RT-021: outside a developer's machine, ready only on a login that row rules bind.
  const login = config.devShortcuts ? async () => true : safeLogins([{ pool, group: "app_rw" }], (why) => console.error(`database.login_refused: ${why}`));
  const ready = async () => (await migrated()) && login();
  // 09 §11a: this instance writes a sample a minute, so the console lists it beside the api and the worker. Fixed line
  // only when a write fails (driver errors can echo connection details), once, and nothing else changes. main.ts
  // starts it: building a container writes nothing.
  const fleet = createHealthReporter({ pool, service: "mcp", version: config.version, onFailure: () => console.error("fleet.sample_failed: this instance is missing from the console's list") });
  return { config, bearer, webOrigin: pay.webOrigin, ready, services, fleet, onAnswer: (status, ms) => fleet.record(status >= 500, ms), close: async () => { fleet.stop(); await pool.end(); } };
}
