// `pho-linh-spadina` (specs/12 §2): full restaurant, 60 items in 8 categories, merchant drivers 3 km at $4.99,
// allergens declared on every other item (UNKNOWN on the rest), one lunch-only category (11:00–15:00).
import type { SeedCategory, SeedGroup, SeedItem } from "../menuWriter.ts";
import type { SeedStore } from "../storeWriter.ts";
import { seedId } from "../seedIds.ts";

const BASE = 2000;
type Row = [name: string, cents: number, allergens?: string[]];

const GROUPS: SeedGroup[] = [
  { key: "bowl", name: "Bowl size", min: 1, max: 1, options: [{ key: "regular", name: "Regular", isDefault: true }, { key: "large", name: "Large", delta: 200 }] },
  { key: "extras", name: "Extras", min: 0, max: 4, options: [
    { key: "beef", name: "Extra beef", delta: 350 }, { key: "noodles", name: "Extra noodles", delta: 200 },
    { key: "egg", name: "Fried egg", delta: 150 }, { key: "no_onion", name: "No onion" }] },
  { key: "spice", name: "Spice", min: 0, max: 1, options: [{ key: "mild", name: "Mild" }, { key: "hot", name: "Hot" }] },
];

const CATS: Array<[key: string, name: string, groups: string[], rows: Row[]]> = [
  ["pho", "Pho", ["bowl", "extras", "spice"], [
    ["Rare beef pho", 1595, ["WHEAT_GLUTEN", "SOY"]], ["Brisket pho", 1595], ["Special combination pho", 1795, ["WHEAT_GLUTEN", "SOY", "FISH"]],
    ["Chicken pho", 1495], ["Beef ball pho", 1545, ["SOY"]], ["Vegetable pho", 1395], ["Oxtail pho", 1895, ["SOY"]], ["Satay beef pho", 1695]]],
  ["bun", "Vermicelli bowls", ["extras", "spice"], [
    ["Lemongrass chicken vermicelli", 1595, ["FISH", "PEANUTS"]], ["Grilled pork vermicelli", 1595], ["Spring roll vermicelli", 1495, ["WHEAT_GLUTEN", "FISH"]],
    ["Grilled shrimp vermicelli", 1695], ["Tofu vermicelli", 1395, ["SOY", "PEANUTS"]], ["Beef lemongrass vermicelli", 1695], ["Combo vermicelli", 1795, ["FISH", "CRUSTACEANS"]],
    ["Pork & spring roll vermicelli", 1695]]],
  ["banh_mi", "Banh mi", ["spice"], [
    ["Grilled pork banh mi", 995, ["WHEAT_GLUTEN", "EGGS"]], ["Lemongrass chicken banh mi", 995], ["Tofu banh mi", 895, ["WHEAT_GLUTEN", "SOY"]],
    ["Cold cut banh mi", 995], ["Meatball banh mi", 995, ["WHEAT_GLUTEN"]], ["Sardine banh mi", 945], ["Fried egg banh mi", 845, ["WHEAT_GLUTEN", "EGGS"]], ["Shredded chicken banh mi", 995]]],
  ["com", "Rice plates", ["extras"], [
    ["Broken rice with pork chop", 1695, ["FISH", "EGGS"]], ["Lemongrass chicken rice", 1595], ["Shaking beef rice", 1995, ["SOY"]],
    ["Curry chicken rice", 1595], ["Tofu rice plate", 1395, ["SOY"]], ["Grilled shrimp rice", 1795], ["Garlic chicken wing rice", 1595, ["WHEAT_GLUTEN"]],
    ["Combo rice plate", 1995]]],
  ["starters", "Starters", [], [
    ["Fresh rolls (2)", 695, ["CRUSTACEANS", "PEANUTS"]], ["Spring rolls (4)", 795], ["Chicken wings", 1295, ["FISH"]],
    ["Papaya salad", 1095], ["Crispy tofu", 895, ["SOY"]], ["Shrimp chips", 495], ["Beef salad", 1295, ["FISH", "PEANUTS"]], ["Edamame", 595], ["Grilled squid", 1395, ["SHELLFISH"]], ["Lotus root salad", 995]]],
  ["noodles", "Soups & noodles", ["spice"], [
    ["Spicy beef noodle soup", 1695, ["FISH", "SHELLFISH"]], ["Wonton noodle soup", 1595], ["Crab noodle soup", 1795, ["CRUSTACEANS", "EGGS"]],
    ["Clear noodle soup", 1595], ["Stir-fried egg noodles", 1695, ["WHEAT_GLUTEN", "EGGS", "SOY"]], ["Pan-fried rice noodles", 1695], ["Chicken glass noodle soup", 1495, ["FISH"]], ["Duck noodle soup", 1795]]],
  ["drinks", "Drinks", [], [
    ["Vietnamese iced coffee", 595, ["MILK"]], ["Fresh lemonade", 495], ["Soy milk", 395, ["SOY"]], ["Coconut juice", 495],
    ["Avocado smoothie", 695, ["MILK"]], ["Three colour dessert drink", 695], ["Iced jasmine tea", 395, []], ["Sugar cane juice", 595], ["Salty lemon soda", 495]]],
  ["lunch", "Lunch special", ["bowl"], [["Lunch pho with fresh roll", 1695, ["WHEAT_GLUTEN", "CRUSTACEANS", "PEANUTS"]]]],
];

const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

function categories(): SeedCategory[] {
  let rank = 0;
  return CATS.map(([key, name, groups, rows]) => ({
    key, name,
    ...(key === "lunch" ? { windows: [{ days: [1, 2, 3, 4, 5, 6, 7], from: "11:00", to: "15:00" }] } : {}),
    items: rows.map(([itemName, cents, allergens]): SeedItem => ({
      key: `${key}_${slug(itemName)}`, name: itemName, cents, groups,
      tax: key === "drinks" ? "BEVERAGE" : "PREPARED_FOOD",
      allergens: allergens ?? null,
      ...(rank < 6 ? { popular: ++rank } : {}),
    })),
  }));
}

export const PHO_LINH: SeedStore = {
  base: BASE,
  merchant: { id: seedId(BASE), legalName: "Linh Family Kitchen Inc.", name: "Pho Linh", gst: "234567891RT0001", email: "owner@pholinh.test", phone: "+14165550110" },
  slug: "pho-linh-spadina", name: "Pho Linh Spadina", description: "Family-run pho and rice plates since 2004.",
  phone: "+14165550111", address: "350 Spadina Ave", city: "Toronto", province: "ON", postal: "M5T 2G4", lng: -79.398, lat: 43.655,
  cuisines: ["vietnamese", "pho"], priceLevel: 2, status: "LIVE", pickup: true, delivery: true, deliveryMode: "MERCHANT_DRIVERS",
  prepMinutes: 20, hours: [{ opens: "10:30", closes: "22:00" }],
  zones: [{ mode: "MERCHANT_DRIVERS", radiusM: 3000, feeCents: 499, etaMinutes: 30 }],
  menu: { groups: GROUPS, categories: categories() },
};
