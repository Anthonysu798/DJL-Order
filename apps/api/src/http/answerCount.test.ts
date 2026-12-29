// What the System page and the list of running instances count as an answer (09 §11a).
import { AppError } from "@maple/contracts";
import { memoryLogger } from "@maple/observability";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../config.ts";
import { buildApp } from "./app.ts";
import { createSystemSampler } from "./systemSampler.ts";

describe("answers counted for the system page (09 §11a)", () => {
  it("counts each answer under the status the caller got: a thrown refusal is not a server error, a crash is", async () => {
    const seen: number[] = [];
    const sampler = createSystemSampler();
    const app = buildApp({ config: loadConfig({ MAPLE_ENV: "local" }), logger: memoryLogger("api"), ready: async () => true, system: { ...sampler, record: (status, ms) => { expect(ms).toBeGreaterThanOrEqual(0); seen.push(status); } } });
    app.get("/v1/fine", (c) => c.json({ ok: true }));
    app.get("/v1/refused", () => { throw new AppError("NOT_FOUND", "Not found"); });
    app.get("/v1/broken", () => { throw new Error("a bug"); });
    for (const path of ["/v1/fine", "/v1/refused", "/v1/broken", "/healthz", "/readyz"]) await app.request(path);
    sampler.stop();
    expect(seen).toEqual([200, 404, 500]); // and no health probe
  });
});
