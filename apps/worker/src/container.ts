// Composition root: the only file in apps/worker that wires infrastructure (docs/CODEBASE.md §3).
import {
  createPaymentsAdapter, forTier, createSquareOAuth, DeliverectAdapter, doorDashDriveFactory, googleGeocoder, mailpitNotifier, mailpitSmsNotifier, MockDeliveryAdapter, MockPosAdapter, postmarkNotifier, routingNotifier, SquareAdapter, twilioCaller, twilioNotifier, type NotificationSender, type PosProvider, uberDirectFactory, webPushSender,
  claudeAssistant, practiceAssistant,
} from "@maple/adapters";
import { countedPayments, countsTestOrders, posTokenReader, createHealthReporter, systemClock, type HealthReporter } from "@maple/core";
import { createPool, safeLogins } from "@maple/db";
import { createLogger, reportingSink, stdoutSink, type Logger } from "@maple/observability";
import { loadConfig, type WorkerConfig } from "./config.ts";
import { assistantJob, countedJobs, deliveryHandlers, deliveryJobs, fleetJobs, growthHandlers, growthJobs, invariantJob, mockCourierJob, orderHandlers, outboxDispatchJob, runInvariants, paymentHandlers, paymentSweepJobs, posJobs, renderNotification, storeLocationJob } from "./jobs/index.ts";
import { loadWorkerNotifyEnv } from "./notifyConfig.ts";
import { TERMS_VERSION } from "@maple/i18n/server";
import { signed, withFooter } from "./companyFooter.ts";
import { receiptText } from "./receiptText.ts";
import { loadDeliverectWorkerEnv, loadSquareWorkerEnv } from "./posConfig.ts";
import { loadWorkerPaymentsEnv } from "./paymentsConfig.ts";
import type { Job } from "./schedule.ts";

