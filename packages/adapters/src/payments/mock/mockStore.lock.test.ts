// The api and the worker share the practice bank's file: two threads that write at once must not lose each other's updates.
import { mkdirSync, mkdtempSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Worker } from "node:worker_threads";
import { expect, it } from "vitest";
import { FileMockPaymentsStore, MOCK_PAYMENTS_FILE_NAME } from "./mockStore.ts";

it("writers take turns: nothing two of them count is lost", async () => {
  const dir = mkdtempSync(join(tmpdir(), "mock-lock-"));
  const code = `import(${JSON.stringify(new URL("./mockStore.ts", import.meta.url).href)}).then(({ FileMockPaymentsStore }) => {
    const s = new FileMockPaymentsStore(${JSON.stringify(dir)}); for (let i = 0; i < 100; i++) s.transact((st) => { st.seq += 1; }); });`;
  await Promise.all([1, 2, 3].map(() => new Promise<void>((done, failed) => { new Worker(code, { eval: true }).on("exit", () => { done(); }).on("error", failed); })));
  expect(new FileMockPaymentsStore(dir).read().seq).toBe(300);
});

it("a lock left by a process that was killed is taken over", () => {
  const dir = mkdtempSync(join(tmpdir(), "mock-lock-"));
  const store = new FileMockPaymentsStore(dir);
  const lock = join(dir, `.${MOCK_PAYMENTS_FILE_NAME}.lock`);
  mkdirSync(lock);
  utimesSync(lock, new Date(Date.now() - 10_000), new Date(Date.now() - 10_000));
  store.transact((s) => { s.seq += 1; });
  expect(store.read().seq).toBe(1);
});
