import { describe, expect, it } from "vitest";
import { csvCents, csvText } from "./csv.ts";

describe("statement cells (09 §7)", () => {
  it("keeps a restaurant's name from running as a formula", () => {
    expect(csvText("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvText('Wok, "Best"')).toBe('"Wok, ""Best"""');
    expect(csvText("Pho Linh")).toBe("Pho Linh");
  });
  it("writes cents exactly", () => {
    expect([0n, 5n, 1693n, -40n].map(csvCents)).toEqual(["0.00", "0.05", "16.93", "-0.40"]);
  });
});
