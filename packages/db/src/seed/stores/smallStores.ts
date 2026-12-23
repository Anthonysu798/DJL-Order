// The edge-case stores of specs/12 §2: Quebec rule, overnight hours, sold-out items, paused, reviewer-only, small supplier.
import { TEA_GROUPS } from "../bobaLab.ts";
import type { SeedMenu } from "../menuWriter.ts";
import type { SeedStore } from "../storeWriter.ts";
import { seedId } from "../seedIds.ts";

const simpleMenu = (catName: string, items: Array<[key: string, name: string, cents: number]>, tax = "PREPARED_FOOD"): SeedMenu => ({
  groups: [],
  categories: [{ key: "main", name: catName, items: items.map(([key, name, cents]) => ({ key, name, cents, tax, allergens: null })) }],
});

const merchant = (base: number, legalName: string, name: string, email: string, gst: string | null) =>
  ({ id: seedId(base), legalName, name, gst, email, phone: `+1416555${String(130 + base / 1000).padStart(4, "0")}` });

const TORONTO = { city: "Toronto", province: "ON" } as const;

export const CAFE_MTL: SeedStore = {
  base: 4000, merchant: { ...merchant(4000, "Café du Plateau inc.", "Café du Plateau", "owner@cafeplateau.test", "456789123RT0001"), phone: "+15145550140" },
  slug: "cafe-mtl-plateau", name: "Café du Plateau", phone: "+15145550141", address: "4200 boul. Saint-Laurent",
  city: "Montréal", province: "QC", postal: "H2W 1Z3", lng: -73.583, lat: 45.518, cuisines: ["coffee", "bakery", "french"], priceLevel: 1,
  status: "DRAFT", hours: [{ opens: "07:00", closes: "18:00" }],
  menu: simpleMenu("Café", [["latte", "Latte", 525], ["croissant", "Croissant au beurre", 395], ["chocolatine", "Chocolatine", 425]]),
};

export const NIGHT_OWL: SeedStore = {
  base: 5000, merchant: merchant(5000, "Night Owl Eats Ltd.", "Night Owl", "owner@nightowl.test", "567891234RT0001"),
  slug: "night-owl-closed", name: "Night Owl Late Kitchen", phone: "+14165550151", address: "480 Bloor St W", ...TORONTO,
  postal: "M5S 1X8", lng: -79.406, lat: 43.665, cuisines: ["burgers", "fried_chicken"], priceLevel: 2, status: "LIVE",
  hours: [{ opens: "22:00", closes: "02:00" }],
  menu: simpleMenu("Late night", [["smash_burger", "Smash burger", 1395], ["fries", "Fries", 595], ["wings", "Hot wings (8)", 1495]]),
};

export const SOLDOUT_SUSHI: SeedStore = {
  base: 6000, merchant: merchant(6000, "Harbourfront Sushi Corp.", "Harbour Sushi", "owner@harboursushi.test", "678912345RT0001"),
  slug: "soldout-sushi", name: "Harbour Sushi Bar", phone: "+14165550161", address: "207 Queens Quay W", ...TORONTO,
  postal: "M5J 1A7", lng: -79.381, lat: 43.639, cuisines: ["japanese", "sushi"], priceLevel: 3, status: "LIVE",
  hours: [{ opens: "11:30", closes: "22:00" }],
  menu: {
    groups: [{ key: "sauce", name: "Sauce", min: 0, max: 2, options: [{ key: "spicy_mayo", name: "Spicy mayo", delta: 50 }, { key: "eel_sauce", name: "Eel sauce", delta: 50 }] }],
    categories: [{ key: "rolls", name: "Rolls", items: [
      { key: "salmon_roll", name: "Salmon roll", cents: 895, groups: ["sauce"], allergens: ["FISH", "SOY", "SESAME"] },
      { key: "tuna_roll", name: "Tuna roll", cents: 995, groups: ["sauce"], allergens: ["FISH", "SOY", "SESAME"] },
      { key: "dragon_roll", name: "Dragon roll", cents: 1595, groups: ["sauce"], allergens: ["FISH", "CRUSTACEANS", "SOY", "EGGS"] },
      { key: "avocado_roll", name: "Avocado roll", cents: 695, groups: ["sauce"], allergens: ["SOY", "SESAME"], dietary: ["VEGAN"] },
    ] }],
  },
};

