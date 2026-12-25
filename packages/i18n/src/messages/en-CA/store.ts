// Customer site, new look: the restaurant page (its header, the menu's tools and the bar that leads to the order).
// The words this page already had stay where they were: shop.store (states, allergens, search) and shop.item.
export const store = {
  title: "Restaurant",
  back: "All restaurants",
  opens: "Opens {time}",
  info: { toggle: "Restaurant info", find: "Find us", directions: "Get directions", ordering: "Ordering", good: "Good to know" },
  facts: { prep: "{minutes} min", prepLabel: "Usual prep time", feeLabel: "Service fee per order", waysLabel: "Ways to order" },
  ways: { both: "Pickup and delivery", pickup: "Pickup only", delivery: "Delivery only" },
  menu: {
    dishes: "{count, plural, one {# dish} other {# dishes}}", popular: "Popular", add: "Add {name}", added: "{name} added",
    noMatchTitle: "No dishes match", noMatchVegetarian: "No vegetarian dishes here.", noMatchBoth: "Nothing on this menu matches “{query}” in vegetarian dishes.", showAll: "Show the whole menu",
  },
  bar: { view: "View order", viewFrom: "View order from {store}" },
};
