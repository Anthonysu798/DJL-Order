// Fee changes (specs/09 §6, ADM-011), the audit log (09 §1) and privacy requests (EC-200, EC-202). Mounted by adminRoutes.
// Repeats are safe: one pending fee change per store, a decided one can't be decided again, a finished request stays finished.
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { AdminFinance, AuditPage, AuditQuery, FeeDecision, FeePolicies, FeeProposalBody, FinanceDays, FinanceResolution, IncidentAction, IncidentBody, Incidents, PrivacyAction, PrivacyExport, PrivacyRequestBody, PrivacyRequests } from "@maple/contracts";
import {
  actOnIncident, actOnPrivacyRequest, decideFeeProposal, exportAuditLog, listFeePolicies, listIncidents, listPrivacyRequests, openAccessRequest, proposeFeePolicy, readAdminFinance, readAuditLog, recordIncident, resolveFinanceItem, type PrivacyDeps,
} from "@maple/core";
import type { ActorOf } from "../http/adminActor.ts";
import type { ApiVariables } from "../http/middleware/index.ts";
import { idempotencyKey } from "./carts.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const tags = ["admin"];
const params = z.object({ id: z.uuid() });

function feeRoutes(app: App, deps: PrivacyDeps, actorOf: ActorOf): void {
  const page = { 200: { description: "Fees in force and proposed changes (FINANCE, ADMIN)", ...json(FeePolicies) } };
  app.openapi(createRoute({ method: "get", path: "/v1/admin/fee-policies", tags, responses: page }), async (c) => c.json(await listFeePolicies(deps, await actorOf(c)), 200));
  app.openapi(createRoute({ method: "post", path: "/v1/admin/fee-policies/proposals", tags, request: { body: json(FeeProposalBody) }, responses: page }), async (c) => {
    idempotencyKey(c);
    return c.json(await proposeFeePolicy(deps, await actorOf(c), c.req.valid("json")), 200);
  });
  app.openapi(createRoute({ method: "post", path: "/v1/admin/fee-policies/proposals/{id}/decision", tags, request: { params, body: json(FeeDecision) }, responses: page }), async (c) => {
    idempotencyKey(c);
    return c.json(await decideFeeProposal(deps, await actorOf(c), c.req.valid("param").id, c.req.valid("json")), 200);
  });
}

function auditRoutes(app: App, deps: PrivacyDeps, actorOf: ActorOf): void {
  app.openapi(createRoute({ method: "get", path: "/v1/admin/audit", tags, request: { query: AuditQuery },
    responses: { 200: { description: "Staff changes, newest first (ADMIN)", ...json(AuditPage) } } }),
  async (c) => c.json(await readAuditLog(deps, await actorOf(c), c.req.valid("query")), 200));
  app.openapi(createRoute({ method: "get", path: "/v1/admin/audit/export", tags, request: { query: AuditQuery },
    responses: { 200: { description: "The same rows as CSV; the export is audited", content: { "text/csv": { schema: z.string() } } } } }),
  async (c) => {
    const csv = await exportAuditLog(deps, await actorOf(c), c.req.valid("query"));
    c.header("Content-Disposition", 'attachment; filename="maple-audit.csv"');
    c.header("Content-Type", "text/csv; charset=utf-8");
    return c.body(csv, 200);
  });
}

function privacyRoutes(app: App, deps: PrivacyDeps, actorOf: ActorOf): void {
  const page = { 200: { description: "Privacy requests, soonest due first (ADMIN)", ...json(PrivacyRequests) } };
  app.openapi(createRoute({ method: "get", path: "/v1/admin/privacy-requests", tags, responses: page }), async (c) => c.json(await listPrivacyRequests(deps, await actorOf(c)), 200));
  app.openapi(createRoute({ method: "post", path: "/v1/admin/privacy-requests", tags, request: { body: json(PrivacyRequestBody) }, responses: page }), async (c) => {
    idempotencyKey(c);
    return c.json(await openAccessRequest(deps, await actorOf(c), c.req.valid("json")), 200);
  });
  app.openapi(createRoute({ method: "post", path: "/v1/admin/privacy-requests/{id}/actions", tags, request: { params, body: json(PrivacyAction) },
    responses: { 200: { description: "For an export: everything we hold about the person, shown once", ...json(PrivacyExport) } } }),
  async (c) => {
    idempotencyKey(c);
    return c.json(await actOnPrivacyRequest(deps, await actorOf(c), c.req.valid("param").id, c.req.valid("json")), 200);
  });
}

/** 09 §7: what we earned per day, and where Stripe and our books disagree. */
function financeRoutes(app: App, deps: PrivacyDeps & { readonly env: string }, actorOf: ActorOf): void {
  app.openapi(createRoute({ method: "get", path: "/v1/admin/finance", tags, request: { query: z.strictObject({ days: FinanceDays.default("30") }) }, responses: { 200: { description: "Figures per day and open differences (FINANCE, ADMIN)", ...json(AdminFinance) } } }),
    async (c) => c.json(await readAdminFinance(deps, await actorOf(c), c.req.valid("query").days), 200));
  app.openapi(createRoute({ method: "post", path: "/v1/admin/finance/items/{id}/resolution", tags, request: { params, body: json(FinanceResolution) }, responses: { 204: { description: "Closed with a reason; no money moves" } } }), async (c) => {
    idempotencyKey(c);
    await resolveFinanceItem(deps, await actorOf(c), c.req.valid("param").id, c.req.valid("json"));
    return c.body(null, 204);
  });
}

/** 10 §5, OPS-R11: the register the law wants kept. */
function incidentRoutes(app: App, deps: PrivacyDeps, actorOf: ActorOf): void {
  const page = { 200: { description: "The privacy-incident register, open ones first (ADMIN)", ...json(Incidents) } };
  app.openapi(createRoute({ method: "get", path: "/v1/admin/incidents", tags, responses: page }), async (c) => c.json(await listIncidents(deps, await actorOf(c)), 200));
  app.openapi(createRoute({ method: "post", path: "/v1/admin/incidents", tags, request: { body: json(IncidentBody) }, responses: page }), async (c) => {
    idempotencyKey(c);
    return c.json(await recordIncident(deps, await actorOf(c), c.req.valid("json")), 200);
  });
  app.openapi(createRoute({ method: "post", path: "/v1/admin/incidents/{id}/actions", tags, request: { params, body: json(IncidentAction) }, responses: page }), async (c) => {
    idempotencyKey(c);
    return c.json(await actOnIncident(deps, await actorOf(c), c.req.valid("param").id, c.req.valid("json")), 200);
  });
}

export function adminControlRoutes(app: App, deps: PrivacyDeps & { readonly env: string }, actorOf: ActorOf): void {
  feeRoutes(app, deps, actorOf);
  auditRoutes(app, deps, actorOf);
  privacyRoutes(app, deps, actorOf);
  incidentRoutes(app, deps, actorOf);
  financeRoutes(app, deps, actorOf);
}
