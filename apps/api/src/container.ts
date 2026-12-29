// Composition root: the only file in apps/api that wires infrastructure (docs/CODEBASE.md §3).
import { createSystemSampler } from "./http/systemSampler.ts";
import { randomUUID } from "node:crypto";
import {
  claudeAssistant, practiceAssistant,
  cleanPhoto, createPaymentsAdapter, forTier, createSquareOAuth, doorDashDriveFactory, googleGeocoder, mailpitNotifier, mailpitSmsNotifier, MockDeliveryAdapter, MockPaymentsAdapter, mockAddressGeocoder, mockGeocoder, mockPhoneLine,
  DELIVERECT_CAPABILITIES, DeliverectAdapter, postmarkNotifier, readDeliverectHook, routingNotifier, SQUARE_SCOPES, SquareAdapter, twilioNotifier, twilioPhoneLine, uberDirectFactory, verifyDoorDashDriveWebhook, verifyUberDirectWebhook, type NotificationSender, workosAccountLinker,
} from "@maple/adapters";
import { createPool, databaseReady, safeLogins } from "@maple/db";
import { TERMS_VERSION } from "@maple/i18n/server";
import { countedPayments, createHealthReporter, createProcessMeter, mapsLookupAllowed, ownCourierFor, posTokenReader, systemClock, type CourierAccess, type FulfillmentDeps, type Geocoder, type HealthReporter } from "@maple/core";
import { createLogger, reportingSink, stdoutSink, type Logger } from "@maple/observability";
import type { Pool } from "pg";
import { loadConfig, type ApiConfig } from "./config.ts";
import { loadPaymentsEnv } from "./paymentsConfig.ts";
import { buildServices } from "./http/buildServices.ts";
import type { AppDeps } from "./http/index.ts";
import { loadApiNotifyEnv } from "./notifyConfig.ts";
import { loadDeliverectEnv, loadSquareEnv } from "./posConfig.ts";
import type { TillServices } from "./http/tillServices.ts";
import { codeSender } from "./signInEmail.ts";
import { systemLoginCheck } from "./systemLogin.ts";

type Maps = Geocoder & Pick<FulfillmentDeps, "geocodeAddress">;

/** Google when there is a key; the mock only in local/ci (config.ts refuses to start without a key elsewhere). */
function mapsFor(config: ApiConfig, pool: Pool, logger: Logger): Maps {
  if (!config.mapsApiKey) return { ...mockGeocoder(), ...mockAddressGeocoder() };
  return googleGeocoder({
    apiKey: config.mapsApiKey, allow: (use) => mapsLookupAllowed(pool, use),
    onFailure: (reason) => logger.error("maps.lookup_failed", { reason }),
  });
}

/** Restaurants' tills (02 §10.3, §10.5), on the console's app_system pool: the api connects them and takes their messages. */
function tills(env: Record<string, string | undefined>, config: ApiConfig, pool: Pool | null, piiKey: Uint8Array, logger: Logger): TillServices | null {
  const s = loadSquareEnv(env, config.mapleEnv);
  const d = loadDeliverectEnv(env, config.mapleEnv);
  if (!pool || (!s && !d)) return null;
  const clock = systemClock;
  const square = s && config.credentialsKey ? new SquareAdapter({ ...s, clock }) : null;
  // No client secret here: only the worker sends orders. The api asks this one about a menu it already has.
  const deliverect = d ? new DeliverectAdapter({ environment: d.environment, channelName: "", clientId: "", clientSecret: "", clock }) : null;
  return {
    till: { pool, clock, logger, posToken: posTokenReader(pool, config.credentialsKey), posAdapter: (p) => (p === "SQUARE" ? square : p === "DELIVERECT" ? deliverect : null) },
    square: s && square && config.credentialsKey ? { pool, clock, credentialsKey: config.credentialsKey, piiKey, adapter: square, oauth: createSquareOAuth(s), scopes: SQUARE_SCOPES } : null,
    deliverect: d ? { link: { pool, clock, logger, capabilities: DELIVERECT_CAPABILITIES, testStoresOnly: d.testStoresOnly || (!d.webhookSecret && !config.devShortcuts) }, read: (kind, raw, headers) => readDeliverectHook(kind, raw, headers, { secret: d.webhookSecret, clock }), webhookBase: d.webhookBase } : null,
    livemode: config.mapleEnv === "production",
  };
}

/** Restaurants' own courier accounts (M11 §4.6): Uber Direct and DoorDash Drive with keys opened per restaurant. The
 * practice courier exists only with dev shortcuts. */
function courierAccess(config: ApiConfig): CourierAccess {
  return {
    key: config.credentialsKey, uberDirect: uberDirectFactory(), doorDashDrive: doorDashDriveFactory(),
    mock: config.devShortcuts ? new MockDeliveryAdapter({ clock: () => systemClock.now() }) : null,
  };
}

/** 05 §3–4: DJL Order has no courier account of its own outside local dev, so a courier is offered only on the restaurant's
 * (capabilities fail closed either way). Own drivers need only the address lookup. */
function fulfillmentDeps(access: CourierAccess, systemPool: Pool | null, maps: Maps): FulfillmentDeps {
  return {
    courier: access.mock, ownCourier: systemPool ? ownCourierFor({ pool: systemPool, clock: systemClock }, access) : null,
    geocodeAddress: maps.geocodeAddress, resolvePostal: async (postalCode) => maps.resolve({ postalCode }),
  };
}

