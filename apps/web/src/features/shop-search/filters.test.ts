import { describe, expect, it } from "vitest";
import { cuisineName, filterHref, parseFilters } from "./filters.ts";

describe("search filters", () => {
  it("round-trips through the address bar", () => {
    const href = filterHref({ query: "bubble tea", mode: "PICKUP", maxPrice: 2, diets: ["VEGAN", "HALAL"] });
    expect(href).toBe("/search?q=bubble+tea&mode=pickup&price=2&diet=vegan%2Chalal");
    expect(parseFilters(new URL(href, "https://x.test").searchParams)).toEqual({ query: "bubble tea", mode: "PICKUP", maxPrice: 2, diets: ["VEGAN", "HALAL"] });
  });
  it("ignores values it does not know", () => {
    expect(parseFilters(new URLSearchParams("mode=drone&price=9&diet=keto,vegan"))).toEqual({ query: "", mode: "EITHER", maxPrice: null, diets: ["VEGAN"] });
    expect(filterHref(parseFilters(new URLSearchParams()))).toBe("/search");
  });
  it("shows an unknown cuisine as plain words", () => {
    expect(cuisineName((k) => k, "fried_chicken")).toBe("Fried chicken");
    expect(cuisineName(() => "Sushi", "sushi")).toBe("Sushi");
  });
});
