// Courier dispatch (specs/05 §4): delivery.create runs through outbox.dispatch; the poller reads quiet attempts back
// from the provider every 60 s (EC-125, 05 §6) (webhooks are an optimisation, polling is the guarantee).
import { cancelDelivery, dispatchDelivery, eraseIdleCourierKeys, playMockCourier, pollDeliveries, refreshDelivery, type DeliveryDeps, type OutboxHandlers } from "@maple/core";
import type { Job } from "../schedule.ts";

export function deliveryHandlers(deps: DeliveryDeps): OutboxHandlers {
  return { "delivery.create": (row) => dispatchDelivery(deps, row), "delivery.cancel": (row) => cancelDelivery(deps, row), "delivery.refresh": (row) => refreshDelivery(deps, row) };
}

export function deliveryJobs(deps: DeliveryDeps): Job[] {
  return [{
    name: "couriers.erase_keys", everyMs: 60_000, // EC-260: a disconnected account's keys go when its last delivery ended
    run: async () => {
      const erased = await eraseIdleCourierKeys(deps);
      if (erased > 0) deps.logger.info("couriers.keys_erased", { count: erased });
    },
  }, {
    name: "deliveries.poll", everyMs: 60_000,
    run: async () => {
      const report = await pollDeliveries(deps);
      if (report.changed + report.failed > 0) deps.logger.info("sweep.done", { job: "deliveries.poll", ...report });
    },
  }];
}

/** Local demos: simulated couriers drive by themselves, one step every `stepSeconds`. */
export function mockCourierJob(deps: DeliveryDeps, stepSeconds: number): Job {
  return { name: "deliveries.mock_courier", everyMs: 5_000, run: async () => { await playMockCourier(deps, stepSeconds); } };
}
