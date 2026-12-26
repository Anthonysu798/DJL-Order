// Customer site, new look: the dish page and sheet. Only what the new sheet adds is here: the words for choices, the note
// and allergens are still read from shop.item.* and shop.store.* (the allergen wording is pinned there and by tests).
// `picked` and `noteCount` are bare numbers ("2 of 3", "12/140"), so they take no plural.
export const dish = {
  add: "Add to order",
  included: "Included",
  chosen: "Chosen",
  picked: "{chosen} of {max}",
  noteCount: "{used}/{max}",
} as const;
