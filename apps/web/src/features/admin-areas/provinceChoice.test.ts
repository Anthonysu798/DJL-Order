import { describe, expect, it } from "vitest";
import { choiceOf, choicesFor, wireOf } from "./provinceChoice.ts";

const place = (status: "OPEN" | "CLOSED", city_rule: "ALL" | "LISTED") => ({ status, city_rule });

describe("what a province can be changed to (09 §3.4)", () => {
  it("an admin may choose anything but the state it is in", () => {
    expect(choicesFor(place("CLOSED", "ALL"), true)).toEqual(["OPEN_ALL", "OPEN_LISTED"]);
    expect(choicesFor(place("OPEN", "LISTED"), true)).toEqual(["OPEN_ALL", "CLOSED"]);
  });
  it("someone who can only close is never offered a wider choice", () => {
    expect(choicesFor(place("CLOSED", "LISTED"), false)).toEqual([]);
    expect(choicesFor(place("OPEN", "ALL"), false)).toEqual(["OPEN_LISTED", "CLOSED"]);
    expect(choicesFor(place("OPEN", "LISTED"), false)).toEqual(["CLOSED"]);
  });
  it("closing doesn't touch the city rule", () => {
    expect(wireOf("CLOSED")).toEqual({ status: "CLOSED" });
    expect(wireOf("OPEN_LISTED")).toEqual({ status: "OPEN", city_rule: "LISTED" });
    expect(choiceOf(place("OPEN", "LISTED"))).toBe("OPEN_LISTED");
  });
});
