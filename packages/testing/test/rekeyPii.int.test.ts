// Changing the key behind stored personal details (SEC-022, runbook leaked-key): every encrypted column moves, a stopped
// run can go on, write-once quotes stay write-once, and the old key opens nothing afterwards.
import { decryptPii, encryptPii, piiRing, rekeyPii } from "@maple/core";
import { seedProfile } from "@maple/db/seed";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { guestDeliveryReadyToPay, harness, seedIds } from "./paymentsFlow.fixture.ts";

const OLD = "09".repeat(32); // the harness key
const NEW = "08".repeat(32);
const ring = piiRing(NEW, OLD);
const PHONES = ["+14165550101", "+14165550102"];
let db: TestDb;
let owner: pg.Pool;
const total = (r: Awaited<ReturnType<typeof rekeyPii>>, k: "changed" | "current" | "unreadable") => r.reduce((n, x) => n + x[k], 0);

beforeAll(async () => {
  db = await createTestDb();
  await seedProfile(db.owner, "dev");
  owner = new pg.Pool({ connectionString: db.url, max: 1 });
  const h = harness(db);
  await guestDeliveryReadyToPay(h, 1);
  await guestDeliveryReadyToPay(h, 2);
  await db.owner.query("UPDATE stores SET notify_sms_e164_enc = $2, version = version + 1 WHERE id = $1", [seedIds.bobaLab, PHONES.map((p) => encryptPii(piiRing(OLD), p))]);
  // Found by a hash, not by a uuid (0059): two of them, so that a second small step has to find its place.
  for (const n of [1, 2]) {
    await db.owner.query("INSERT INTO provider_connect_states (state_hash, store_id, user_id, provider, verifier_enc, expires_at) VALUES ($1, $2, '00000000-0000-7000-8000-000000000003', 'SQUARE', $3, now() + interval '10 minutes')",
      [Buffer.alloc(32, n), seedIds.bobaLab, encryptPii(piiRing(OLD), `verifier-${n}`)]);
  }
});
afterAll(async () => { await owner.end(); await db.dispose(); });

describe("PII key change", () => {
  it("counts first and changes nothing", async () => {
    const before = await rekeyPii(owner, ring, { checkOnly: true });
    const sealed = (name: string) => before.find((c) => c.column === name)?.changed ?? 0;
    expect(sealed("quotes.address_snapshot_enc")).toBeGreaterThan(0);
    expect(sealed("checkouts.contact_email_enc")).toBeGreaterThan(0);
    expect(sealed("stores.notify_sms_e164_enc")).toBe(1);
    expect(sealed("provider_connect_states.verifier_enc")).toBe(2);
    expect(total(await rekeyPii(owner, ring, { checkOnly: true }), "changed")).toBe(total(before, "changed"));
  });

  it("covers every encrypted column there is", async () => {
    const { rows } = await db.owner.query("SELECT table_name || '.' || column_name AS c FROM information_schema.columns WHERE table_schema = 'public' AND column_name LIKE '%\\_enc' ORDER BY 1");
    expect((await rekeyPii(owner, ring, { checkOnly: true })).map((c) => c.column).sort()).toEqual(rows.map((r) => r.c as string).sort());
  });

  it("moves everything in small steps, and a second run finds nothing left", async () => {
    const first = await rekeyPii(owner, ring, { batch: 1 });
    expect(total(first, "changed")).toBeGreaterThan(0);
    // The dev seed's two addresses are placeholders, not ciphertext.
    expect(first.filter((c) => c.unreadable > 0)).toEqual([expect.objectContaining({ column: "addresses.line1_enc", unreadable: 2 })]);
    const second = await rekeyPii(owner, ring);
    expect(total(second, "changed")).toBe(0);
    expect(total(second, "current")).toBe(total(first, "changed") + total(first, "current"));
    const { rows } = await db.owner.query("SELECT notify_sms_e164_enc AS v FROM stores WHERE id = $1", [seedIds.bobaLab]);
    expect((rows[0].v as Buffer[]).map((b) => decryptPii(piiRing(NEW), b))).toEqual(PHONES);
    expect(() => decryptPii(piiRing(OLD), rows[0].v[0])).toThrow();
    const states = await db.owner.query("SELECT verifier_enc AS v FROM provider_connect_states ORDER BY state_hash");
    expect(states.rows.map((r) => decryptPii(piiRing(NEW), r.v as Buffer))).toEqual(["verifier-1", "verifier-2"]);
  });

  it("a saved quote still can't be changed", async () => {
    await expect(db.owner.query("UPDATE quotes SET total_cents = total_cents")).rejects.toThrow(/append-only/);
  });

  it("leaves a value neither key opens alone, and says so", async () => {
    await db.owner.query("UPDATE stores SET notify_sms_e164_enc = $2, version = version + 1 WHERE id = $1", [seedIds.bobaLab, [encryptPii(piiRing("07".repeat(32)), PHONES[0] ?? "")]]);
    expect((await rekeyPii(owner, ring)).find((c) => c.column === "stores.notify_sms_e164_enc")).toMatchObject({ changed: 0, unreadable: 1 });
  });

  it("refuses one key, and any login that is not the table owner", async () => {
    await expect(rekeyPii(owner, piiRing(NEW))).rejects.toThrow(/both keys/);
    await expect(rekeyPii(db.poolAs("app_rw"), ring)).rejects.toThrow(/table owner/);
    await expect(rekeyPii(db.poolAs("app_system"), ring)).rejects.toThrow(/table owner/);
  });
});
