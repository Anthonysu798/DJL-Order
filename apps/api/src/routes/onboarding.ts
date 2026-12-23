// Self-serve onboarding (specs/08 §3, §10): GET /v1/merchant/onboarding and POST /v1/merchant/onboarding/{step}.
// A signed-in user with no membership yet gets an empty access list from requireMerchant, which is enough for step 2.
// Every POST needs an Idempotency-Key header; a replay answers with the first result (Idempotent-Replayed: true).
// Registered after merchantStoreRoutes, whose /v1/merchant/* middleware supplies the caller's memberships.
import { createRoute, type OpenAPIHono, type z } from "@hono/zod-openapi";
import {
  AgreementStep, AppError, BusinessStep, FulfillmentStep, HoursStep, OnboardingQuery, OnboardingStatus, PhoneCodeCheck, PhoneCodeRequest,
  PhoneCodeSent, PracticeOrderDone, StoreStep, SubmitStep,
} from "@maple/contracts";
import {
  acceptAgreement, checkStorePhoneCode, finishPracticeOrder, getOnboarding, saveBusiness, saveFulfillment, saveHours, saveStore, sendStorePhoneCode, submitForReview,
  type MerchantActor, type StepOptions, type StepResult,
} from "@maple/core";
import type { Context } from "hono";
import type { ApiVariables } from "../http/middleware/index.ts";
import type { ApiServices } from "../http/services.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
type Ctx = Context<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const tags = ["merchant-onboarding"];
const ok = { 200: { description: "Onboarding status after this step", ...json(OnboardingStatus) } };
const post = <B extends z.ZodType>(path: string, body: B) => createRoute({ method: "post", path: `/v1/merchant/onboarding/${path}`, tags, request: { body: json(body) }, responses: ok });

function stepOptions(c: Ctx): StepOptions {
  const key = c.req.header("idempotency-key");
  if (!key) throw new AppError("VALIDATION_FAILED", "Idempotency-Key header is required", { fields: [{ path: "Idempotency-Key", code: "required" }] });
  const recentAuthAt = c.get("session")?.recentAuthAt;
  return recentAuthAt ? { idempotencyKey: key, recentAuthAt } : { idempotencyKey: key };
}

function reply(c: Ctx, r: StepResult<OnboardingStatus>) {
  if (r.replayed) c.header("Idempotent-Replayed", "true");
  return c.json(r.body, 200);
}

export function onboardingRoutes(app: App, services: ApiServices): void {
  // Setting up a business is the owner's work, checked by membership; a counter tablet must never inherit that (08 §7a).
  const actor = (c: Ctx): MerchantActor => {
    if (c.get("session")?.kind === "DEVICE") throw new AppError("ROLE_NOT_ALLOWED", "Sign in on your own device for this");
    return c.get("merchant").actor;
  };

  app.openapi(createRoute({ method: "get", path: "/v1/merchant/onboarding", tags, request: { query: OnboardingQuery },
    responses: { 200: { description: "Per-step status, completion %, next step, LIVE blockers", ...json(OnboardingStatus) } } }),
  async (c) => {
    const q = c.req.valid("query");
    return c.json(await getOnboarding(services, actor(c), { storeId: q.store_id, merchantId: q.merchant_id }), 200);
  });

  app.openapi(post("business", BusinessStep), async (c) => reply(c, await saveBusiness(services, actor(c), c.req.valid("json"), stepOptions(c))));
  app.openapi(post("store", StoreStep), async (c) => reply(c, await saveStore(services, actor(c), c.req.valid("json"), stepOptions(c))));
  app.openapi(post("hours", HoursStep), async (c) => {
    stepOptions(c);
    return reply(c, await saveHours(services, actor(c), c.req.valid("json")));
  });
  app.openapi(post("fulfillment", FulfillmentStep), async (c) => reply(c, await saveFulfillment(services, actor(c), c.req.valid("json"), stepOptions(c))));
  app.openapi(post("agreement", AgreementStep), async (c) => reply(c, await acceptAgreement(services, actor(c), c.req.valid("json"), stepOptions(c))));
  app.openapi(post("submit", SubmitStep), async (c) => reply(c, await submitForReview(services, actor(c), c.req.valid("json"), stepOptions(c))));

  // Store phone check and practice order: naturally idempotent facts, so no Idempotency-Key; CSRF still applies.
  app.openapi(createRoute({ method: "post", path: "/v1/merchant/onboarding/phone/send", tags, request: { body: json(PhoneCodeRequest) },
    responses: { 200: { description: "Code sent by SMS to the store's saved number (OWNER)", ...json(PhoneCodeSent) } } }),
  async (c) => c.json(await sendStorePhoneCode(services, actor(c), c.req.valid("json")), 200));
  app.openapi(post("phone/check", PhoneCodeCheck), async (c) => c.json(await checkStorePhoneCode(services, actor(c), c.req.valid("json")), 200));
  app.openapi(post("practice-order", PracticeOrderDone), async (c) => c.json(await finishPracticeOrder(services, actor(c), c.req.valid("json")), 200));
}
