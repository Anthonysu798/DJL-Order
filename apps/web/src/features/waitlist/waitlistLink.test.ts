import { describe, expect, it } from "vitest";
import { cityOf, waitlistHref } from "./waitlistLink.ts";

describe("waitlist link", () => {
  it("keeps the city and nothing finer", () => {
    expect(cityOf("King West, Toronto")).toBe("Toronto");
    expect(cityOf("Downtown Vancouver")).toBe("Vancouver");
    expect(cityOf("St. John's")).toBe("St. John's");
    expect(waitlistHref("Montréal")).toBe("/waitlist?city=Montr%C3%A9al");
  });
  it("drops postal codes, addresses, links and empty labels", () => {
    for (const label of ["H2X 1Y4", "123 Main St", "evil.example", "https://x", "", null, undefined]) expect(waitlistHref(label)).toBe("/waitlist");
  });
});
