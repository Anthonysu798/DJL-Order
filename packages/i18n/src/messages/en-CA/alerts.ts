// Customer site, new look: account settings: notifications (/account/notifications). Order updates have no switches:
// they go to the contact given at checkout. The one choice is offers by email, off unless the person turns it on (CASL).
export const alerts = {
  title: "Notifications",
  lead: "Order updates are about your order only. Offers stay off unless you turn them on.",
  order: {
    title: "Order updates",
    lead: "When the restaurant accepts your order, when it is ready and when a courier is on the way.",
    auto: "Email or text message",
    autoBody: "Sent to the email and mobile number you give at checkout.",
    autoTag: "Automatic",
    device: "Alerts on this device",
    deviceBody: "Turned on for one order at a time, on that order's page.",
    receipts: "Receipts are always sent to your email.",
  },
  offers: {
    title: "Offers and news",
    lead: "Off unless you turn them on. You can turn them off again here at any time.",
    email: "Offers by email",
    emailBody: "Offers and news from DJL Order",
    saved: "Saved",
    failed: "That did not save. Try again.",
    offline: "You are offline. Reconnect to change this.",
  },
} as const;
