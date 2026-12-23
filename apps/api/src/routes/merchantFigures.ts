// The restaurant's own figures (specs/08 §3, §8; ADM-015): Today, Finance periods, and the monthly statement as CSV.
import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import { FiguresPeriod, PeriodFigures, StatementMonth, StatementMonths, StoreFeeNotice, TodayFigures } from "@maple/contracts";
import { listStatementMonths, readPeriodFigures, readStatement, readStoreFeeNotice, readTodayFigures } from "@maple/core";
import type { ApiVariables } from "../http/middleware/index.ts";
import type { ApiServices } from "../http/services.ts";

type App = OpenAPIHono<{ Variables: ApiVariables }>;
const json = <T>(schema: T) => ({ content: { "application/json": { schema } } });
const StoreParam = z.object({ id: z.uuid() });
const store = "/v1/merchant/stores/{id}";

export function merchantFigureRoutes(app: App, services: ApiServices): void {
  const deps = { ...services.commerce, gstHstNumber: services.gstHstNumber };
  app.openapi(createRoute({ method: "get", path: `${store}/today`, tags: ["merchant"], request: { params: StoreParam }, responses: { 200: { description: "Today", ...json(TodayFigures) } } }),
    async (c) => c.json(await readTodayFigures(deps, c.get("merchant").actor, c.req.valid("param").id), 200));

  app.openapi(createRoute({
    method: "get", path: `${store}/figures`, tags: ["merchant"], request: { params: StoreParam, query: z.strictObject({ period: FiguresPeriod.default("TODAY") }) },
    responses: { 200: { description: "Figures", ...json(PeriodFigures) } },
  }), async (c) => c.json(await readPeriodFigures(deps, c.get("merchant").actor, c.req.valid("param").id, c.req.valid("query").period), 200));

  app.openapi(createRoute({ method: "get", path: `${store}/fee-notice`, tags: ["merchant"], request: { params: StoreParam }, responses: { 200: { description: "A coming change of DJL Order's fee, once announced (09 §6)", ...json(StoreFeeNotice) } } }),
    async (c) => c.json(await readStoreFeeNotice(deps, c.get("merchant").actor, c.req.valid("param").id), 200));

  app.openapi(createRoute({ method: "get", path: `${store}/statements`, tags: ["merchant"], request: { params: StoreParam }, responses: { 200: { description: "Months", ...json(StatementMonths) } } }),
    async (c) => c.json(await listStatementMonths(deps, c.get("merchant").actor, c.req.valid("param").id), 200));

  app.openapi(createRoute({
    method: "get", path: `${store}/statements/{month}`, tags: ["merchant"], request: { params: StoreParam.extend({ month: StatementMonth }) },
    responses: { 200: { description: "Statement", content: { "text/csv": { schema: z.string() } } } },
  }), async (c) => {
    const { id, month } = c.req.valid("param");
    const { csv } = await readStatement(deps, c.get("merchant").actor, id, month);
    c.header("Cache-Control", "private, no-store");
    c.header("Content-Disposition", `attachment; filename="maple-statement-${month}.csv"`);
    c.header("Content-Type", "text/csv; charset=utf-8");
    return c.body(csv, 200);
  });
}
