// Dish photos on the public menu: as stored for MCP (nothing changes there), only our photo hosts for the website.
import { PublicMenuResponse, menuImagePath } from "@maple/contracts";
import type { MenuContent, MenuItem } from "@maple/domain";
import { describe, expect, it } from "vitest";
import { publicMenuView, type PublicMenuInput } from "./publicMenuView.ts";

const UPLOADED = menuImagePath("a".repeat(64));
const CATEGORY = "00000000-0000-7000-8000-000000000001";
const item = (stableKey: string, imageUrl: string | null, sort: number): MenuItem => ({
  stableKey, categoryKey: CATEGORY, name: stableKey, description: null, priceCents: 500, taxCategory: "PREPARED_FOOD", imageUrl,
  dietaryTags: [], allergens: null, spiceLevel: null, maxQtyPerOrder: 10, groupKeys: [], sort,
});
const content: MenuContent = {
  categories: [{ key: CATEGORY, name: "Mains", sort: 0, availableWindows: null }],
  items: [
    item("ours", "https://img.example.ca/dishes/pho.jpg", 0),
    item("theirs", "https://tracker.example/pixel.gif?u=1", 1),
    item("none", null, 2),
    item("uploaded", UPLOADED, 3),
  ],
  groups: [],
};
const input: PublicMenuInput = {
  store: {
    slug: "pho-linh", name: "Pho Linh", city: "Toronto", province: "ON", timezone: "America/Toronto", status: "LIVE", open_now: true, ordering: "OPEN",
    opens_at: null, accepts_pickup: true, accepts_delivery: false, prep_time_minutes: 15, service_fee_cents: 0,
  },
  versionId: "00000000-0000-7000-8000-000000000002", content, overlay: { items: new Set(), options: new Set() }, now: new Date("2027-01-15T17:00:00Z"),
};
const photosOf = (menu: PublicMenuResponse) => menu.categories.flatMap((c) => c.items.map((i) => i.image_url));

describe("publicMenuView dish photos", () => {
  it("without photo hosts (MCP, reorder) every address is passed as stored", () => {
    expect(photosOf(publicMenuView(input))).toEqual(["https://img.example.ca/dishes/pho.jpg", "https://tracker.example/pixel.gif?u=1", null, UPLOADED]);
  });

  it("with photo hosts (the website) only an address on one of them, or our own upload, is passed; the rest are null", () => {
    const menu = publicMenuView({ ...input, photoHosts: ["img.example.ca"] });
    expect(photosOf(menu)).toEqual(["https://img.example.ca/dishes/pho.jpg", null, null, UPLOADED]);
    expect(PublicMenuResponse.safeParse(menu).success).toBe(true);
  });

  it("CAT-016: with an empty list of hosts only a photo uploaded to us is passed (fail closed)", () => {
    expect(photosOf(publicMenuView({ ...input, photoHosts: [] }))).toEqual([null, null, null, UPLOADED]);
  });

  it("the filter changes nothing else about a dish, and keeps the order of its fields", () => {
    const plain = publicMenuView(input).categories[0]?.items[0];
    const web = publicMenuView({ ...input, photoHosts: ["img.example.ca"] }).categories[0]?.items[0];
    expect(web).toEqual(plain);
    expect(Object.keys(web ?? {})).toEqual(Object.keys(plain ?? {}));
  });
});
