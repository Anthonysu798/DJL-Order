// A store's IANA zone from its address (01 §3.4: opening hours are store-local). Most of a province shares one zone; the
// exceptions below go by postal area, then by town where one postal area spans two zones. Clock-change rules, and any
// change a province makes to them, come from the tz database, never from here.
// Source for the exceptions: the tz database's own notes for Canada (northamerica file, https://www.iana.org/time-zones).
const PROVINCE: Readonly<Record<string, string>> = {
  ON: "America/Toronto", QC: "America/Toronto", BC: "America/Vancouver", AB: "America/Edmonton", MB: "America/Winnipeg",
  SK: "America/Regina", NS: "America/Halifax", NB: "America/Moncton", NL: "America/St_Johns", PE: "America/Halifax",
  YT: "America/Whitehorse", NT: "America/Yellowknife", NU: "America/Iqaluit",
};

/** Postal areas wholly in another zone than their province. */
const AREA: Readonly<Record<string, string>> = {
  // Ontario west of 90° W (Kenora, Dryden, Fort Frances, Sioux Lookout, Red Lake, Rainy River)
  P9N: "America/Winnipeg", P9A: "America/Winnipeg", P8N: "America/Winnipeg", P8T: "America/Winnipeg",
  P0V: "America/Winnipeg", P0W: "America/Winnipeg", P0X: "America/Winnipeg", P0Y: "America/Winnipeg",
  // British Columbia: Peace River (Dawson Creek, Fort St. John) and East Kootenay (Cranbrook, Kimberley)
  V1G: "America/Dawson_Creek", V1J: "America/Dawson_Creek", V1C: "America/Edmonton", V1A: "America/Edmonton",
  S9V: "America/Edmonton", // Lloydminster, Saskatchewan side
  G4T: "America/Halifax", // Îles-de-la-Madeleine
  A2V: "America/Goose_Bay", A0P: "America/Goose_Bay", A0R: "America/Goose_Bay", // Labrador
  X0C: "America/Rankin_Inlet", X0B: "America/Cambridge_Bay",
};

/** Towns that differ from the rest of their postal area. All have a rural postal code (a 0 in second place), so a town name
 * typed next to a city's postal code changes nothing. Keyed by province, folded name. */
const TOWN: Readonly<Record<string, string>> = {
  "ON atikokan": "America/Atikokan", "ON pickle lake": "America/Atikokan",
  "BC fort nelson": "America/Fort_Nelson", "BC chetwynd": "America/Dawson_Creek", "BC tumbler ridge": "America/Dawson_Creek", "BC hudsons hope": "America/Dawson_Creek",
  "BC taylor": "America/Dawson_Creek", "BC creston": "America/Creston",
  "BC golden": "America/Edmonton", "BC invermere": "America/Edmonton", "BC radium hot springs": "America/Edmonton", "BC fernie": "America/Edmonton",
  "BC sparwood": "America/Edmonton", "BC elkford": "America/Edmonton",
  "QC blanc sablon": "America/Blanc-Sablon", "NL cartwright": "America/Goose_Bay", "NU coral harbour": "America/Atikokan",
};

const fold = (s: string): string => s.normalize("NFD").replace(/[\p{M}'’.]/gu, "").toLowerCase().replace(/[^a-z]+/g, " ").trim();

export function storeZone(place: { readonly province: string; readonly postalCode: string; readonly city: string }): string {
  const area = place.postalCode.trim().toUpperCase().slice(0, 3);
  const town = area[1] === "0" ? TOWN[`${place.province} ${fold(place.city)}`] : undefined;
  return town ?? AREA[area] ?? PROVINCE[place.province] ?? "America/Toronto";
}
