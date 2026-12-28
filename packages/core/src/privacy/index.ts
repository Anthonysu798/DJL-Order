// Public surface of the privacy module: requests handled by staff, and erasing accounts (specs/10 PRIV-004/005).
export { ERASE_GRACE_MS, eraseAccounts } from "./eraseAccounts.ts";
export { ADDRESS_DAYS, COURIER_LOCATION_DAYS, forgetOldData, GUEST_CART_DAYS, type ForgetDeps } from "./forgetOldData.ts";
export { actOnIncident, listIncidents, recordIncident } from "./incidents.ts";
export { actOnPrivacyRequest, listPrivacyRequests, openAccessRequest, type PrivacyDeps } from "./privacyRequests.ts";
