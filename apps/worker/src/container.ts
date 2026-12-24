// Composition root: the only file in apps/worker that wires infrastructure (docs/CODEBASE.md §3).
import {
  createPaymentsAdapter, googleGeocoder, mailpitNotifier, mailpitSmsNotifier, MockDeliveryAdapter, MockPosAdapter, postmarkNotifier, routingNotifier, twilioNotifier, type NotificationSender, type PosProvider, webPushSender,
} from "@maple/adapters";
import { countedPayments, systemClock } from "@maple/core";
import { createPool } from "@maple/db";
import { createLogger, type Logger } from "@maple/observability";
import { loadConfig, type WorkerConfig } from "./config.ts";
import { deliveryHandlers, deliveryJobs, invariantJob, mockCourierJob, orderHandlers, outboxDispatchJob, runInvariants, paymentHandlers, paymentSweepJobs, renderNotification, storeLocationJob } from "./jobs/index.ts";
import { loadWorkerNotifyEnv } from "./notifyConfig.ts";
import { loadWorkerPaymentsEnv } from "./paymentsConfig.ts";
import type { Job } from "./schedule.ts";

export function createContainer(env: Record<string, string | undefined>): {
  config: WorkerConfig; jobs: Job[]; logger: Logger; checkInvariantsOnce: () => Promise<number>; close: () => Promise<void>;
} {
  const config = loadConfig(env);
  const logger = createLogger({ service: "worker", level: config.logLevel, bindings: { version: config.version } });
  const pool = createPool(config.databaseUrl, 5);
  const deps = { pool, logger, clock: systemClock };
  const pay = loadWorkerPaymentsEnv(env);
  const note = loadWorkerNotifyEnv(env);
  const sys = { ...deps, payments: countedPayments(createPaymentsAdapter(pay.adapter), pool), piiKey: pay.piiKey, env: pay.env };
  // Configured providers first; in local/ci the rest falls back to Mailpit (texts as mail to sms-<last 4>@phone.maple.test).
  const senders: NotificationSender[] = [];
  if (note.postmark) senders.push(postmarkNotifier(note.postmark));
  if (note.twilio) senders.push(twilioNotifier(note.twilio));
  if (note.devShortcuts) senders.push(mailpitNotifier(note.mailpitUrl), mailpitSmsNotifier(note.mailpitUrl));
  const sender = routingNotifier(senders);
  // Security review L1: a deployed worker without a provider sends nothing on that channel. Say so loudly at every start.
  for (const channel of ["EMAIL", "SMS"] as const) {
    if (!sender.supports(channel)) logger.error("notifications.disabled", { channel, reason: "no provider configured" });
  }
  if (!note.vapid) logger.info("notifications.disabled", { channel: "PUSH", reason: "no VAPID keys" }); // optional: email and text say the same
  const notify = { ...deps, ...(note.vapid ? { push: webPushSender(note.vapid) } : {}), piiKey: pay.piiKey, tokenPepper: note.tokenPepper, sender, render: renderNotification, webOrigin: note.webOrigin };
  const mockPos = note.devShortcuts ? new MockPosAdapter({ clock: systemClock }) : null;
  const pos = {
    ...deps,
    posAdapter: (provider: PosProvider) => (provider === "MOCK" ? mockPos : null), // Square: needs sandbox credentials (H-item)
    posToken: async (_ref: string, provider: PosProvider) => {
      if (provider === "MOCK") return "mock";
      throw new Error("POS secret manager is not configured");
    },
  };
  // Courier: the mock only in local/ci (Uber Direct / DoorDash Drive need sandbox keys); elsewhere dispatch fails visibly.
  const delivery = { ...deps, piiKey: pay.piiKey, delivery: note.devShortcuts ? new MockDeliveryAdapter({ clock: () => systemClock.now() }) : null };
  const handlers = { ...paymentHandlers(sys), ...orderHandlers(sys, notify, pos), ...deliveryHandlers(delivery) };
  const jobs = [outboxDispatchJob(deps, handlers), ...paymentSweepJobs(sys, note.webOrigin), ...deliveryJobs(delivery), invariantJob(deps)];
  if (note.mockCourierStepSeconds) jobs.push(mockCourierJob(delivery, note.mockCourierStepSeconds));
  if (config.mapsApiKey) {
    const maps = googleGeocoder({ apiKey: config.mapsApiKey, onFailure: (reason) => logger.error("maps.lookup_failed", { reason }) });
    jobs.push(storeLocationJob({ ...deps, geocodeAddress: maps.geocodeAddress }));
  } else if (!note.devShortcuts) logger.error("stores.location.disabled", { reason: "GOOGLE_MAPS_API_KEY is not set" }); // positions would pass 30 days
  return { config, jobs, logger, checkInvariantsOnce: () => runInvariants(deps), close: () => pool.end() };
}