export function createContainer(env: Record<string, string | undefined>): {
  config: WorkerConfig; jobs: Job[]; fleet: HealthReporter; logger: Logger; checkInvariantsOnce: () => Promise<number>; ready: () => Promise<boolean>; close: () => Promise<void>;
} {
  const config = loadConfig(env);
  const logger = createLogger({
    service: "worker", level: config.logLevel, bindings: { version: config.version },
    sink: reportingSink(stdoutSink, { dsn: env["SENTRY_DSN"], environment: env["MAPLE_ENV"] ?? "production", release: config.version }),
  });
  const pool = createPool(config.databaseUrl, 5, 30_000);
  const deps = { pool, logger, clock: systemClock };
  const pay = loadWorkerPaymentsEnv(env);
  const note = loadWorkerNotifyEnv(env);
  const sys = { ...deps, payments: countedPayments(createPaymentsAdapter(forTier(pay.adapter, { mapleEnv: pay.env, termsVersion: TERMS_VERSION })), pool), piiKey: pay.piiKey, env: pay.env };
  // Configured providers first; in local/ci the rest falls back to Mailpit (texts as mail to sms-<last 4>@phone.maple.test).
  const senders: NotificationSender[] = [];
  if (note.postmark) senders.push(postmarkNotifier(note.postmark));
  if (note.twilio) senders.push(twilioNotifier(note.twilio), ...(note.voiceFrom ? [twilioCaller({ ...note.twilio, from: note.voiceFrom })] : []));
  if (note.devShortcuts) senders.push(mailpitNotifier(note.mailpitUrl), mailpitSmsNotifier(note.mailpitUrl));
  const sender = routingNotifier(senders);
  // Security review L1: a deployed worker without a provider sends nothing on that channel. Say so loudly at every start.
  for (const channel of ["EMAIL", "SMS"] as const) {
    if (!sender.supports(channel)) logger.error("notifications.disabled", { channel, reason: "no provider configured" });
  }
  if (!note.vapid) logger.info("notifications.disabled", { channel: "PUSH", reason: "no VAPID keys" }); // optional: email and text say the same
  const notify = { ...deps, ...(note.vapid ? { push: webPushSender(note.vapid) } : {}), piiKey: pay.piiKey, tokenPepper: note.tokenPepper, sender, render: signed(renderNotification, note.company), renderReceipt: withFooter(receiptText(note.company?.email ?? "support@djl-order.example"), note.company), webOrigin: note.webOrigin };
  const mockPos = note.devShortcuts ? new MockPosAdapter({ clock: systemClock }) : null;
  const square = loadSquareWorkerEnv(env); // the worker checks no event, so it has no signature key
  const squareAdapter = square ? new SquareAdapter({ environment: square.environment, webhookSignatureKey: "", webhookNotificationUrl: "", clock: systemClock }) : null;
  const squareOAuth = square ? createSquareOAuth(square) : null;
  const partner = loadDeliverectWorkerEnv(env);
  const deliverectAdapter = partner ? new DeliverectAdapter({ ...partner, clock: systemClock }) : null;
  const pos = {
    ...deps,
    credentialsKey: config.credentialsKey, posToken: posTokenReader(pool, config.credentialsKey),
    posAdapter: (provider: PosProvider) => (provider === "MOCK" ? mockPos : provider === "SQUARE" ? squareAdapter : provider === "DELIVERECT" ? deliverectAdapter : null),
    posOAuth: (provider: PosProvider) => (provider === "SQUARE" ? squareOAuth : null),
  };
  // Couriers (M11 §4.6): a restaurant's own account, its keys opened per delivery. DJL Order has no account itself, so an order
  // priced on ours needs the practice courier, which exists only in local/ci.
  const practice = note.devShortcuts ? new MockDeliveryAdapter({ clock: () => systemClock.now() }) : null;
  const access = { key: config.credentialsKey, uberDirect: uberDirectFactory(), doorDashDrive: doorDashDriveFactory(), mock: practice };
  if (!config.credentialsKey) logger.error("credentials.disabled", { reason: "CREDENTIALS_KEY_HEX is not set" });
  const delivery = { ...deps, piiKey: pay.piiKey, delivery: practice, access };
  const handlers = { ...paymentHandlers(sys), ...orderHandlers(sys, notify, pos, note.duty), ...deliveryHandlers(delivery), ...growthHandlers({ ...sys, tokenPepper: note.tokenPepper }) };
  const jobs = [outboxDispatchJob(deps, handlers), ...paymentSweepJobs(sys, note.webOrigin), ...deliveryJobs(delivery), ...posJobs(pos), ...growthJobs({ ...deps, testOrders: countsTestOrders(pay.env) }), invariantJob(deps)];
  if (note.mockCourierStepSeconds) jobs.push(mockCourierJob(delivery, note.mockCourierStepSeconds));
  if (config.mapsApiKey) {
    const maps = googleGeocoder({ apiKey: config.mapsApiKey, onFailure: (reason) => logger.error("maps.lookup_failed", { reason }) });
    jobs.push(storeLocationJob({ ...deps, geocodeAddress: maps.geocodeAddress }));
  } else if (!note.devShortcuts) logger.error("stores.location.disabled", { reason: "GOOGLE_MAPS_API_KEY is not set" }); // positions would pass 30 days
  jobs.push(...fleetJobs(deps));
  // 09 §9: with a key, the Claude API; without one on a local or ci machine, the stand-in that calls nobody; otherwise nothing is asked.
  const suggester = config.assistantApiKey ? claudeAssistant({ apiKey: config.assistantApiKey }) : config.localStandIns ? practiceAssistant() : null;
  if (!suggester) logger.info("assistant.suggestions.disabled", { reason: "OPS_ASSISTANT_API_KEY is not set" });
  jobs.push(assistantJob({ ...deps, monthlyTokenBudget: config.assistantMonthlyTokens, suggester }));
  // 09 §11a: the worker writes a sample a minute like the api and the mcp server, so the console lists it too. A write
  // that fails is said once in the log and changes nothing else. main.ts starts it; the one-off scripts never do.
  const fleet = createHealthReporter({ pool, service: "worker", version: config.version, onFailure: (err) => logger.error("fleet.sample_failed", { err }) });
  // RT-021: a hosted worker runs no job on a superuser or on the owner of the tables.
  const ready = config.hosted ? safeLogins([{ pool, group: "app_system" }], (why) => logger.error("database.login_refused", { reason: why })) : async () => true;
  return { config, jobs: countedJobs(jobs, fleet), fleet, logger, ready, checkInvariantsOnce: () => runInvariants(deps), close: async () => { fleet.stop(); await pool.end(); } };
}
