import { describe, expect, it } from "vitest";
import { tidyCity } from "./saveStore.ts";

describe("tidyCity (09 §3.4): one spelling per city, so its switch finds the restaurant", () => {
  it.each([
    ["Toronto , ON", "ON", "Toronto"], ["Toronto on", "ON", "Toronto"], ["  North   York ", "ON", "North York"], ["St. John’s", "NL", "St. John's"],
    ["Montre\u0301al", "QC", "Montr\u00e9al"], ["Trois-Rivi\u00e8res", "QC", "Trois-Rivi\u00e8res"], ["Hamilton", "ON", "Hamilton"], ["ON", "ON", "ON"], ["Alton", "ON", "Alton"],
  ])("%s", (typed, province, city) => { expect(tidyCity(typed, province)).toBe(city); });
});
