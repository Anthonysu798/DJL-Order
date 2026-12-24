import { describe, expect, it } from "vitest";
import { loadDeliverectWorkerEnv, loadSquareWorkerEnv } from "./posConfig.ts";

const FULL = { SQUARE_APP_ID: "sandbox-sq0idb-abcdefghijk", SQUARE_APP_SECRET: "s".repeat(22) };

describe("Square settings of the worker", () => {
  it("none: off; id and secret: on; one of them, or production outside production: refuses to start", () => {
    expect(loadSquareWorkerEnv({ SQUARE_APP_ID: "" })).toBeNull();
    expect(loadSquareWorkerEnv(FULL)).toEqual({ environment: "sandbox", applicationId: FULL.SQUARE_APP_ID, applicationSecret: FULL.SQUARE_APP_SECRET });
    expect(() => loadSquareWorkerEnv({ SQUARE_APP_ID: FULL.SQUARE_APP_ID })).toThrow(/together/);
    expect(() => loadSquareWorkerEnv({ ...FULL, SQUARE_ENVIRONMENT: "production" })).toThrow(/production/);
  });
});

describe("Deliverect settings of the worker", () => {
  const KEYS = { DELIVERECT_CHANNEL_NAME: "djlorder", DELIVERECT_CLIENT_ID: "c".repeat(12), DELIVERECT_CLIENT_SECRET: "s".repeat(22) };
  it("none: off; all three: on; some, a channel name that can't be one, or the wrong environment: refuses to start", () => {
    expect(loadDeliverectWorkerEnv({ DELIVERECT_CLIENT_ID: "" })).toBeNull();
    expect(loadDeliverectWorkerEnv(KEYS)).toEqual({ environment: "staging", channelName: "djlorder", clientId: KEYS.DELIVERECT_CLIENT_ID, clientSecret: KEYS.DELIVERECT_CLIENT_SECRET });
    expect(() => loadDeliverectWorkerEnv({ ...KEYS, DELIVERECT_CLIENT_SECRET: "" })).toThrow(/together/);
    expect(() => loadDeliverectWorkerEnv({ ...KEYS, DELIVERECT_CHANNEL_NAME: "DJL Order" })).toThrow();
    expect(() => loadDeliverectWorkerEnv({ ...KEYS, DELIVERECT_ENVIRONMENT: "production" })).toThrow(/production/);
  });
});
