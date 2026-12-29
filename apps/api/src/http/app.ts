// REST edge (specs/00 §5): request context → security headers → CORS → body cap → CSRF → routes → envelope errors.
import type { AssistantDeps } from "@maple/core";
import { OpenAPIHono } from "@hono/zod-openapi";
import type { Logger } from "@maple/observability";
import type { MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import type { ApiConfig } from "../config.ts";
import {
  accountRoutes, savedCardRoutes, growthRoutes, adminRoutes, authRoutes, cartRoutes, groupCartRoutes, checkoutRoutes, driverRoutes, orderPushRoutes, orderTrackingRoutes, isPhotoUpload, passkeyRoutes, reportPhotoRoutes, waitlistRoutes, courierWebhookRoutes, devMockPaymentRoutes, healthRoutes, isMenuUpload, isMenuImageUpload, isTillMenu, tillMenuLimit, merchantMenuImportRoutes, merchantMenuImageRoutes, menuImageRoutes, merchantMenuRoutes, merchantPaymentRoutes, merchantPosRoutes, merchantStoreRoutes, posWebhookRoutes,
  merchantTeamRoutes, merchantDeviceRoutes, merchantDisputeRoutes, merchantFigureRoutes, merchantOrderRoutes, onboardingRoutes, paymentWebhookRoutes, publicCatalogRoutes,
} from "../routes/index.ts";
import { publicOpenApi } from "./publicOpenApi.ts";
import type { ApiServices } from "./services.ts";
import type { SystemSampler } from "./systemSampler.ts";
import { BACKGROUND_HEADER } from "./sessionDevice.ts";
import { csrf, notFound, onError, requestContext, securityHeaders, sendError, sessionContext, visitorAddress, type ApiVariables } from "./middleware/index.ts";

export const MAX_BODY_BYTES = 256 * 1024;

export interface AppDeps {
  readonly config: ApiConfig;
  readonly logger: Logger;
  readonly ready: () => Promise<boolean>;
  /** Switches that are on while their feature can't work in this process (systemLogin.ts); /readyz names them. */
  readonly notWorking?: () => Promise<readonly string[]>;
  /** When the worker last reported, for /healthz/worker. */
  readonly workerSeenAt?: () => Promise<Date | null>;
  /** Absent in edge-only tests; present in the running server. */
  readonly services?: ApiServices;
  /** Counts what this process answers, for the console's system page (09 §11a). Absent in tests that do not ask for it. */
  readonly system?: SystemSampler;
  /** The console's assistant (09 §9a). Absent: it answers "not connected". */
  readonly assistant?: AssistantDeps["assistant"];
}

type Vars = ApiVariables;

export function buildApp(deps: AppDeps): OpenAPIHono<{ Variables: Vars }> {
  const { config } = deps;
  const app = new OpenAPIHono<{ Variables: Vars }>({
    // Contract violations become VALIDATION_FAILED with field paths only (never the submitted values).
    defaultHook: (result, c) => {
      if (!result.success) {
        const fields = result.error.issues.map((i) => ({ path: i.path.join("."), code: i.code }));
        return sendError(c, "VALIDATION_FAILED", "Some fields are missing or invalid", { fields });
      }
      return undefined;
    },
  });
  app.use("*", requestContext(deps.logger));
  const { system } = deps;
  // Probes are left out: they would drown the real traffic. A handler that throws still counts, as the answer
  // it got: a refusal (404, 409) is thrown too, and is not a server error.
  if (system) app.use("/v1/*", async (c, next) => { const from = performance.now(); let status = 500; try { await next(); status = c.res.status; } finally { system.record(status, performance.now() - from); } });
  app.use("*", visitorAddress(config.edgeProxySecret));
  app.use("*", securityHeaders(config.production));
  app.use("/v1/*", cors({ origin: [...config.webOrigins], credentials: true, allowHeaders: ["Content-Type", "Idempotency-Key", "X-CSRF-Token", "X-Cart-Token", "X-Tracking-Token", "X-Driver-Token", BACKGROUND_HEADER], maxAge: 600 }));
  // A file upload's limit is applied where the route reads the file (http/uploadBody.ts), once the caller is known: a
  // limit here reads a body sent without a length up to that limit for anyone on the internet. A till's menu is the
  // exception: its signature covers the bytes, so they are read first (routes/deliverectWebhooks.ts).
  const readsItsOwn: MiddlewareHandler = (_c, next) => next();
  const takesFile = (method: string, path: string): boolean => isPhotoUpload(method, path) || isMenuUpload(method, path) || isMenuImageUpload(method, path);
  const usualLimit = bodyLimit({ maxSize: MAX_BODY_BYTES, onError: (c) => sendError(c, "PAYLOAD_TOO_LARGE", "Request body is too large") });
  app.use("/v1/*", (c, next) => (takesFile(c.req.method, c.req.path) ? readsItsOwn : isTillMenu(c.req.method, c.req.path) ? tillMenuLimit : usualLimit)(c, next));
  app.use("/v1/*", csrf(config.webOrigins));
  app.onError(onError);
  app.notFound(notFound);

  healthRoutes(app, { version: config.version, ready: deps.ready, ...(deps.notWorking ? { notWorking: deps.notWorking } : {}), ...(deps.workerSeenAt ? { workerSeenAt: deps.workerSeenAt } : {}) });
  if (deps.services) {
    app.use("/v1/*", sessionContext(deps.services));
    authRoutes(app, deps.services, config.trustedIpHeader);
    passkeyRoutes(app, deps.services, config.trustedIpHeader);
    waitlistRoutes(app, deps.services, config.trustedIpHeader);
    merchantStoreRoutes(app, deps.services);
    merchantMenuRoutes(app, deps.services);
    merchantMenuImportRoutes(app, deps.services);
    merchantMenuImageRoutes(app, deps.services);
    menuImageRoutes(app, deps.services);
    merchantTeamRoutes(app, deps.services);
    merchantOrderRoutes(app, deps.services);
    merchantDeviceRoutes(app, deps.services);
    merchantFigureRoutes(app, deps.services);
    merchantDisputeRoutes(app, deps.services);
    onboardingRoutes(app, deps.services);
    publicCatalogRoutes(app, deps.services, config.trustedIpHeader);
    merchantPaymentRoutes(app, deps.services);
    merchantPosRoutes(app, deps.services);
    cartRoutes(app, deps.services);
    groupCartRoutes(app, deps.services, config.webOrigins, config.trustedIpHeader);
    checkoutRoutes(app, deps.services, config.webOrigins);
    orderTrackingRoutes(app, deps.services, config.webOrigins);
    orderPushRoutes(app, deps.services, config.webOrigins);
    reportPhotoRoutes(app, deps.services, config.webOrigins);
    driverRoutes(app, deps.services, config.webOrigins);
    accountRoutes(app, deps.services);
    savedCardRoutes(app, deps.services);
    growthRoutes(app, deps.services);
    paymentWebhookRoutes(app, deps.services);
    posWebhookRoutes(app, deps.services, config.trustedIpHeader);
    courierWebhookRoutes(app, deps.services, config.trustedIpHeader);
    if (deps.services.admin) adminRoutes(app, deps.services.admin, deps.services, { ...config, system: system ?? null, assistant: deps.assistant ?? null });
    if (config.devShortcuts) devMockPaymentRoutes(app, deps.services); // local/ci on loopback only (review M2)
  }
  // Built once, at the first request: the routes are fixed by then. Never lists the staff console (09 §1).
  let doc: object | null = null;
  app.get("/v1/openapi.json", (c) => c.json(doc ??= publicOpenApi(app.getOpenAPI31Document({ openapi: "3.1.0", info: { title: "DJL Order API", version: config.version } }))));
  return app;
}
