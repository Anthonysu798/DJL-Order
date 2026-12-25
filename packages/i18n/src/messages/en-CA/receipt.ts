// Customer site, new look: the receipt (/o/[id]/receipt). Only what the page adds: the payment line, the seller's lines,
// "Print or save as PDF" and the amount labels are still read from track.receipt.* and common.money.*.
export const receipt = {
  title: "Receipt",
  loading: "Loading your receipt…",
  facts: { order: "Order number", placed: "Placed", how: "Order type" },
  items: "Items",
  refunds: "Refunds",
  actions: { label: "Receipt actions", help: "Get help with this order" },
  error: { title: "We couldn't load your receipt", body: "Check your connection and try again. Your order is not affected." },
  offline: "You're offline. The receipt will load when you're back online.",
} as const;
