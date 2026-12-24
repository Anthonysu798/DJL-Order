// Opening and closing places (specs/09 §3.4). A province sells only when it is OPEN; a city can be closed alone, or the
// province can be set to "only the cities I choose".
import { z } from "zod";
import { IsoInstant } from "../auth/index.ts";
import { ProvinceWire } from "../merchant/index.ts";

export const PlaceStatus = z.enum(["OPEN", "CLOSED"]);
export type PlaceStatus = z.infer<typeof PlaceStatus>;
/** ALL: every city in the province. LISTED: only the cities opened by name. */
export const CityRule = z.enum(["ALL", "LISTED"]);
export type CityRule = z.infer<typeof CityRule>;

export const AREA_CHECKS = ["LEGAL", "TAX", "CITY_LICENCE", "FOOD_ROLE", "QC_BILLING", "QC_FRENCH", "QC_PRIVACY"] as const;
export const AreaCheckKey = z.enum(AREA_CHECKS);
export type AreaCheckKey = z.infer<typeof AreaCheckKey>;
/** What must be ticked before a province can open: the QC_ ones only in Quebec. */
export const areaChecksFor = (province: string): readonly AreaCheckKey[] => AREA_CHECKS.filter((k) => province === "QC" || !k.startsWith("QC_"));

const Reason = z.string().trim().min(10).max(500);
/** As a restaurant wrote it, so a city that was typed oddly ("Toronto, ON") can be closed too. One line, no control characters. */
const CityName = z.string().trim().min(2).max(60).regex(/^[^\p{C}\p{Zl}\p{Zp}]*[\p{L}][^\p{C}\p{Zl}\p{Zp}]*$/u);
const Version = z.number().int().min(0);

export const AreaCheck = z.strictObject({
  key: AreaCheckKey, done: z.boolean(),
  /** Staff email. Null until ticked. */
  by: z.string().max(254).nullable(), at: IsoInstant.nullable(),
});
export type AreaCheck = z.infer<typeof AreaCheck>;

const touched = { stores: z.number().int(), open_carts: z.number().int() };
export const AreaCity = z.strictObject({
  city_key: z.string().max(80), city: z.string().max(80),
  /** Customers can order there now: the province and the city together. */
  open: z.boolean(),
  /** The city's own switch; null when it only follows the province. */
  status: PlaceStatus.nullable(), reason: z.string().max(500).nullable(), changed_at: IsoInstant.nullable(), changed_by: z.string().max(254).nullable(),
  /** Pass as expected_version; 0 when the city has no switch yet. */
  version: Version, ...touched,
});
export type AreaCity = z.infer<typeof AreaCity>;
export const Area = z.strictObject({
  province: ProvinceWire, status: PlaceStatus, city_rule: CityRule, version: Version,
  reason: z.string().max(500), changed_at: IsoInstant, changed_by: z.string().max(254).nullable(),
  checklist: z.array(AreaCheck).max(AREA_CHECKS.length),
  /** Our tax table charges only GST there and is marked "verify" (specs/03): shown beside the TAX check. */
  provincial_tax_unconfirmed: z.boolean(),
  ...touched, cities: z.array(AreaCity).max(500),
});
export type Area = z.infer<typeof Area>;
export const AreaList = z.strictObject({ areas: z.array(Area).max(13), may_open: z.boolean() });
export type AreaList = z.infer<typeof AreaList>;

export const AreaChange = z.strictObject({ status: PlaceStatus, city_rule: CityRule.optional(), reason: Reason, expected_version: Version });
export type AreaChange = z.infer<typeof AreaChange>;
export const AreaCityChange = z.strictObject({ city: CityName, status: PlaceStatus, reason: Reason, expected_version: Version });
export type AreaCityChange = z.infer<typeof AreaCityChange>;
export const AreaCheckChange = z.strictObject({ key: AreaCheckKey, done: z.boolean(), reason: Reason, expected_version: Version });
export type AreaCheckChange = z.infer<typeof AreaCheckChange>;

/** The change being considered; with a city, the change is to that city's switch. */
export const AreaImpactQuery = z.strictObject({ province: ProvinceWire, city: CityName.optional(), status: PlaceStatus, city_rule: CityRule.optional() });
export type AreaImpactQuery = z.infer<typeof AreaImpactQuery>;
export const AreaImpact = z.strictObject({
  /** The city whose switch it is: "Toronto" when Scarborough was typed. */
  city: z.string().max(80).nullable(),
  city_version: Version.nullable(),
  /** Restaurants that customers would see appear or disappear, and carts open at them now. */
  ...touched,
});
export type AreaImpact = z.infer<typeof AreaImpact>;
