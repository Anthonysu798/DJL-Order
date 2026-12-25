import { describe, expect, it } from "vitest";
import { namedAction } from "./actions.ts";

describe("audit action names", () => {
  it("names the staff, session and second-step rows, and nothing by a prefix", () => {
    expect(namedAction("staff.grant")).toBe("staff.grant");
    expect(namedAction("session.revoke_others")).toBe("session.revoke_others");
    expect(namedAction("staff")).toBeNull();
    expect(namedAction("staff.grant.x")).toBeNull();
    expect(namedAction("store.pause")).toBeNull();
  });
});
