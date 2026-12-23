// Composition root: the only file in apps/api that wires infrastructure (docs/CODEBASE.md §3).
import { randomUUID } from "node:crypto";
import {
  cleanPhoto, createPaymentsAdapter, googleGeocoder, mailpitNotifier, mailpitSmsNotifier, MockDeliveryAdapter, MockPaymentsAdapter, mockAddressGeocoder, mockGeocoder,
  postmarkNotifier, routingNotifier, twilioNotifier, type NotificationSender,
} from "@maple/adapters";
import { createPool } from "@maple/db";
import { countedPayments, mapsLookupAllowed, systemClock, type FulfillmentDeps, type Geocoder } from "@maple/core";
import { createLogger, type Logger } from "@maple/observability";
import type { Pool } from "pg";
import { loadConfig, type ApiConfig } from "./config.ts";
import { loadPaymentsEnv } from "./paymentsConfig.ts";
import { buildServices } from "./http/buildServices.ts";
import type { AppDeps } from "./http/index.ts";
import { loadApiNotifyEnv } from "./notifyConfig.ts";
import { codeSender } from "./signInEmail.ts";

type Maps = Geocoder & Pick<FulfillmentDeps, "geocodeAddress">;

/** Google when there is a key; the mock only in local/ci (config.ts refuses to start without a key elsewhere). */
function mapsFor(config: ApiConfig, pool: Pool, logger: Logger): Maps {
  if (!config.mapsApiKey) return { ...mockGeocoder(), ...mockAddressGeocoder() };
  return googleGeocoder({
    apiKey: config.mapsApiKey, allow: (use) => mapsLookupAllowed(pool, use),
    onFailure: (reason) => logger.error("maps.lookup_failed", { reason }),
  });
}

/** 05 §3–4 (M7): the mock courier exists only with dev shortcuts; elsewhere courier delivery is refused until a real
 * provider is wired and switched on (capabilities fail closed either way). Own drivers need only the address lookup. */
function fulfillmentDeps(devShortcuts: boolean, maps: Maps): FulfillmentDeps {
  return {
    courier: devShortcuts ? new MockDeliveryAdapter({ clock: () => systemClock.now() }) : null,
    geocodeAddress: maps.geocodeAddress, resolvePostal: async (postalCode) => maps.resolve({ postalCode }),
  };
}

export function createContainer(env: Record<string, string | undefined>): AppDeps & { config: ApiConfig; close: () => Promise<void> } {
  const config = loadConfig(env);
  const logger = createLogger({ service: "api", level: config.logLevel, bindings: { version: config.version } });
  const note = loadApiNotifyEnv(env, config.devShortcuts); // refuses to start without an email provider outside local/ci
  const pool = createPool(config.databaseUrl);
  const maps = mapsFor(config, pool, logger);
  const ready = async () => {
    try {
      await pool.query("SELECT 1");
      return true;
    } catch {
      return false;
    }
  };
  const pay = loadPaymentsEnv(env, config);
  const provider = createPaymentsAdapter(pay.adapter);
  const payments = countedPayments(provider, pool); // EC-074
  // 09: admin services run as app_system on their own small pool; MFA enrolment is required outside local/ci.
  const adminPool = config.adminDatabaseUrl ? createPool(config.adminDatabaseUrl, 3) : null;
  const admin = adminPool ? { pool: adminPool, clock: systemClock, payments, logger, requireMfa: !config.devShortcuts } : null;
  const senders: NotificationSender[] = [];
  if (note.postmark) senders.push(postmarkNotifier(note.postmark));
  if (note.twilio) senders.push(twilioNotifier(note.twilio));
  if (config.devShortcuts) senders.push(mailpitNotifier(config.mailpitUrl), mailpitSmsNotifier(config.mailpitUrl));
  const transport = routingNotifier(senders);
  if (!transport.supports("SMS")) logger.error("notifications.disabled", { channel: "SMS", reason: "no provider configured" });
  const services = buildServices({
    admin,
    pool, sender: codeSender(transport, randomUUID), geocoder: maps, pepper: config.authPepper,
    payments, testCard: config.devShortcuts && provider instanceof MockPaymentsAdapter ? provider : null, piiKey: pay.piiKey, webOrigin: pay.webOrigin, adminOrigin: config.adminOrigin, env: pay.env,
    fulfillment: fulfillmentDeps(config.devShortcuts, maps), cleanPhoto, gstHstNumber: config.gstHstNumber, pushPublicKey: config.pushPublicKey,
  });
  return { config, logger, ready, services, close: async () => { await pool.end(); await adminPool?.end(); } };
}
