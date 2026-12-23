// Courier dispatch (specs/05 §4): delivery.create runs through outbox.dispatch; the poller reads quiet attempts back
// from the provider every 60 s (EC-125, 05 §6) (webhooks are an optimisation, polling is the guarantee).
import { cancelDelivery, dispatchDelivery, playMockCourier, pollDeliveries, type DeliveryDeps, type OutboxHandlers } from "@maple/core";
import type { Job } from "../schedule.ts";

export function deliveryHandlers(deps: DeliveryDeps): OutboxHandlers {
  return { "delivery.create": (row) => dispatchDelivery(deps, row), "delivery.cancel": (row) => cancelDelivery(deps, row) };
}

export function deliveryJobs(deps: DeliveryDeps): Job[] {
  return [{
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
