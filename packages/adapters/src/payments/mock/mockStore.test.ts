// The JSON-file store lets the api and worker processes share mock payment objects (dev, PAYMENTS_ADAPTER=mock).
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { MockPaymentsAdapter } from "./MockPaymentsAdapter.ts";
import { FileMockPaymentsStore, InMemoryMockPaymentsStore, MOCK_PAYMENTS_FILE_NAME } from "./mockStore.ts";

const NOW = new Date("2026-12-21T18:00:00Z");
const ACCT = "acct_mock_seed_1";
const dirs: string[] = [];
const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), "maple-mock-payments-"));
  dirs.push(dir);
  return dir;
};

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("FileMockPaymentsStore", () => {
  it("two adapters on the same directory (api + worker) see each other's objects", async () => {
    const dir = tempDir();
    const api = new MockPaymentsAdapter({ store: new FileMockPaymentsStore(dir), clock: () => NOW });
    const worker = new MockPaymentsAdapter({ store: new FileMockPaymentsStore(dir), clock: () => NOW });
    const s = await api.createCheckoutSession({
      accountId: ACCT, checkoutId: "chk_1", quoteId: "qte_1", storeId: "str_1", lines: [{ name: "Tea", unitAmountCents: 1000, quantity: 1 }],
      totalCents: 1000, applicationFeeCents: 100, statementDescriptorSuffix: null, customerEmail: "guest@example.test",
      returnUrl: "https://maple.test/c", expiresAt: new Date(NOW.getTime() + 30 * 60_000), env: "local",
    }, "cs:1");
    api.simulateConfirm(s.clientSecret, "authorize");
    const piId = (await worker.retrieveCheckoutSession(s.id, ACCT)).paymentIntentId ?? "";
    expect(await worker.capture({ paymentIntentId: piId, accountId: ACCT }, "capture:1")).toMatchObject({ status: "succeeded" });
    expect((await api.retrievePaymentIntent(piId, ACCT)).status).toBe("succeeded");
    expect(readdirSync(dir)).toEqual([MOCK_PAYMENTS_FILE_NAME]); // temp files renamed away
  });

  it("a failed operation leaves the file unchanged", async () => {
    const dir = tempDir();
    const store = new FileMockPaymentsStore(dir);
    const pay = new MockPaymentsAdapter({ store, clock: () => NOW });
    await pay.createConnectedAccount({ merchantId: "mrc_1", displayName: "Tea", contactEmail: "o@example.test" }, "acct:1");
    const before = store.read();
    await expect(pay.capture({ paymentIntentId: "pi_mock_404", accountId: ACCT }, "k")).rejects.toMatchObject({ kind: "NOT_FOUND" });
    expect(store.read()).toEqual(before);
  });

  it("starts empty when the file is missing and refuses a file it does not understand", () => {
    const dir = tempDir();
    expect(new FileMockPaymentsStore(dir).read().seq).toBe(0);
    writeFileSync(join(dir, MOCK_PAYMENTS_FILE_NAME), JSON.stringify({ version: 99 }));
    expect(() => new FileMockPaymentsStore(dir).read()).toThrow(/unknown format/);
  });
});

describe("InMemoryMockPaymentsStore", () => {
  it("rolls back when the transaction throws and hands out copies", () => {
    const store = new InMemoryMockPaymentsStore();
    expect(() => store.transact((s) => { s.seq = 5; throw new Error("boom"); })).toThrow("boom");
    expect(store.read().seq).toBe(0);
    store.read().seq = 9;
    expect(store.read().seq).toBe(0);
  });
});
