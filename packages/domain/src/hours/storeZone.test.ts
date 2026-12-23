import { describe, expect, it } from "vitest";
import { storeZone } from "./storeZone.ts";

const zone = (province: string, postalCode: string, city: string) => storeZone({ province, postalCode, city });

describe("storeZone", () => {
  it.each([
    ["ON", "M5V 2T6", "Toronto", "America/Toronto"], ["ON", "P7B 1A1", "Thunder Bay", "America/Toronto"], ["ON", "p9n 3x8", "Kenora", "America/Winnipeg"],
    ["ON", "P0T 1C0", "Atikokan", "America/Atikokan"], ["ON", "P0T 2S0", "Schreiber", "America/Toronto"],
    ["BC", "V6B 1A1", "Vancouver", "America/Vancouver"], ["BC", "V1J 1A1", "Fort St. John", "America/Dawson_Creek"], ["BC", "V1C 1A1", "Cranbrook", "America/Edmonton"],
    ["BC", "V0A 1H0", "Golden", "America/Edmonton"], ["BC", "V1A 2B3", "Kimberley", "America/Edmonton"], ["BC", "V0B 1G0", "Creston", "America/Creston"], ["BC", "V6B 1A1", "Creston", "America/Vancouver"], ["BC", "V0C 1V0", "Hudson’s Hope", "America/Dawson_Creek"],
    ["QC", "H2W 1A1", "Montréal", "America/Toronto"], ["QC", "G4T 1A1", "Les Îles-de-la-Madeleine", "America/Halifax"], ["QC", "G0G 1C0", "Blanc-Sablon", "America/Blanc-Sablon"],
    ["SK", "S9V 0A1", "Lloydminster", "America/Edmonton"], ["SK", "S4P 3Y2", "Regina", "America/Regina"],
    ["NL", "A1C 1A1", "St. John's", "America/St_Johns"], ["NL", "A2V 1A1", "Labrador City", "America/Goose_Bay"], ["NU", "X0C 0G0", "Rankin Inlet", "America/Rankin_Inlet"],
  ])("%s %s %s → %s", (p, code, city, expected) => {
    expect(zone(p, code, city)).toBe(expected);
    expect(() => new Intl.DateTimeFormat("en-CA", { timeZone: expected })).not.toThrow();
  });
});
