// Every six hours: store positions older than 25 days are looked up again (Google allows keeping them for 30).
import { refreshStoreLocations, type StoreLocationDeps } from "@maple/core";
import type { Job } from "../schedule.ts";

export function storeLocationJob(deps: StoreLocationDeps): Job {
  return {
    name: "stores.locations", everyMs: 6 * 3_600_000,
    run: async () => {
      const report = await refreshStoreLocations(deps);
      if (report.checked > 0) deps.logger.info("sweep.done", { job: "stores.locations", ...report });
    },
  };
}