export function createContainer(env: Record<string, string | undefined>): AppDeps & { config: ApiConfig; fleet: HealthReporter; close: () => Promise<void> } {
  const config = loadConfig(env);
  const logger = createLogger({
    service: "api", level: config.logLevel, bindings: { version: config.version },
    sink: reportingSink(stdoutSink, { dsn: env["SENTRY_DSN"], environment: config.mapleEnv, release: config.version }),
  });
  const note = loadApiNotifyEnv(env, config.devShortcuts); // refuses to start without an email provider outside local/ci
  const pool = createPool(config.databaseUrl);
  const maps = mapsFor(config, pool, logger);
  const pay = loadPaymentsEnv(env, config);
  const provider = createPaymentsAdapter(forTier(pay.adapter, { mapleEnv: config.mapleEnv, termsVersion: TERMS_VERSION }));
  const payments = countedPayments(provider, pool); // EC-074
  // 09: admin services run as app_system on their own small pool; MFA enrolment is required outside local/ci.
  const adminPool = config.adminDatabaseUrl ? createPool(config.adminDatabaseUrl, 3) : null;
  // Friends in a group order (CART-015). Their pages refresh every few seconds, so they never share the console's few connections.
  const groupPool = config.adminDatabaseUrl ? createPool(config.adminDatabaseUrl, 5) : null;
  // RT-021: outside a developer's machine the api is ready only on logins that row rules bind.
  const login = config.devShortcuts ? async () => true : safeLogins([{ pool, group: "app_rw" }, ...(adminPool ? [{ pool: adminPool, group: "app_system" as const }] : [])], (why) => logger.error("database.login_refused", { reason: why }));
  const migrated = databaseReady(pool);
  const ready = async () => (await migrated()) && login();
  const admin = adminPool ? { pool: adminPool, clock: systemClock, payments, logger, requireMfa: !config.devShortcuts } : null;
  const notWorking = systemLoginCheck({ pool, hasSystemLogin: adminPool !== null, logger });
  void notWorking(); // says it in the log at every start
  const access = courierAccess(config);
  if (!config.credentialsKey) logger.error("credentials.disabled", { reason: "CREDENTIALS_KEY_HEX is not set" });
  const senders: NotificationSender[] = [];
  if (note.postmark) senders.push(postmarkNotifier(note.postmark));
  if (note.twilio) senders.push(twilioNotifier(note.twilio));
  if (config.devShortcuts) senders.push(mailpitNotifier(config.mailpitUrl), mailpitSmsNotifier(config.mailpitUrl));
  const transport = routingNotifier(senders);
  if (!transport.supports("SMS")) logger.error("notifications.disabled", { channel: "SMS", reason: "no provider configured" });
  const services = buildServices({
    accountLinker: config.accountLink ? workosAccountLinker(config.accountLink) : null,
    onSendFailed: (err) => logger.error("sign_in.code_not_sent", { err }),
    admin, groupPool,
    ...(note.twilio ? { lineOf: twilioPhoneLine(note.twilio).lineOf } : config.devShortcuts ? { lineOf: mockPhoneLine().lineOf } : {}),
    pool, sender: codeSender(transport, randomUUID), geocoder: maps, pepper: config.authPepper,
    payments, testCard: config.devShortcuts && provider instanceof MockPaymentsAdapter ? provider : null, piiKey: pay.piiKey, webOrigin: pay.webOrigin, adminOrigin: config.adminOrigin, env: pay.env,
    fulfillment: fulfillmentDeps(access, groupPool, maps), // customers asking for a courier price stay off the console's connections too
    couriers: { access, verify: { UBER_DIRECT: verifyUberDirectWebhook, DOORDASH_DRIVE: verifyDoorDashDriveWebhook }, livemode: config.mapleEnv === "production" },
    pos: tills(env, config, adminPool, pay.piiKey, logger),
    cleanPhoto, gstHstNumber: config.gstHstNumber, pushPublicKey: config.pushPublicKey,
  });
  // 09 §11a: this instance writes a sample a minute, so the console lists it beside the others. A write that fails is
  // said once in the log and changes nothing else. main.ts starts it: building a container writes nothing.
  const meter = createProcessMeter();
  const fleet = createHealthReporter({ pool, service: "api", version: config.version, meter, onFailure: (err) => logger.error("fleet.sample_failed", { err }) });
  const sampler = createSystemSampler(Date.now, meter);
  const system = { ...sampler, instanceId: fleet.instanceId, record: (status: number, ms: number) => { sampler.record(status, ms); fleet.record(status >= 500, ms); } };
  // 09 §9a: the model when there is a key; the stand-in only with dev shortcuts; otherwise not connected.
  const assistant = config.assistantApiKey ? claudeAssistant({ apiKey: config.assistantApiKey }) : config.devShortcuts ? practiceAssistant() : null;
  return { config, logger, ready, notWorking, workerSeenAt: async () => (await pool.query<{ at: Date | null }>("SELECT worker_seen_at() AS at")).rows[0]?.at ?? null, services, system, fleet, assistant, close: async () => { fleet.stop(); system.stop(); await pool.end(); await adminPool?.end(); await groupPool?.end(); } };
}
