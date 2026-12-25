// The red-team ground itself: if this fails, no RT test built on it means anything.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../src/index.ts";
import { A, B, PEOPLE, actorOf, rtApi, seededTwoStores, type RtApi } from "./rtTwoStores.fixture.ts";

let db: TestDb;
let api: RtApi;
beforeAll(async () => { db = await createTestDb(); await seededTwoStores(db); api = rtApi(db); });
afterAll(async () => { await db.dispose(); });

describe("two-store ground", () => {
  it("the owner has both stores, staff and manager only A1, and nobody of A has B", async () => {
    const owner = await actorOf(db, PEOPLE.owner.id);
    const staff = await actorOf(db, PEOPLE.staff.id);
    const manager = await actorOf(db, PEOPLE.manager.id);
    expect([owner.roleFor(A.a1), owner.roleFor(A.a2), owner.roleFor(B.store)]).toEqual(["OWNER", "OWNER", null]);
    expect([staff.roleFor(A.a1), staff.roleFor(A.a2)]).toEqual(["STAFF", null]);
    expect([manager.roleFor(A.a1), manager.roleFor(A.a2)]).toEqual(["MANAGER", null]);
  });

  it("over HTTP, staff is listed one store", async () => {
    const staff = await api.signIn(PEOPLE.staff.email);
    const me = (await (await api.get(staff, "/v1/merchant/me")).json()) as { stores: { id: string }[] };
    expect(me.stores.map((s) => s.id)).toEqual([A.a1]);
  });
});
