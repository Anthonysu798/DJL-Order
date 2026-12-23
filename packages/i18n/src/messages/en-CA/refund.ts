// Refunds: the restaurant's sheet on the order board and the panel in the staff console (specs/08 §9, 09 §5).
// Amounts always come from the server. Say who gets what, and when.
export const refund = {
  title: "Refund order {code}", open: "Refund", openBoard: "Refund or cancel",
  load: "Loading refunds…", loadFailed: "Couldn't load refunds. Nothing was sent.",
  charged: "Charged", refunded: "Refunded", left: "Left to refund",
  blocked: { NOT_CHARGED: "The customer hasn't been charged, so there is nothing to refund.", DISPUTED: "The customer's bank is handling this charge, so it can't be refunded here.", NOTHING_LEFT: "Everything on this order is already refunded." },
  by: { label: "Refund", items: "Items", amount: "An amount" },
  pick: { left: "{count, plural, one {# can be refunded} other {# can be refunded}}", more: "Refund one more {name}", less: "Refund one less {name}" },
  amount: "Amount in dollars", amountHint: "Up to {max}.", amountBad: "Type an amount like 12.50, up to {max}.",
  reasonLabel: "What happened",
  reason: { MISSING_ITEM: "Missing item", WRONG_ITEM: "Wrong item", QUALITY: "Food quality", LATE: "Late", NOT_DELIVERED: "Not delivered", DUPLICATE: "Ordered twice", GOODWILL: "Goodwill", OTHER: "Something else", CANCELED_AFTER_CAPTURE: "Order canceled" },
  preview: { gets: "Customer gets back", after: "Left after this", none: "Choose what to refund to see the amount.", checking: "Working out the amount…", failed: "Couldn't work out the amount. Nothing was sent.", feeBack: "DJL Order's fee returned to the restaurant", owed: "DJL Order owes the restaurant" },
  owner: "This goes over $50 for one order. The store owner has to do it.",
  confirm: "Refund {amount}", sent: "{amount} is on its way to the customer. Banks take 3 to 10 business days.",
  signIn: "For your security, sign in again with a new code, then refund within 10 minutes.", signInLink: "Sign in again",
  changed: "This order changed on another screen. Check the amounts and try again.", refused: "This can't be refunded any more. The amounts are up to date.",
  history: "Refunds on this order", none: "No refunds yet.",
  status: { REQUESTED: "Waiting for approval", APPROVED: "On its way", SUBMITTED: "On its way", SUCCEEDED: "Refunded", FAILED: "Failed", REJECTED: "Not approved", UNKNOWN: "Being checked" },
  from: { RESTAURANT: "By the restaurant", MAPLE: "By DJL Order" },
  cancel: {
    open: "Can't make this order", title: "Cancel order {code}?", body: "The customer gets {amount} back and is told now. A courier on the way is called off. This can't be undone.",
    reason: { ITEM_UNAVAILABLE: "Item unavailable", STORE_CLOSED: "Kitchen closed", OTHER: "Something else" }, confirm: "Cancel and refund {amount}", back: "Keep order", done: "Order {code} is being canceled and refunded.",
  },
  staff: {
    fault: "Whose fault", faults: { RESTAURANT: "Restaurant", COURIER: "Courier", PLATFORM: "DJL Order", CUSTOMER: "Customer" },
    effect: "The money comes from the restaurant's balance. When DJL Order or the courier was at fault, DJL Order pays it back.", second: "This is over your limit. Nothing is paid until a second person approves it.",
    ask: "Ask for approval", asked: "Waiting for a second person.", approve: "Approve", refuse: "Turn down", approveTitle: "Approve {amount}?", refuseTitle: "Turn down {amount}?",
    approveEffect: "The refund is sent at once.", refuseEffect: "Nothing is paid. The person who asked can see your note in the log.", mine: "You asked for this. Someone else has to approve it.",
    cancel: "Cancel order", cancelEffect: "Everything left is refunded, DJL Order's fee too, and the customer is told now. A courier on the way is called off.",
  },
} as const;
