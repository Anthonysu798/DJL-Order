// Customer site, new look: checkout. Only the words the redesigned page added; the rest is still read from checkout.*
// (those keys are pinned by browser tests and read by other features). Honest and calm: say when a card is charged.
export const pay = {
  title: "Checkout",
  help: "Help",
  back: "Back to {store}",
  how: {
    title: "How you want it",
    pickupAt: "Pickup at {store}",
    delivery: "Delivery to your door",
  },
  order: {
    items: "{count, plural, one {# item} other {# items}}",
    sub: "{mode} · {items}",
  },
  bill: { title: "Your bill" },
  payment: {
    next: "Press Pay to open the secure payment form. Your card details go there.",
    cap: "You won't be charged until the restaurant accepts.",
  },
} as const;
