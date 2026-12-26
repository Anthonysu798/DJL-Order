// Customer site, new look: the list of orders at /account/orders. Orders that are still on their way come first, then the
// finished ones by month. The list says only what the server's order list returns: no order code, no pickup or delivery
// tag, no item count. "Order again" and what it leads to keep the words of account.orders.*.
export const history = {
  title: "Your orders",
  lead: { live: "{count, plural, other {# in progress}}", none: "Newest first", empty: "Nothing here yet" },
  offline: "You're offline. This list may be out of date until you reconnect.",
  loading: "Loading your orders",
  live: {
    title: "In progress",
    placed: "Ordered {day}",
    total: "Total",
    track: "Track order",
    trackLabel: "Track your order from {store}. {stage}. Ordered {when}. Total {total}.",
    stage: {
      AWAITING_PAYMENT: "Confirming payment", WAITING_FOR_RESTAURANT: "Waiting for the restaurant", PREPARING: "Being prepared",
      READY_FOR_PICKUP: "Ready for pickup", COURIER_ON_THE_WAY_TO_RESTAURANT: "Courier on the way", OUT_FOR_DELIVERY: "Out for delivery",
    },
    step: { payment: "Payment", sent: "Sent", preparing: "Preparing", ready: "Ready", done: "Done" },
  },
  past: {
    title: "Past orders",
    status: { DELIVERED: "Delivered", COMPLETED: "Completed", CANCELED: "Canceled", REFUNDED: "Refunded", PAYMENT_ISSUE: "Payment problem" },
    again: "Order again", againFrom: "Order again from {store}, as on {day}",
    receipt: "Receipt", receiptFrom: "Receipt for your order from {store}, {day}",
    details: "Details", detailsFrom: "Details of your order from {store}, {day}",
    help: "Help", helpWith: "Get help with your order from {store}, {day}",
    more: "Show older orders", moreFailed: "We couldn't load older orders. Try again.",
    loaded: "{count, plural, one {# older order shown} other {# older orders shown}}",
  },
  empty: { title: "No orders yet", body: "After you order, you can follow it here and find the receipt later.", find: "Find something to eat" },
  failed: { title: "We couldn't load your orders", body: "Your orders are safe. Check your connection, then try again.", retry: "Try again", busy: "Loading…" },
} as const;