export const PAUSED_POUTINE: SeedStore = {
  base: 7000, merchant: merchant(7000, "Gravy Train Foods Inc.", "Gravy Train", "owner@gravytrain.test", "789123456RT0001"),
  slug: "paused-poutine", name: "Gravy Train Poutinerie", phone: "+14165550171", address: "35 Baldwin St", ...TORONTO,
  postal: "M5T 1L1", lng: -79.394, lat: 43.656, cuisines: ["poutine", "canadian"], priceLevel: 1, status: "PAUSED",
  pause: { reason: "MANUAL", minutes: null }, hours: [{ opens: "11:00", closes: "23:00" }],
  menu: simpleMenu("Poutine", [["classic_poutine", "Classic poutine", 1095], ["pulled_pork_poutine", "Pulled pork poutine", 1395]]),
};

export const MAPLE_TEST_KITCHEN: SeedStore = {
  base: 8000, merchant: merchant(8000, "Maple Platform Test Merchant", "Maple Test Kitchen", "kitchen@test.maple", "891234567RT0001"),
  slug: "maple-test-kitchen", name: "Maple Test Kitchen", description: "Test store for platform reviewers. Orders are never cooked.",
  phone: "+14165550181", address: "1 Yonge St", ...TORONTO, postal: "M5E 1E5", lng: -79.375, lat: 43.642,
  cuisines: ["bubble_tea", "canadian"], priceLevel: 1, status: "LIVE", reviewOnly: true, autoAccept: true,
  hours: [{ opens: "00:00", closes: "23:59" }],
  // The hosts' review prompts (06 §12) ask for bubble tea and "a large brown sugar milk tea, 50% sugar, less ice".
  menu: {
    groups: TEA_GROUPS,
    categories: [
      { key: "milk_tea", name: "Milk tea", items: ([["brown_sugar_milk_tea", "Brown Sugar Milk Tea", 700], ["classic_milk_tea", "Classic Milk Tea", 600]] as const)
        .map(([key, name, cents]) => ({ key, name, cents, tax: "BEVERAGE", groups: TEA_GROUPS.map((g) => g.key), allergens: ["MILK"] })) },
      { key: "bowls", name: "Bowls", items: [{ key: "test_bowl", name: "Test rice bowl", cents: 1000, tax: "PREPARED_FOOD", allergens: null }] },
    ],
  },
};

export const UNREGISTERED_TACO: SeedStore = {
  base: 9000, merchant: { ...merchant(9000, "Taco Cart Sole Proprietor", "Taco Cart", "owner@tacocart.test", null), status: "ONBOARDING" },
  slug: "unregistered-taco", name: "Taco Cart Kensington", phone: "+14165550191", address: "180 Augusta Ave", ...TORONTO,
  postal: "M5T 2L6", lng: -79.402, lat: 43.654, cuisines: ["mexican", "latin"], priceLevel: 1, status: "READY_FOR_REVIEW",
  hours: [{ opens: "12:00", closes: "20:00", weekdays: [3, 4, 5, 6, 7] }],
  menu: simpleMenu("Tacos", [["al_pastor", "Al pastor taco", 450], ["carnitas", "Carnitas taco", 450], ["horchata", "Horchata", 400]]),
};

export const SMALL_STORES: SeedStore[] = [CAFE_MTL, NIGHT_OWL, SOLDOUT_SUSHI, PAUSED_POUTINE, MAPLE_TEST_KITCHEN, UNREGISTERED_TACO];
