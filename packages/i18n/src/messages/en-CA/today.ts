// Merchant "Today" page (specs/08 §3, docs/DESIGN.md: open on the task, figures paired with evidence).
export const today = {
  title: "Today",
  notLive: { setupTitle: "Your store isn't live yet", setupBody: "Finish setting up, then submit it for review. Customers and AI assistants can't see it until it's live.", reviewTitle: "Your store is in review", reviewBody: "We're checking your store details. You can keep editing your menu and hours meanwhile.", continue: "Continue setup" },
  store: { hours: "Today's hours", closedToday: "Closed today", special: "Special hours", soldOut: "Sold out now", soldOutNone: "All items available",
    soldOutCount: "{count, plural, one {# item} other {# items}}", draft: "Menu changes", draftNone: "Menu is up to date", draftCount: "{count} unpublished", manage: "Manage" },
  service: { title: "Service now", waiting: "Waiting to accept", preparing: "Preparing", ready: "Ready for pickup", outForDelivery: "Out for delivery", missed: "Missed today" },
  figures: "Today's figures", loadFailed: "Couldn't load today's figures. They come back by themselves when the connection does.",
  needsYou: { more: "{count, plural, one {# more on the board} other {# more on the board}}",
    title: "Needs you now",
    none: "Nothing waiting. New orders appear here and on the order board with a sound.",
    openBoard: "Open order board",
    waiting: "{count, plural, one {# order waiting} other {# orders waiting}}",
  },
  kpi: {
    orders: "Orders", quiet: "No orders yet today. Each hour fills in here as they arrive.", sales: "Food sales", acceptTime: "Avg. time to accept", acceptance: "Accepted",
    refunds: "Refunds", net: "Net to you", vsLastWeek: "vs last {day}", refundsLine: "Refunds {amount} · {delta} vs last {day}", netHint: "Before card processing fees",
  },
  rating: { title: "What customers think", hint: "Stars from finished orders in the last year", of: "out of 5, from {count, plural, one {# rating} other {# ratings}}" },
  charts: {
    perHour: "Orders per hour", perHourHint: "Today, store time", ordersUnit: "orders", lastWeek: "Last {day}: {count}",
    channels: "Where orders came from", channelsHint: "Share of today's orders",
    acceptTimes: "Time to accept, each order", acceptTimesHint: "Target under 2 minutes", target: "Target {value}",
    topItems: "Top items", topItemsHint: "By quantity today", missed: "Missed and rejected",
    missedNone: "No missed orders today.", reason: { MISSED: "Missed", REJECTED: "Rejected" },
  },
} as const;
