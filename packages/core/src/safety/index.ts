// Public surface of the safety module: food-safety stops (specs/09 §2, EC-165, EC-243, EC-244).
export { openStop, type OpenStop } from "./openStop.ts";
export { affectedCounts, affectedPage, AFFECTED_PAGE, isAffected, lockIncident, openIncidents, type IncidentRow } from "./incidentRows.ts";
export { beforeStop, type BeforeStop } from "./beforeStop.ts";
export { getStoreStop, stopStore } from "./storeStop.ts";
export { stopStoreOrders } from "./stopOrders.ts";
