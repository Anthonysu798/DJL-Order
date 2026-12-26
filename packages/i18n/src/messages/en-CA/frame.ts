// Customer site, new look: the frame around every customer page (side rail, top bar, phone tabs). Words the old header
// already had (cart, skip link, footer links, "Pickup", "Delivery") are still read from shop.* and common.*.
// The receipt states only what we charge: a flat $1.00 per order and no commission from the restaurant.
export const frame = {
  nav: {
    order: "Order", account: "Account", more: "More",
    home: "Home", orders: "Orders", group: "Group order", credits: "Credits", addresses: "Addresses", chat: "Order by chat", search: "Search",
    collapse: "Collapse sidebar", expand: "Expand sidebar", active: "{count, plural, other {# active}}",
  },
  place: { set: "Set your area", change: "Looking near {place}. Change area", lead: "A postal code, a neighbourhood or a city is enough. We don't need a street address to show restaurants." },
  search: { label: "Search dishes, cuisines and restaurants" },
  account: { yours: "Your account", named: "Your account, {name}", signIn: "Sign in", signInNote: "Orders, addresses and credits" },
  receipt: { title: "What an order costs", feeAmount: "$1.00", commission: "Restaurant commission", commissionAmount: "0%", total: "Added per order", thanks: "Thank you for ordering" },
  ticket: {
    track: "Your order from {store}: {stage}. Track order",
    stage: {
      AWAITING_PAYMENT: "Confirming payment", WAITING_FOR_RESTAURANT: "Waiting for the restaurant", PREPARING: "Being prepared",
      READY_FOR_PICKUP: "Ready for pickup", COURIER_ON_THE_WAY_TO_RESTAURANT: "Courier on the way", OUT_FOR_DELIVERY: "Out for delivery",
    },
  },
} as const;
