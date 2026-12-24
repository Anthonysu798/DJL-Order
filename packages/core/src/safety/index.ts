// Public surface of the safety module: food-safety stops (specs/09 §2, EC-165, EC-243, EC-244).
export { openStop, sinceHours, type OpenStop } from "./openStop.ts";
export { affectedCounts, clearStands, affectedPage, AFFECTED_PAGE, isAffected, lockIncident, waitingOrders, openIncidents, type IncidentRow } from "./incidentRows.ts";
export { beforeStop, type BeforeStop } from "./beforeStop.ts";
export { getStoreStop, stopStore } from "./storeStop.ts";
export { resumeStoreOrders } from "./resumeOrders.ts";
export { stopStoreOrders } from "./stopOrders.ts";
