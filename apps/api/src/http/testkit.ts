// What cross-package HTTP tests (@maple/testing) need to build the API in-process with their own pool and sender.
export { buildApp } from "./app.ts";
export { buildServices } from "./buildServices.ts";
export { loadConfig } from "../config.ts";
export type { TillServices } from "./tillServices.ts";
export { destinationHash } from "@maple/auth";
// Feature route modules not yet registered in app.ts, so HTTP tests can mount them (guarded against double mounting).
export { merchantTeamRoutes } from "../routes/merchantTeam.ts";
export { onboardingRoutes } from "../routes/onboarding.ts";
