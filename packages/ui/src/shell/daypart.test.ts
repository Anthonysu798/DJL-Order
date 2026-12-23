import { describe, expect, it } from "vitest";
import { daypartOf } from "./daypart.ts";

describe("daypartOf", () => {
  const at = (iso: string, zone = "America/Toronto") => daypartOf(Date.parse(iso), zone);
  it("follows the store's clock", () => {
    expect(at("2026-07-01T09:00:00Z")).toBe("morning"); // 05:00
    expect(at("2026-07-01T15:00:00Z")).toBe("midday"); // 11:00
    expect(at("2026-07-01T20:00:00Z")).toBe("evening"); // 16:00
    expect(at("2026-07-02T01:00:00Z")).toBe("night"); // 21:00
    expect(at("2026-07-01T04:00:00Z")).toBe("night"); // midnight is hour 0, not 24
  });
  it("differs between stores at the same moment", () => {
    expect(at("2026-07-01T15:00:00Z", "America/Vancouver")).toBe("morning");
  });
});
