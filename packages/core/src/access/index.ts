// Public surface of the access module.
export { merchantDbContext, requireRecentAuth, requireRole, type MemberRole, type MerchantActor } from "./merchantActor.ts";
export { anyCourierEnabled, capabilityEnabled, type CapabilityScope } from "./capability.ts";
export { assertPlaceOpen, placeOpen } from "./place.ts";
