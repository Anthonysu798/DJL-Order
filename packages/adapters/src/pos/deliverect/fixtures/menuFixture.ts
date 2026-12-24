// A made-up menu in the shape of Deliverect's own sample (channel_menu_update, "Menu Example (synchronous)"): a size as a
// variant group, toppings that can be taken twice, a side with an optional inner choice, a drink with a deposit, a wine, a
// dish without a price and one that is snoozed. No real restaurant's data.
export const SYNTHETIC_DELIVERECT_LINK_ID = "61aa00000000000000000c03";
const id = (n: number) => `65aa000000000000000000${String(n).padStart(2, "0")}`;

const entry = (n: number, plu: string, name: string, price: number | null, more: Record<string, unknown> = {}) => [id(n), {
  _id: id(n), account: "62aa000000000000000000f1", location: "5caa000000000000000000b8", plu, name, description: "", price, productType: 1, subProducts: [], takeawayTax: 13000, deliveryTax: 13000,
  eatInTax: 13000, min: 0, max: 0, multiply: 1, productTags: [], snoozed: false, subProductSortOrder: [], ...more,
}] as const;

export function syntheticDeliverectMenu(linkId = SYNTHETIC_DELIVERECT_LINK_ID): Record<string, unknown>[] {
  return [{
    menu: "Main", menuId: "65aa00000000000000000079", menuType: 0, channelLinkId: linkId, currency: 4, nestedModifiers: true, description: "", menuImageURL: "", bundles: {}, validations: [], productTags: [104],
    availabilities: [1, 2, 3, 4, 5, 6, 7].map((dayOfWeek) => ({ dayOfWeek, startTime: "11:00", endTime: "22:00" })),
    categories: [
      { _id: id(90), name: "Noodles", description: "", availabilities: [], subProducts: [id(1), id(2), id(5)] },
      { _id: id(91), name: "Drinks", description: "", availabilities: [], subProducts: [id(3), id(4), id(6)] },
    ],
    products: Object.fromEntries([
      entry(1, "NDL-01", "Beef noodle soup", 1500, { description: "Hand-pulled noodles", subProducts: [id(10), id(11), id(12)], productTags: [110], referenceId: "NDL-01" }),
      entry(2, "NDL-02", "Dan dan noodles", 1300, { snoozed: true, snoozeId: id(80), productTags: [4] }),
      entry(3, "DRK-01###", "Ginger beer", 525, { referenceId: "DRK-01", supplementalInfo: { deposit: 10 }, takeawayTax: 5000 }),
      entry(4, "WINE-1", "House wine", 900, { productTags: [1] }),
      entry(5, "NDL-09", "Market fish", null),
      entry(6, "WTR-01", "Tap water", 0, { takeawayTax: 0, deliveryTax: 0 }),
    ]),
    modifierGroups: Object.fromEntries([
      entry(10, "MG-SIZE", "Size", null, { productType: 3, min: 1, max: 1, multiMax: 1, isVariantGroup: true, subProducts: [id(20), id(21)] }),
      entry(11, "MG-TOP", "Toppings", null, { productType: 3, min: 0, max: 5, multiMax: 2, subProducts: [id(22), id(23)] }),
      entry(12, "MG-SIDE", "Side", null, { productType: 3, min: 0, max: 1, multiMax: 1, subProducts: [id(24)] }),
      entry(13, "MG-SAUCE", "Sauce", null, { productType: 3, min: 0, max: 1, multiMax: 1, subProducts: [id(22)] }),
    ]),
    modifiers: Object.fromEntries([
      entry(20, "SZ-R", "Regular", 0, { productType: 2, defaultQuantity: 1 }), entry(21, "SZ-L", "Large", 300, { productType: 2 }),
      entry(22, "TOP-EGG", "Egg", 150, { productType: 2 }), entry(23, "TOP-BEEF", "Extra beef", 400, { productType: 2 }),
      entry(24, "SIDE-1", "Salad", 250, { subProducts: [id(13)] }),
    ]),
    snoozedProducts: { [id(80)]: { location: "5caa000000000000000000b8", name: "Dan dan noodles", plu: "NDL-02", snoozeStart: "2027-01-15 12:00:00.000000Z", snoozeEnd: "2027-01-16 09:00:00.000000Z" } },
  }];
}
