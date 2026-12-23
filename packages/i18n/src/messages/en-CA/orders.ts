// Order board vocabulary (specs/08 §4). Customer names are shown as first name + last initial only.
export const orders = {
  lanes: { new: "New", preparing: "Preparing", ready: "Ready", outForDelivery: "Out for delivery" },
  fulfillment: { pickup: "Pickup", delivery: "Delivery" },
  route: { label: "Order progress", new: "New", preparing: "Preparing", ready: "Ready", pickedUp: "Picked up", onTheWay: "On the way", delivered: "Delivered" },
  channel: { chatgpt: "ChatGPT", claude: "Claude", web: "Web", other: "Other assistants" },
  card: { acceptLabel: "Time to accept",
    items: "{count, plural, one {# item} other {# items}}",
    promised: "Ready by {time}",
    age: "Waiting {elapsed}",
    acceptBy: "Accept within {elapsed}",
  },
  actions: { accept: "Accept", acceptWithChanges: "Accept with changes", reject: "Reject", markReady: "Mark ready", handOff: "Handed off", startPrep: "Start preparing" },
  empty: { new: "No new orders. New ones appear here with a sound.", preparing: "Nothing cooking.", ready: "Nothing waiting for pickup.", outForDelivery: "No deliveries on the road." },
} as const;
